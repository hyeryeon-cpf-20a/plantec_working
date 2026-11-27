import { coerceField } from './master.js';
import { HttpError } from './auth.js';

/** 프로젝트 데이터 폼 입력 → DB row (화이트리스트 + 형변환) */
export function pickFields(fields, body, { partial = true } = {}) {
  const row = {};
  const errors = [];
  for (const f of fields) {
    if (f.readonly) continue;
    if (partial && !(f.name in body)) continue;
    let v = body[f.name];
    if (f.type === 'multi' && Array.isArray(v)) v = v.join(',');
    let res;
    if (f.type === 'enum') res = v === '' || v == null ? { value: null } : coerceField(f, v);
    else if (f.type === 'fluid') res = v === '' || v == null ? { value: null } : coerceField({ type: 'int' }, v);
    else if (['ref', 'multi', 'longtext'].includes(f.type)) res = coerceField({ type: 'text' }, v);
    else res = coerceField(f, v);
    if (res.error) errors.push(`${f.label}: ${res.error}`);
    else if (res.value == null && f.required && !partial) errors.push(`${f.label}: 필수 항목`);
    else if (res.value == null && f.required && partial && f.name in body) errors.push(`${f.label}: 필수 항목`);
    else row[f.name] = res.value;
  }
  if (errors.length) throw new HttpError(400, errors.join('\n'));
  return row;
}

export function updateSql(table, row, idCol = 'id') {
  const keys = Object.keys(row);
  return { sql: `UPDATE ${table} SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE ${idCol} = ?`, values: keys.map((k) => row[k]) };
}

export function insertSql(table, row) {
  const keys = Object.keys(row);
  return { sql: `INSERT INTO ${table}(${keys.join(',')}) VALUES(${keys.map(() => '?').join(',')})`, values: keys.map((k) => row[k]) };
}

export const ah = (fn) => (req, res, next) => {
  try {
    const r = fn(req, res, next);
    if (r && typeof r.then === 'function') r.catch(next);
  } catch (e) { next(e); }
};

export const jparse = (s, d = null) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };

/**
 * Variable DB(VARIABLE_DEF) 기반 추가 입력값 검증 → JSON 문자열
 * @param targets 입력 대상 (예: ['ASSET','LINE'])
 */
export function pickExt(defs, targets, input, labelPrefix = '') {
  const out = {};
  const errors = [];
  for (const d of defs.filter((x) => targets.includes(x.target))) {
    let v = input?.[d.var_name];
    if (v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)) continue;
    const allowed = d.allowed_values ? String(d.allowed_values).split(',').map((x) => x.trim()).filter(Boolean) : [];
    switch (d.data_type) {
      case 'num': case 'int': {
        const n = Number(String(v).replace(/,/g, ''));
        if (!Number.isFinite(n) || (d.data_type === 'int' && !Number.isInteger(n))) { errors.push(`${labelPrefix}${d.label}: 숫자만 입력${d.unit ? ` (단위 ${d.unit})` : ''}`); continue; }
        v = n; break;
      }
      case 'bool': v = v === true || v === 1 || v === '1' || v === 'Y' || v === 'true'; break;
      case 'enum': v = String(v); if (allowed.length && !allowed.includes(v)) { errors.push(`${labelPrefix}${d.label}: 허용값 아님 (${allowed.join(' / ')})`); continue; } break;
      case 'multi': {
        const list = Array.isArray(v) ? v : String(v).split(',').map((x) => x.trim()).filter(Boolean);
        const bad = allowed.length ? list.filter((x) => !allowed.includes(x)) : [];
        if (bad.length) { errors.push(`${labelPrefix}${d.label}: 허용값 아님 ${bad.join(',')}`); continue; }
        v = list; break;
      }
      case 'date': if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v))) { errors.push(`${labelPrefix}${d.label}: 날짜 형식 YYYY-MM-DD`); continue; } v = String(v); break;
      default: v = String(v);
    }
    out[d.var_name] = v;
  }
  if (errors.length) throw new HttpError(400, errors.join('\n'));
  return Object.keys(out).length ? JSON.stringify(out) : null;
}
