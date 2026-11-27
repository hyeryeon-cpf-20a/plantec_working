// 판정 엔진 / 일정 산정 엔진
// 원칙 (요구사항 20):
//  - 입력값 부족 → UNKNOWN → "추가 정보 필요" (비대상으로 처리하지 않음)
//  - 법령 DB 미구축 → "법령 DB 미구축" (대상 없음으로 처리하지 않음)
//  - 법정 기한 DB 없음 → "일정 산정 불가" (임의 날짜 생성하지 않음)
//  - 실제 제출/승인/검사일은 자동 변경하지 않음
import { MASTER_TABLES, MILESTONE_BY_KEY, MILESTONES, PERMIT_CATEGORIES, COVERAGE_DONE, EVAL_SCOPE_LABEL, PERMIT_SUBMITTED_STATUS, PERMIT_DONE_STATUS, DOC_SUBMITTED_STATUS } from '../shared/schema.js';
import { test as testExpr, evaluate as evalExpr, UNKNOWN, variablesOf } from '../shared/expr.js';
import { addDays, addCalendarDays, minDate, today, diffDays } from '../shared/dates.js';
import { all, get, run, now, tx, nextCode } from './db.js';
import { activeRows, lawRef } from './master.js';
import { logHistory } from './history.js';

/* ------------------------------------------------------------------ */
/* 단위 환산                                                             */
/* ------------------------------------------------------------------ */
const P_FACTOR = { MPa: 1, kPa: 0.001, bar: 0.1, 'kgf/cm2': 0.0980665 };
export function toMPa(v, unit) {
  if (v == null || v === '') return undefined;
  const f = P_FACTOR[unit || 'MPa'];
  return f == null ? undefined : Number(v) * f;
}
function massKg(v, unit) {
  if (v == null || v === '') return undefined;
  if (unit === 'kg') return Number(v);
  if (unit === 'ton') return Number(v) * 1000;
  return undefined;
}
function volM3(v, unit) {
  if (v == null || v === '') return undefined;
  if (unit === 'm3') return Number(v);
  if (unit === 'L') return Number(v) / 1000;
  return undefined;
}
const splitList = (s) => (s ? String(s).split(/[,;/]/).map((x) => x.trim()).filter(Boolean) : []);

function typedMaster(table, row) {
  if (!row) return undefined;
  const out = {};
  for (const f of MASTER_TABLES[table].fields) {
    const v = row[f.name];
    if (v === null || v === undefined || v === '') continue;
    out[f.name] = f.type === 'bool' ? Boolean(v) : v;
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* 컨텍스트                                                              */
/* ------------------------------------------------------------------ */
export function loadMasterCache(project) {
  const opts = { useTest: !!project.use_test_data, basisDate: project.law_basis_date || null };
  const byKey = (table) => Object.fromEntries(activeRows(table, opts).map((r) => [r[MASTER_TABLES[table].pk], r]));
  return {
    opts,
    fluids: byKey('FLUID_DB'),
    equips: byKey('EQUIPMENT_DB'),
    pipes: byKey('PIPING_DB'),
    permits: byKey('PERMIT_MASTER'),
    authorities: byKey('PERMIT_AUTHORITY'),
  };
}

export function projectCtx(project) {
  return {
    kind: project.project_kind || undefined,
    industrial_complex: project.industrial_complex == null ? undefined : !!project.industrial_complex,
    business_type: project.business_type || undefined,
    site_industry: project.site_industry || undefined,
    site_location: project.site_location || undefined,
    existing_permit_codes: splitList(project.existing_permit_codes),
  };
}

export function assetCtx(asset, pfluid, cache, project) {
  const fm = pfluid?.fluid_code ? cache.fluids[pfluid.fluid_code] : undefined;
  const fluid = fm ? { ...typedMaster('FLUID_DB', fm), code: fm.fluid_code } : undefined;
  const pf = pfluid ? {
    id: pfluid.fluid_uid,
    code: pfluid.fluid_code || undefined,
    state: pfluid.state || undefined,
    mixture: pfluid.mixture == null ? undefined : !!pfluid.mixture,
    composition: pfluid.composition || undefined,
    concentration: pfluid.concentration ?? undefined,
    op_pressure: toMPa(pfluid.op_pressure, pfluid.pressure_unit),
    design_pressure: toMPa(pfluid.design_pressure, pfluid.pressure_unit),
    op_temp: pfluid.op_temp ?? undefined,
    design_temp: pfluid.design_temp ?? undefined,
  } : undefined;
  const equip = asset.asset_kind === 'EQUIPMENT' && asset.type_code ? typedMaster('EQUIPMENT_DB', cache.equips[asset.type_code]) : undefined;
  const pipe = asset.asset_kind === 'LINE' && asset.type_code ? typedMaster('PIPING_DB', cache.pipes[asset.type_code]) : undefined;
  const a = {
    id: asset.id,
    tag: asset.tag_no,
    kind: asset.asset_kind,
    type: asset.type_code || undefined,
    equip, pipe,
    capacity: asset.capacity ?? undefined,
    capacity_unit: asset.capacity_unit || undefined,
    storage_kg: massKg(asset.storage_qty, asset.storage_unit),
    storage_m3: volM3(asset.storage_qty, asset.storage_unit),
    storage_nm3: asset.storage_unit === 'Nm3' ? asset.storage_qty : undefined,
    handling_kg: massKg(asset.handling_qty, asset.handling_unit),
    manufacture_kg: massKg(asset.manufacture_qty, asset.manufacture_unit),
    use_kg: massKg(asset.use_qty, asset.use_unit),
    op_pressure: toMPa(asset.op_pressure, asset.pressure_unit) ?? pf?.op_pressure,
    design_pressure: toMPa(asset.design_pressure, asset.pressure_unit) ?? pf?.design_pressure,
    op_temp: asset.op_temp ?? pf?.op_temp,
    design_temp: asset.design_temp ?? pf?.design_temp,
    nominal_size: asset.nominal_size ?? undefined,
    pipe_install: asset.pipe_install || undefined,
    length_m: asset.length_m ?? undefined,
    material: asset.material || undefined,
    roles: asset.roles ? splitList(asset.roles) : undefined,
    legal_facility: asset.legal_facility || undefined,
    process_unit: asset.process_unit || undefined,
    facility_group: asset.facility_group || undefined,
    inside_site: asset.inside_site == null ? undefined : !!asset.inside_site,
    install_env: asset.install_env || undefined,
    burial_depth_m: asset.burial_depth_m ?? undefined,
    near_building_m: asset.near_building_m ?? undefined,
    change_type: asset.change_type || undefined,
    existing_permit_codes: splitList(asset.existing_permit_codes),
  };
  for (const k of Object.keys(a)) if (a[k] === undefined) delete a[k];
  const agg = {
    storage_kg: a.storage_kg, storage_m3: a.storage_m3, handling_kg: a.handling_kg,
    manufacture_kg: a.manufacture_kg, use_kg: a.use_kg, max_design_pressure: a.design_pressure, count: 1,
    roles: a.roles, fluid_codes: fluid ? [fluid.code] : undefined, kinds: [a.kind],
    max_concentration: pf?.concentration, min_concentration: pf?.concentration,
  };
  for (const k of Object.keys(agg)) if (agg[k] === undefined) delete agg[k];
  return { fluid, pf, asset: a, agg, project: projectCtx(project) };
}

const AGG_QTY = ['storage_kg', 'storage_m3', 'handling_kg', 'manufacture_kg', 'use_kg'];

/** 그룹(공정/시설/WP/사업장) 합산 컨텍스트 */
function groupCtx(members, project, fluidMaster) {
  const agg = { count: members.length, _missing: {} };
  for (const q of AGG_QTY) {
    let sum = 0; let any = false; let miss = 0;
    for (const m of members) {
      const v = m.ctx.asset[q];
      if (v != null) { sum += v; any = true; } else if (m.asset.asset_kind === 'EQUIPMENT') miss++;
    }
    if (any) agg[q] = sum;
    agg._missing[q] = miss;
  }
  const pressures = members.map((m) => m.ctx.asset.design_pressure).filter((v) => v != null);
  if (pressures.length) agg.max_design_pressure = Math.max(...pressures);
  agg._missing.max_design_pressure = members.length - pressures.length;
  agg.roles = [...new Set(members.flatMap((m) => m.ctx.asset.roles || []))];
  agg.fluid_codes = [...new Set(members.map((m) => m.ctx.fluid?.code).filter(Boolean))];
  agg.kinds = [...new Set(members.map((m) => m.asset.asset_kind))];
  const ctx = { agg, project: projectCtx(project) };
  if (fluidMaster) ctx.fluid = fluidMaster;
  else if (agg.fluid_codes.length === 1 && members.every((m) => m.ctx.fluid)) ctx.fluid = members[0].ctx.fluid;
  const concs = members.map((m) => m.ctx.pf?.concentration).filter((v) => v != null);
  if (concs.length) { agg.max_concentration = Math.max(...concs); agg.min_concentration = Math.min(...concs); }
  agg._missing.max_concentration = members.length - concs.length;
  agg._missing.min_concentration = members.length - concs.length;
  if (members.length === 1) { ctx.asset = members[0].ctx.asset; ctx.pf = members[0].ctx.pf; }
  else if (members.every((m) => m.ctx.pf && m.ctx.pf.id === members[0].ctx.pf.id)) ctx.pf = members[0].ctx.pf; // 동일 프로젝트 유체
  return ctx;
}

function loadExeData(projectId) {
  const project = get('SELECT * FROM projects WHERE id = ?', projectId);
  const fluids = all('SELECT * FROM p_fluid WHERE project_id = ? AND module = ? AND deleted = 0', projectId, 'EXE');
  const assets = all('SELECT * FROM p_asset WHERE project_id = ? AND module = ? AND deleted = 0', projectId, 'EXE');
  const wps = all('SELECT * FROM work_package WHERE project_id = ? AND deleted = 0', projectId);
  const wpAssets = all('SELECT wa.* FROM wp_asset wa JOIN work_package w ON w.id = wa.wp_id WHERE w.project_id = ? AND w.deleted = 0', projectId);
  return { project, fluids, assets, wps, wpAssets };
}

/* ------------------------------------------------------------------ */
/* 인허가 판정                                                           */
/* ------------------------------------------------------------------ */
const STATUS_RANK = ['적용 대상', '관할기관 협의 필요', '전문 검토 필요', '의제처리 검토', '추가 정보 필요', '법령 DB 미구축', '적용 제외', '면제', '적용 비대상'];
const rank = (s) => { const i = STATUS_RANK.indexOf(s); return i < 0 ? 99 : i; };
export const POSITIVE_STATUSES = ['적용 대상', '관할기관 협의 필요', '전문 검토 필요', '의제처리 검토', '추가 정보 필요', '법령 DB 미구축'];

function unitKeysFor(unit, asset, wpOf) {
  switch (unit) {
    case 'ASSET': return [{ key: `A:${asset.id}`, label: asset.tag_no }];
    case 'PROCESS': return asset.process_unit ? [{ key: `P:${asset.process_unit}`, label: `공정 ${asset.process_unit}` }] : [{ key: `A:${asset.id}`, label: `${asset.tag_no} (공정 단위 미입력)`, missing: 'asset.process_unit' }];
    case 'FACILITY': return asset.facility_group ? [{ key: `F:${asset.facility_group}`, label: `시설 ${asset.facility_group}` }] : [{ key: `A:${asset.id}`, label: `${asset.tag_no} (법적 시설 단위 미입력)`, missing: 'asset.facility_group' }];
    case 'WORK_PACKAGE': {
      const wps = wpOf.get(asset.id) || [];
      return wps.length ? wps.map((w) => ({ key: `W:${w.id}`, label: `${w.wp_code} ${w.name}` })) : [{ key: `A:${asset.id}`, label: `${asset.tag_no} (Work Package 미연결)`, missing: 'work_package' }];
    }
    default: return [{ key: 'SITE', label: '사업장 전체' }];
  }
}

function lawLabel(r) { return lawRef(r.law_id, r.article); }

/**
 * 판정 실행 → determination_run + permit_candidate 저장
 */
export function runDetermination(projectId, userName) {
  const { project, fluids, assets, wps, wpAssets } = loadExeData(projectId);
  const cache = loadMasterCache(project);
  const fluidById = new Map(fluids.map((f) => [f.id, f]));
  const wpById = new Map(wps.map((w) => [w.id, w]));
  const wpOf = new Map();
  for (const wa of wpAssets) {
    if (!wpOf.has(wa.asset_id)) wpOf.set(wa.asset_id, []);
    if (wpById.get(wa.wp_id)) wpOf.get(wa.asset_id).push(wpById.get(wa.wp_id));
  }
  const members = assets.map((a) => ({ asset: a, ctx: assetCtx(a, fluidById.get(a.fluid_id), cache, project) }));
  const rules = activeRows('PERMIT_APPLICABILITY', cache.opts);
  const exemptions = activeRows('PERMIT_EXEMPTION', cache.opts);
  const changeRules = activeRows('PERMIT_CHANGE_RULE', cache.opts);
  const deemedRules = activeRows('PERMIT_DEEMED_APPROVAL', cache.opts);
  const coverage = activeRows('LAW_COVERAGE', cache.opts);
  const warnings = [];

  if (!assets.length) warnings.push('실행 모듈에 등록된 설비/배관이 없습니다. (설계 데이터 불러오기 또는 신규 등록)');
  for (const m of members) {
    const pf = fluidById.get(m.asset.fluid_id);
    if (!pf) warnings.push(`${m.asset.tag_no}: 유체 미지정 → 유체 조건 관련 판정은 "추가 정보 필요"`);
    else if (pf.fluid_code && !cache.fluids[pf.fluid_code]) warnings.push(`${m.asset.tag_no}: 유체 코드 '${pf.fluid_code}'가 Fluid DB에 없음 (DB 미구축 또는 테스트 데이터 미사용)`);
    if (!(wpOf.get(m.asset.id) || []).length) warnings.push(`${m.asset.tag_no}: Work Package 미연결 → 인허가 일정 산정 불가`);
  }

  /** candidates: Map<permit_code|unitKey, cand> */
  const cands = new Map();
  const getCand = (permitCode, unit) => {
    const id = `${permitCode}|${unit.key}`;
    if (!cands.has(id)) {
      const pm = cache.permits[permitCode];
      cands.set(id, {
        permit_code: permitCode, permit_name: pm?.permit_name || `${permitCode} (Permit DB 미등록)`, category: pm?.category || null,
        unit_scope: pm?.application_unit || 'SITE', unit_key: unit.key, unit_label: unit.label,
        status: '적용 비대상', reasons: [], missing: new Set(), asset_ids: new Set(), data_class: new Set(), trace: [],
      });
    }
    return cands.get(id);
  };
  const mergeStatus = (c, status) => { if (rank(status) < rank(c.status)) c.status = status; };

  function record(permitCode, contextMembers, status, reason, missing, row, traceItem) {
    const pm = cache.permits[permitCode];
    const unit = pm?.application_unit || 'SITE';
    const units = new Map();
    for (const m of contextMembers) {
      for (const u of unitKeysFor(unit, m.asset, wpOf)) {
        if (!units.has(u.key)) units.set(u.key, { ...u, members: [] });
        units.get(u.key).members.push(m);
      }
    }
    if (!contextMembers.length) units.set('SITE', { key: 'SITE', label: '사업장 전체', members: [] });
    for (const u of units.values()) {
      const c = getCand(permitCode, u);
      mergeStatus(c, status);
      if (reason && status !== '적용 비대상') c.reasons.push(reason);
      (missing || []).forEach((x) => c.missing.add(x));
      if (u.missing && status !== '적용 비대상') c.missing.add(u.missing);
      if (status !== '적용 비대상') u.members.forEach((m) => c.asset_ids.add(m.asset.id));
      if (row?.data_class) c.data_class.add(row.data_class);
      if (traceItem) c.trace.push({ ...traceItem, members: u.members.map((m) => m.asset.tag_no) });
    }
  }

  function contextsFor(rule) {
    const filtered = members.filter((m) => rule.target_kind === 'ANY' || !rule.target_kind || m.asset.asset_kind === rule.target_kind);
    if (rule.eval_scope === 'ASSET' || !rule.eval_scope) return filtered.map((m) => ({ ctx: m.ctx, members: [m], label: m.asset.tag_no }));
    const groups = new Map();
    for (const m of filtered) {
      let keys;
      if (rule.eval_scope === 'PROCESS') keys = [m.asset.process_unit ? `공정 ${m.asset.process_unit}` : `${m.asset.tag_no}(공정 미입력)`];
      else if (rule.eval_scope === 'FACILITY') keys = [m.asset.facility_group ? `시설 ${m.asset.facility_group}` : `${m.asset.tag_no}(시설 미입력)`];
      else if (rule.eval_scope === 'WORK_PACKAGE') { const w = wpOf.get(m.asset.id) || []; keys = w.length ? w.map((x) => x.wp_code) : [`${m.asset.tag_no}(WP 미연결)`]; }
      else keys = ['사업장 전체'];
      for (const k of keys) { if (!groups.has(k)) groups.set(k, []); groups.get(k).push(m); }
    }
    const out = [];
    for (const [label, ms] of groups) {
      if (rule.aggregate_basis === 'SUM_BY_FLUID') {
        const byFluid = new Map();
        for (const m of ms) { const fc = m.ctx.fluid?.code || '(유체 미확인)'; if (!byFluid.has(fc)) byFluid.set(fc, []); byFluid.get(fc).push(m); }
        for (const [fc, fms] of byFluid) out.push({ ctx: groupCtx(fms, project, fms[0].ctx.fluid), members: fms, label: `${label} / ${fc}` });
      } else {
        out.push({ ctx: groupCtx(ms, project, null), members: ms, label });
      }
    }
    return out;
  }

  // 1) 적용조건 규칙
  for (const rule of rules) {
    for (const c of contextsFor(rule)) {
      let { result, missing } = testExpr(rule.condition, c.ctx);
      // 합산값 기반 FALSE 인데 일부 설비 수량 미입력 → 추가 정보 필요
      if (result === 'FALSE' && c.ctx.agg?._missing) {
        const vars = variablesOf(rule.condition).filter((v) => v.startsWith('agg.'));
        const incomplete = vars.filter((v) => c.ctx.agg._missing[v.slice(4)] > 0);
        if (incomplete.length) { result = 'UNKNOWN'; missing = incomplete.map((v) => `${v} (일부 설비 수량 미입력)`); }
      }
      const trace = { kind: 'RULE', id: rule.rule_id, scope: EVAL_SCOPE_LABEL[rule.eval_scope] || rule.eval_scope, context: c.label, condition: rule.condition, result, missing, law: lawLabel(rule), data_class: rule.data_class };
      if (result === 'TRUE') {
        let status = rule.result || '적용 대상';
        let reason = `${rule.reason_text}${lawLabel(rule) ? ` [${lawLabel(rule)}]` : ''}`;
        for (const ex of exemptions.filter((e) => e.permit_code === rule.permit_code)) {
          const er = testExpr(ex.condition, c.ctx);
          trace.exemptions = [...(trace.exemptions || []), { id: ex.exemption_id, result: er.result, missing: er.missing }];
          if (er.result === 'TRUE') { status = ex.result; reason = `${ex.result}: ${ex.reason_text}${lawLabel(ex) ? ` [${lawLabel(ex)}]` : ''}`; break; }
          if (er.result === 'UNKNOWN') reason += ` / ${ex.result} 조건 확인 필요(${er.missing.join(', ')})`;
        }
        record(rule.permit_code, c.members, status, reason, [], rule, trace);
      } else if (result === 'UNKNOWN') {
        record(rule.permit_code, c.members, '추가 정보 필요', `${rule.reason_text} — 판정에 필요한 정보 부족`, missing, rule, trace);
      } else {
        record(rule.permit_code, c.members, '적용 비대상', null, [], rule, trace);
      }
    }
  }

  // 2) 변경허가/변경신고 규칙
  for (const cr of changeRules) {
    for (const m of members) {
      const { result, missing } = testExpr(cr.condition, m.ctx);
      const trace = { kind: 'CHANGE', id: cr.change_rule_id, context: m.asset.tag_no, condition: cr.condition, result, missing, law: lawLabel(cr) };
      if (result === 'TRUE') record(cr.change_permit_code, [m], '적용 대상', `변경 규칙: ${cr.description}${lawLabel(cr) ? ` [${lawLabel(cr)}]` : ''}`, [], cr, trace);
      else if (result === 'UNKNOWN' && m.asset.change_type && m.asset.change_type !== '신규') record(cr.change_permit_code, [m], '추가 정보 필요', `변경 규칙: ${cr.description}`, missing, cr, trace);
    }
  }

  // 3) 의제처리
  const pctx = { project: projectCtx(project) };
  for (const d of deemedRules) {
    const hosts = [...cands.values()].filter((c) => c.permit_code === d.host_permit_code && c.status === '적용 대상');
    if (!hosts.length) continue;
    const cond = d.condition ? testExpr(d.condition, pctx) : { result: 'TRUE', missing: [] };
    if (cond.result === 'FALSE') continue;
    for (const c of cands.values()) {
      if (c.permit_code !== d.deemed_permit_code || !POSITIVE_STATUSES.includes(c.status)) continue;
      c.status = '의제처리 검토';
      c.deemed = { host_permit_code: d.host_permit_code, host_name: cache.permits[d.host_permit_code]?.permit_name, deemed_id: d.deemed_id, law: lawLabel(d), condition: d.condition, condition_result: cond.result, needs_consultation: !!d.needs_consultation, description: d.description };
      c.reasons.push(`의제처리 검토: ${cache.permits[d.host_permit_code]?.permit_name || d.host_permit_code} 에 의해 의제 가능 — ${d.description}`);
    }
  }

  const out = [...cands.values()];

  // 4) 법령 DB 커버리지
  for (const cv of coverage.filter((c) => !COVERAGE_DONE.includes(c.coverage_status))) {
    let hit = !cv.trigger_condition;
    const hitTags = [];
    if (cv.trigger_condition) {
      for (const m of members) {
        const r = testExpr(cv.trigger_condition, m.ctx);
        if (r.result !== 'FALSE') { hit = true; hitTags.push(m.asset.tag_no); }
      }
    }
    if (!hit) continue;
    out.push({
      permit_code: null, permit_name: `[법령 DB 미구축] ${cv.category} — ${cv.topic}`, category: cv.category,
      unit_scope: 'SITE', unit_key: `COV:${cv.coverage_id}`, unit_label: '사업장 전체', status: '법령 DB 미구축',
      reasons: [`법령 조사 상태 '${cv.coverage_status}' — 해당 분야 인허가 적용 여부 미확정. ${cv.gaps || ''}`.trim()],
      missing: new Set(), asset_ids: new Set(hitTags.length ? members.filter((m) => hitTags.includes(m.asset.tag_no)).map((m) => m.asset.id) : []),
      data_class: new Set([cv.data_class]), trace: [{ kind: 'COVERAGE', id: cv.coverage_id, condition: cv.trigger_condition, members: hitTags }],
    });
  }
  const coveredCats = new Set([...coverage.map((c) => c.category), ...rules.map((r) => cache.permits[r.permit_code]?.category).filter(Boolean)]);
  const uncovered = PERMIT_CATEGORIES.filter((c) => c !== '기타' && !coveredCats.has(c));
  if (!rules.length) warnings.unshift('인허가 적용조건 DB(PERMIT_APPLICABILITY)에 유효한 데이터가 없습니다. 인허가 대상이 없는 것이 아니라 판정 불가 상태입니다.');
  if (uncovered.length && assets.length) {
    out.push({
      permit_code: null, permit_name: `[법령 DB 미구축] 조사 범위 미등록 분야: ${uncovered.join(', ')}`, category: '기타',
      unit_scope: 'SITE', unit_key: 'COV:UNREGISTERED', unit_label: '사업장 전체', status: '법령 DB 미구축',
      reasons: ['LAW_COVERAGE 및 적용조건 DB에 등록되지 않은 분야입니다. 해당 분야 인허가가 없다는 의미가 아니며 별도 검토가 필요합니다.'],
      missing: new Set(), asset_ids: new Set(), data_class: new Set(['REAL']), trace: [],
    });
  }

  // 저장
  return tx(() => {
    const existing = all('SELECT id, permit_code, unit_key, name FROM project_permit WHERE project_id = ? AND archived = 0', projectId);
    const summary = {};
    const r = run('INSERT INTO determination_run(project_id, run_at, run_by, law_basis_date, use_test_data, summary, warnings) VALUES(?,?,?,?,?,?,?)',
      projectId, now(), userName, project.law_basis_date, project.use_test_data, '{}', JSON.stringify([...new Set(warnings)]));
    const runId = Number(r.lastInsertRowid);
    out.sort((a, b) => rank(a.status) - rank(b.status) || String(a.permit_name).localeCompare(String(b.permit_name)));
    for (const c of out) {
      summary[c.status] = (summary[c.status] || 0) + 1;
      const assetIds = [...c.asset_ids];
      const wpIds = [...new Set(assetIds.flatMap((id) => (wpOf.get(id) || []).map((w) => w.id)))];
      const ex = existing.find((e) => (c.permit_code ? e.permit_code === c.permit_code && e.unit_key === c.unit_key : e.unit_key === c.unit_key));
      const dc = [...c.data_class];
      run(`INSERT INTO permit_candidate(run_id, project_id, permit_code, permit_name, category, unit_scope, unit_key, unit_label, status, reasons, missing, asset_ids, wp_ids, data_class, deemed_by, existing_permit_id, trace)
           VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      runId, projectId, c.permit_code, c.permit_name, c.category, c.unit_scope, c.unit_key, c.unit_label, c.status,
      JSON.stringify([...new Set(c.reasons)]), JSON.stringify([...c.missing]), JSON.stringify(assetIds), JSON.stringify(wpIds),
      dc.length > 1 ? 'MIXED' : dc[0] || 'REAL', c.deemed ? JSON.stringify(c.deemed) : null, ex?.id ?? null, JSON.stringify(c.trace));
    }
    run('UPDATE determination_run SET summary = ? WHERE id = ?', JSON.stringify(summary), runId);
    logHistory({ projectId, entity: 'DETERMINATION', entityId: runId, action: 'RUN', note: JSON.stringify(summary), user: userName });
    return runId;
  });
}

/* ------------------------------------------------------------------ */
/* 판정 결과 반영 → PROJECT_PERMIT                                       */
/* ------------------------------------------------------------------ */
function permitBasisSnapshot(permitCode, cache) {
  if (!permitCode) return null;
  const pick = (table, field = 'permit_code') => activeRows(table, cache.opts).filter((r) => r[field] === permitCode);
  return {
    captured_at: now(),
    law_basis_date: cache.opts.basisDate,
    PERMIT_MASTER: cache.permits[permitCode] || null,
    PERMIT_APPLICABILITY: pick('PERMIT_APPLICABILITY'),
    PERMIT_EXEMPTION: pick('PERMIT_EXEMPTION'),
    PERMIT_DEADLINE: pick('PERMIT_DEADLINE'),
    PERMIT_PROCESSING_TIME: pick('PERMIT_PROCESSING_TIME'),
    PERMIT_DOCUMENT: pick('PERMIT_DOCUMENT'),
    PERMIT_INSPECTION: pick('PERMIT_INSPECTION'),
  };
}

/** 인허가에 연결된 설비 컨텍스트 목록 (서류/검사 조건 평가용) */
function permitContexts(permitId, project, cache) {
  const assets = all('SELECT a.* FROM p_asset a JOIN permit_asset pa ON pa.asset_id = a.id WHERE pa.permit_id = ? AND a.deleted = 0', permitId);
  const ctxs = assets.map((a) => assetCtx(a, a.fluid_id ? get('SELECT * FROM p_fluid WHERE id = ?', a.fluid_id) : null, cache, project));
  return ctxs.length ? ctxs : [{ project: projectCtx(project) }];
}

function anyTest(cond, ctxs) {
  if (!cond) return { result: 'TRUE', missing: [] };
  let unknown = null;
  for (const c of ctxs) {
    const r = testExpr(cond, c);
    if (r.result === 'TRUE') return r;
    if (r.result === 'UNKNOWN') unknown = r;
  }
  return unknown || { result: 'FALSE', missing: [] };
}

export function syncPermitChildren(permit, project, cache, userName) {
  if (!permit.permit_code) return;
  const ctxs = permitContexts(permit.id, project, cache);
  // 제출서류
  const docs = activeRows('PERMIT_DOCUMENT', cache.opts).filter((d) => d.permit_code === permit.permit_code)
    .sort((a, b) => (a.sort_order ?? 999) - (b.sort_order ?? 999) || a.doc_code.localeCompare(b.doc_code));
  const existingDocs = all('SELECT * FROM permit_doc_item WHERE permit_id = ? AND deleted = 0', permit.id);
  let seq = existingDocs.length;
  for (const d of docs) {
    const cond = d.requirement === '조건부' ? anyTest(d.condition, ctxs) : { result: 'TRUE', missing: [] };
    const ex = existingDocs.find((x) => x.doc_code === d.doc_code);
    if (ex) {
      if (ex.condition_result !== cond.result) {
        run('UPDATE permit_doc_item SET condition_result = ?, needs_review = 1, review_reason = ?, updated_at = ? WHERE id = ?', cond.result, '서류 적용조건 판정 결과 변경', now(), ex.id);
        logHistory({ projectId: project.id, entity: 'DOC_ITEM', entityId: ex.id, action: 'CONDITION', field: 'condition_result', before: ex.condition_result, after: cond.result, user: userName });
      }
      continue;
    }
    seq++;
    const r = run(`INSERT INTO permit_doc_item(permit_id, doc_uid, doc_code, name, requirement, condition_text, condition_result, requirement_desc, law_ref, common_doc_type, dept, status, sort_order, data_class, created_at, updated_at, updated_by)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    permit.id, `${permit.permit_uid}-D${String(seq).padStart(2, '0')}`, d.doc_code, d.doc_name, d.requirement, d.condition, cond.result,
    d.requirement_desc, lawLabel(d), d.common_doc_type, d.default_dept, '미작성', d.sort_order ?? seq, d.data_class, now(), now(), userName);
    const itemId = Number(r.lastInsertRowid);
    if (d.common_doc_type) {
      const common = get('SELECT * FROM project_document WHERE project_id = ? AND is_common = 1 AND deleted = 0 AND doc_type = ? ORDER BY id LIMIT 1', project.id, d.common_doc_type);
      if (common) run('INSERT OR IGNORE INTO doc_link(entity_type, entity_id, document_id, linked_rev_id, linked_at, linked_by) VALUES(?,?,?,?,?,?)', 'DOC_ITEM', itemId, common.id, common.current_rev_id, now(), 'auto');
    }
  }
  // 검사
  const insps = activeRows('PERMIT_INSPECTION', cache.opts).filter((d) => d.permit_code === permit.permit_code);
  const existingInsp = all('SELECT * FROM project_inspection WHERE permit_id = ? AND deleted = 0', permit.id);
  for (const i of insps) {
    const cond = anyTest(i.condition, ctxs);
    const ex = existingInsp.find((x) => x.insp_code === i.insp_code);
    if (ex) {
      if (ex.condition_result !== cond.result) run('UPDATE project_inspection SET condition_result = ?, updated_at = ? WHERE id = ?', cond.result, now(), ex.id);
      continue;
    }
    const uid = nextCode(project.id, 'INS', 4);
    const targets = all('SELECT a.tag_no FROM p_asset a JOIN permit_asset pa ON pa.asset_id = a.id WHERE pa.permit_id = ?', permit.id).map((x) => x.tag_no).join(', ');
    const timing = i.milestone ? `${MILESTONE_BY_KEY[i.milestone]?.label} ${i.timing_offset_days ? `${i.timing_direction === 'AFTER' ? '+' : '-'}${i.timing_offset_days}일` : ''}`.trim() : '기준 공정 미지정';
    run(`INSERT INTO project_inspection(project_id, permit_id, insp_uid, insp_code, name, kind, insp_class, targets, inspection_body, condition_text, condition_result, milestone, timing_desc, prep_items, required_docs, hold_point, hold_restriction, law_ref, next_condition, status, data_class, created_at, updated_at, updated_by)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    project.id, permit.id, uid, i.insp_code, i.insp_name, i.insp_kind, i.insp_class, targets,
    i.inspection_body ? (cache.authorities[i.inspection_body]?.authority_name || i.inspection_body) : null,
    i.condition, cond.result, i.milestone, timing, i.prep_items, i.required_docs, i.hold_point ? 1 : 0,
    i.hold_restriction, lawLabel(i), i.next_condition, cond.result === 'FALSE' ? '해당 없음' : '계획', i.data_class, now(), now(), userName);
  }
}

export function applyCandidates(projectId, runId, candidateIds, userName) {
  const project = get('SELECT * FROM projects WHERE id = ?', projectId);
  const cache = loadMasterCache(project);
  const created = []; const updated = [];
  tx(() => {
    const cands = all('SELECT * FROM permit_candidate WHERE run_id = ? AND project_id = ?', runId, projectId);
    const selected = cands.filter((c) => candidateIds.includes(c.id));
    for (const c of selected) {
      let permit = c.existing_permit_id ? get('SELECT * FROM project_permit WHERE id = ?', c.existing_permit_id) : null;
      if (!permit) permit = get('SELECT * FROM project_permit WHERE project_id = ? AND archived = 0 AND unit_key = ? AND COALESCE(permit_code, \'\') = COALESCE(?, \'\')', projectId, c.unit_key, c.permit_code);
      const pm = c.permit_code ? cache.permits[c.permit_code] : null;
      const reasons = JSON.parse(c.reasons || '[]');
      const missing = JSON.parse(c.missing || '[]');
      const reasonText = [...reasons, ...(missing.length ? [`필요 정보: ${missing.join(', ')}`] : [])].join('\n');
      const deemed = c.deemed_by ? JSON.parse(c.deemed_by) : null;
      const assetIds = JSON.parse(c.asset_ids || '[]');
      if (!permit) {
        const uid = nextCode(projectId, 'PMT', 4);
        const r = run(`INSERT INTO project_permit(project_id, permit_uid, permit_code, name, permit_type, category, unit_scope, unit_key, unit_label, applicability, applicability_reason,
            law_ref, decree_ref, tech_standard, authority, applicant, application_method, status, deemed_info, data_class, basis_snapshot, created_at, updated_at, updated_by)
            VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        projectId, uid, c.permit_code, c.permit_name, pm?.permit_type ?? null, c.category, c.unit_scope, c.unit_key, c.unit_label, c.status, reasonText,
        pm ? lawLabel(pm) : null, pm?.decree_ref ?? null, pm?.tech_standard ?? null,
        pm?.authority_code ? (cache.authorities[pm.authority_code]?.authority_name || pm.authority_code) : null,
        pm?.applicant ?? null, pm?.application_method ?? (pm?.authority_code ? cache.authorities[pm.authority_code]?.application_method : null) ?? null,
        c.status === '법령 DB 미구축' || c.status === '추가 정보 필요' ? '대상 여부 검토 중' : '미검토',
        deemed ? JSON.stringify(deemed) : null, c.data_class, JSON.stringify(permitBasisSnapshot(c.permit_code, cache)), now(), now(), userName);
        permit = get('SELECT * FROM project_permit WHERE id = ?', Number(r.lastInsertRowid));
        logHistory({ projectId, entity: 'PERMIT', entityId: permit.id, action: 'CREATE', note: `판정 결과 반영 (run ${runId}): ${c.status}`, user: userName });
        created.push(permit.id);
      } else {
        const changes = [];
        if (permit.applicability !== c.status) changes.push(['applicability', permit.applicability, c.status]);
        if ((permit.applicability_reason || '') !== reasonText) changes.push(['applicability_reason', permit.applicability_reason, reasonText]);
        for (const [f, b, a] of changes) logHistory({ projectId, entity: 'PERMIT', entityId: permit.id, action: 'REDETERMINE', field: f, before: b, after: a, user: userName, note: `run ${runId}` });
        const progressed = !['미검토', '대상 여부 검토 중'].includes(permit.status);
        run(`UPDATE project_permit SET applicability = ?, applicability_reason = ?, deemed_info = ?, data_class = ?, basis_snapshot = ?,
             needs_review = CASE WHEN ? THEN 1 ELSE needs_review END, review_reason = CASE WHEN ? THEN ? ELSE review_reason END, updated_at = ?, updated_by = ? WHERE id = ?`,
        c.status, reasonText, deemed ? JSON.stringify(deemed) : null, c.data_class, JSON.stringify(permitBasisSnapshot(c.permit_code, cache)),
        changes.length && progressed ? 1 : 0, changes.length && progressed ? 1 : 0, '재판정 결과 변경 — 담당자 확인 필요', now(), userName, permit.id);
        if (changes.length) updated.push(permit.id);
      }
      const before = new Set(all('SELECT asset_id FROM permit_asset WHERE permit_id = ?', permit.id).map((x) => x.asset_id));
      for (const aid of assetIds) {
        if (!before.has(aid)) {
          run('INSERT OR IGNORE INTO permit_asset(permit_id, asset_id) VALUES(?,?)', permit.id, aid);
          logHistory({ projectId, entity: 'PERMIT', entityId: permit.id, action: 'LINK_ASSET', after: aid, user: userName });
        }
      }
      const removed = [...before].filter((x) => !assetIds.includes(x));
      if (removed.length && assetIds.length) {
        run('UPDATE project_permit SET needs_review = 1, review_reason = ? WHERE id = ?', `재판정 시 일부 설비가 대상에서 빠짐 (asset ${removed.join(', ')}) — 연결 유지, 확인 필요`, permit.id);
      }
      syncPermitWps(permit.id);
      if (deemed) linkDeemed(projectId, permit.id, deemed.host_permit_code);
      syncPermitChildren(get('SELECT * FROM project_permit WHERE id = ?', permit.id), project, cache, userName);
      recalcPermit(permit.id, userName, '판정 결과 반영');
      run('UPDATE permit_candidate SET applied = 1, existing_permit_id = ? WHERE id = ?', permit.id, c.id);
    }
    // 최신 판정에 없는 기존 자동 인허가 → 재검토 표시 (삭제하지 않음)
    const positiveKeys = new Set(cands.filter((c) => POSITIVE_STATUSES.includes(c.status)).map((c) => `${c.permit_code || ''}|${c.unit_key}`));
    for (const p of all('SELECT * FROM project_permit WHERE project_id = ? AND archived = 0 AND manual = 0', projectId)) {
      if (!positiveKeys.has(`${p.permit_code || ''}|${p.unit_key}`) && !p.needs_review) {
        run('UPDATE project_permit SET needs_review = 1, review_reason = ? WHERE id = ?', `최신 판정(run ${runId})에서 적용 대상으로 도출되지 않음 — 삭제하지 않고 유지, 확인 필요`, p.id);
      }
    }
  });
  return { created, updated };
}

function linkDeemed(projectId, permitId, hostCode) {
  const host = get('SELECT id FROM project_permit WHERE project_id = ? AND permit_code = ? AND archived = 0 ORDER BY id LIMIT 1', projectId, hostCode);
  if (host) run('UPDATE project_permit SET deemed_by_permit_id = ? WHERE id = ?', host.id, permitId);
}

/** 인허가 ↔ WP 연결: 연결 설비가 속한 WP (수동 연결 유지) */
export function syncPermitWps(permitId) {
  const wpIds = all(`SELECT DISTINCT wa.wp_id FROM wp_asset wa JOIN permit_asset pa ON pa.asset_id = wa.asset_id
                     JOIN work_package w ON w.id = wa.wp_id WHERE pa.permit_id = ? AND w.deleted = 0`, permitId).map((r) => r.wp_id);
  run('DELETE FROM permit_wp WHERE permit_id = ? AND manual = 0', permitId);
  for (const id of wpIds) run('INSERT OR IGNORE INTO permit_wp(permit_id, wp_id, manual) VALUES(?,?,0)', permitId, id);
}

/* ------------------------------------------------------------------ */
/* 일정 산정                                                             */
/* ------------------------------------------------------------------ */
let holidayCache = {};
/** 영업일 계산용 공휴일 (REAL, 테스트 사용 프로젝트는 TEST 포함) */
export function holidays(useTest = false) {
  const k = useTest ? 'T' : 'R';
  if (!holidayCache[k]) holidayCache[k] = new Set(activeRows('HOLIDAY', { useTest }).map((r) => r.holiday_date));
  return holidayCache[k];
}
export function invalidateHolidays() { holidayCache = {}; }

function holidayWarning(date, H) {
  if (!date) return null;
  const y = date.slice(0, 4);
  const n = [...H].filter((d) => d.startsWith(y)).length;
  return n ? null : `${y}년 공휴일(HOLIDAY DB) 미등록 — 영업일 계산은 주말만 제외됨`;
}

function permitWps(permitId) {
  return all('SELECT w.* FROM work_package w JOIN permit_wp pw ON pw.wp_id = w.id WHERE pw.permit_id = ? AND w.deleted = 0', permitId);
}

/** 기준일 해석 → { date, label, source, missing } */
function resolveMilestone(key, permit, wps, priorPermitCode) {
  const m = MILESTONE_BY_KEY[key];
  if (!m) return { missing: `알 수 없는 기준일 ${key}` };
  if (key === 'PRIOR_APPROVAL') {
    const pp = get('SELECT * FROM project_permit WHERE project_id = ? AND permit_code = ? AND archived = 0 ORDER BY id LIMIT 1', permit.project_id, priorPermitCode);
    if (!pp) return { missing: `선행 인허가(${priorPermitCode}) 미등록` };
    const d = pp.actual_approval || pp.approval_target;
    if (!d) return { missing: `선행 인허가 ${pp.permit_uid} 승인일 미산정` };
    return { date: d, label: `${m.label}(${pp.permit_uid} ${pp.actual_approval ? '실제' : '예상'})` };
  }
  if (key === 'CERT_EXPIRY') {
    const c = get('SELECT MIN(valid_until) d FROM permit_certificate WHERE permit_id = ? AND deleted = 0 AND valid_until IS NOT NULL', permit.id);
    if (!c?.d) return { missing: '허가증/검사증명서 유효기간 미등록' };
    return { date: c.d, label: m.label };
  }
  if (!wps.length) return { missing: 'Work Package 미연결' };
  const dates = wps.map((w) => ({ d: w[m.wpField], w })).filter((x) => x.d);
  if (!dates.length) return { missing: `${m.label} 미입력 (${wps.map((w) => w.wp_code).join(', ')})` };
  dates.sort((a, b) => a.d.localeCompare(b.d));
  return { date: dates[0].d, label: `${m.label}(${dates[0].w.wp_code})` };
}

const SCHEDULE_FIELDS = ['milestone_date', 'legal_deadline', 'approval_required_date', 'legal_processing_days', 'internal_target_submit', 'approval_target', 'internal_target_approval', 'prep_start', 'review_start', 'schedule_status'];

export function recalcPermit(permitId, userName, cause = '재산정') {
  const p = get('SELECT * FROM project_permit WHERE id = ?', permitId);
  if (!p) return null;
  const project = get('SELECT * FROM projects WHERE id = ?', p.project_id);
  const opts = { useTest: !!project.use_test_data, basisDate: project.law_basis_date || null };
  const wps = permitWps(permitId);
  const H = holidays(!!project.use_test_data);
  const trace = [];
  const issues = [];
  if (['적용 비대상', '적용 제외', '면제'].includes(p.applicability)) {
    const cleared = Object.fromEntries(SCHEDULE_FIELDS.map((f) => [f, null]));
    cleared.schedule_status = '해당 없음';
    run(`UPDATE project_permit SET ${Object.keys(cleared).map((k) => `${k} = ?`).join(', ')}, schedule_trace = ?, updated_at = ? WHERE id = ?`,
      ...Object.values(cleared), JSON.stringify([`판정 상태 '${p.applicability}' — 일정 산정 대상 아님`]), now(), p.id);
    return { changed: [], next: cleared };
  }
  const deadlines = p.permit_code ? activeRows('PERMIT_DEADLINE', opts).filter((d) => d.permit_code === p.permit_code) : [];
  const proc = p.permit_code ? activeRows('PERMIT_PROCESSING_TIME', opts).filter((d) => d.permit_code === p.permit_code) : [];

  let submitDeadline = null; let approveRequired = null; let governing = null;
  if (!deadlines.length) issues.push('법정 제출기한 DB(PERMIT_DEADLINE) 없음');
  for (const d of deadlines) {
    const ms = resolveMilestone(d.milestone, p, wps, d.prior_permit_code);
    if (ms.missing) { issues.push(`기준일 산정 불가: ${ms.missing}`); trace.push(`✕ [${d.deadline_id}] ${MILESTONE_BY_KEY[d.milestone]?.label} 기준 — ${ms.missing}`); continue; }
    const offset = (d.direction === 'AFTER' ? 1 : -1) * Number(d.offset_days || 0);
    const date = addDays(ms.date, offset, d.day_type, H);
    const hw = d.day_type === 'BUSINESS' ? holidayWarning(date, H) : null;
    trace.push(`✓ [${d.deadline_id}] ${ms.label} ${ms.date} ${d.direction === 'AFTER' ? '+' : '−'} ${d.offset_days}${d.day_type === 'BUSINESS' ? '영업일' : '일'} = ${date} (${d.requirement_kind === 'APPROVE' ? '승인 완료 필요' : '제출 필요'}) ${lawLabel(d) ? `[${lawLabel(d)}]` : ''}${hw ? ` ⚠ ${hw}` : ''}`);
    if (d.requirement_kind === 'APPROVE') { if (!approveRequired || date < approveRequired) { approveRequired = date; governing = governing || ms; } }
    else if (!submitDeadline || date < submitDeadline) { submitDeadline = date; governing = ms; }
  }

  let procDays = null; let procType = null;
  if (proc.length) {
    const pr = proc.sort((a, b) => b.processing_days - a.processing_days)[0];
    procDays = pr.processing_days; procType = pr.day_type;
    trace.push(`법정 처리기간: ${procDays}${procType === 'BUSINESS' ? '영업일' : '일'} ${lawLabel(pr) ? `[${lawLabel(pr)}]` : ''} (제출기한과 별개)`);
  } else if (p.permit_code) {
    issues.push('법정 처리기간 DB 없음');
  }
  const suppl = p.supplement_days ?? project.supplement_days ?? 0;

  let latestForApproval = null;
  if (approveRequired) {
    if (procDays != null) {
      latestForApproval = addCalendarDays(addDays(approveRequired, -procDays, procType, H), -suppl);
      trace.push(`승인 필요일 ${approveRequired} − 처리기간 ${procDays}${procType === 'BUSINESS' ? '영업일' : '일'} − 예상 보완 ${suppl}일(내부) = 최종 제출 가능일 ${latestForApproval}`);
    } else {
      issues.push('승인 필요일은 산정되었으나 처리기간이 없어 최종 제출 가능일 산정 불가');
    }
  }
  const legalLimit = minDate(submitDeadline, latestForApproval);
  let internalSubmit = null;
  if (p.internal_target_submit_override) {
    internalSubmit = p.internal_target_submit_override;
    trace.push(`내부 목표 제출일: 사용자 지정 ${internalSubmit}`);
  } else if (legalLimit) {
    internalSubmit = addCalendarDays(legalLimit, -(project.internal_buffer_days || 0));
    trace.push(`내부 목표 제출일 = ${legalLimit} − 내부 여유 ${project.internal_buffer_days}일(회사 기준) = ${internalSubmit}`);
  }
  const reviewStart = internalSubmit ? addCalendarDays(internalSubmit, -(project.internal_review_days || 0)) : null;
  const prepStart = reviewStart ? addCalendarDays(reviewStart, -(project.doc_prep_days || 0)) : null;
  const submitBase = p.actual_submit || internalSubmit;
  const impact = get('SELECT COALESCE(SUM(impact_days), 0) n FROM permit_supplement WHERE permit_id = ? AND deleted = 0', p.id).n;
  const approvalTarget = submitBase && procDays != null ? addCalendarDays(addDays(submitBase, procDays, procType, H), suppl + impact) : null;
  if (approvalTarget) trace.push(`승인 예상일 = ${p.actual_submit ? '실제 제출일' : '내부 목표 제출일'} ${submitBase} + 처리기간 + 예상 보완 ${suppl}일${impact ? ` + 보완요청 영향 ${impact}일` : ''} = ${approvalTarget}`);
  const internalApproval = approveRequired ? addCalendarDays(approveRequired, -(project.internal_buffer_days || 0)) : approvalTarget;

  let scheduleStatus = 'OK';
  if (!legalLimit && !approveRequired) scheduleStatus = '산정 불가';
  else if (issues.length) scheduleStatus = '일부 산정';
  if (issues.length) trace.push(...issues.map((i) => `⚠ ${i}`));

  const next = {
    milestone_date: governing?.date ?? null, milestone_label: governing?.label ?? null,
    legal_deadline: submitDeadline, deadline_kind: approveRequired ? 'APPROVE' : (submitDeadline ? 'SUBMIT' : null),
    approval_required_date: approveRequired,
    legal_processing_days: procDays, processing_day_type: procType, supplement_days: p.supplement_days,
    internal_target_submit: internalSubmit, approval_target: approvalTarget, internal_target_approval: internalApproval,
    prep_start: prepStart, review_start: reviewStart,
    schedule_status: scheduleStatus, schedule_trace: JSON.stringify(trace),
  };
  const changed = SCHEDULE_FIELDS.filter((f) => String(p[f] ?? '') !== String(next[f] ?? ''));
  let needsReview = p.needs_review; let reviewReason = p.review_reason;
  if (changed.length && p.created_at !== p.updated_at) {
    for (const f of changed) {
      if (f === 'schedule_status' && p[f] == null) continue;
      run('INSERT INTO schedule_change(project_id, permit_id, field, before, after, cause, changed_at, changed_by) VALUES(?,?,?,?,?,?,?,?)',
        p.project_id, p.id, f, p[f] ?? null, next[f] ?? null, cause, now(), userName);
    }
    const submitted = p.actual_submit || PERMIT_SUBMITTED_STATUS.includes(p.status);
    if (submitted && (changed.includes('legal_deadline') || changed.includes('approval_required_date'))) {
      needsReview = 1; reviewReason = `이미 제출/승인된 건의 기준 일정 변경 (${cause}) — 재검토 필요`;
    }
  }
  run(`UPDATE project_permit SET ${Object.keys(next).map((k) => `${k} = ?`).join(', ')}, needs_review = ?, review_reason = ?, updated_at = ? WHERE id = ?`,
    ...Object.values(next), needsReview, reviewReason, now(), p.id);
  for (const insp of all('SELECT id FROM project_inspection WHERE permit_id = ? AND deleted = 0', p.id)) recalcInspection(insp.id, userName, cause, wps);
  return { changed, next };
}

export function recalcInspection(inspId, userName, cause, wpsIn) {
  const i = get('SELECT * FROM project_inspection WHERE id = ?', inspId);
  if (!i) return;
  const wps = wpsIn || (i.permit_id ? permitWps(i.permit_id) : []);
  const opts = (() => { const pr = get('SELECT * FROM projects WHERE id = ?', i.project_id); return { useTest: !!pr.use_test_data, basisDate: pr.law_basis_date }; })();
  const master = i.insp_code ? activeRows('PERMIT_INSPECTION', opts).find((x) => x.insp_code === i.insp_code) : null;
  const H = holidays(opts.useTest);
  const trace = [];
  let planned = null; let msDate = null; let status = 'OK';
  if (i.milestone && i.milestone !== 'PRIOR_APPROVAL' && i.milestone !== 'CERT_EXPIRY') {
    const ms = resolveMilestone(i.milestone, { id: i.permit_id, project_id: i.project_id }, wps);
    if (ms.missing) { status = '산정 불가'; trace.push(`✕ 검사 시점 기준 공정: ${ms.missing}`); }
    else {
      msDate = ms.date;
      const off = Number(master?.timing_offset_days || 0) * (master?.timing_direction === 'AFTER' ? 1 : -1);
      planned = addCalendarDays(ms.date, off);
      trace.push(`✓ ${ms.label} ${ms.date}${off ? ` ${off > 0 ? '+' : '−'}${Math.abs(off)}일` : ''} → 검사 계획일 ${planned}`);
    }
  } else {
    status = '산정 불가'; trace.push('✕ 법정 검사 시점(기준 공정)이 DB에 없음 — 착공일로 임의 산정하지 않음. 검사 예정일 직접 입력 필요');
  }
  if (i.planned_override) { planned = i.planned_override; trace.push(`검사 예정일 사용자 지정: ${planned}`); status = 'OK'; }
  let applyDeadline = null;
  if (planned && master?.apply_lead_days != null) {
    applyDeadline = addDays(planned, -master.apply_lead_days, master.lead_day_type, H);
    trace.push(`검사 신청기한 = ${planned} − ${master.apply_lead_days}${master.lead_day_type === 'BUSINESS' ? '영업일' : '일'} = ${applyDeadline}`);
  }
  const changed = ['planned_date', 'apply_deadline', 'milestone_date'].filter((f) => String(i[f] ?? '') !== String(({ planned_date: planned, apply_deadline: applyDeadline, milestone_date: msDate })[f] ?? ''));
  if (changed.length && i.created_at !== i.updated_at) {
    for (const f of changed) run('INSERT INTO schedule_change(project_id, permit_id, inspection_id, field, before, after, cause, changed_at, changed_by) VALUES(?,?,?,?,?,?,?,?,?)',
      i.project_id, i.permit_id, i.id, f, i[f] ?? null, ({ planned_date: planned, apply_deadline: applyDeadline, milestone_date: msDate })[f] ?? null, cause, now(), userName);
  }
  run('UPDATE project_inspection SET planned_date = ?, apply_deadline = ?, milestone_date = ?, schedule_status = ?, schedule_trace = ?, updated_at = ? WHERE id = ?',
    planned, applyDeadline, msDate, status, JSON.stringify(trace), now(), i.id);
}

export function recalcProject(projectId, userName, cause) {
  const ids = all('SELECT id FROM project_permit WHERE project_id = ? AND archived = 0', projectId).map((r) => r.id);
  tx(() => {
    for (const id of ids) syncPermitWps(id);
    // 선행 인허가 기준일 의존이 있으므로 2회 반복
    for (let k = 0; k < 2; k++) for (const id of ids) recalcPermit(id, userName, cause);
    for (const i of all('SELECT id FROM project_inspection WHERE project_id = ? AND permit_id IS NULL AND deleted = 0', projectId)) recalcInspection(i.id, userName, cause, []);
  });
}

export function recalcForWp(wpId, userName, cause) {
  const ids = all('SELECT permit_id FROM permit_wp WHERE wp_id = ?', wpId).map((r) => r.permit_id);
  const wp = get('SELECT project_id FROM work_package WHERE id = ?', wpId);
  if (!wp) return;
  recalcProject(wp.project_id, userName, cause);
  return ids;
}

/* ------------------------------------------------------------------ */
/* 기한 상태 / 선후행 / 공사 제한                                         */
/* ------------------------------------------------------------------ */
export function deadlineFlag(p, project) {
  const t = today();
  const submitted = !!p.actual_submit || PERMIT_SUBMITTED_STATUS.includes(p.status);
  const approved = !!p.actual_approval || PERMIT_DONE_STATUS.includes(p.status);
  const nonTarget = ['적용 비대상', '적용 제외', '면제'].includes(p.applicability);
  if (nonTarget) return null;
  const imminent = project?.imminent_days ?? 14;
  if (!submitted && p.legal_deadline) {
    const d = diffDays(p.legal_deadline, t);
    if (d < 0) return { flag: '기한 초과', days: d };
    if (d <= imminent) return { flag: '기한 임박', days: d };
  }
  if (!approved && p.approval_required_date) {
    const d = diffDays(p.approval_required_date, t);
    if (d < 0) return { flag: '기한 초과', days: d, what: '승인 필요일' };
    if (!submitted && p.internal_target_submit && diffDays(p.internal_target_submit, t) <= imminent) return { flag: '기한 임박', days: diffDays(p.internal_target_submit, t), what: '내부 목표 제출일' };
  }
  if (!submitted && !p.legal_deadline && p.internal_target_submit) {
    const d = diffDays(p.internal_target_submit, t);
    if (d < 0) return { flag: '내부 목표 초과', days: d };
  }
  return null;
}

/** 선후행 관계 분석 + 착공 제한/Hold Point */
export function analyzeConstraints(projectId) {
  const project = get('SELECT * FROM projects WHERE id = ?', projectId);
  const opts = { useTest: !!project.use_test_data, basisDate: project.law_basis_date };
  const seqs = activeRows('PERMIT_SEQUENCE', opts);
  const permits = all('SELECT * FROM project_permit WHERE project_id = ? AND archived = 0', projectId);
  const insps = all('SELECT * FROM project_inspection WHERE project_id = ? AND deleted = 0', projectId);
  const wpsOfPermit = (pid) => permitWps(pid);
  const out = [];
  const permitDone = (p) => !!p.actual_approval || PERMIT_DONE_STATUS.includes(p.status);
  const inspDone = (i) => i.status === '완료' || !!i.completed_date;

  for (const s of seqs) {
    const law = lawRef(s.law_id, s.article);
    const preds = s.pred_type === 'PERMIT' ? permits.filter((p) => p.permit_code === s.pred_code).map((p) => ({ label: `${p.permit_uid} ${p.name}`, date: p.actual_approval || p.approval_target, done: permitDone(p), wps: wpsOfPermit(p.id), permit: p }))
      : s.pred_type === 'INSPECTION' ? insps.filter((i) => i.insp_code === s.pred_code).map((i) => ({ label: `${i.insp_uid} ${i.name}`, date: i.completed_date || i.actual_date || i.planned_date, done: inspDone(i), wps: i.permit_id ? wpsOfPermit(i.permit_id) : [] }))
        : null;
    const succsFor = (wps) => {
      if (s.succ_type === 'PERMIT') return permits.filter((p) => p.permit_code === s.succ_code).map((p) => ({ label: `${p.permit_uid} ${p.name}`, date: p.actual_submit || p.internal_target_submit }));
      if (s.succ_type === 'INSPECTION') return insps.filter((i) => i.insp_code === s.succ_code).map((i) => ({ label: `${i.insp_uid} ${i.name}`, date: i.actual_date || i.planned_date }));
      const m = MILESTONE_BY_KEY[s.succ_code];
      if (!m?.wpField) return [];
      return wps.map((w) => ({ label: `${w.wp_code} ${m.label}`, date: w[m.wpField], milestone: s.succ_code, wp: w }));
    };
    if (s.pred_type === 'MILESTONE') {
      const m = MILESTONE_BY_KEY[s.pred_code];
      const succInsp = s.succ_type === 'INSPECTION' ? insps.filter((i) => i.insp_code === s.succ_code) : [];
      const succPermits = s.succ_type === 'PERMIT' ? permits.filter((p) => p.permit_code === s.succ_code) : [];
      for (const x of [...succInsp.map((i) => ({ label: `${i.insp_uid} ${i.name}`, date: i.actual_date || i.planned_date, wps: i.permit_id ? wpsOfPermit(i.permit_id) : [] })),
        ...succPermits.map((p) => ({ label: `${p.permit_uid} ${p.name}`, date: p.actual_submit || p.internal_target_submit, wps: wpsOfPermit(p.id) }))]) {
        const pd = x.wps.map((w) => w[m?.wpField]).filter(Boolean).sort().pop();
        out.push(evaluatePair(s, law, { label: `${m?.label}`, date: pd, done: false }, x));
      }
      continue;
    }
    for (const pr of preds || []) {
      for (const sc of succsFor(pr.wps)) out.push(evaluatePair(s, law, pr, sc));
    }
  }

  // 승인 완료 필요 기한(착공 등) → 공사 제한
  for (const p of permits) {
    if (p.deadline_kind === 'APPROVE' && !permitDone(p) && !['적용 비대상', '적용 제외', '면제'].includes(p.applicability)) {
      out.push({ type: 'RESTRICTION', relation: 'LEGAL', status: p.approval_target && p.approval_required_date && p.approval_target > p.approval_required_date ? 'CONFLICT' : 'OPEN',
        pred: `${p.permit_uid} ${p.name}`, pred_date: p.approval_target, succ: p.milestone_label || '기준 공정', succ_date: p.approval_required_date,
        desc: `${p.milestone_label || '기준 공정'} 전 승인 완료 필요`, law: p.law_ref, permit_id: p.id });
    }
  }
  // Hold Point
  for (const i of insps) {
    if (!i.hold_point || inspDone(i) || i.status === '해당 없음') continue;
    out.push({ type: 'HOLD', relation: 'LEGAL', status: 'OPEN', pred: `${i.insp_uid} ${i.name}`, pred_date: i.planned_date,
      succ: `${MILESTONE_BY_KEY[i.milestone]?.label || '후속 공정'} 이후 공정`, succ_date: i.milestone_date,
      desc: `Hold Point — ${i.hold_restriction || '검사 완료 전 후속 공정 진행 불가'}`, law: i.law_ref, permit_id: i.permit_id, inspection_id: i.id });
  }
  return out;
}

function evaluatePair(s, law, pr, sc) {
  let status = 'OK'; let delay = null;
  if (!pr.date || !sc.date) status = 'UNKNOWN';
  else {
    const need = addCalendarDays(pr.date, Number(s.lag_days || 0));
    if (need > sc.date) { status = 'CONFLICT'; delay = diffDays(need, sc.date); }
  }
  if (status === 'OK' && !pr.done && sc.date && sc.date <= today()) status = 'CONFLICT';
  return {
    type: 'SEQUENCE', seq_id: s.seq_id, relation: s.relation, status, delay_days: delay,
    pred: pr.label, pred_date: pr.date, pred_done: pr.done, succ: sc.label, succ_date: sc.date,
    desc: s.relation_desc, law, restriction: s.relation === 'LEGAL' && sc.milestone === 'START' && !pr.done, permit_id: pr.permit?.id,
  };
}

/* ------------------------------------------------------------------ */
/* 설계 요구조건 도출 (Engineering)                                      */
/* ------------------------------------------------------------------ */
export function deriveDesignRequirements(projectId, userName) {
  const project = get('SELECT * FROM projects WHERE id = ?', projectId);
  const cache = loadMasterCache(project);
  const fluids = new Map(all('SELECT * FROM p_fluid WHERE project_id = ? AND module = ? AND deleted = 0', projectId, 'ENG').map((f) => [f.id, f]));
  const assets = all('SELECT * FROM p_asset WHERE project_id = ? AND module = ? AND deleted = 0', projectId, 'ENG');
  const reqs = activeRows('DESIGN_REQ_DB', cache.opts);
  const warnings = [];
  if (!reqs.length) warnings.push('설계기준 DB(DESIGN_REQ_DB)에 유효한 데이터가 없습니다 — 요구조건이 없는 것이 아니라 도출 불가 상태입니다.');
  const notes = new Map(all('SELECT asset_id, req_id, user_note, confirmed FROM eng_requirement WHERE project_id = ?', projectId).map((r) => [`${r.asset_id}|${r.req_id}`, r]));
  let count = 0;
  tx(() => {
    run('DELETE FROM eng_requirement WHERE project_id = ?', projectId);
    for (const a of assets) {
      const ctx = assetCtx(a, fluids.get(a.fluid_id), cache, project);
      for (const r of reqs) {
        if (r.target_kind && r.target_kind !== 'ANY' && r.target_kind !== a.asset_kind) continue;
        const t = testExpr(r.condition, ctx);
        if (t.result === 'FALSE') continue;
        let value = r.value;
        let missing = t.missing;
        if (t.result === 'TRUE' && r.value_expr) {
          const ev = evalExpr(r.value_expr, ctx);
          if (ev.value === UNKNOWN) { value = null; missing = [...missing, ...ev.missing]; } else value = Number(ev.value);
        }
        const keep = notes.get(`${a.id}|${r.req_id}`);
        run(`INSERT INTO eng_requirement(project_id, asset_id, req_id, category, title, result, requirement_text, value_type, value, value_unit, law_ref, missing, data_class, master_rev, master_snapshot, user_note, confirmed, derived_at)
             VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        projectId, a.id, r.req_id, r.category, r.title, t.result === 'TRUE' && (value != null || r.value_type === 'TEXT' || !r.value_expr) ? '적용' : '추가 정보 필요',
        r.requirement_text, r.value_type, value, r.value_unit, lawLabel(r), JSON.stringify(missing), r.data_class, r._rev, JSON.stringify(r),
        keep?.user_note ?? null, keep?.confirmed ?? 0, now());
        count++;
      }
      // 설계 단계 적용 법령/요구조건 요약 저장 (실행 모듈 참고용)
    }
    for (const a of assets) {
      const rows = all('SELECT title, law_ref FROM eng_requirement WHERE asset_id = ? AND result = ?', a.id, '적용');
      run('UPDATE p_asset SET design_laws = ?, design_requirements_summary = ? WHERE id = ?',
        [...new Set(rows.map((r) => r.law_ref).filter(Boolean))].join('; ') || null,
        rows.map((r) => r.title).join('; ') || null, a.id);
    }
  });
  logHistory({ projectId, entity: 'ENGINEERING', entityId: projectId, action: 'DERIVE', note: `${count}건 도출`, user: userName });
  checkDesignChanges(projectId);
  return { count, warnings };
}

/* ------------------------------------------------------------------ */
/* 설계 ↔ 실행 연계                                                      */
/* ------------------------------------------------------------------ */
export const FLUID_SYNC_FIELDS = ['fluid_uid', 'fluid_code', 'name', 'state', 'mixture', 'composition', 'concentration', 'op_pressure', 'design_pressure', 'pressure_unit', 'op_temp', 'design_temp'];
export const ASSET_SYNC_FIELDS = ['asset_kind', 'tag_no', 'name', 'type_code', 'capacity', 'capacity_unit', 'storage_qty', 'storage_unit', 'handling_qty', 'handling_unit',
  'manufacture_qty', 'manufacture_unit', 'use_qty', 'use_unit', 'op_pressure', 'design_pressure', 'pressure_unit', 'op_temp', 'design_temp', 'nominal_size', 'pipe_install',
  'length_m', 'material', 'roles', 'legal_facility', 'process_unit', 'facility_group', 'inside_site', 'install_env', 'install_location', 'burial_depth_m', 'near_building_m',
  'adjacent_utilities', 'env_notes', 'change_type', 'existing_permit_codes', 'design_laws', 'design_requirements_summary', 'fluid_uid_ref'];

function snapshotOf(entity, row) {
  const fields = entity === 'FLUID' ? FLUID_SYNC_FIELDS : ASSET_SYNC_FIELDS;
  const o = {};
  for (const f of fields) {
    if (f === 'fluid_uid_ref') { o[f] = row.fluid_id ? get('SELECT fluid_uid FROM p_fluid WHERE id = ?', row.fluid_id)?.fluid_uid ?? null : null; continue; }
    o[f] = row[f] ?? null;
  }
  return o;
}

export function importDesignData(projectId, assetIds, userName) {
  const results = { fluids: 0, assets: 0, skipped: [] };
  tx(() => {
    const engAssets = all(`SELECT * FROM p_asset WHERE project_id = ? AND module = 'ENG' AND deleted = 0`, projectId).filter((a) => !assetIds || assetIds.includes(a.id));
    const fluidMap = new Map();
    const ensureFluid = (engFluidId) => {
      if (!engFluidId) return null;
      if (fluidMap.has(engFluidId)) return fluidMap.get(engFluidId);
      const m = get(`SELECT exe_id FROM design_exe_mapping WHERE project_id = ? AND entity = 'FLUID' AND design_id = ?`, projectId, engFluidId);
      if (m && get('SELECT id FROM p_fluid WHERE id = ? AND deleted = 0', m.exe_id)) { fluidMap.set(engFluidId, m.exe_id); return m.exe_id; }
      const f = get('SELECT * FROM p_fluid WHERE id = ?', engFluidId);
      const cols = FLUID_SYNC_FIELDS;
      const r = run(`INSERT INTO p_fluid(project_id, module, ${cols.join(',')}, remarks, design_ref_id, created_at, updated_at, updated_by) VALUES(?, 'EXE', ${cols.map(() => '?').join(',')}, ?, ?, ?, ?, ?)`,
        projectId, ...cols.map((c) => f[c] ?? null), f.remarks, f.id, now(), now(), userName);
      const exeId = Number(r.lastInsertRowid);
      run(`INSERT INTO design_exe_mapping(project_id, entity, design_id, exe_id, imported_snapshot, imported_at, imported_by) VALUES(?, 'FLUID', ?, ?, ?, ?, ?)`,
        projectId, f.id, exeId, JSON.stringify(snapshotOf('FLUID', f)), now(), userName);
      results.fluids++;
      fluidMap.set(engFluidId, exeId);
      return exeId;
    };
    for (const a of engAssets) {
      const m = get(`SELECT exe_id FROM design_exe_mapping WHERE project_id = ? AND entity = 'ASSET' AND design_id = ?`, projectId, a.id);
      if (m && get('SELECT id FROM p_asset WHERE id = ? AND deleted = 0', m.exe_id)) { results.skipped.push(a.tag_no); continue; }
      const fluidId = ensureFluid(a.fluid_id);
      const cols = ASSET_SYNC_FIELDS.filter((c) => c !== 'fluid_uid_ref');
      const r = run(`INSERT INTO p_asset(project_id, module, ${cols.join(',')}, fluid_id, remarks, design_ref_id, created_at, updated_at, updated_by) VALUES(?, 'EXE', ${cols.map(() => '?').join(',')}, ?, ?, ?, ?, ?, ?)`,
        projectId, ...cols.map((c) => a[c] ?? null), fluidId, a.remarks, a.id, now(), now(), userName);
      const exeId = Number(r.lastInsertRowid);
      run(`INSERT INTO design_exe_mapping(project_id, entity, design_id, exe_id, imported_snapshot, imported_at, imported_by) VALUES(?, 'ASSET', ?, ?, ?, ?, ?)`,
        projectId, a.id, exeId, JSON.stringify(snapshotOf('ASSET', a)), now(), userName);
      results.assets++;
    }
  });
  logHistory({ projectId, entity: 'EXECUTION', entityId: projectId, action: 'IMPORT_DESIGN', note: JSON.stringify(results), user: userName });
  return results;
}

export function checkDesignChanges(projectId) {
  const maps = all('SELECT * FROM design_exe_mapping WHERE project_id = ?', projectId);
  for (const m of maps) {
    const table = m.entity === 'FLUID' ? 'p_fluid' : 'p_asset';
    const d = get(`SELECT * FROM ${table} WHERE id = ?`, m.design_id);
    let status = 'SYNCED'; let diff = null;
    if (!d || d.deleted) status = 'DESIGN_DELETED';
    else {
      const snap = snapshotOf(m.entity, d);
      const old = JSON.parse(m.imported_snapshot || '{}');
      const changes = Object.keys(snap).filter((k) => String(snap[k] ?? '') !== String(old[k] ?? '')).map((k) => ({ field: k, imported: old[k] ?? null, design: snap[k] ?? null }));
      if (changes.length) { status = 'DESIGN_CHANGED'; diff = JSON.stringify(changes); }
    }
    if (status !== m.sync_status || diff !== m.diff) run('UPDATE design_exe_mapping SET sync_status = ?, diff = ?, checked_at = ? WHERE id = ?', status, diff, now(), m.id);
  }
}

/** 설계 변경 반영: 담당자 확인 후 실행 데이터 갱신. 기존 승인/검사 이력은 유지하고 관련 인허가 재검토 표시 */
export function acceptDesignChange(projectId, mappingId, userName) {
  const m = get('SELECT * FROM design_exe_mapping WHERE id = ? AND project_id = ?', mappingId, projectId);
  if (!m) return null;
  const table = m.entity === 'FLUID' ? 'p_fluid' : 'p_asset';
  const d = get(`SELECT * FROM ${table} WHERE id = ?`, m.design_id);
  const exe = get(`SELECT * FROM ${table} WHERE id = ?`, m.exe_id);
  tx(() => {
    if (!d || d.deleted) {
      run('UPDATE design_exe_mapping SET sync_status = ?, checked_at = ? WHERE id = ?', 'SYNCED', now(), m.id);
      logHistory({ projectId, entity: m.entity, entityId: m.exe_id, action: 'DESIGN_DELETED_ACK', note: '설계 측 삭제 확인 (실행 데이터는 유지)', user: userName });
    } else {
      const fields = (m.entity === 'FLUID' ? FLUID_SYNC_FIELDS : ASSET_SYNC_FIELDS).filter((f) => f !== 'fluid_uid_ref');
      const changes = JSON.parse(m.diff || '[]');
      for (const c of changes) {
        if (c.field === 'fluid_uid_ref') continue;
        logHistory({ projectId, entity: m.entity, entityId: m.exe_id, action: 'DESIGN_SYNC', field: c.field, before: exe[c.field], after: d[c.field], user: userName });
      }
      run(`UPDATE ${table} SET ${fields.map((f) => `${f} = ?`).join(', ')}, updated_at = ?, updated_by = ? WHERE id = ?`, ...fields.map((f) => d[f] ?? null), now(), userName, m.exe_id);
      if (m.entity === 'ASSET' && d.fluid_id) {
        const fm = get(`SELECT exe_id FROM design_exe_mapping WHERE project_id = ? AND entity = 'FLUID' AND design_id = ?`, projectId, d.fluid_id);
        if (fm) run('UPDATE p_asset SET fluid_id = ? WHERE id = ?', fm.exe_id, m.exe_id);
      }
      run('UPDATE design_exe_mapping SET imported_snapshot = ?, imported_at = ?, imported_by = ?, sync_status = ?, diff = NULL, checked_at = ? WHERE id = ?',
        JSON.stringify(snapshotOf(m.entity, d)), now(), userName, 'SYNCED', now(), m.id);
    }
    const permitIds = m.entity === 'ASSET'
      ? all('SELECT permit_id FROM permit_asset WHERE asset_id = ?', m.exe_id).map((r) => r.permit_id)
      : all('SELECT DISTINCT pa.permit_id FROM permit_asset pa JOIN p_asset a ON a.id = pa.asset_id WHERE a.fluid_id = ?', m.exe_id).map((r) => r.permit_id);
    for (const pid of permitIds) {
      run('UPDATE project_permit SET needs_review = 1, review_reason = ? WHERE id = ?', '설계 변경 반영됨 — 인허가 재판정 및 변경허가 필요 여부 검토', pid);
      logHistory({ projectId, entity: 'PERMIT', entityId: pid, action: 'DESIGN_CHANGE', note: `설계 변경 반영 (${m.entity} ${m.exe_id})`, user: userName });
    }
  });
  return true;
}

export { MILESTONES };
