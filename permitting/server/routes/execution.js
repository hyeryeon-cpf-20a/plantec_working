import { Router } from 'express';
import { all, get, run, now, tx, nextCode } from '../db.js';
import { assertProject, HttpError } from '../auth.js';
import { WP_FIELDS, PERMIT_EDIT_FIELDS, DOC_ITEM_FIELDS, INSPECTION_FIELDS, SUPPLEMENT_FIELDS, CERT_FIELDS } from '../../shared/projectSchema.js';
import { MILESTONE_BY_KEY, PERMIT_DONE_STATUS, DOC_READY_STATUS, DOC_SUBMITTED_STATUS, PERMIT_SUBMITTED_STATUS } from '../../shared/schema.js';
import { pickFields, insertSql, updateSql, ah, jparse } from '../util.js';
import { logHistory, logChanges, historyFor } from '../history.js';
import { activeRows, unverifiedCounts } from '../master.js';
import {
  runDetermination, applyCandidates, recalcPermit, recalcProject, recalcInspection, syncPermitWps, deadlineFlag,
  analyzeConstraints, importDesignData, projectOpts, checkDesignChanges, acceptDesignChange, syncPermitChildren, loadMasterCache,
} from '../engine.js';

const r = Router();
const U = (req) => req.user.display_name;
const NON_TARGET = ['적용 비대상', '적용 제외', '면제'];
const UNDECIDED = ['추가 정보 필요', '전문 검토 필요', '관할기관 협의 필요', '법령 DB 미구축', '의제처리 검토'];

function project(pid) { return get('SELECT * FROM projects WHERE id = ?', pid); }

function permitOf(pid, id) {
  const p = get('SELECT * FROM project_permit WHERE id = ? AND project_id = ?', id, pid);
  if (!p) throw new HttpError(404, '인허가 건을 찾을 수 없습니다.');
  return p;
}

export function docMetrics(permitId) {
  const items = all('SELECT d.*, (SELECT COUNT(*) FROM doc_link l WHERE l.entity_type = \'DOC_ITEM\' AND l.entity_id = d.id) files FROM permit_doc_item d WHERE permit_id = ? AND deleted = 0', permitId);
  const applicable = items.filter((d) => d.status !== '해당 없음' && (d.requirement === '필수' || (d.requirement === '조건부' && d.condition_result !== 'FALSE')));
  const pct = (n) => (applicable.length ? Math.round((n / applicable.length) * 100) : null);
  return {
    total: items.length, applicable: applicable.length,
    attach_rate: pct(applicable.filter((d) => d.files > 0).length),
    ready_rate: pct(applicable.filter((d) => DOC_READY_STATUS.includes(d.status)).length),
    submit_rate: pct(applicable.filter((d) => DOC_SUBMITTED_STATUS.includes(d.status)).length),
    not_ready: applicable.filter((d) => !DOC_READY_STATUS.includes(d.status)).length,
    needs_review: items.filter((d) => d.needs_review).length,
    conditional_unknown: items.filter((d) => d.requirement === '조건부' && d.condition_result === 'UNKNOWN').length,
  };
}

function enrichPermit(p, proj) {
  return {
    ...p,
    flag: deadlineFlag(p, proj),
    assets: all('SELECT a.id, a.tag_no, a.asset_kind, a.name, a.deleted FROM p_asset a JOIN permit_asset pa ON pa.asset_id = a.id WHERE pa.permit_id = ? ORDER BY a.tag_no', p.id),
    wps: all('SELECT w.id, w.wp_code, w.name, w.start_date, pw.manual FROM work_package w JOIN permit_wp pw ON pw.wp_id = w.id WHERE pw.permit_id = ? AND w.deleted = 0 ORDER BY w.wp_code', p.id),
    docs: docMetrics(p.id),
    deemed_info: jparse(p.deemed_info),
    adjust_proposal: jparse(p.adjust_proposal, []),
    deemed_by: p.deemed_by_permit_id ? get('SELECT id, permit_uid, name FROM project_permit WHERE id = ?', p.deemed_by_permit_id) : null,
    schedule_trace: jparse(p.schedule_trace, []),
    basis_snapshot: undefined,
    open_supplements: get(`SELECT COUNT(*) n FROM permit_supplement WHERE permit_id = ? AND deleted = 0 AND status <> '완료'`, p.id).n,
    inspections: get('SELECT COUNT(*) n, SUM(CASE WHEN status = \'완료\' THEN 1 ELSE 0 END) done FROM project_inspection WHERE permit_id = ? AND deleted = 0 AND status <> \'해당 없음\'', p.id),
  };
}

/* ------------------------------ 설계 데이터 불러오기 ------------------------------ */
r.get('/projects/:pid/exe/design-candidates', ah((req, res) => {
  assertProject(req.user, req.params.pid);
  checkDesignChanges(req.params.pid);
  res.json(all(`SELECT a.id, a.asset_kind, a.tag_no, a.name, a.type_code, f.fluid_uid, f.fluid_code, a.design_pressure, a.design_temp, a.design_laws,
      m.exe_id, m.sync_status, m.imported_at FROM p_asset a LEFT JOIN p_fluid f ON f.id = a.fluid_id
      LEFT JOIN design_exe_mapping m ON m.entity = 'ASSET' AND m.design_id = a.id
      WHERE a.project_id = ? AND a.module = 'ENG' AND a.deleted = 0 ORDER BY a.asset_kind, a.tag_no`, req.params.pid));
}));

r.post('/projects/:pid/exe/import-design', ah((req, res) => {
  assertProject(req.user, req.params.pid, true);
  const ids = Array.isArray(req.body.asset_ids) ? req.body.asset_ids.map(Number) : null;
  const result = importDesignData(req.params.pid, ids, U(req));
  if (Array.isArray(req.body.wp_ids) && req.body.wp_ids.length) {
    const exeIds = all(`SELECT exe_id FROM design_exe_mapping WHERE project_id = ? AND entity = 'ASSET'${ids ? ` AND design_id IN (${ids.map(() => '?').join(',')})` : ''}`, req.params.pid, ...(ids || [])).map((x) => x.exe_id);
    for (const w of req.body.wp_ids) for (const a of exeIds) run('INSERT OR IGNORE INTO wp_asset(wp_id, asset_id) VALUES(?,?)', w, a);
  }
  res.json(result);
}));

r.get('/projects/:pid/exe/design-changes', ah((req, res) => {
  assertProject(req.user, req.params.pid);
  checkDesignChanges(req.params.pid);
  const rows = all(`SELECT * FROM design_exe_mapping WHERE project_id = ? AND sync_status <> 'SYNCED' ORDER BY id`, req.params.pid);
  res.json(rows.map((m) => {
    const t = m.entity === 'FLUID' ? 'p_fluid' : 'p_asset';
    const exe = get(`SELECT * FROM ${t} WHERE id = ?`, m.exe_id);
    const permits = m.entity === 'ASSET' ? all('SELECT pp.id, pp.permit_uid, pp.name, pp.status FROM project_permit pp JOIN permit_asset pa ON pa.permit_id = pp.id WHERE pa.asset_id = ? AND pp.archived = 0', m.exe_id) : [];
    return { ...m, diff: jparse(m.diff, []), label: m.entity === 'FLUID' ? exe?.fluid_uid : exe?.tag_no, permits };
  }));
}));

r.post('/projects/:pid/exe/design-changes/:id/accept', ah((req, res) => {
  assertProject(req.user, req.params.pid, true);
  acceptDesignChange(req.params.pid, Number(req.params.id), U(req));
  res.json({ ok: true });
}));

/* ------------------------------ Work Package ------------------------------ */
r.get('/projects/:pid/wps', ah((req, res) => {
  assertProject(req.user, req.params.pid);
  const wps = all('SELECT * FROM work_package WHERE project_id = ? AND deleted = 0 ORDER BY wp_code', req.params.pid);
  res.json(wps.map((w) => ({
    ...w,
    assets: all('SELECT a.id, a.tag_no, a.asset_kind, a.name FROM p_asset a JOIN wp_asset wa ON wa.asset_id = a.id WHERE wa.wp_id = ? AND a.deleted = 0 ORDER BY a.tag_no', w.id),
    permits: all('SELECT pp.id, pp.permit_uid, pp.name, pp.status FROM project_permit pp JOIN permit_wp pw ON pw.permit_id = pp.id WHERE pw.wp_id = ? AND pp.archived = 0', w.id),
    required_milestones: requiredMilestones(req.params.pid, w.id),
    adjust: all('SELECT permit_uid, adjust_status, adjust_proposal FROM project_permit pp JOIN permit_wp pw ON pw.permit_id = pp.id WHERE pw.wp_id = ? AND pp.archived = 0 AND pp.adjust_status IS NOT NULL', w.id)
      .flatMap((p) => jparse(p.adjust_proposal, []).filter((x) => x.wp_id === w.id).map((x) => ({ ...x, permit_uid: p.permit_uid, status: p.adjust_status }))),
  })));
}));

function requiredMilestones(pid, wpId) {
  const p = project(pid);
  const opts = projectOpts(p);
  const permits = all('SELECT pp.* FROM project_permit pp JOIN permit_wp pw ON pw.permit_id = pp.id WHERE pw.wp_id = ? AND pp.archived = 0', wpId);
  const codes = new Set(permits.map((x) => x.permit_code).filter(Boolean));
  const out = {};
  for (const d of activeRows('PERMIT_DEADLINE', opts).filter((x) => codes.has(x.permit_code))) {
    const f = MILESTONE_BY_KEY[d.milestone]?.wpField; if (!f) continue;
    (out[f] ||= []).push(`${d.permit_code} 제출기한`);
  }
  for (const i of all('SELECT i.milestone, i.name FROM project_inspection i JOIN permit_wp pw ON pw.permit_id = i.permit_id WHERE pw.wp_id = ? AND i.deleted = 0', wpId)) {
    const f = MILESTONE_BY_KEY[i.milestone]?.wpField; if (!f) continue;
    (out[f] ||= []).push(i.name);
  }
  return out;
}

r.post('/projects/:pid/wps', ah((req, res) => {
  assertProject(req.user, req.params.pid, true);
  const row = pickFields(WP_FIELDS, req.body, { partial: false });
  const id = tx(() => {
    const code = nextCode(req.params.pid, 'WP', 3);
    const { sql, values } = insertSql('work_package', { ...row, wp_code: code, project_id: req.params.pid, created_at: now(), updated_at: now(), updated_by: U(req) });
    const nid = Number(run(sql, ...values).lastInsertRowid);
    for (const a of req.body.asset_ids || []) run('INSERT OR IGNORE INTO wp_asset(wp_id, asset_id) VALUES(?,?)', nid, a);
    logHistory({ projectId: req.params.pid, entity: 'WP', entityId: nid, action: 'CREATE', note: `${code} ${row.name}`, user: U(req) });
    return nid;
  });
  recalcProject(req.params.pid, U(req), 'Work Package 등록');
  res.json(get('SELECT * FROM work_package WHERE id = ?', id));
}));

r.put('/projects/:pid/wps/:id', ah((req, res) => {
  assertProject(req.user, req.params.pid, true);
  const before = get('SELECT * FROM work_package WHERE id = ? AND project_id = ?', req.params.id, req.params.pid);
  if (!before) throw new HttpError(404, 'WP 없음');
  const row = pickFields(WP_FIELDS, req.body);
  const maxChange = get('SELECT COALESCE(MAX(id),0) m FROM schedule_change').m;
  row.updated_at = now(); row.updated_by = U(req);
  const { sql, values } = updateSql('work_package', row);
  run(sql, ...values, before.id);
  const changed = logChanges({ projectId: req.params.pid, entity: 'WP', entityId: before.id, before, after: row, user: U(req) });
  if (changed.length) recalcProject(req.params.pid, U(req), `${before.wp_code} 공정일 변경 (${changed.join(', ')})`);
  const scheduleChanges = all(`SELECT sc.*, pp.permit_uid, pp.name permit_name, pp.actual_submit, pp.actual_approval, pp.status permit_status, i.insp_uid, i.name insp_name
    FROM schedule_change sc LEFT JOIN project_permit pp ON pp.id = sc.permit_id LEFT JOIN project_inspection i ON i.id = sc.inspection_id WHERE sc.id > ? AND sc.project_id = ?`, maxChange, req.params.pid);
  res.json({ wp: get('SELECT * FROM work_package WHERE id = ?', before.id), changed, schedule_changes: scheduleChanges });
}));

r.put('/projects/:pid/wps/:id/assets', ah((req, res) => {
  assertProject(req.user, req.params.pid, true);
  const wp = get('SELECT * FROM work_package WHERE id = ? AND project_id = ?', req.params.id, req.params.pid);
  if (!wp) throw new HttpError(404, 'WP 없음');
  tx(() => {
    run('DELETE FROM wp_asset WHERE wp_id = ?', wp.id);
    for (const a of req.body.asset_ids || []) run('INSERT INTO wp_asset(wp_id, asset_id) VALUES(?,?)', wp.id, a);
    logHistory({ projectId: req.params.pid, entity: 'WP', entityId: wp.id, action: 'ASSETS', note: JSON.stringify(req.body.asset_ids || []), user: U(req) });
  });
  recalcProject(req.params.pid, U(req), `${wp.wp_code} 설비 연결 변경`);
  res.json({ ok: true });
}));

r.delete('/projects/:pid/wps/:id', ah((req, res) => {
  assertProject(req.user, req.params.pid, true);
  run('UPDATE work_package SET deleted = 1, updated_at = ? WHERE id = ? AND project_id = ?', now(), req.params.id, req.params.pid);
  logHistory({ projectId: req.params.pid, entity: 'WP', entityId: req.params.id, action: 'DELETE', user: U(req) });
  recalcProject(req.params.pid, U(req), 'Work Package 삭제');
  res.json({ ok: true });
}));

/* ------------------------------ 판정 ------------------------------ */
r.post('/projects/:pid/exe/determine', ah((req, res) => {
  assertProject(req.user, req.params.pid, true);
  const runId = runDetermination(req.params.pid, U(req));
  res.json({ run_id: runId });
}));

r.get('/projects/:pid/exe/runs', ah((req, res) => {
  assertProject(req.user, req.params.pid);
  res.json(all('SELECT * FROM determination_run WHERE project_id = ? ORDER BY id DESC LIMIT 30', req.params.pid).map((x) => ({ ...x, summary: jparse(x.summary, {}), warnings: jparse(x.warnings, []) })));
}));

r.get('/projects/:pid/exe/runs/:runId', ah((req, res) => {
  assertProject(req.user, req.params.pid);
  const runRow = get('SELECT * FROM determination_run WHERE id = ? AND project_id = ?', req.params.runId, req.params.pid);
  if (!runRow) throw new HttpError(404, '판정 실행 없음');
  const assets = new Map(all('SELECT id, tag_no FROM p_asset WHERE project_id = ?', req.params.pid).map((a) => [a.id, a.tag_no]));
  const cands = all('SELECT * FROM permit_candidate WHERE run_id = ? ORDER BY id', runRow.id).map((c) => ({
    ...c, reasons: jparse(c.reasons, []), missing: jparse(c.missing, []), trace: jparse(c.trace, []), deemed_by: jparse(c.deemed_by),
    asset_ids: jparse(c.asset_ids, []), assets: jparse(c.asset_ids, []).map((id) => assets.get(id)), wp_ids: jparse(c.wp_ids, []),
  }));
  res.json({ run: { ...runRow, summary: jparse(runRow.summary, {}), warnings: jparse(runRow.warnings, []) }, candidates: cands });
}));

r.post('/projects/:pid/exe/runs/:runId/apply', ah((req, res) => {
  assertProject(req.user, req.params.pid, true);
  const ids = (req.body.candidate_ids || []).map(Number);
  if (!ids.length) throw new HttpError(400, '반영할 후보를 선택하세요.');
  res.json(applyCandidates(req.params.pid, Number(req.params.runId), ids, U(req)));
}));

r.post('/projects/:pid/exe/recalc-all', ah((req, res) => {
  assertProject(req.user, req.params.pid, true);
  recalcProject(req.params.pid, U(req), '전체 재산정');
  res.json({ ok: true });
}));

/* ------------------------------ 인허가 ------------------------------ */
r.get('/projects/:pid/permits', ah((req, res) => {
  assertProject(req.user, req.params.pid);
  const proj = project(req.params.pid);
  const archived = req.query.archived === '1' ? 1 : 0;
  let rows = all('SELECT * FROM project_permit WHERE project_id = ? AND archived = ? ORDER BY permit_uid', req.params.pid, archived);
  if (req.query.wp_id) {
    const ids = new Set(all('SELECT permit_id FROM permit_wp WHERE wp_id = ?', req.query.wp_id).map((x) => x.permit_id));
    rows = rows.filter((p) => ids.has(p.id));
  }
  res.json(rows.map((p) => enrichPermit(p, proj)));
}));

r.get('/projects/:pid/permits/duplicates', ah((req, res) => {
  assertProject(req.user, req.params.pid);
  const groups = all(`SELECT permit_code, COUNT(*) n, group_concat(id) ids FROM project_permit WHERE project_id = ? AND archived = 0 AND permit_code IS NOT NULL GROUP BY permit_code HAVING n > 1`, req.params.pid);
  res.json(groups.map((g) => ({ permit_code: g.permit_code, permits: g.ids.split(',').map((id) => get('SELECT id, permit_uid, name, unit_label, unit_scope, status, applicability FROM project_permit WHERE id = ?', id)) })));
}));

r.get('/projects/:pid/permits/:id', ah((req, res) => {
  assertProject(req.user, req.params.pid);
  const p = permitOf(req.params.pid, req.params.id);
  const proj = project(req.params.pid);
  const docItems = all('SELECT * FROM permit_doc_item WHERE permit_id = ? AND deleted = 0 ORDER BY sort_order, id', p.id).map((d) => ({ ...d, links: linksFor('DOC_ITEM', d.id) }));
  res.json({
    ...enrichPermit(p, proj),
    basis_snapshot: jparse(p.basis_snapshot),
    doc_items: docItems,
    inspections: all('SELECT * FROM project_inspection WHERE permit_id = ? AND deleted = 0 ORDER BY planned_date IS NULL, planned_date, id', p.id).map((i) => ({ ...i, schedule_trace: jparse(i.schedule_trace, []), links: linksFor('INSPECTION', i.id) })),
    supplements: all('SELECT * FROM permit_supplement WHERE permit_id = ? AND deleted = 0 ORDER BY request_date, id', p.id).map((s) => ({ ...s, links: linksFor('SUPPLEMENT', s.id) })),
    certificates: all('SELECT * FROM permit_certificate WHERE permit_id = ? AND deleted = 0 ORDER BY issue_date, id', p.id).map((c) => ({ ...c, links: linksFor('CERTIFICATE', c.id) })),
    history: historyFor('PERMIT', p.id),
    schedule_changes: all('SELECT * FROM schedule_change WHERE permit_id = ? ORDER BY id DESC LIMIT 100', p.id),
    deemed_children: all('SELECT id, permit_uid, name, applicability FROM project_permit WHERE deemed_by_permit_id = ?', p.id),
  });
}));

export function linksFor(type, id) {
  return all(`SELECT l.*, d.title, d.doc_uid, d.doc_no, d.is_common, d.current_rev_id, cr.revision current_revision, cr.file_name current_file, cr.size current_size,
      lr.revision linked_revision, sr.revision submitted_revision, sr.file_name submitted_file
    FROM doc_link l JOIN project_document d ON d.id = l.document_id
    LEFT JOIN document_revision cr ON cr.id = d.current_rev_id
    LEFT JOIN document_revision lr ON lr.id = l.linked_rev_id
    LEFT JOIN document_revision sr ON sr.id = l.submitted_rev_id
    WHERE l.entity_type = ? AND l.entity_id = ? AND d.deleted = 0 ORDER BY l.id`, type, id);
}

r.post('/projects/:pid/permits', ah((req, res) => {
  assertProject(req.user, req.params.pid, true);
  const row = pickFields(PERMIT_EDIT_FIELDS, req.body, { partial: false });
  const pid = req.params.pid;
  const id = tx(() => {
    const uid = nextCode(pid, 'PMT', 4);
    const masterCode = req.body.permit_code || null;
    const { sql, values } = insertSql('project_permit', {
      ...row, project_id: pid, permit_uid: uid, permit_code: masterCode, manual: 1, unit_scope: 'PROJECT', unit_key: `M:${uid}`, unit_label: '수동 등록',
      applicability: row.applicability || '추가 정보 필요', status: row.status || '미검토', data_class: 'REAL', created_at: now(), updated_at: now(), updated_by: U(req),
    });
    const nid = Number(run(sql, ...values).lastInsertRowid);
    for (const a of req.body.asset_ids || []) run('INSERT OR IGNORE INTO permit_asset(permit_id, asset_id) VALUES(?,?)', nid, a);
    for (const w of req.body.wp_ids || []) run('INSERT OR IGNORE INTO permit_wp(permit_id, wp_id, manual) VALUES(?,?,1)', nid, w);
    logHistory({ projectId: pid, entity: 'PERMIT', entityId: nid, action: 'CREATE', note: '수동 등록', user: U(req) });
    if (masterCode) syncPermitChildren(get('SELECT * FROM project_permit WHERE id = ?', nid), project(pid), loadMasterCache(project(pid)), U(req));
    return nid;
  });
  recalcPermit(id, U(req), '수동 등록');
  res.json(get('SELECT * FROM project_permit WHERE id = ?', id));
}));

r.put('/projects/:pid/permits/:id', ah((req, res) => {
  assertProject(req.user, req.params.pid, true);
  const before = permitOf(req.params.pid, req.params.id);
  const row = pickFields(PERMIT_EDIT_FIELDS, req.body);
  row.updated_at = now(); row.updated_by = U(req);
  const { sql, values } = updateSql('project_permit', row);
  run(sql, ...values, before.id);
  const changed = logChanges({ projectId: req.params.pid, entity: 'PERMIT', entityId: before.id, before, after: row, user: U(req) });
  if (changed.some((f) => ['internal_target_submit_override', 'supplement_days', 'actual_submit', 'actual_approval', 'applicability'].includes(f))) recalcProject(req.params.pid, U(req), `${before.permit_uid} 일정 입력`);
  res.json(get('SELECT * FROM project_permit WHERE id = ?', before.id));
}));

r.post('/projects/:pid/permits/:id/confirm', ah((req, res) => {
  assertProject(req.user, req.params.pid, true);
  const p = permitOf(req.params.pid, req.params.id);
  const { applicability, note } = req.body;
  if (applicability && applicability !== p.applicability) {
    run('UPDATE project_permit SET applicability = ? WHERE id = ?', applicability, p.id);
    logHistory({ projectId: req.params.pid, entity: 'PERMIT', entityId: p.id, action: 'UPDATE', field: 'applicability', before: p.applicability, after: applicability, note, user: U(req) });
  }
  run('UPDATE project_permit SET confirmed_by = ?, confirmed_at = ?, updated_at = ? WHERE id = ?', U(req), now(), now(), p.id);
  if (applicability && applicability !== p.applicability) recalcPermit(p.id, U(req), '판정 상태 확정');
  logHistory({ projectId: req.params.pid, entity: 'PERMIT', entityId: p.id, action: 'CONFIRM', note: `담당자 확인${note ? `: ${note}` : ''}`, user: U(req) });
  res.json({ ok: true });
}));

r.post('/projects/:pid/permits/:id/ack-review', ah((req, res) => {
  assertProject(req.user, req.params.pid, true);
  const p = permitOf(req.params.pid, req.params.id);
  run('UPDATE project_permit SET needs_review = 0, review_reason = NULL WHERE id = ?', p.id);
  logHistory({ projectId: req.params.pid, entity: 'PERMIT', entityId: p.id, action: 'REVIEW_ACK', before: p.review_reason, note: req.body.note || null, user: U(req) });
  res.json({ ok: true });
}));

r.post('/projects/:pid/permits/:id/recalc', ah((req, res) => {
  assertProject(req.user, req.params.pid, true);
  permitOf(req.params.pid, req.params.id);
  syncPermitWps(Number(req.params.id));
  res.json(recalcPermit(Number(req.params.id), U(req), '수동 재산정'));
}));

r.post('/projects/:pid/permits/:id/archive', ah((req, res) => {
  assertProject(req.user, req.params.pid, true);
  const p = permitOf(req.params.pid, req.params.id);
  const v = req.body.archived ? 1 : 0;
  run('UPDATE project_permit SET archived = ?, remarks = COALESCE(remarks, \'\') || ? WHERE id = ?', v, v ? `\n[보관 ${now().slice(0, 10)}] ${req.body.note || ''}` : '', p.id);
  logHistory({ projectId: req.params.pid, entity: 'PERMIT', entityId: p.id, action: v ? 'ARCHIVE' : 'UNARCHIVE', note: req.body.note, user: U(req) });
  res.json({ ok: true });
}));

r.put('/projects/:pid/permits/:id/assets', ah((req, res) => {
  assertProject(req.user, req.params.pid, true);
  const p = permitOf(req.params.pid, req.params.id);
  tx(() => {
    run('DELETE FROM permit_asset WHERE permit_id = ?', p.id);
    for (const a of req.body.asset_ids || []) run('INSERT INTO permit_asset(permit_id, asset_id) VALUES(?,?)', p.id, a);
    run('DELETE FROM permit_wp WHERE permit_id = ? AND manual = 1', p.id);
    for (const w of req.body.wp_ids || []) run('INSERT OR REPLACE INTO permit_wp(permit_id, wp_id, manual) VALUES(?,?,1)', p.id, w);
    syncPermitWps(p.id);
    logHistory({ projectId: req.params.pid, entity: 'PERMIT', entityId: p.id, action: 'LINKS', note: JSON.stringify(req.body), user: U(req) });
  });
  recalcPermit(p.id, U(req), '설비/WP 연결 변경');
  res.json({ ok: true });
}));

/** 중복 인허가 통합: 대상 건으로 설비/WP 연결 이동, 원 건은 보관(삭제하지 않음) */
r.post('/projects/:pid/permits/merge', ah((req, res) => {
  assertProject(req.user, req.params.pid, true);
  const target = permitOf(req.params.pid, req.body.target_id);
  const sources = (req.body.source_ids || []).map((id) => permitOf(req.params.pid, id)).filter((s) => s.id !== target.id);
  tx(() => {
    for (const s of sources) {
      for (const a of all('SELECT asset_id FROM permit_asset WHERE permit_id = ?', s.id)) run('INSERT OR IGNORE INTO permit_asset(permit_id, asset_id) VALUES(?,?)', target.id, a.asset_id);
      for (const w of all('SELECT wp_id FROM permit_wp WHERE permit_id = ?', s.id)) run('INSERT OR IGNORE INTO permit_wp(permit_id, wp_id, manual) VALUES(?,?,1)', target.id, w.wp_id);
      run('UPDATE project_permit SET archived = 1, remarks = COALESCE(remarks, \'\') || ? WHERE id = ?', `\n[통합 → ${target.permit_uid}] ${now().slice(0, 10)}`, s.id);
      logHistory({ projectId: req.params.pid, entity: 'PERMIT', entityId: s.id, action: 'MERGED_INTO', after: target.permit_uid, user: U(req) });
      logHistory({ projectId: req.params.pid, entity: 'PERMIT', entityId: target.id, action: 'MERGE', after: s.permit_uid, note: req.body.note, user: U(req) });
    }
    run('UPDATE project_permit SET unit_label = COALESCE(?, unit_label), manual = 1 WHERE id = ?', req.body.unit_label || null, target.id);
  });
  recalcPermit(target.id, U(req), '중복 인허가 통합');
  res.json({ ok: true });
}));

/* ------------------------------ 제출서류 ------------------------------ */
r.get('/projects/:pid/doc-items', ah((req, res) => {
  assertProject(req.user, req.params.pid);
  const rows = all(`SELECT d.*, p.permit_uid, p.name permit_name, p.legal_deadline, p.internal_target_submit, p.status permit_status
    FROM permit_doc_item d JOIN project_permit p ON p.id = d.permit_id WHERE p.project_id = ? AND p.archived = 0 AND d.deleted = 0 ORDER BY p.permit_uid, d.sort_order, d.id`, req.params.pid);
  res.json(rows.map((d) => ({ ...d, links: linksFor('DOC_ITEM', d.id) })));
}));

r.post('/projects/:pid/permits/:id/doc-items', ah((req, res) => {
  assertProject(req.user, req.params.pid, true);
  const p = permitOf(req.params.pid, req.params.id);
  const row = pickFields(DOC_ITEM_FIELDS, req.body, { partial: false });
  const n = get('SELECT COUNT(*) n FROM permit_doc_item WHERE permit_id = ?', p.id).n + 1;
  const { sql, values } = insertSql('permit_doc_item', { ...row, permit_id: p.id, doc_uid: `${p.permit_uid}-D${String(n).padStart(2, '0')}`, condition_result: 'TRUE', status: row.status || '미작성', sort_order: n, created_at: now(), updated_at: now(), updated_by: U(req) });
  const id = Number(run(sql, ...values).lastInsertRowid);
  logHistory({ projectId: req.params.pid, entity: 'DOC_ITEM', entityId: id, action: 'CREATE', note: row.name, user: U(req) });
  res.json(get('SELECT * FROM permit_doc_item WHERE id = ?', id));
}));

function docItemOf(pid, id) {
  const d = get('SELECT d.* FROM permit_doc_item d JOIN project_permit p ON p.id = d.permit_id WHERE d.id = ? AND p.project_id = ?', id, pid);
  if (!d) throw new HttpError(404, '제출서류 항목 없음');
  return d;
}

r.put('/projects/:pid/doc-items/:id', ah((req, res) => {
  assertProject(req.user, req.params.pid, true);
  const before = docItemOf(req.params.pid, req.params.id);
  const row = pickFields(DOC_ITEM_FIELDS, req.body);
  if ('ack_review' in req.body) { row.needs_review = 0; row.review_reason = null; }
  row.updated_at = now(); row.updated_by = U(req);
  tx(() => {
    const { sql, values } = updateSql('permit_doc_item', row);
    run(sql, ...values, before.id);
    logChanges({ projectId: req.params.pid, entity: 'DOC_ITEM', entityId: before.id, before, after: row, user: U(req) });
    // 제출 완료 시 제출 당시 Revision 보존
    if (row.status && DOC_SUBMITTED_STATUS.includes(row.status) && !DOC_SUBMITTED_STATUS.includes(before.status)) {
      run(`UPDATE doc_link SET submitted_rev_id = (SELECT current_rev_id FROM project_document WHERE id = doc_link.document_id) WHERE entity_type = 'DOC_ITEM' AND entity_id = ? AND submitted_rev_id IS NULL`, before.id);
    }
    if (row.status === '보완 요청') run('UPDATE permit_doc_item SET supplement_needed = 1 WHERE id = ?', before.id);
    if ('ack_review' in req.body) run(`UPDATE doc_link SET linked_rev_id = (SELECT current_rev_id FROM project_document WHERE id = doc_link.document_id) WHERE entity_type = 'DOC_ITEM' AND entity_id = ?`, before.id);
  });
  res.json(get('SELECT * FROM permit_doc_item WHERE id = ?', before.id));
}));

r.delete('/projects/:pid/doc-items/:id', ah((req, res) => {
  assertProject(req.user, req.params.pid, true);
  const d = docItemOf(req.params.pid, req.params.id);
  if (d.doc_code) throw new HttpError(400, 'DB에서 도출된 서류는 삭제하지 않고 상태를 "해당 없음"으로 변경하세요.');
  run('UPDATE permit_doc_item SET deleted = 1 WHERE id = ?', d.id);
  logHistory({ projectId: req.params.pid, entity: 'DOC_ITEM', entityId: d.id, action: 'DELETE', note: d.name, user: U(req) });
  res.json({ ok: true });
}));

/* ------------------------------ 검사 및 감리 ------------------------------ */
r.get('/projects/:pid/inspections', ah((req, res) => {
  assertProject(req.user, req.params.pid);
  res.json(all(`SELECT i.*, p.permit_uid, p.name permit_name FROM project_inspection i LEFT JOIN project_permit p ON p.id = i.permit_id
    WHERE i.project_id = ? AND i.deleted = 0 AND (p.id IS NULL OR p.archived = 0) ORDER BY i.planned_date IS NULL, i.planned_date, i.id`, req.params.pid)
    .map((i) => ({ ...i, schedule_trace: jparse(i.schedule_trace, []), links: linksFor('INSPECTION', i.id) })));
}));

r.post('/projects/:pid/inspections', ah((req, res) => {
  assertProject(req.user, req.params.pid, true);
  const row = pickFields(INSPECTION_FIELDS, req.body, { partial: false });
  const permitId = req.body.permit_id ? permitOf(req.params.pid, req.body.permit_id).id : null;
  const { sql, values } = insertSql('project_inspection', { ...row, project_id: req.params.pid, permit_id: permitId, insp_uid: nextCode(req.params.pid, 'INS', 4), manual: 1, status: row.status || '계획', result: row.result || '미실시', created_at: now(), updated_at: now(), updated_by: U(req) });
  const id = Number(run(sql, ...values).lastInsertRowid);
  logHistory({ projectId: req.params.pid, entity: 'INSPECTION', entityId: id, action: 'CREATE', note: row.name, user: U(req) });
  recalcInspection(id, U(req), '수동 등록');
  res.json(get('SELECT * FROM project_inspection WHERE id = ?', id));
}));

r.put('/projects/:pid/inspections/:id', ah((req, res) => {
  assertProject(req.user, req.params.pid, true);
  const before = get('SELECT * FROM project_inspection WHERE id = ? AND project_id = ?', req.params.id, req.params.pid);
  if (!before) throw new HttpError(404, '검사 없음');
  const row = pickFields(INSPECTION_FIELDS, req.body);
  if (row.result === '부적합' && !('status' in req.body)) row.status = '부적합';
  if (row.completed_date && !('status' in req.body) && (row.result || before.result) !== '부적합') row.status = '완료';
  row.updated_at = now(); row.updated_by = U(req);
  const { sql, values } = updateSql('project_inspection', row);
  run(sql, ...values, before.id);
  const changed = logChanges({ projectId: req.params.pid, entity: 'INSPECTION', entityId: before.id, before, after: row, user: U(req) });
  if (changed.some((f) => ['milestone', 'planned_override'].includes(f))) recalcInspection(before.id, U(req), '검사 일정 수정');
  if (before.permit_id && changed.includes('status')) logHistory({ projectId: req.params.pid, entity: 'PERMIT', entityId: before.permit_id, action: 'INSPECTION', note: `${before.insp_uid} ${before.name}: ${before.status} → ${row.status}`, user: U(req) });
  res.json(get('SELECT * FROM project_inspection WHERE id = ?', before.id));
}));

r.delete('/projects/:pid/inspections/:id', ah((req, res) => {
  assertProject(req.user, req.params.pid, true);
  const i = get('SELECT * FROM project_inspection WHERE id = ? AND project_id = ?', req.params.id, req.params.pid);
  if (!i) throw new HttpError(404, '검사 없음');
  if (!i.manual) throw new HttpError(400, 'DB에서 도출된 검사는 삭제하지 않고 상태를 "해당 없음"으로 변경하세요.');
  run('UPDATE project_inspection SET deleted = 1 WHERE id = ?', i.id);
  logHistory({ projectId: req.params.pid, entity: 'INSPECTION', entityId: i.id, action: 'DELETE', user: U(req) });
  res.json({ ok: true });
}));

/* ------------------------------ 보완요청 ------------------------------ */
r.get('/projects/:pid/supplements', ah((req, res) => {
  assertProject(req.user, req.params.pid);
  res.json(all(`SELECT s.*, p.permit_uid, p.name permit_name FROM permit_supplement s JOIN project_permit p ON p.id = s.permit_id WHERE p.project_id = ? AND s.deleted = 0 ORDER BY s.request_date DESC, s.id DESC`, req.params.pid)
    .map((s) => ({ ...s, links: linksFor('SUPPLEMENT', s.id) })));
}));

r.post('/projects/:pid/permits/:id/supplements', ah((req, res) => {
  assertProject(req.user, req.params.pid, true);
  const p = permitOf(req.params.pid, req.params.id);
  const row = pickFields(SUPPLEMENT_FIELDS, req.body, { partial: false });
  const id = tx(() => {
    const { sql, values } = insertSql('permit_supplement', { ...row, permit_id: p.id, parent_id: req.body.parent_id || null, status: row.status || '접수', created_at: now(), updated_at: now(), updated_by: U(req) });
    const nid = Number(run(sql, ...values).lastInsertRowid);
    logHistory({ projectId: req.params.pid, entity: 'PERMIT', entityId: p.id, action: 'SUPPLEMENT', note: `보완요청 (${row.request_date}): ${row.content}`, user: U(req) });
    if (req.body.parent_id) run(`UPDATE permit_supplement SET status = '추가 보완 요청' WHERE id = ?`, req.body.parent_id);
    if (['제출 완료', '기관 심사 중', '보완서 제출 완료'].includes(p.status)) {
      run(`UPDATE project_permit SET status = '보완 요청' WHERE id = ?`, p.id);
      logHistory({ projectId: req.params.pid, entity: 'PERMIT', entityId: p.id, action: 'UPDATE', field: 'status', before: p.status, after: '보완 요청', note: '보완요청 등록', user: U(req) });
    }
    return nid;
  });
  recalcPermit(p.id, U(req), '보완요청 등록');
  res.json(get('SELECT * FROM permit_supplement WHERE id = ?', id));
}));

r.put('/projects/:pid/supplements/:id', ah((req, res) => {
  assertProject(req.user, req.params.pid, true);
  const before = get('SELECT s.* FROM permit_supplement s JOIN project_permit p ON p.id = s.permit_id WHERE s.id = ? AND p.project_id = ?', req.params.id, req.params.pid);
  if (!before) throw new HttpError(404, '보완요청 없음');
  const row = pickFields(SUPPLEMENT_FIELDS, req.body);
  row.updated_at = now(); row.updated_by = U(req);
  const { sql, values } = updateSql('permit_supplement', row);
  run(sql, ...values, before.id);
  const changed = logChanges({ projectId: req.params.pid, entity: 'SUPPLEMENT', entityId: before.id, before, after: row, user: U(req) });
  if (changed.length) logHistory({ projectId: req.params.pid, entity: 'PERMIT', entityId: before.permit_id, action: 'SUPPLEMENT_UPDATE', note: changed.map((f) => `${f}: ${before[f] ?? ''} → ${row[f] ?? ''}`).join(', '), user: U(req) });
  if (changed.includes('impact_days')) recalcPermit(before.permit_id, U(req), '보완 일정 영향 변경');
  res.json(get('SELECT * FROM permit_supplement WHERE id = ?', before.id));
}));

r.delete('/projects/:pid/supplements/:id', ah((req, res) => {
  assertProject(req.user, req.params.pid, true);
  const s = get('SELECT s.* FROM permit_supplement s JOIN project_permit p ON p.id = s.permit_id WHERE s.id = ? AND p.project_id = ?', req.params.id, req.params.pid);
  if (!s) throw new HttpError(404, '없음');
  run('UPDATE permit_supplement SET deleted = 1 WHERE id = ?', s.id);
  logHistory({ projectId: req.params.pid, entity: 'PERMIT', entityId: s.permit_id, action: 'SUPPLEMENT_DELETE', note: s.content, user: U(req) });
  recalcPermit(s.permit_id, U(req), '보완요청 삭제');
  res.json({ ok: true });
}));

/* ------------------------------ 허가증 / 검사증명서 ------------------------------ */
r.get('/projects/:pid/certificates', ah((req, res) => {
  assertProject(req.user, req.params.pid);
  res.json(all(`SELECT c.*, p.permit_uid, p.name permit_name, p.status permit_status, p.actual_approval FROM permit_certificate c JOIN project_permit p ON p.id = c.permit_id WHERE p.project_id = ? AND c.deleted = 0 ORDER BY p.permit_uid, c.issue_date`, req.params.pid)
    .map((c) => ({ ...c, links: linksFor('CERTIFICATE', c.id) })));
}));

r.post('/projects/:pid/permits/:id/certificates', ah((req, res) => {
  assertProject(req.user, req.params.pid, true);
  const p = permitOf(req.params.pid, req.params.id);
  const row = pickFields(CERT_FIELDS, req.body, { partial: false });
  const { sql, values } = insertSql('permit_certificate', { ...row, permit_id: p.id, inspection_id: req.body.inspection_id || null, created_at: now(), updated_at: now(), updated_by: U(req) });
  const id = Number(run(sql, ...values).lastInsertRowid);
  logHistory({ projectId: req.params.pid, entity: 'PERMIT', entityId: p.id, action: 'CERTIFICATE', note: `${row.cert_type} ${row.cert_no || ''} 등록`, user: U(req) });
  res.json(get('SELECT * FROM permit_certificate WHERE id = ?', id));
}));

r.put('/projects/:pid/certificates/:id', ah((req, res) => {
  assertProject(req.user, req.params.pid, true);
  const before = get('SELECT c.* FROM permit_certificate c JOIN project_permit p ON p.id = c.permit_id WHERE c.id = ? AND p.project_id = ?', req.params.id, req.params.pid);
  if (!before) throw new HttpError(404, '없음');
  const row = pickFields(CERT_FIELDS, req.body);
  row.updated_at = now(); row.updated_by = U(req);
  const { sql, values } = updateSql('permit_certificate', row);
  run(sql, ...values, before.id);
  logChanges({ projectId: req.params.pid, entity: 'CERTIFICATE', entityId: before.id, before, after: row, user: U(req) });
  res.json(get('SELECT * FROM permit_certificate WHERE id = ?', before.id));
}));

r.delete('/projects/:pid/certificates/:id', ah((req, res) => {
  assertProject(req.user, req.params.pid, true);
  const c = get('SELECT c.* FROM permit_certificate c JOIN project_permit p ON p.id = c.permit_id WHERE c.id = ? AND p.project_id = ?', req.params.id, req.params.pid);
  if (!c) throw new HttpError(404, '없음');
  run('UPDATE permit_certificate SET deleted = 1 WHERE id = ?', c.id);
  logHistory({ projectId: req.params.pid, entity: 'PERMIT', entityId: c.permit_id, action: 'CERTIFICATE_DELETE', note: `${c.cert_type} ${c.cert_no || ''}`, user: U(req) });
  res.json({ ok: true });
}));

/* ------------------------------ 일정 / 대시보드 / 미완료 ------------------------------ */
r.get('/projects/:pid/exe/schedule', ah((req, res) => {
  assertProject(req.user, req.params.pid);
  const proj = project(req.params.pid);
  let permits = all('SELECT * FROM project_permit WHERE project_id = ? AND archived = 0 ORDER BY permit_uid', req.params.pid).map((p) => enrichPermit(p, proj));
  let insps = all('SELECT i.*, p.permit_uid FROM project_inspection i LEFT JOIN project_permit p ON p.id = i.permit_id WHERE i.project_id = ? AND i.deleted = 0 AND i.status <> \'해당 없음\' AND (p.id IS NULL OR p.archived = 0)', req.params.pid);
  if (req.query.wp_id) {
    const wid = Number(req.query.wp_id);
    permits = permits.filter((p) => p.wps.some((w) => w.id === wid));
    const ids = new Set(permits.map((p) => p.id));
    insps = insps.filter((i) => ids.has(i.permit_id));
  }
  res.json({ project: proj, permits, inspections: insps, wps: all('SELECT * FROM work_package WHERE project_id = ? AND deleted = 0 ORDER BY wp_code', req.params.pid) });
}));

r.get('/projects/:pid/exe/constraints', ah((req, res) => {
  assertProject(req.user, req.params.pid);
  res.json(analyzeConstraints(req.params.pid));
}));

/** 일정 재조정안: 인허가 법정기한 준수 불가 + 선후행 충돌 */
export function proposalsData(pid) {
  const out = [];
  for (const p of all('SELECT * FROM project_permit WHERE project_id = ? AND archived = 0 AND adjust_status IS NOT NULL', pid)) {
    for (const x of jparse(p.adjust_proposal, [])) out.push({ source: '법정기한', status: p.adjust_status, permit_id: p.id, permit_uid: p.permit_uid, permit_name: p.name, ...x });
  }
  for (const c of analyzeConstraints(pid).filter((x) => x.type === 'SEQUENCE' && x.status === 'CONFLICT')) {
    for (const x of c.proposals || []) out.push({ source: c.relation === 'LEGAL' ? '선후행(법적)' : '선후행(내부)', status: c.adjust || '선후행 충돌', permit_id: x.permit_id || c.permit_id, pred: c.pred, succ: c.succ, desc: c.desc, ...x });
  }
  return out;
}

r.get('/projects/:pid/exe/proposals', ah((req, res) => {
  assertProject(req.user, req.params.pid);
  res.json(proposalsData(req.params.pid));
}));

r.get('/projects/:pid/exe/schedule-changes', ah((req, res) => {
  assertProject(req.user, req.params.pid);
  res.json(all(`SELECT sc.*, pp.permit_uid, pp.name permit_name, pp.actual_submit, pp.actual_approval, pp.status permit_status, i.insp_uid, i.name insp_name
    FROM schedule_change sc LEFT JOIN project_permit pp ON pp.id = sc.permit_id LEFT JOIN project_inspection i ON i.id = sc.inspection_id
    WHERE sc.project_id = ? AND sc.acknowledged = 0 ORDER BY sc.id DESC LIMIT 300`, req.params.pid));
}));

r.post('/projects/:pid/exe/schedule-changes/ack', ah((req, res) => {
  assertProject(req.user, req.params.pid, true);
  run('UPDATE schedule_change SET acknowledged = 1 WHERE project_id = ?', req.params.pid);
  res.json({ ok: true });
}));

export function dashboardData(pid) {
  const proj = project(pid);
  const permits = all('SELECT * FROM project_permit WHERE project_id = ? AND archived = 0', pid);
  const target = permits.filter((p) => !NON_TARGET.includes(p.applicability));
  const flags = target.map((p) => deadlineFlag(p, proj)).filter(Boolean);
  const insps = all('SELECT * FROM project_inspection i WHERE project_id = ? AND deleted = 0 AND status <> \'해당 없음\' AND (permit_id IS NULL OR permit_id IN (SELECT id FROM project_permit WHERE archived = 0))', pid);
  const constraints = analyzeConstraints(pid);
  const st = (list) => target.filter((p) => list.includes(p.status)).length;
  return {
    total: target.length,
    undecided: target.filter((p) => UNDECIDED.includes(p.applicability)).length,
    unconfirmed: target.filter((p) => !p.confirmed_by).length,
    not_started: st(['미검토', '대상 여부 검토 중', '사전협의 중', '미착수']),
    preparing: st(['서류 준비 중', '내부 검토 중']),
    submitted: st(['제출 완료', '기관 심사 중', '보완서 제출 완료']),
    approved: target.filter((p) => p.actual_approval || PERMIT_DONE_STATUS.includes(p.status) || ['검사 대기', '검사 진행 중', '검사 부적합', '재검사'].includes(p.status)).length,
    supplement: st(['보완 요청', '보완 중']),
    imminent: flags.filter((f) => f.flag === '기한 임박').length,
    overdue: flags.filter((f) => f.flag === '기한 초과').length,
    insp_waiting: insps.filter((i) => !['완료'].includes(i.status)).length,
    insp_done: insps.filter((i) => i.status === '완료').length,
    restrictions: constraints.filter((c) => (c.type === 'RESTRICTION' || c.type === 'HOLD' || c.restriction) && c.status !== 'OK').length,
    conflicts: constraints.filter((c) => c.status === 'CONFLICT').length,
    needs_review: permits.filter((p) => p.needs_review).length,
    schedule_unavailable: target.filter((p) => p.schedule_status === '산정 불가').length,
    test_data: permits.filter((p) => p.data_class === 'TEST' || p.data_class === 'MIXED').length,
    unverified_results: permits.filter((p) => p.data_class === 'UNVERIFIED').length,
    unverified_master: unverifiedCounts(),
    allow_unverified: !!proj.allow_unverified,
    adjust_needed: target.filter((p) => p.adjust_status && p.adjust_status !== '내부 일정 재조정 필요').length,
    start_adjust: target.filter((p) => p.adjust_status === '착공일 조정 필요').length + constraints.filter((c) => c.adjust === '착공일 조정 필요' && c.type === 'SEQUENCE').length,
    design_changes: get(`SELECT COUNT(*) n FROM design_exe_mapping WHERE project_id = ? AND sync_status <> 'SYNCED'`, pid).n,
    by_status: Object.entries(target.reduce((a, p) => ({ ...a, [p.status]: (a[p.status] || 0) + 1 }), {})),
    by_applicability: Object.entries(permits.reduce((a, p) => ({ ...a, [p.applicability]: (a[p.applicability] || 0) + 1 }), {})),
    last_run: get('SELECT * FROM determination_run WHERE project_id = ? ORDER BY id DESC LIMIT 1', pid),
  };
}

r.get('/projects/:pid/exe/dashboard', ah((req, res) => {
  assertProject(req.user, req.params.pid);
  checkDesignChanges(req.params.pid);
  res.json(dashboardData(req.params.pid));
}));

export function outstandingData(pid) {
  const proj = project(pid);
  const out = [];
  const permits = all('SELECT * FROM project_permit WHERE project_id = ? AND archived = 0', pid).filter((p) => !NON_TARGET.includes(p.applicability));
  for (const p of permits) {
    const f = deadlineFlag(p, proj);
    if (f) out.push({ type: '기한', severity: f.flag === '기한 초과' ? 'danger' : 'warn', permit_id: p.id, permit_uid: p.permit_uid, item: p.name, detail: `${f.what || '법정 제출기한'} ${f.flag} (${f.days}일)`, due: p.legal_deadline || p.approval_required_date, owner: p.owner });
    if (UNDECIDED.includes(p.applicability)) out.push({ type: '판정 미확정', severity: 'warn', permit_id: p.id, permit_uid: p.permit_uid, item: p.name, detail: p.applicability, owner: p.owner });
    if (p.adjust_status) out.push({ type: '일정 재조정', severity: p.adjust_status === '내부 일정 재조정 필요' ? 'warn' : 'danger', permit_id: p.id, permit_uid: p.permit_uid, item: p.name, detail: `${p.adjust_status}: ${jparse(p.adjust_proposal, []).map((x) => x.reason).join(' / ')}`, owner: p.owner });
    if (p.needs_review) out.push({ type: '재검토 필요', severity: 'warn', permit_id: p.id, permit_uid: p.permit_uid, item: p.name, detail: p.review_reason, owner: p.owner });
    if (p.schedule_status === '산정 불가') out.push({ type: '일정 산정 불가', severity: 'info', permit_id: p.id, permit_uid: p.permit_uid, item: p.name, detail: jparse(p.schedule_trace, []).filter((t) => t.startsWith('⚠') || t.startsWith('✕')).join(' / '), owner: p.owner });
    if (!PERMIT_DONE_STATUS.includes(p.status) && !p.actual_approval) out.push({ type: '미완료 인허가', severity: 'info', permit_id: p.id, permit_uid: p.permit_uid, item: p.name, detail: p.status, due: p.internal_target_submit, owner: p.owner });
  }
  for (const d of all(`SELECT d.*, p.permit_uid, p.id pid2, p.name permit_name FROM permit_doc_item d JOIN project_permit p ON p.id = d.permit_id WHERE p.project_id = ? AND p.archived = 0 AND d.deleted = 0`, pid)) {
    const applicable = d.status !== '해당 없음' && (d.requirement === '필수' || (d.requirement === '조건부' && d.condition_result !== 'FALSE'));
    if (applicable && !DOC_READY_STATUS.includes(d.status)) out.push({ type: '미준비 서류', severity: d.target_date && d.target_date < new Date().toISOString().slice(0, 10) ? 'danger' : 'info', permit_id: d.pid2, permit_uid: d.permit_uid, item: `${d.doc_uid} ${d.name}`, detail: d.status, due: d.target_date, owner: d.owner });
    if (d.needs_review) out.push({ type: '서류 재검토', severity: 'warn', permit_id: d.pid2, permit_uid: d.permit_uid, item: `${d.doc_uid} ${d.name}`, detail: d.review_reason, owner: d.owner });
  }
  for (const s of all(`SELECT s.*, p.permit_uid, p.id pid2 FROM permit_supplement s JOIN project_permit p ON p.id = s.permit_id WHERE p.project_id = ? AND s.deleted = 0 AND s.status <> '완료'`, pid)) {
    out.push({ type: '보완요청', severity: s.due_date && s.due_date < new Date().toISOString().slice(0, 10) ? 'danger' : 'warn', permit_id: s.pid2, permit_uid: s.permit_uid, item: s.content, detail: s.status, due: s.due_date, owner: s.owner });
  }
  for (const i of all(`SELECT i.*, p.permit_uid FROM project_inspection i LEFT JOIN project_permit p ON p.id = i.permit_id WHERE i.project_id = ? AND i.deleted = 0 AND i.status NOT IN ('완료', '해당 없음') AND (p.id IS NULL OR p.archived = 0)`, pid)) {
    out.push({ type: '미완료 검사', severity: i.result === '부적합' ? 'danger' : 'info', permit_id: i.permit_id, permit_uid: i.permit_uid, item: `${i.insp_uid} ${i.name}`, detail: `${i.status}${i.hold_point ? ' · Hold Point' : ''}${i.schedule_status === '산정 불가' ? ' · 일정 산정 불가' : ''}`, due: i.planned_date, owner: i.owner });
  }
  for (const c of analyzeConstraints(pid).filter((x) => x.status === 'CONFLICT')) {
    out.push({ type: '선후행 충돌', severity: 'danger', permit_id: c.permit_id, item: `${c.pred} → ${c.succ}`, detail: `${c.desc}${c.delay_days ? ` (${c.delay_days}일 지연)` : ''}`, due: c.succ_date });
  }
  return out;
}

r.get('/projects/:pid/exe/outstanding', ah((req, res) => {
  assertProject(req.user, req.params.pid);
  res.json(outstandingData(req.params.pid));
}));

void PERMIT_SUBMITTED_STATUS;
export default r;
