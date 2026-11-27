import { Router } from 'express';
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import { all, get, now, DATA_DIR } from '../db.js';
import { isDbAdmin, HttpError, assertProject } from '../auth.js';
import { MASTER_TABLES, MASTER_TABLE_NAMES, RULE_VARIABLES } from '../../shared/schema.js';
import { evaluate, validate, variablesOf, UNKNOWN } from '../../shared/expr.js';
import { ah } from '../util.js';
import { listMaster, getMaster, coerceRow, refErrors, extraRowErrors, unverifiedCounts, upsertMaster, deactivateMaster, masterHistory, masterCounts, createLawVersion } from '../master.js';
import { workbookBuffer, toCsv, parseUpload, validateSheets, createImportJob, commitImportJob, importJobs, TABLE_ORDER, fieldRows } from '../importer.js';
import { assetCtx, loadMasterCache, invalidateHolidays } from '../engine.js';
import { loadTestMasterData, deactivateTestData, createSampleProject } from '../testdata.js';

const r = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 50 * 1024 * 1024 } });
const requireDbAdmin = (req) => { if (!isDbAdmin(req.user)) throw new HttpError(403, 'DB 관리자 권한이 필요합니다.'); };
const tableOf = (name) => { if (!MASTER_TABLES[name]) throw new HttpError(404, `알 수 없는 DB: ${name}`); return name; };
const VERSION_DIR = path.join(DATA_DIR, 'law_versions');
fs.mkdirSync(VERSION_DIR, { recursive: true });

function sendXlsx(res, buf, name) {
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(name)}`);
  res.send(buf);
}

r.get('/master/meta', ah((_req, res) => {
  res.json({
    tables: MASTER_TABLE_NAMES.map((t) => ({ name: t, label: MASTER_TABLES[t].label, group: MASTER_TABLES[t].group, desc: MASTER_TABLES[t].desc, pk: MASTER_TABLES[t].pk })),
    counts: masterCounts(), order: TABLE_ORDER, variables: RULE_VARIABLES, unverified: unverifiedCounts(),
  });
}));

r.get('/master/template.xlsx', ah(async (req, res) => {
  const tables = req.query.tables ? String(req.query.tables).split(',').map(tableOf) : TABLE_ORDER;
  sendXlsx(res, await workbookBuffer(tables), `PLANTEC_Import_Template_${tables.length === 1 ? tables[0] : 'ALL'}.xlsx`);
}));

r.get('/master/export.xlsx', ah(async (req, res) => {
  const tables = req.query.tables ? String(req.query.tables).split(',').map(tableOf) : TABLE_ORDER;
  sendXlsx(res, await workbookBuffer(tables, { withData: true }), `PLANTEC_DB_Export_${tables.length === 1 ? tables[0] : 'ALL'}_${now().slice(0, 10)}.xlsx`);
}));

r.get('/master/field-definitions', ah((req, res) => {
  res.json(Object.fromEntries(TABLE_ORDER.map((t) => [t, { label: MASTER_TABLES[t].label, desc: MASTER_TABLES[t].desc, pk: MASTER_TABLES[t].pk, fields: fieldRows(t) }])));
}));

r.get('/master/import-jobs', ah((_req, res) => res.json(importJobs().map((j) => ({ ...j, summary: JSON.parse(j.summary || '{}') })))));

r.post('/master/import', upload.single('file'), ah(async (req, res) => {
  requireDbAdmin(req);
  if (!req.file) throw new HttpError(400, '파일을 선택하세요.');
  const fileName = Buffer.from(req.file.originalname, 'latin1').toString('utf8');
  const sheets = await parseUpload(req.file.buffer, fileName, req.body.table ? tableOf(req.body.table) : null);
  const validation = validateSheets(sheets);
  const jobId = createImportJob(fileName, req.user.display_name, validation);
  // 대용량 응답 제한: 행 상세는 변경/오류 행 위주
  const tables = Object.fromEntries(Object.entries(validation.tables).map(([t, v]) => [t, {
    counts: v.counts, errors: v.errors.slice(0, 1000),
    changes: v.rows.filter((x) => x.action !== 'unchanged').slice(0, 500).map((x) => ({ line: x.line, key: x.key, action: x.action, changed: x.changed, before: x.before, errors: x.errors, after: Object.fromEntries((x.changed.length ? x.changed : Object.keys(x.row)).map((c) => [c, x.row[c]])) })),
  }]));
  res.json({ job_id: jobId, error_count: validation.errorCount, tables });
}));

r.post('/master/import/:jobId/commit', ah((req, res) => {
  requireDbAdmin(req);
  res.json(commitImportJob(Number(req.params.jobId), req.user.display_name));
}));

r.post('/master/rule-test', ah((req, res) => {
  const { expr, project_id: pid, asset_id: aid, context } = req.body;
  const err = validate(expr);
  if (err) return res.json({ error: err });
  let ctx = context || {};
  if (pid && aid) {
    assertProject(req.user, pid);
    const project = get('SELECT * FROM projects WHERE id = ?', pid);
    const a = get('SELECT * FROM p_asset WHERE id = ? AND project_id = ?', aid, pid);
    if (!a) throw new HttpError(404, '설비 없음');
    ctx = assetCtx(a, a.fluid_id ? get('SELECT * FROM p_fluid WHERE id = ?', a.fluid_id) : null, loadMasterCache(project), project);
  }
  const { value, missing } = evaluate(expr, ctx);
  res.json({ value: value === UNKNOWN ? 'UNKNOWN' : value, missing, variables: variablesOf(expr), context: ctx });
}));

r.get('/master/versions', ah((_req, res) => res.json(all('SELECT * FROM law_version ORDER BY id DESC').map((v) => ({ ...v, counts: JSON.parse(v.counts || '{}') })))));

r.post('/master/versions', ah((req, res) => {
  requireDbAdmin(req);
  if (!req.body.label) throw new HttpError(400, '버전명을 입력하세요.');
  const id = createLawVersion(req.body.label, req.body.description, req.user.display_name, (snapshot) => {
    const file = `law_version_${Date.now()}.json`;
    fs.writeFileSync(path.join(VERSION_DIR, file), JSON.stringify(snapshot));
    return file;
  });
  res.json({ id });
}));

r.get('/master/versions/:id/download', ah((req, res) => {
  const v = get('SELECT * FROM law_version WHERE id = ?', req.params.id);
  if (!v) throw new HttpError(404, '버전 없음');
  res.download(path.join(VERSION_DIR, v.snapshot_file), `${v.label}.json`);
}));

r.post('/master/test-data', ah((req, res) => {
  requireDbAdmin(req);
  const action = req.body.action;
  if (action === 'load') return res.json({ loaded: loadTestMasterData(req.user.display_name) });
  if (action === 'deactivate') return res.json({ deactivated: deactivateTestData(req.user.display_name) });
  if (action === 'sample-project') {
    loadTestMasterData(req.user.display_name);
    invalidateHolidays();
    return res.json({ project_id: createSampleProject(req.user) });
  }
  if (action === 'sample-project-only') {
    // Excel 로 TEST 데이터를 업로드한 뒤 샘플 프로젝트만 생성 (Import 경로 검증용)
    invalidateHolidays();
    return res.json({ project_id: createSampleProject(req.user) });
  }
  throw new HttpError(400, 'action: load | deactivate | sample-project | sample-project-only');
}));

r.get('/master/lookup/:table', ah((req, res) => {
  const t = tableOf(req.params.table);
  const def = MASTER_TABLES[t];
  res.json(listMaster(t).map((row) => ({ key: row[def.pk], label: row[def.display] ?? row[def.pk], data_class: row.data_class, verification_status: row.verification_status, row })));
}));

r.get('/master/history/recent', ah((_req, res) => res.json(all('SELECT id, table_name, record_key, rev, action, user_name, at, import_id FROM master_history ORDER BY id DESC LIMIT 200'))));

r.get('/master/:table', ah((req, res) => {
  const t = tableOf(req.params.table);
  res.json(listMaster(t, { q: req.query.q, includeInactive: req.query.inactive === '1', dataClass: req.query.data_class }));
}));

r.get('/master/:table/export.csv', ah((req, res) => {
  const t = tableOf(req.params.table);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(`${t}_${now().slice(0, 10)}.csv`)}`);
  res.send(toCsv(t, listMaster(t)));
}));

r.get('/master/:table/:key', ah((req, res) => {
  const t = tableOf(req.params.table);
  const row = getMaster(t, req.params.key);
  if (!row) throw new HttpError(404, '레코드 없음');
  res.json({ row, history: masterHistory(t, req.params.key) });
}));

r.post('/master/:table', ah((req, res) => {
  requireDbAdmin(req);
  const t = tableOf(req.params.table);
  const { row, errors } = coerceRow(t, req.body);
  errors.push(...refErrors(t, row), ...extraRowErrors(t, row));
  if (errors.length) throw new HttpError(400, errors.map((e) => `${e.label}: ${e.message}`).join('\n'));
  const result = upsertMaster(t, row, req.user.display_name, { expectRev: req.body._rev });
  if (t === 'HOLIDAY') invalidateHolidays();
  res.json(result);
}));

r.delete('/master/:table/:key', ah((req, res) => {
  requireDbAdmin(req);
  const t = tableOf(req.params.table);
  deactivateMaster(t, req.params.key, req.user.display_name);
  if (t === 'HOLIDAY') invalidateHolidays();
  res.json({ ok: true });
}));

export default r;
