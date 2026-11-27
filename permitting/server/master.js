// Master DB (법령/인허가/유체 등) 공통 CRUD, 형변환, 이력, 버전 관리
import { MASTER_TABLES } from '../shared/schema.js';
import { validate as validateExpr } from '../shared/expr.js';
import { isValidDate } from '../shared/dates.js';
import { all, get, run, now, tx, openHooks, db as openDbRef } from './db.js';
import { DEFAULT_VARIABLES, RESERVED_VAR_NAMES, VAR_NAME_PATTERN } from '../shared/variableDefaults.js';
import { HttpError } from './auth.js';

export function tableDef(name) {
  const def = MASTER_TABLES[name];
  if (!def) throw new HttpError(404, `알 수 없는 DB: ${name}`);
  return def;
}

const TRUE_WORDS = new Set(['1', 'true', 'y', 'yes', 'o', '예', '해당', 'true()', 'v', '●']);
const FALSE_WORDS = new Set(['0', 'false', 'n', 'no', 'x', '아니오', '미해당', '-']);

function unitHint(f, v) {
  if (/^\s*-?[\d.,]+\s*\S+/.test(String(v))) return `단위 오류: 숫자만 입력하세요 (값 '${v}'${f.unit ? `, 이 항목의 단위는 ${f.unit} 고정` : ''})`;
  return null;
}

/** 입력값을 필드 형식으로 변환. { value, error } */
export function coerceField(f, raw) {
  if (raw === undefined || raw === null || (typeof raw === 'string' && raw.trim() === '')) {
    return { value: null };
  }
  let v = raw;
  if (v instanceof Date) v = v.toISOString().slice(0, 10);
  if (typeof v === 'object' && v && 'result' in v) v = v.result; // Excel 수식 셀
  if (typeof v === 'object' && v && 'text' in v) v = v.text;     // Excel 하이퍼링크
  if (typeof v === 'object' && v && 'richText' in v) v = v.richText.map((r) => r.text).join('');
  switch (f.type) {
    case 'int': {
      const n = Number(String(v).replace(/,/g, ''));
      if (!Number.isFinite(n) || !Number.isInteger(n)) return { error: unitHint(f, v) || `정수가 아님: ${v}` };
      return { value: n };
    }
    case 'num': {
      const n = Number(String(v).replace(/,/g, ''));
      if (!Number.isFinite(n)) return { error: unitHint(f, v) || `숫자가 아님: ${v}` };
      return { value: n };
    }
    case 'bool': {
      if (typeof v === 'boolean') return { value: v ? 1 : 0 };
      if (typeof v === 'number') return { value: v ? 1 : 0 };
      const s = String(v).trim().toLowerCase();
      if (TRUE_WORDS.has(s)) return { value: 1 };
      if (FALSE_WORDS.has(s)) return { value: 0 };
      return { error: `예/아니오 값이 아님: ${v}` };
    }
    case 'date': {
      let s = String(v).trim().replace(/[./]/g, '-');
      const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
      if (m) s = `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
      if (!isValidDate(s)) return { error: `날짜 형식 오류(YYYY-MM-DD): ${v}` };
      return { value: s.slice(0, 10) };
    }
    case 'enum': {
      const s = String(v).trim();
      if (f.enum && f.enum.length && !f.enum.includes(s)) return { error: `허용값 아님: ${s} (허용: ${f.enum.join(' / ')})` };
      return { value: s };
    }
    case 'expr': {
      const s = String(v).trim();
      const err = validateExpr(s);
      if (err) return { error: `조건식 오류: ${err}` };
      return { value: s };
    }
    default:
      return { value: String(v).trim() };
  }
}

/** 레코드 전체 검증 (참조 무결성 제외). { row, errors[] } */
export function coerceRow(tableName, input, { partial = false } = {}) {
  const def = tableDef(tableName);
  const row = {};
  const errors = [];
  for (const f of def.fields) {
    if (partial && !(f.name in input)) continue;
    let raw = input[f.name];
    if ((raw === undefined || raw === null || raw === '') && f.default !== undefined && !partial) raw = f.default;
    const { value, error } = coerceField(f, raw);
    if (error) errors.push({ field: f.name, label: f.label, message: error });
    else if (value === null && f.required) errors.push({ field: f.name, label: f.label, message: '필수 항목 누락' });
    else row[f.name] = value;
  }
  return { row, errors };
}

export function refErrors(tableName, row, pendingKeys = {}) {
  const def = tableDef(tableName);
  const errors = [];
  for (const f of def.fields) {
    if (f.type !== 'ref' || row[f.name] == null) continue;
    const refDef = MASTER_TABLES[f.ref];
    const exists = get(`SELECT 1 FROM "${f.ref}" WHERE "${refDef.pk}" = ?`, row[f.name]);
    if (!exists && !(pendingKeys[f.ref] && pendingKeys[f.ref].has(row[f.name]))) {
      errors.push({ field: f.name, label: f.label, message: `참조 ID 오류: ${f.ref}에 '${row[f.name]}' 없음` });
    }
  }
  return errors;
}

export function listMaster(tableName, { q, includeInactive = false, dataClass } = {}) {
  const def = tableDef(tableName);
  let rows = all(`SELECT * FROM "${tableName}" ${includeInactive ? '' : 'WHERE _active = 1'} ORDER BY "${def.pk}"`);
  if (dataClass) rows = rows.filter((r) => r.data_class === dataClass);
  if (q) {
    const s = q.toLowerCase();
    rows = rows.filter((r) => Object.values(r).some((v) => v != null && String(v).toLowerCase().includes(s)));
  }
  return rows;
}

export function getMaster(tableName, key) {
  const def = tableDef(tableName);
  return get(`SELECT * FROM "${tableName}" WHERE "${def.pk}" = ?`, key);
}

function writeHistory(tableName, key, rev, action, before, after, user, importId = null) {
  run(`INSERT INTO master_history(table_name, record_key, rev, action, before, after, user_name, at, import_id)
       VALUES(?,?,?,?,?,?,?,?,?)`, tableName, key, rev, action,
  before ? JSON.stringify(before) : null, after ? JSON.stringify(after) : null, user, now(), importId);
}

/**
 * 생성 또는 수정. expectRev 가 주어지면 버전 충돌 검사.
 * @returns {{action:'insert'|'update'|'unchanged', row}}
 */
export function upsertMaster(tableName, row, userName, { expectRev, importId } = {}) {
  const def = tableDef(tableName);
  const key = row[def.pk];
  if (key == null || key === '') throw new HttpError(400, `${def.pk} 필수`);
  const existing = getMaster(tableName, key);
  if (existing && expectRev != null && Number(expectRev) !== existing._rev) {
    throw new HttpError(409, `버전 충돌: ${key} (현재 rev ${existing._rev}, 요청 rev ${expectRev})`);
  }
  const fields = def.fields.map((f) => f.name);
  if (!existing) {
    const cols = [...fields, '_rev', '_active', '_updated_at', '_updated_by', '_import_id'];
    const vals = [...fields.map((f) => row[f] ?? null), 1, 1, now(), userName, importId ?? null];
    run(`INSERT INTO "${tableName}"(${cols.map((c) => `"${c}"`).join(',')}) VALUES(${cols.map(() => '?').join(',')})`, ...vals);
    const after = getMaster(tableName, key);
    writeHistory(tableName, key, 1, 'INSERT', null, after, userName, importId);
    return { action: 'insert', row: after };
  }
  const changed = fields.filter((f) => f in row && !sameValue(existing[f], row[f]));
  const reactivate = existing._active === 0;
  if (!changed.length && !reactivate) return { action: 'unchanged', row: existing };
  const rev = existing._rev + 1;
  const sets = [...changed.map((f) => `"${f}" = ?`), '_rev = ?', '_active = 1', '_updated_at = ?', '_updated_by = ?', '_import_id = ?'];
  run(`UPDATE "${tableName}" SET ${sets.join(', ')} WHERE "${def.pk}" = ?`,
    ...changed.map((f) => row[f] ?? null), rev, now(), userName, importId ?? null, key);
  const after = getMaster(tableName, key);
  writeHistory(tableName, key, rev, reactivate ? 'REACTIVATE' : 'UPDATE', existing, after, userName, importId);
  return { action: 'update', row: after, changed };
}

export function sameValue(a, b) {
  if ((a === null || a === undefined || a === '') && (b === null || b === undefined || b === '')) return true;
  if (typeof a === 'number' || typeof b === 'number') return Number(a) === Number(b);
  return String(a) === String(b);
}

/** 삭제는 비활성화(이력 보존). 기존 프로젝트 판정 근거는 basis_snapshot 에 보존됨 */
export function deactivateMaster(tableName, key, userName) {
  const def = tableDef(tableName);
  const existing = getMaster(tableName, key);
  if (!existing) throw new HttpError(404, '레코드 없음');
  const rev = existing._rev + 1;
  run(`UPDATE "${tableName}" SET _active = 0, _rev = ?, _updated_at = ?, _updated_by = ? WHERE "${def.pk}" = ?`, rev, now(), userName, key);
  writeHistory(tableName, key, rev, 'DEACTIVATE', existing, { ...existing, _active: 0, _rev: rev }, userName);
}

export function masterHistory(tableName, key) {
  return all('SELECT * FROM master_history WHERE table_name = ? AND record_key = ? ORDER BY id DESC', tableName, key);
}

/**
 * 판정/도출에 사용할 유효 레코드
 * - REAL: 기본은 '검증 완료'만 사용. allowUnverified(프로젝트 설정 "검증 전 데이터 포함 검토 판정")일 때만 미검증·검증 중 포함
 * - TEST: 프로젝트가 테스트 데이터 사용 시에만 (검증 상태 무관, 결과에 TEST 표시)
 * - 폐기, 비활성, 시행일·폐지일 범위 밖 제외
 */
export function activeRows(tableName, { useTest = false, basisDate = null, allowUnverified = false } = {}) {
  const noVerify = MASTER_TABLES[tableName]?.noVerification;
  return all(`SELECT * FROM "${tableName}" WHERE _active = 1`).filter((r) => {
    if (r.verification_status === '폐기') return false;
    if (r.data_class === 'TEST' && !useTest) return false;
    if (r.data_class !== 'TEST' && r.data_class !== 'REAL') return false;
    if (r.data_class === 'REAL' && !noVerify && r.verification_status !== '검증 완료' && !allowUnverified) return false;
    if (basisDate && r.effective_date && r.effective_date > basisDate) return false;
    if (basisDate && r.expiry_date && r.expiry_date <= basisDate) return false;
    return true;
  });
}

export function masterCounts() {
  const out = {};
  for (const name of Object.keys(MASTER_TABLES)) {
    const rows = all(`SELECT data_class, verification_status, COUNT(*) n FROM "${name}" WHERE _active = 1 GROUP BY data_class, verification_status`);
    out[name] = { total: 0, REAL: 0, TEST: 0, verified: 0 };
    for (const r of rows) {
      out[name].total += r.n;
      if (r.data_class === 'REAL') out[name].REAL += r.n;
      if (r.data_class === 'TEST') out[name].TEST += r.n;
      if (r.verification_status === '검증 완료') out[name].verified += r.n;
    }
  }
  return out;
}

/** 법령 버전 스냅샷: 전체 Master 를 JSON 으로 보존 */
export function createLawVersion(label, description, userName, snapshotWriter) {
  return tx(() => {
    const snapshot = {};
    const counts = {};
    for (const name of Object.keys(MASTER_TABLES)) {
      snapshot[name] = all(`SELECT * FROM "${name}"`);
      counts[name] = snapshot[name].length;
    }
    const file = snapshotWriter(snapshot);
    const r = run('INSERT INTO law_version(label, description, created_by, created_at, snapshot_file, counts) VALUES(?,?,?,?,?,?)',
      label, description, userName, now(), file, JSON.stringify(counts));
    return Number(r.lastInsertRowid);
  });
}

/** 표시용 라벨: LAW_DB 이름 + 조문 */
export function lawRef(lawId, article) {
  if (!lawId && !article) return null;
  const law = lawId ? getMaster('LAW_DB', lawId) : null;
  const name = law ? law.law_name : lawId;
  return [name, article].filter(Boolean).join(' ');
}

/** 판정에서 제외되는 REAL 미검증·검증 중 레코드 수 (경고용) */
export function unverifiedCounts() {
  const out = {};
  for (const [t, def] of Object.entries(MASTER_TABLES)) {
    if (def.noVerification || ['SOURCE_HISTORY'].includes(t)) continue;
    const n = get(`SELECT COUNT(*) n FROM "${t}" WHERE _active = 1 AND data_class = 'REAL' AND verification_status IN ('미검증', '검증 중')`).n;
    if (n) out[t] = n;
  }
  return out;
}

/** 테이블별 추가 검증 (업로드·화면 저장 공통). 반환: [{field,label,message}] */
export function extraRowErrors(tableName, row) {
  const e = [];
  const add = (field, message) => e.push({ field, label: MASTER_TABLES[tableName].fields.find((f) => f.name === field)?.label || field, message });
  if (tableName === 'VARIABLE_DEF' && row.var_name != null) {
    if (!VAR_NAME_PATTERN.test(row.var_name)) add('var_name', '영문 소문자로 시작, 소문자·숫자·_ 만 사용 (2~41자)');
    if (RESERVED_VAR_NAMES.includes(row.var_name)) add('var_name', `기본 판정 변수와 이름 중복: ${row.var_name}`);
    if (['enum', 'multi'].includes(row.data_type) && !row.allowed_values) add('allowed_values', 'enum/multi 형식은 허용값 필수');
  }
  for (const [unitF, dayF] of [['offset_unit', 'day_type'], ['processing_unit', 'day_type']]) {
    if (row[unitF] && row[unitF] !== 'DAY' && row[dayF] === 'BUSINESS') add(dayF, '영업일(BUSINESS)은 기간 단위 DAY 에서만 사용 가능');
  }
  if (tableName === 'PERMIT_DEADLINE' && row.milestone === 'PRIOR_APPROVAL' && !row.prior_permit_code) add('prior_permit_code', 'milestone=PRIOR_APPROVAL 이면 선행 인허가 코드 필수');
  return e;
}

/** 기본 판정 변수 등록 (없는 것만 추가, 사용자 수정은 유지) */
function seedVariables() {
  try {
    for (const v of DEFAULT_VARIABLES) {
      if (getMaster('VARIABLE_DEF', v.var_name)) continue;
      const { row } = coerceRow('VARIABLE_DEF', { ...v, data_class: 'REAL', verification_status: '검증 완료', source_ref: 'SYSTEM 기본 입력 항목 정의 (법령 데이터 아님)' });
      upsertMaster('VARIABLE_DEF', row, 'SYSTEM');
    }
  } catch (err) { console.error('[PLANTEC] 기본 판정 변수 등록 실패', err); }
}
openHooks.push(seedVariables);
if (openDbRef) seedVariables(); // DB가 이미 열린 뒤 로드된 경우

/** 활성 판정 변수 정의 */
export function variableDefs() {
  return all(`SELECT * FROM VARIABLE_DEF WHERE _active = 1 AND verification_status <> '폐기' ORDER BY sort_order, var_name`);
}
