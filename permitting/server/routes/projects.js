import { Router } from 'express';
import { all, get, run, now, tx, nextCode } from '../db.js';
import { assertProject, visibleProjectIds, isAdmin, HttpError, PROJECT_ROLES } from '../auth.js';
import { PROJECT_FIELDS, PROJECT_SETTING_FIELDS, FLUID_FIELDS, ASSET_FIELDS } from '../../shared/projectSchema.js';
import { PERMIT_DONE_STATUS } from '../../shared/schema.js';
import { pickFields, insertSql, updateSql, ah, pickExt } from '../util.js';
import { variableDefs } from '../master.js';
import { parseExt } from '../engine.js';
import { logHistory, logChanges } from '../history.js';
import { checkDesignChanges, deriveDesignRequirements } from '../engine.js';

const r = Router();

/** 설정 항목은 비워도 기본값 유지 (NOT NULL) */
function cleanSettings(row) {
  for (const f of PROJECT_SETTING_FIELDS) {
    if (f.name in row && row[f.name] == null) {
      if (f.name === 'law_basis_date') continue;
      if (f.name === 'use_test_data' || f.name === 'allow_unverified') row[f.name] = 0; else delete row[f.name];
    }
  }
  return row;
}

function projectStats(pid) {
  const eng = get(`SELECT COUNT(*) n FROM p_asset WHERE project_id = ? AND module = 'ENG' AND deleted = 0`, pid).n;
  const req = get(`SELECT COUNT(*) n, SUM(CASE WHEN result <> '적용' THEN 1 ELSE 0 END) open FROM eng_requirement WHERE project_id = ?`, pid);
  const permits = all('SELECT status, applicability FROM project_permit WHERE project_id = ? AND archived = 0', pid)
    .filter((p) => !['적용 비대상', '적용 제외', '면제'].includes(p.applicability));
  const done = permits.filter((p) => PERMIT_DONE_STATUS.includes(p.status)).length;
  return {
    eng_assets: eng, eng_requirements: req.n || 0, eng_open: req.open || 0,
    permits: permits.length, permits_done: done, permit_pct: permits.length ? Math.round((done / permits.length) * 100) : 0,
    wps: get('SELECT COUNT(*) n FROM work_package WHERE project_id = ? AND deleted = 0', pid).n,
  };
}

r.get('/projects', ah((req, res) => {
  const ids = visibleProjectIds(req.user);
  let rows = all('SELECT * FROM projects ORDER BY updated_at DESC');
  if (ids) rows = rows.filter((p) => ids.includes(p.id));
  res.json(rows.map((p) => ({ ...p, stats: projectStats(p.id) })));
}));

r.post('/projects', ah((req, res) => {
  if (req.user.role === 'VIEWER') throw new HttpError(403, '조회 권한 사용자는 프로젝트를 등록할 수 없습니다.');
  const row = cleanSettings(pickFields([...PROJECT_FIELDS, ...PROJECT_SETTING_FIELDS], req.body, { partial: false }));
  if ('ext' in req.body) row.ext = pickExt(variableDefs(), ['PROJECT'], req.body.ext);
  const id = tx(() => {
    const year = new Date().getFullYear();
    const pid = nextCode('GLOBAL', `PJ-${year}`, 4);
    const { sql, values } = insertSql('projects', { ...row, id: pid, created_at: now(), updated_at: now(), created_by: req.user.username });
    run(sql, ...values);
    run('INSERT INTO project_members(project_id, user_id, role) VALUES(?,?,?)', pid, req.user.id, 'OWNER');
    logHistory({ projectId: pid, entity: 'PROJECT', entityId: pid, action: 'CREATE', user: req.user.display_name });
    return pid;
  });
  res.json(get('SELECT * FROM projects WHERE id = ?', id));
}));

r.get('/projects/:pid', ah((req, res) => {
  const role = assertProject(req.user, req.params.pid);
  const p = get('SELECT * FROM projects WHERE id = ?', req.params.pid);
  res.json({ ...p, ext: parseExt(p.ext), my_role: role, stats: projectStats(p.id) });
}));

r.put('/projects/:pid', ah((req, res) => {
  const role = assertProject(req.user, req.params.pid, true);
  const settings = PROJECT_SETTING_FIELDS.some((f) => f.name in req.body);
  if (settings && role !== 'OWNER') throw new HttpError(403, '프로젝트 설정은 프로젝트 OWNER만 변경할 수 있습니다.');
  const before = get('SELECT * FROM projects WHERE id = ?', req.params.pid);
  const row = cleanSettings(pickFields([...PROJECT_FIELDS, ...PROJECT_SETTING_FIELDS], req.body));
  if ('ext' in req.body) row.ext = pickExt(variableDefs(), ['PROJECT'], req.body.ext);
  if (!Object.keys(row).length) return res.json(before);
  row.updated_at = now();
  const { sql, values } = updateSql('projects', row);
  run(sql, ...values, req.params.pid);
  logChanges({ projectId: req.params.pid, entity: 'PROJECT', entityId: req.params.pid, before, after: row, user: req.user.display_name });
  res.json(get('SELECT * FROM projects WHERE id = ?', req.params.pid));
}));

r.post('/projects/:pid/archive', ah((req, res) => {
  const role = assertProject(req.user, req.params.pid, true);
  if (role !== 'OWNER') throw new HttpError(403, 'OWNER만 보관할 수 있습니다.');
  const v = req.body.archived ? 1 : 0;
  run('UPDATE projects SET archived = ?, updated_at = ? WHERE id = ?', v, now(), req.params.pid);
  logHistory({ projectId: req.params.pid, entity: 'PROJECT', entityId: req.params.pid, action: v ? 'ARCHIVE' : 'UNARCHIVE', user: req.user.display_name });
  res.json({ ok: true });
}));

r.get('/projects/:pid/members', ah((req, res) => {
  assertProject(req.user, req.params.pid);
  res.json(all(`SELECT m.user_id, m.role, u.username, u.display_name, u.dept, u.role user_role FROM project_members m JOIN users u ON u.id = m.user_id WHERE m.project_id = ? ORDER BY u.display_name`, req.params.pid));
}));

r.put('/projects/:pid/members', ah((req, res) => {
  const role = assertProject(req.user, req.params.pid, true);
  if (role !== 'OWNER') throw new HttpError(403, '사용자 권한은 OWNER만 변경할 수 있습니다.');
  const list = req.body.members || [];
  if (!list.some((m) => m.role === 'OWNER') && !isAdmin(req.user)) throw new HttpError(400, 'OWNER가 최소 1명 필요합니다.');
  tx(() => {
    run('DELETE FROM project_members WHERE project_id = ?', req.params.pid);
    for (const m of list) {
      if (!PROJECT_ROLES.includes(m.role)) throw new HttpError(400, `잘못된 권한: ${m.role}`);
      run('INSERT INTO project_members(project_id, user_id, role) VALUES(?,?,?)', req.params.pid, m.user_id, m.role);
    }
    logHistory({ projectId: req.params.pid, entity: 'PROJECT', entityId: req.params.pid, action: 'MEMBERS', note: JSON.stringify(list), user: req.user.display_name });
  });
  res.json({ ok: true });
}));

r.get('/projects/:pid/history', ah((req, res) => {
  assertProject(req.user, req.params.pid);
  const { entity, entity_id: eid } = req.query;
  let sql = 'SELECT * FROM history WHERE project_id = ?'; const p = [req.params.pid];
  if (entity) { sql += ' AND entity = ?'; p.push(entity); }
  if (eid) { sql += ' AND entity_id = ?'; p.push(String(eid)); }
  res.json(all(`${sql} ORDER BY id DESC LIMIT 500`, ...p));
}));

/* ------------------------- 유체 / 설비 / 배관 ------------------------- */
/** 혼합 성분 입력 검증 */
function cleanComponents(list) {
  if (!Array.isArray(list)) throw new HttpError(400, 'components 형식 오류');
  const out = [];
  list.forEach((c, i) => {
    if (!c || (!c.component_code && !c.component_name)) return;
    const num = (v, label) => {
      if (v === '' || v == null) return null;
      const n = Number(v);
      if (!Number.isFinite(n) || n < 0 || n > 100) throw new HttpError(400, `성분 ${i + 1}: ${label}는 0~100 숫자`);
      return n;
    };
    out.push({ component_code: c.component_code || null, component_name: c.component_name || null, wt_pct: num(c.wt_pct, 'wt%'), vol_pct: num(c.vol_pct, 'vol%'), sort_order: i + 1 });
  });
  const wt = out.reduce((a, c) => a + (c.wt_pct || 0), 0);
  if (wt > 100.5) throw new HttpError(400, `성분 wt% 합계가 100을 초과합니다 (${wt})`);
  return out;
}
function saveComponents(fluidId, comps) {
  run('DELETE FROM p_fluid_component WHERE fluid_id = ?', fluidId);
  for (const c of comps) run('INSERT INTO p_fluid_component(fluid_id, component_code, component_name, wt_pct, vol_pct, sort_order) VALUES(?,?,?,?,?,?)', fluidId, c.component_code, c.component_name, c.wt_pct, c.vol_pct, c.sort_order);
}
const MODULES = ['eng', 'exe'];
const modKey = (m) => { if (!MODULES.includes(m)) throw new HttpError(404, 'module'); return m.toUpperCase(); };

function afterDataChange(pid, module, assetIds, user) {
  if (module === 'ENG') checkDesignChanges(pid);
  else {
    for (const aid of assetIds) {
      for (const p of all('SELECT permit_id FROM permit_asset WHERE asset_id = ?', aid)) {
        run(`UPDATE project_permit SET needs_review = 1, review_reason = '실행 데이터(설비/유체) 변경 — 재판정 권장' WHERE id = ?`, p.permit_id);
      }
    }
  }
  void user;
}

r.get('/projects/:pid/:module/fluids', ah((req, res) => {
  assertProject(req.user, req.params.pid);
  const m = modKey(req.params.module);
  res.json(all(`SELECT f.*, (SELECT COUNT(*) FROM p_asset a WHERE a.fluid_id = f.id AND a.deleted = 0) asset_count,
    (SELECT sync_status FROM design_exe_mapping d WHERE d.entity = 'FLUID' AND d.exe_id = f.id) sync_status
    FROM p_fluid f WHERE project_id = ? AND module = ? AND deleted = 0 ORDER BY fluid_uid`, req.params.pid, m)
    .map((f) => ({ ...f, ext: parseExt(f.ext), components: all('SELECT * FROM p_fluid_component WHERE fluid_id = ? ORDER BY sort_order, id', f.id) })));
}));

r.post('/projects/:pid/:module/fluids', ah((req, res) => {
  assertProject(req.user, req.params.pid, true);
  const m = modKey(req.params.module);
  const body = { ...req.body };
  if (!body.fluid_uid) body.fluid_uid = nextCode(`${req.params.pid}:${m}`, 'F', 3);
  const row = pickFields(FLUID_FIELDS, body, { partial: false });
  if ('ext' in body) row.ext = pickExt(variableDefs(), ['FLUID'], body.ext);
  const comps = 'components' in body ? cleanComponents(body.components) : null;
  if (get('SELECT 1 FROM p_fluid WHERE project_id = ? AND module = ? AND fluid_uid = ? AND deleted = 0', req.params.pid, m, row.fluid_uid)) throw new HttpError(400, `Fluid ID 중복: ${row.fluid_uid}`);
  const { sql, values } = insertSql('p_fluid', { ...row, project_id: req.params.pid, module: m, created_at: now(), updated_at: now(), updated_by: req.user.display_name });
  const id = Number(run(sql, ...values).lastInsertRowid);
  if (comps) saveComponents(id, comps);
  logHistory({ projectId: req.params.pid, entity: 'FLUID', entityId: id, action: 'CREATE', note: `${m} ${row.fluid_uid}`, user: req.user.display_name });
  afterDataChange(req.params.pid, m, [], req.user.display_name);
  res.json(get('SELECT * FROM p_fluid WHERE id = ?', id));
}));

r.put('/projects/:pid/:module/fluids/:id', ah((req, res) => {
  assertProject(req.user, req.params.pid, true);
  const m = modKey(req.params.module);
  const before = get('SELECT * FROM p_fluid WHERE id = ? AND project_id = ? AND module = ?', req.params.id, req.params.pid, m);
  if (!before) throw new HttpError(404, '유체 없음');
  const row = pickFields(FLUID_FIELDS, req.body);
  if ('ext' in req.body) row.ext = pickExt(variableDefs(), ['FLUID'], req.body.ext);
  const comps = 'components' in req.body ? cleanComponents(req.body.components) : null;
  row.updated_at = now(); row.updated_by = req.user.display_name;
  const { sql, values } = updateSql('p_fluid', row);
  run(sql, ...values, before.id);
  logChanges({ projectId: req.params.pid, entity: 'FLUID', entityId: before.id, before, after: row, user: req.user.display_name });
  if (comps) {
    const old = all('SELECT component_code, component_name, wt_pct, vol_pct FROM p_fluid_component WHERE fluid_id = ? ORDER BY sort_order, id', before.id);
    if (JSON.stringify(old) !== JSON.stringify(comps.map(({ component_code: a, component_name: b, wt_pct: c, vol_pct: d }) => ({ component_code: a, component_name: b, wt_pct: c, vol_pct: d })))) {
      saveComponents(before.id, comps);
      logHistory({ projectId: req.params.pid, entity: 'FLUID', entityId: before.id, action: 'UPDATE', field: 'components', before: JSON.stringify(old), after: JSON.stringify(comps), user: req.user.display_name });
    }
  }
  afterDataChange(req.params.pid, m, all('SELECT id FROM p_asset WHERE fluid_id = ?', before.id).map((x) => x.id), req.user.display_name);
  res.json(get('SELECT * FROM p_fluid WHERE id = ?', before.id));
}));

r.delete('/projects/:pid/:module/fluids/:id', ah((req, res) => {
  assertProject(req.user, req.params.pid, true);
  const m = modKey(req.params.module);
  const n = get('SELECT COUNT(*) n FROM p_asset WHERE fluid_id = ? AND deleted = 0', req.params.id).n;
  if (n) throw new HttpError(400, `이 유체를 사용하는 설비/배관 ${n}건이 있어 삭제할 수 없습니다.`);
  run('UPDATE p_fluid SET deleted = 1, updated_at = ? WHERE id = ? AND project_id = ?', now(), req.params.id, req.params.pid);
  logHistory({ projectId: req.params.pid, entity: 'FLUID', entityId: req.params.id, action: 'DELETE', user: req.user.display_name });
  afterDataChange(req.params.pid, m, [], req.user.display_name);
  res.json({ ok: true });
}));

r.get('/projects/:pid/:module/assets', ah((req, res) => {
  assertProject(req.user, req.params.pid);
  const m = modKey(req.params.module);
  let sql = `SELECT a.*, f.fluid_uid, f.fluid_code, f.name fluid_name,
    (SELECT sync_status FROM design_exe_mapping d WHERE d.entity = 'ASSET' AND d.exe_id = a.id) sync_status,
    (SELECT group_concat(w.wp_code, ', ') FROM wp_asset wa JOIN work_package w ON w.id = wa.wp_id AND w.deleted = 0 WHERE wa.asset_id = a.id) wp_codes,
    (SELECT COUNT(*) FROM permit_asset pa JOIN project_permit pp ON pp.id = pa.permit_id AND pp.archived = 0 WHERE pa.asset_id = a.id) permit_count
    FROM p_asset a LEFT JOIN p_fluid f ON f.id = a.fluid_id WHERE a.project_id = ? AND a.module = ? AND a.deleted = 0`;
  const p = [req.params.pid, m];
  if (req.query.kind) { sql += ' AND a.asset_kind = ?'; p.push(req.query.kind); }
  res.json(all(`${sql} ORDER BY a.asset_kind, a.tag_no`, ...p).map((a) => ({ ...a, ext: parseExt(a.ext) })));
}));

function validateAssetFluid(pid, m, fluidId) {
  if (fluidId == null) return;
  if (!get('SELECT 1 FROM p_fluid WHERE id = ? AND project_id = ? AND module = ? AND deleted = 0', fluidId, pid, m)) throw new HttpError(400, '선택한 유체가 이 모듈에 없습니다.');
}

r.post('/projects/:pid/:module/assets', ah((req, res) => {
  assertProject(req.user, req.params.pid, true);
  const m = modKey(req.params.module);
  const kind = req.body.asset_kind;
  if (!['EQUIPMENT', 'LINE'].includes(kind)) throw new HttpError(400, 'asset_kind 필요');
  const row = pickFields(ASSET_FIELDS, req.body, { partial: false });
  if ('ext' in req.body) row.ext = pickExt(variableDefs(), ['ASSET', kind], req.body.ext);
  validateAssetFluid(req.params.pid, m, row.fluid_id);
  if (get('SELECT 1 FROM p_asset WHERE project_id = ? AND module = ? AND tag_no = ? AND deleted = 0', req.params.pid, m, row.tag_no)) throw new HttpError(400, `Tag/Line No. 중복: ${row.tag_no}`);
  const { sql, values } = insertSql('p_asset', { ...row, asset_kind: kind, project_id: req.params.pid, module: m, created_at: now(), updated_at: now(), updated_by: req.user.display_name });
  const id = Number(run(sql, ...values).lastInsertRowid);
  logHistory({ projectId: req.params.pid, entity: 'ASSET', entityId: id, action: 'CREATE', note: `${m} ${row.tag_no}`, user: req.user.display_name });
  if (m === 'EXE' && Array.isArray(req.body.wp_ids)) for (const w of req.body.wp_ids) run('INSERT OR IGNORE INTO wp_asset(wp_id, asset_id) VALUES(?,?)', w, id);
  afterDataChange(req.params.pid, m, [], req.user.display_name);
  res.json(get('SELECT * FROM p_asset WHERE id = ?', id));
}));

r.put('/projects/:pid/:module/assets/:id', ah((req, res) => {
  assertProject(req.user, req.params.pid, true);
  const m = modKey(req.params.module);
  const before = get('SELECT * FROM p_asset WHERE id = ? AND project_id = ? AND module = ?', req.params.id, req.params.pid, m);
  if (!before) throw new HttpError(404, '설비/배관 없음');
  const row = pickFields(ASSET_FIELDS, req.body);
  if ('ext' in req.body) row.ext = pickExt(variableDefs(), ['ASSET', before.asset_kind], req.body.ext);
  if ('fluid_id' in row) validateAssetFluid(req.params.pid, m, row.fluid_id);
  if (row.tag_no && row.tag_no !== before.tag_no && get('SELECT 1 FROM p_asset WHERE project_id = ? AND module = ? AND tag_no = ? AND deleted = 0', req.params.pid, m, row.tag_no)) throw new HttpError(400, `Tag/Line No. 중복: ${row.tag_no}`);
  row.updated_at = now(); row.updated_by = req.user.display_name;
  const { sql, values } = updateSql('p_asset', row);
  run(sql, ...values, before.id);
  const changed = logChanges({ projectId: req.params.pid, entity: 'ASSET', entityId: before.id, before, after: row, user: req.user.display_name });
  if (changed.length) afterDataChange(req.params.pid, m, [before.id], req.user.display_name);
  res.json(get('SELECT * FROM p_asset WHERE id = ?', before.id));
}));

r.delete('/projects/:pid/:module/assets/:id', ah((req, res) => {
  assertProject(req.user, req.params.pid, true);
  const m = modKey(req.params.module);
  const a = get('SELECT * FROM p_asset WHERE id = ? AND project_id = ?', req.params.id, req.params.pid);
  if (!a) throw new HttpError(404, '없음');
  run('UPDATE p_asset SET deleted = 1, updated_at = ? WHERE id = ?', now(), a.id);
  logHistory({ projectId: req.params.pid, entity: 'ASSET', entityId: a.id, action: 'DELETE', note: a.tag_no, user: req.user.display_name });
  if (m === 'EXE') {
    for (const p of all('SELECT permit_id FROM permit_asset WHERE asset_id = ?', a.id)) run(`UPDATE project_permit SET needs_review = 1, review_reason = ? WHERE id = ?`, `연결 설비 ${a.tag_no} 삭제됨 — 확인 필요 (연결 이력 유지)`, p.permit_id);
  }
  afterDataChange(req.params.pid, m, [], req.user.display_name);
  res.json({ ok: true });
}));

/* ------------------------------ 설계 ------------------------------ */
r.post('/projects/:pid/eng/derive', ah((req, res) => {
  assertProject(req.user, req.params.pid, true);
  res.json(deriveDesignRequirements(req.params.pid, req.user.display_name));
}));

r.get('/projects/:pid/eng/requirements', ah((req, res) => {
  assertProject(req.user, req.params.pid);
  let sql = `SELECT r.*, a.tag_no, a.asset_kind, a.name asset_name FROM eng_requirement r JOIN p_asset a ON a.id = r.asset_id WHERE r.project_id = ?`;
  const p = [req.params.pid];
  if (req.query.categories) { const cats = String(req.query.categories).split(','); sql += ` AND r.category IN (${cats.map(() => '?').join(',')})`; p.push(...cats); }
  if (req.query.asset_id) { sql += ' AND r.asset_id = ?'; p.push(req.query.asset_id); }
  res.json(all(`${sql} ORDER BY a.tag_no, r.category, r.req_id`, ...p));
}));

r.put('/projects/:pid/eng/requirements/:id', ah((req, res) => {
  assertProject(req.user, req.params.pid, true);
  const { user_note: note, confirmed } = req.body;
  run('UPDATE eng_requirement SET user_note = ?, confirmed = ? WHERE id = ? AND project_id = ?', note ?? null, confirmed ? 1 : 0, req.params.id, req.params.pid);
  logHistory({ projectId: req.params.pid, entity: 'ENG_REQ', entityId: req.params.id, action: 'UPDATE', note: `확인=${confirmed ? 'Y' : 'N'} ${note || ''}`, user: req.user.display_name });
  res.json({ ok: true });
}));

r.get('/projects/:pid/eng/dashboard', ah((req, res) => {
  assertProject(req.user, req.params.pid);
  const pid = req.params.pid;
  res.json({
    fluids: get(`SELECT COUNT(*) n FROM p_fluid WHERE project_id = ? AND module = 'ENG' AND deleted = 0`, pid).n,
    equipment: get(`SELECT COUNT(*) n FROM p_asset WHERE project_id = ? AND module = 'ENG' AND asset_kind = 'EQUIPMENT' AND deleted = 0`, pid).n,
    lines: get(`SELECT COUNT(*) n FROM p_asset WHERE project_id = ? AND module = 'ENG' AND asset_kind = 'LINE' AND deleted = 0`, pid).n,
    by_category: all('SELECT category, result, COUNT(*) n FROM eng_requirement WHERE project_id = ? GROUP BY category, result', pid),
    test_rows: get(`SELECT COUNT(*) n FROM eng_requirement WHERE project_id = ? AND data_class = 'TEST'`, pid).n,
    last_derived: get('SELECT MAX(derived_at) d FROM eng_requirement WHERE project_id = ?', pid).d,
    unassigned_fluid: get(`SELECT COUNT(*) n FROM p_asset WHERE project_id = ? AND module = 'ENG' AND deleted = 0 AND fluid_id IS NULL`, pid).n,
  });
}));

export default r;
