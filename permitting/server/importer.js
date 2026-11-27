// Excel / CSV Import · Export · Template
import ExcelJS from 'exceljs';
import { MASTER_TABLES, MASTER_TABLE_NAMES } from '../shared/schema.js';
import { all, get, run, now, tx } from './db.js';
import { coerceRow, refErrors, extraRowErrors, getMaster, upsertMaster, sameValue, listMaster } from './master.js';
import { HttpError } from './auth.js';
import { invalidateHolidays } from './engine.js';

/** 참조 관계 기준 위상 정렬 (참조되는 테이블 먼저) */
export const TABLE_ORDER = (() => {
  const order = []; const seen = new Set();
  const visit = (t) => {
    if (seen.has(t)) return; seen.add(t);
    for (const f of MASTER_TABLES[t].fields) if (f.type === 'ref' && f.ref !== t) visit(f.ref);
    order.push(t);
  };
  MASTER_TABLE_NAMES.forEach(visit);
  return order;
})();

function typeText(f) {
  const base = { text: '문자', longtext: '긴 문자', int: '정수', num: '숫자', date: '날짜(YYYY-MM-DD)', bool: '예/아니오(Y/N)', enum: '선택값', ref: '참조 ID', expr: '조건식' }[f.type] || f.type;
  return base;
}

export function fieldRows(tableName) {
  return MASTER_TABLES[tableName].fields.map((f) => ({
    field: f.name, label: f.label, type: typeText(f), required: f.required ? 'Y' : '',
    allowed: f.enum ? f.enum.join(' / ') : f.type === 'bool' ? 'Y / N' : '',
    unit: f.unit || '', ref: f.ref ? `${f.ref}.${MASTER_TABLES[f.ref].pk}` : '',
    pk: f.name === MASTER_TABLES[tableName].pk ? 'PK' : '', desc: f.desc || '', meta: f.meta ? '공통 메타' : '',
  }));
}

function styleHeader(row, fill = 'FF1F3A5F') {
  row.eachCell((c) => {
    c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fill } };
    c.alignment = { vertical: 'middle', wrapText: true };
    c.border = { bottom: { style: 'thin', color: { argb: 'FF999999' } } };
  });
}

function colLetter(n) {
  let s = '';
  while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
  return s;
}

function addTableSheet(wb, tableName, rows, listsSheet, listIndex, sheetName) {
  const def = MASTER_TABLES[tableName];
  const ws = wb.addWorksheet(sheetName || tableName, { views: [{ state: 'frozen', ySplit: 2 }] });
  const cols = [...def.fields.map((f) => f.name), '_rev'];
  ws.addRow(cols);
  ws.addRow([...def.fields.map((f) => `${f.label}${f.required ? ' *' : ''}${f.unit ? ` [${f.unit}]` : ''}`), '버전(수정 시 유지)']);
  styleHeader(ws.getRow(1));
  ws.getRow(2).eachCell((c, i) => {
    const f = def.fields[i - 1];
    c.font = { italic: true, color: { argb: 'FF333333' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: f?.required ? 'FFFFE8B3' : 'FFE8EEF5' } };
  });
  for (const r of rows) ws.addRow(cols.map((c) => {
    const f = def.fields.find((x) => x.name === c);
    if (f?.type === 'bool' && r[c] != null) return r[c] ? 'Y' : 'N';
    return r[c] ?? null;
  }));
  ws.columns.forEach((c, i) => { c.width = Math.min(40, Math.max(12, String(cols[i]).length + 4)); });
  // 드롭다운 (LISTS 시트 참조)
  def.fields.forEach((f, i) => {
    const values = f.enum || (f.type === 'bool' ? ['Y', 'N'] : null);
    if (!values || !values.length) return;
    const key = `${tableName}.${f.name}`;
    if (!listIndex.has(key)) {
      const col = listIndex.size + 1;
      listsSheet.getCell(1, col).value = key;
      values.forEach((v, j) => { listsSheet.getCell(j + 2, col).value = v; });
      listIndex.set(key, `LISTS!$${colLetter(col)}$2:$${colLetter(col)}$${values.length + 1}`);
    }
    const letter = colLetter(i + 1);
    ws.dataValidations.add(`${letter}3:${letter}2000`, { type: 'list', allowBlank: true, formulae: [listIndex.get(key)], showErrorMessage: true, errorTitle: '허용값 오류', error: '목록의 값을 선택하세요.' });
  });
  return ws;
}

function addFieldSheet(wb, tables) {
  const ws = wb.addWorksheet('FIELDS');
  ws.addRow(['DB', '필드명', '항목명', '데이터 형식', '필수', 'PK', '허용값', '단위', '참조', '구분', '설명']);
  styleHeader(ws.getRow(1));
  for (const t of tables) for (const f of fieldRows(t)) ws.addRow([t, f.field, f.label, f.type, f.required, f.pk, f.allowed, f.unit, f.ref, f.meta, f.desc]);
  [16, 22, 22, 16, 6, 5, 50, 8, 26, 10, 60].forEach((w, i) => { ws.getColumn(i + 1).width = w; });
}

function addGuideSheet(wb, tables, title) {
  const ws = wb.addWorksheet('GUIDE');
  const lines = [
    title || 'PLANTEC Permitting System — DB Import Template',
    '',
    '1. 각 시트 이름은 DB 명칭(예: PERMIT_MASTER)이며, 1행은 필드명(수정 금지), 2행은 항목명 안내행입니다. 데이터는 3행부터 입력합니다.',
    '2. * 표시 항목은 필수입니다. 노란색 2행 = 필수, 파란색 = 선택.',
    '3. 날짜는 YYYY-MM-DD, 예/아니오는 Y/N, 숫자 칸에는 단위를 쓰지 말고 숫자만 입력합니다 (단위는 항목명 [ ] 참고).',
    '4. data_class: REAL = 실제 검증 법령 데이터, TEST = 테스트 데이터. 테스트 데이터는 프로젝트 설정에서 허용한 경우에만 판정에 사용되며 결과에 TEST로 표시됩니다.',
    '5. 조건식(expr)은 Rule Engine 문법을 따릅니다. 예: fluid.code in [\'NH3\',\'H2\'] and agg.storage_kg >= 1000',
    '6. 기존 데이터를 수정할 때는 Export한 파일의 _rev 값을 유지하세요. _rev가 현재 DB와 다르면 버전 충돌로 반영되지 않습니다.',
    '7. 업로드 시 필수 누락 · ID 중복 · 참조 ID 오류 · 형식/단위/날짜/조건식 오류 · 버전 충돌을 검사하며, 오류가 하나라도 있으면 반영되지 않습니다.',
    '8. 확인되지 않은 법령, 조문, 기한, 처리기간은 입력하지 마십시오. 미확정 분야는 LAW_COVERAGE에 "미조사/조사 중"으로 등록하면 판정 시 "법령 DB 미구축"으로 표시됩니다.',
    '',
    '9. GUIDE · DB_LIST · FIELDS 및 CASE_로 시작하는 시트는 업로드 시 무시됩니다. DB 시트명(예: PERMIT_MASTER)은 변경하지 마십시오.',
    '',
    `포함 DB: ${tables.join(', ')}`,
  ];
  lines.forEach((l) => ws.addRow([l]));
  ws.getColumn(1).width = 140;
  ws.getRow(1).font = { bold: true, size: 14 };
}

/** 요구 항목 → DB 시트 안내 (DB_LIST 시트) */
export const TOPIC_MAP = [
  ['공통 DB', '유체 종류 및 물질 특성', 'FLUID_DB'],
  ['공통 DB', '설비 종류', 'EQUIPMENT_DB'],
  ['공통 DB', '배관 종류', 'PIPING_DB'],
  ['공통 DB', '법령 및 기술기준', 'LAW_DB'],
  ['공통 DB', '법적 시설 분류', 'FACILITY_MASTER'],
  ['공통 DB', '법령별 적용조건 (인허가)', 'PERMIT_APPLICABILITY'],
  ['공통 DB', '법령별 적용조건 (설계기준)', 'DESIGN_REQ_DB (condition 열)'],
  ['공통 DB', '영업일 계산용 공휴일', 'HOLIDAY'],
  ['공통 DB', '법령 조사 범위 · 누락 관리', 'LAW_COVERAGE'],
  ['공통 DB', '법적 근거 검증 이력', 'SOURCE_HISTORY'],
  ['설계 DB', '안전거리 및 이격거리', "DESIGN_REQ_DB (category = '법정 안전거리' / '설비 이격거리')"],
  ['설계 DB', '방폭 및 위험장소', "DESIGN_REQ_DB (category = '방폭 및 위험장소' / '방폭기기 선정')"],
  ['설계 DB', '매설깊이 및 지하매설물 이격거리', "DESIGN_REQ_DB (category = '매설깊이' / '지하매설물 이격거리')"],
  ['설계 DB', '배관 설치기준', "DESIGN_REQ_DB (category = '배관 설치기준')"],
  ['설계 DB', '설비 설치기준', "DESIGN_REQ_DB (category = '설비 설치기준')"],
  ['설계 DB', '재질 및 구조기준', "DESIGN_REQ_DB (category = '재질 및 구조기준')"],
  ['설계 DB', '안전장치', "DESIGN_REQ_DB (category = '안전장치')"],
  ['설계 DB', '환기 및 방출설비', "DESIGN_REQ_DB (category = '환기 및 방출설비')"],
  ['설계 DB', '소방 및 전기안전', "DESIGN_REQ_DB (category = '소방 및 전기안전')"],
  ['설계 DB', '시험 및 검사 기준', "DESIGN_REQ_DB (category = '시험 및 검사 기준')"],
  ['실행 DB', '인허가 종류', 'PERMIT_MASTER'],
  ['실행 DB', '인허가 적용조건', 'PERMIT_APPLICABILITY'],
  ['실행 DB', '법정 제출기한', 'PERMIT_DEADLINE'],
  ['실행 DB', '법정 처리기간', 'PERMIT_PROCESSING_TIME'],
  ['실행 DB', '필요 제출서류', 'PERMIT_DOCUMENT'],
  ['실행 DB', '담당기관', 'PERMIT_AUTHORITY'],
  ['실행 DB', '중간검사 및 완성검사', "PERMIT_INSPECTION (insp_kind = '중간검사' / '완성검사' 등)"],
  ['실행 DB', '시공감리', "PERMIT_INSPECTION (insp_kind = '시공감리')"],
  ['실행 DB', '인허가 선후행 관계', 'PERMIT_SEQUENCE'],
  ['실행 DB', '변경허가 및 변경신고', 'PERMIT_CHANGE_RULE'],
  ['실행 DB', '제외 및 면제조건', 'PERMIT_EXEMPTION'],
  ['실행 DB', '의제처리 조건', 'PERMIT_DEEMED_APPROVAL'],
];

function addDbListSheet(wb, tables) {
  const ws = wb.addWorksheet('DB_LIST');
  ws.addRow(['구분', '입력할 내용', '시트(DB) 및 입력 방법']);
  styleHeader(ws.getRow(1));
  for (const r of TOPIC_MAP) ws.addRow(r);
  ws.addRow([]);
  ws.addRow(['시트명', 'DB 명칭', '설명', '고유 ID(PK) 열', '업로드 순서']);
  styleHeader(ws.getRow(ws.rowCount));
  tables.forEach((t, i) => ws.addRow([t, MASTER_TABLES[t].label, MASTER_TABLES[t].desc, MASTER_TABLES[t].pk, i + 1]));
  [12, 34, 70, 22, 10].forEach((w, i) => { ws.getColumn(i + 1).width = w; });
}

/**
 * @param tables 포함할 DB
 * @param opts.withData 현재 DB 데이터 포함 (Export)
 * @param opts.rows { TABLE: rows[] } 지정 행 포함 (샘플 파일)
 */
export async function buildWorkbook(tables, { withData = false, rows = null, title = null } = {}) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'PLANTEC Permitting System';
  wb.created = new Date();
  addGuideSheet(wb, tables, title);
  if (tables.length > 1) addDbListSheet(wb, tables);
  const lists = wb.addWorksheet('LISTS', { state: 'veryHidden' });
  const listIndex = new Map();
  for (const t of tables) addTableSheet(wb, t, rows ? rows[t] || [] : withData ? listMaster(t, { includeInactive: false }) : [], lists, listIndex);
  addFieldSheet(wb, tables);
  return wb;
}

export async function workbookBuffer(tables, opts) {
  return Buffer.from(await (await buildWorkbook(tables, opts)).xlsx.writeBuffer());
}

/* ------------------------------ CSV ------------------------------ */
export function parseCsv(text) {
  const rows = []; let row = []; let cell = ''; let q = false;
  const s = text.replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"' && s[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => String(x).trim() !== ''));
}

export function toCsv(tableName, rows) {
  const def = MASTER_TABLES[tableName];
  const cols = [...def.fields.map((f) => f.name), '_rev'];
  const esc = (v) => {
    if (v == null) return '';
    const s = String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [cols.join(','), cols.map((c) => esc(def.fields.find((f) => f.name === c)?.label ?? '버전')).join(',')];
  for (const r of rows) lines.push(cols.map((c) => esc(def.fields.find((f) => f.name === c)?.type === 'bool' && r[c] != null ? (r[c] ? 'Y' : 'N') : r[c])).join(','));
  return '﻿' + lines.join('\r\n');
}

/* --------------------------- 파싱 -------------------------------- */
function cellValue(v) {
  if (v == null) return null;
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'object') {
    if ('result' in v) return cellValue(v.result);
    if ('richText' in v) return v.richText.map((r) => r.text).join('');
    if ('text' in v) return v.text;
    if ('error' in v) return null;
  }
  return v;
}

function matrixToRecords(tableName, matrix) {
  const def = MASTER_TABLES[tableName];
  if (!matrix.length) return { records: [], headerErrors: ['빈 시트'] };
  const header = matrix[0].map((h) => String(h ?? '').trim());
  const known = new Set([...def.fields.map((f) => f.name), '_rev']);
  const headerErrors = [];
  const unknown = header.filter((h) => h && !known.has(h));
  if (unknown.length) headerErrors.push(`알 수 없는 열: ${unknown.join(', ')}`);
  if (!header.includes(def.pk)) headerErrors.push(`PK 열(${def.pk}) 없음`);
  let start = 1;
  const labels = def.fields.map((f) => f.label);
  if (matrix[1] && matrix[1].filter((v) => v != null && labels.some((l) => String(v).startsWith(l))).length >= Math.min(2, header.length)) start = 2;
  const records = [];
  for (let i = start; i < matrix.length; i++) {
    const r = matrix[i];
    if (!r || r.every((v) => v == null || String(v).trim() === '')) continue;
    const rec = {};
    header.forEach((h, j) => { if (h) rec[h] = cellValue(r[j]); });
    records.push({ line: i + 1, data: rec });
  }
  return { records, headerErrors };
}

export async function parseUpload(buffer, fileName, tableHint) {
  const ext = fileName.toLowerCase().split('.').pop();
  const sheets = {};
  if (ext === 'csv') {
    if (!tableHint) throw new HttpError(400, 'CSV 업로드는 대상 DB를 선택해야 합니다.');
    sheets[tableHint] = parseCsv(buffer.toString('utf8'));
  } else if (ext === 'xlsx' || ext === 'xlsm') {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer);
    wb.eachSheet((ws) => {
      const name = ws.name.trim().toUpperCase();
      const META_SHEETS = ['GUIDE', 'FIELDS', 'LISTS', 'DB_LIST', 'VERIFY'];
      const isMeta = (n) => META_SHEETS.includes(n.toUpperCase()) || n.toUpperCase().startsWith('CASE_');
      const target = MASTER_TABLES[name] ? name : (tableHint && !isMeta(name) && (name === 'DATA' || wb.worksheets.filter((w) => !isMeta(w.name)).length === 1) ? tableHint : null);
      if (!target) return;
      const m = [];
      ws.eachRow({ includeEmpty: true }, (row, n) => {
        const vals = row.values.slice(1);
        m[n - 1] = vals;
      });
      sheets[target] = m.map((r) => r || []);
    });
    if (!Object.keys(sheets).length) throw new HttpError(400, '인식 가능한 시트가 없습니다. 시트명을 DB 명칭(예: PERMIT_MASTER)으로 하거나 대상 DB를 선택하세요.');
  } else {
    throw new HttpError(400, 'xlsx 또는 csv 파일만 업로드할 수 있습니다.');
  }
  return sheets;
}

/* --------------------------- 검증 -------------------------------- */
export function validateSheets(sheets) {
  const tables = TABLE_ORDER.filter((t) => sheets[t]);
  const parsed = {};
  const pendingKeys = {};
  for (const t of tables) {
    parsed[t] = matrixToRecords(t, sheets[t]);
    pendingKeys[t] = new Set(parsed[t].records.map((r) => String(r.data[MASTER_TABLES[t].pk] ?? '').trim()).filter(Boolean));
  }
  const result = { tables: {}, errorCount: 0 };
  for (const t of tables) {
    const def = MASTER_TABLES[t];
    const { records, headerErrors } = parsed[t];
    const seen = new Map();
    const rows = [];
    const errors = headerErrors.map((m) => ({ line: 1, field: null, message: m }));
    for (const rec of records) {
      const { row, errors: rowErr } = coerceRow(t, rec.data);
      const errs = rowErr.map((e) => ({ line: rec.line, field: e.field, message: `${e.label}: ${e.message}` }));
      const key = row[def.pk];
      if (key != null) {
        if (seen.has(key)) errs.push({ line: rec.line, field: def.pk, message: `고유 ID 중복: '${key}' (${seen.get(key)}행과 중복)` });
        else seen.set(key, rec.line);
      }
      for (const e of [...refErrors(t, row, pendingKeys), ...extraRowErrors(t, row)]) errs.push({ line: rec.line, field: e.field, message: `${e.label}: ${e.message}` });
      if (row.effective_date && row.expiry_date && row.effective_date >= row.expiry_date) errs.push({ line: rec.line, field: 'expiry_date', message: '날짜 오류: 폐지일이 시행일보다 빠름' });
      const existing = key != null ? getMaster(t, key) : null;
      let action = 'insert'; let changed = [];
      if (existing) {
        const rev = rec.data._rev;
        if (rev != null && rev !== '' && Number(rev) !== existing._rev) errs.push({ line: rec.line, field: '_rev', message: `버전 충돌: 파일 rev ${rev}, DB rev ${existing._rev} (다른 사용자가 먼저 수정함)` });
        changed = def.fields.map((f) => f.name).filter((f) => !sameValue(existing[f], row[f]));
        action = changed.length || existing._active === 0 ? 'update' : 'unchanged';
      }
      errors.push(...errs);
      rows.push({ line: rec.line, key, action, changed, before: existing ? Object.fromEntries(changed.map((c) => [c, existing[c]])) : null, row, errors: errs.length });
    }
    result.tables[t] = {
      rows, errors,
      counts: { total: rows.length, insert: rows.filter((r) => r.action === 'insert').length, update: rows.filter((r) => r.action === 'update').length, unchanged: rows.filter((r) => r.action === 'unchanged').length, errors: errors.length },
    };
    result.errorCount += errors.length;
  }
  return result;
}

export function createImportJob(fileName, userName, validation) {
  const r = run('INSERT INTO import_job(table_name, file_name, status, summary, errors, rows, user_name, at) VALUES(?,?,?,?,?,?,?,?)',
    Object.keys(validation.tables).join(','), fileName, validation.errorCount ? 'ERROR' : 'VALIDATED',
    JSON.stringify(Object.fromEntries(Object.entries(validation.tables).map(([t, v]) => [t, v.counts]))),
    JSON.stringify(Object.fromEntries(Object.entries(validation.tables).map(([t, v]) => [t, v.errors]))),
    JSON.stringify(Object.fromEntries(Object.entries(validation.tables).map(([t, v]) => [t, v.rows.map((x) => ({ key: x.key, action: x.action, row: x.row }))]))),
    userName, now());
  return Number(r.lastInsertRowid);
}

export function commitImportJob(jobId, userName) {
  const job = get('SELECT * FROM import_job WHERE id = ?', jobId);
  if (!job) throw new HttpError(404, 'Import 작업 없음');
  if (job.status !== 'VALIDATED') throw new HttpError(400, job.status === 'ERROR' ? '오류가 있는 업로드는 반영할 수 없습니다. 오류를 수정 후 다시 업로드하세요.' : `이미 처리된 작업 (${job.status})`);
  const data = JSON.parse(job.rows);
  const out = {};
  tx(() => {
    for (const t of TABLE_ORDER.filter((x) => data[x])) {
      out[t] = { insert: 0, update: 0, unchanged: 0 };
      for (const r of data[t]) {
        if (r.action === 'unchanged') { out[t].unchanged++; continue; }
        const res = upsertMaster(t, r.row, userName, { importId: jobId });
        out[t][res.action]++;
      }
    }
    run('UPDATE import_job SET status = ?, committed_at = ? WHERE id = ?', 'COMMITTED', now(), jobId);
  });
  if (data.HOLIDAY) invalidateHolidays();
  return out;
}

export function importJobs() {
  return all('SELECT id, table_name, file_name, status, summary, user_name, at, committed_at FROM import_job ORDER BY id DESC LIMIT 100');
}
