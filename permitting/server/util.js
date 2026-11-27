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
