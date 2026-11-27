// 법령 DB 구축 키트 생성 + 호환성 검증
//   db-kit/DB_Import_Template.xlsx   실제 법령 데이터 입력용 빈 양식
//   db-kit/DB_Data_Dictionary.xlsx   컬럼별 입력 기준
//   db-kit/DB_Sample_Data.xlsx       TEST 샘플 + 3개 사례 결과(CASE_ 시트) + 검증 결과(VERIFY)
//   db-kit/VERIFICATION.md           검증 로그
// 실행: npm run gen:kit   (임시 DB에서 실제 Import 로직·판정 엔진으로 검증하며 운영 DB는 건드리지 않음)
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import ExcelJS from 'exceljs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'plantec-kit-'));
process.env.PLANTEC_DATA_DIR = tmp;
const root = path.resolve(import.meta.dirname, '..');
const OUT = path.join(root, 'db-kit');
fs.mkdirSync(OUT, { recursive: true });

const { openDb, closeDb, all, get } = await import('../server/db.js');
openDb();
const { ensureAdmin } = await import('../server/auth.js');
ensureAdmin();
const S = await import('../shared/schema.js');
const { MASTER_TABLES, MILESTONES, RULE_VARIABLES } = S;
const { buildWorkbook, workbookBuffer, parseUpload, validateSheets, createImportJob, commitImportJob, TABLE_ORDER, fieldRows, TOPIC_MAP } = await import('../server/importer.js');
const { coerceRow } = await import('../server/master.js');
const { TEST_DATA, createSampleProject } = await import('../server/testdata.js');
const { recalcProject, invalidateHolidays, analyzeConstraints } = await import('../server/engine.js');

const user = { id: 1, username: 'admin', display_name: 'KIT 검증' };
const log = [];
const checks = [];
const check = (name, ok, detail = '') => { checks.push({ name, ok: !!ok, detail }); log.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`); };

function hdr(ws, row = 1, fill = 'FF1F3A5F') {
  ws.getRow(row).eachCell((c) => {
    c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fill } };
    c.alignment = { vertical: 'middle', wrapText: true };
  });
}
function sheet(wb, name, headers, rows, widths) {
  const ws = wb.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.addRow(headers);
  hdr(ws);
  for (const r of rows) ws.addRow(r).alignment = { wrapText: true, vertical: 'top' };
  (widths || headers.map(() => 18)).forEach((w, i) => { ws.getColumn(i + 1).width = w; });
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: headers.length } };
  return ws;
}
const MODULE_OF = (t) => MASTER_TABLES[t].group;

/* ======================================================================
 * 1. DB_Import_Template.xlsx
 * ==================================================================== */
const templateBuf = await workbookBuffer(TABLE_ORDER, { title: 'PLANTEC Permitting System — DB Import Template (실제 법령 데이터 입력용 빈 양식)' });
fs.writeFileSync(path.join(OUT, 'DB_Import_Template.xlsx'), templateBuf);

/* ======================================================================
 * 2. DB_Data_Dictionary.xlsx
 * ==================================================================== */
const PH = '(조사값)';
const EX = {
  'FLUID_DB.fluid_code': 'NH3', 'FLUID_DB.name_ko': '암모니아', 'FLUID_DB.name_en': 'Ammonia', 'FLUID_DB.cas_no': '(CAS 번호)', 'FLUID_DB.formula': 'NH3',
  'FLUID_DB.flammable': 'Y', 'FLUID_DB.toxic': 'Y', 'FLUID_DB.oxidizing': 'N', 'FLUID_DB.hazmat_class': '(조사값) 예: 제4류 제1석유류', 'FLUID_DB.chem_class': '(조사값) 예: 유독물질,사고대비물질', 'FLUID_DB.gas_class': '(조사값) 예: 가연성,독성',
  'EQUIPMENT_DB.equip_type_code': 'TANK-PRESS', 'EQUIPMENT_DB.name_ko': '가압식 저장탱크', 'EQUIPMENT_DB.is_pressure_vessel': 'Y',
  'PIPING_DB.pipe_type_code': 'PIPE-SUPPLY', 'PIPING_DB.name_ko': '가스 공급배관', 'PIPING_DB.material_std': '(재질 규격)',
  'FACILITY_MASTER.facility_code': 'FAC-STORE', 'FACILITY_MASTER.name': '저장시설',
  'LAW_DB.law_id': 'LAW-GAS', 'LAW_DB.law_name': '(법령 정식 명칭)', 'LAW_DB.parent_law_id': 'LAW-GAS (시행규칙 → 상위 법률 ID)', 'LAW_DB.promulgation_no': '(공포 번호)', 'LAW_DB.law_version': '(개정일 또는 차수)', 'LAW_DB.source_url': '(법제처 등 공식 URL)', 'LAW_DB.ministry': '(소관 부처)',
  'DESIGN_REQ_DB.req_id': 'DR-SD-001', 'DESIGN_REQ_DB.title': '저장설비 보호시설 안전거리', 'DESIGN_REQ_DB.condition': "(fluid.flammable or fluid.toxic) and asset.roles contains '저장'", 'DESIGN_REQ_DB.requirement_text': '(조문 요지)', 'DESIGN_REQ_DB.value': `${PH} 숫자만`, 'DESIGN_REQ_DB.value_expr': 'if(asset.storage_kg < 1000, A, B)  ※ A·B는 조사값', 'DESIGN_REQ_DB.value_unit': 'm',
  'PERMIT_AUTHORITY.authority_code': 'AUTH-CITY', 'PERMIT_AUTHORITY.authority_name': '(기관명)',
  'PERMIT_MASTER.permit_code': 'P-GAS-MFG', 'PERMIT_MASTER.permit_name': '(인허가 정식 명칭)', 'PERMIT_MASTER.decree_ref': '(시행령/시행규칙 조문)', 'PERMIT_MASTER.tech_standard': '(기술기준 코드)', 'PERMIT_MASTER.applicant': '사업자',
  'PERMIT_APPLICABILITY.rule_id': 'R-GAS-MFG-01', 'PERMIT_APPLICABILITY.condition': "agg.roles contains '제조' and agg.max_design_pressure >= (조사값)", 'PERMIT_APPLICABILITY.reason_text': '(적용 사유 요지)',
  'PERMIT_EXEMPTION.exemption_id': 'X-PV-01', 'PERMIT_EXEMPTION.condition': 'asset.capacity < (조사값)', 'PERMIT_EXEMPTION.reason_text': '(제외/면제 사유)',
  'PERMIT_CHANGE_RULE.change_rule_id': 'C-GAS-01', 'PERMIT_CHANGE_RULE.condition': "asset.change_type in ['증설','변경']", 'PERMIT_CHANGE_RULE.description': '(변경 사유)',
  'PERMIT_DEEMED_APPROVAL.deemed_id': 'D-01', 'PERMIT_DEEMED_APPROVAL.condition': 'project.industrial_complex == true (비우면 항상)', 'PERMIT_DEEMED_APPROVAL.needs_consultation': 'Y', 'PERMIT_DEEMED_APPROVAL.description': '(의제 근거 요지)',
  'PERMIT_DEADLINE.deadline_id': 'DL-GAS-MFG-01', 'PERMIT_DEADLINE.offset_days': `${PH} 정수`, 'PERMIT_DEADLINE.prior_permit_code': 'P-KGS (milestone=PRIOR_APPROVAL일 때만)',
  'PERMIT_PROCESSING_TIME.proc_id': 'PT-GAS-MFG', 'PERMIT_PROCESSING_TIME.processing_days': `${PH} 정수`,
  'PERMIT_DOCUMENT.doc_code': 'DOC-GAS-MFG-01', 'PERMIT_DOCUMENT.doc_name': '(제출서류명)', 'PERMIT_DOCUMENT.condition': 'fluid.toxic (조건부일 때만)', 'PERMIT_DOCUMENT.default_dept': '공정설계팀', 'PERMIT_DOCUMENT.sort_order': '1',
  'PERMIT_INSPECTION.insp_code': 'I-GAS-MID', 'PERMIT_INSPECTION.insp_name': '(검사명)', 'PERMIT_INSPECTION.condition': "agg.kinds contains 'LINE'", 'PERMIT_INSPECTION.timing_offset_days': `${PH} 정수`, 'PERMIT_INSPECTION.apply_lead_days': `${PH} 정수`, 'PERMIT_INSPECTION.hold_point': 'Y', 'PERMIT_INSPECTION.hold_restriction': '(공사 제한 근거 조문)',
  'PERMIT_SEQUENCE.seq_id': 'S-01', 'PERMIT_SEQUENCE.pred_code': 'P-KGS', 'PERMIT_SEQUENCE.succ_code': 'P-GAS-MFG 또는 START', 'PERMIT_SEQUENCE.lag_days': '0', 'PERMIT_SEQUENCE.relation_desc': '(선후행 근거 요지)',
  'HOLIDAY.holiday_date': '(공휴일 날짜)', 'HOLIDAY.name': '(공휴일 명칭)',
  'LAW_COVERAGE.coverage_id': 'CV-HAZ', 'LAW_COVERAGE.topic': '위험물 제조소·저장소', 'LAW_COVERAGE.trigger_condition': 'fluid.flammable', 'LAW_COVERAGE.db_tables': 'PERMIT_MASTER, PERMIT_APPLICABILITY', 'LAW_COVERAGE.gaps': '(누락 사항)',
  'SOURCE_HISTORY.history_id': 'SH-0001', 'SOURCE_HISTORY.record_key': 'DL-GAS-MFG-01', 'SOURCE_HISTORY.note': '(검증 내용)',
  'DESIGN_REQ_DB.base_facility': '저장설비', 'DESIGN_REQ_DB.target_facility': '(법령상 보호시설 구분)', 'DESIGN_REQ_DB.exception_condition': "asset.install_env == '지하'", 'DESIGN_REQ_DB.exception_text': '(예외 조문 요지)',
  'DESIGN_REQ_DB.relaxation_condition': 'asset.protective_wall == true', 'DESIGN_REQ_DB.relaxation_value': `${PH} 숫자만`, 'DESIGN_REQ_DB.relaxation_value_expr': '(완화 계산식)', 'DESIGN_REQ_DB.relaxation_text': '(완화 조문 요지)',
  'DESIGN_REQ_DB.expert_condition': "not (asset.release_grade == '2차' and asset.ventilation_type == '자연환기')", 'DESIGN_REQ_DB.actual_var': 'asset.burial_depth_m',
  'PERMIT_DEADLINE.condition': "asset.road_crossing == true (비우면 항상)", 'PERMIT_PROCESSING_TIME.condition': "agg.storage_kg >= (조사값) (비우면 항상)",
  'VARIABLE_DEF.var_name': 'road_crossing', 'VARIABLE_DEF.label': '도로 횡단 여부', 'VARIABLE_DEF.unit': 'm (숫자형일 때)', 'VARIABLE_DEF.allowed_values': '평행,교차 (enum/multi일 때)', 'VARIABLE_DEF.ui_group': '매설배관 조건', 'VARIABLE_DEF.description': '(입력 안내)', 'VARIABLE_DEF.sort_order': '10',
  '*.article': '제00조 제0항 / 별표 0', '*.law_id': 'LAW-GAS', '*.permit_code': 'P-GAS-MFG', '*.source_ref': '(법령명 조문, 고시 번호, 개정일)', '*.effective_date': '(시행일)', '*.expiry_date': '(폐지일, 없으면 비움)', '*.remarks': '', '*.description': '(설명)',
};
function example(t, f) {
  const k = `${t}.${f.name}`;
  if (EX[k] !== undefined) return EX[k];
  if (EX[`*.${f.name}`] !== undefined) return EX[`*.${f.name}`];
  if (f.type === 'enum') return f.default ?? f.enum?.[0] ?? '';
  if (f.type === 'bool') return 'Y';
  if (f.type === 'date') return '2027-01-01';
  if (f.type === 'num') return `${PH} 숫자만`;
  if (f.type === 'int') return `${PH} 정수`;
  if (f.type === 'ref') return `${f.ref}의 ${MASTER_TABLES[f.ref].pk} 값`;
  if (f.type === 'expr') return 'fluid.flammable';
  return '';
}
const referencedBy = {};
for (const t of TABLE_ORDER) for (const f of MASTER_TABLES[t].fields) if (f.type === 'ref') (referencedBy[f.ref] ||= []).push(`${t}.${f.name}`);
const EXTRA_REF = {
  'PERMIT_SEQUENCE.pred_code': 'pred_type=PERMIT → PERMIT_MASTER.permit_code / INSPECTION → PERMIT_INSPECTION.insp_code / MILESTONE → 기준공정 코드',
  'PERMIT_SEQUENCE.succ_code': 'succ_type=PERMIT → PERMIT_MASTER.permit_code / INSPECTION → PERMIT_INSPECTION.insp_code / MILESTONE → 기준공정 코드',
  'SOURCE_HISTORY.record_key': 'table_name 으로 지정한 DB의 고유 ID',
  'PERMIT_DEADLINE.milestone': '기준공정 코드 시트 (프로젝트 Work Package 공정일과 연결)',
  'PERMIT_INSPECTION.milestone': '기준공정 코드 시트',
  'PERMIT_DOCUMENT.common_doc_type': '프로젝트 공통 문서함 문서 유형 (자동 연결)',
  'FLUID_DB.fluid_code': '프로젝트 유체(p_fluid.fluid_code) · 조건식 fluid.code',
  'EQUIPMENT_DB.equip_type_code': '프로젝트 설비(p_asset.type_code) · 조건식 asset.type / asset.equip.*',
  'PIPING_DB.pipe_type_code': '프로젝트 배관(p_asset.type_code) · 조건식 asset.type / asset.pipe.*',
  'FACILITY_MASTER.facility_code': '프로젝트 설비·배관(p_asset.legal_facility) · 조건식 asset.legal_facility',
  'PERMIT_MASTER.permit_code': '프로젝트 인허가(project_permit.permit_code) · 사업장/설비 기존 인허가 코드',
  'DESIGN_REQ_DB.req_id': '프로젝트 설계 요구조건(eng_requirement.req_id)',
};
const dictRows = [];
for (const t of TABLE_ORDER) {
  const def = MASTER_TABLES[t];
  for (const f of def.fields) {
    const rr = fieldRows(t).find((x) => x.field === f.name);
    const refs = [f.type === 'ref' ? `→ ${f.ref}.${MASTER_TABLES[f.ref].pk}` : '', EXTRA_REF[`${t}.${f.name}`] || '', f.name === def.pk && referencedBy[t] ? `← 참조됨: ${referencedBy[t].join(', ')}` : ''].filter(Boolean).join('\n');
    dictRows.push([MODULE_OF(t), t, def.label, f.name, f.name === def.pk ? 'PK' : '', f.label + (f.desc ? `\n${f.desc}` : ''), rr.type, f.required ? 'Y' : '', rr.allowed, f.unit || '', example(t, f), refs, f.meta ? '공통 메타' : '']);
  }
}
const dict = new ExcelJS.Workbook();
dict.creator = 'PLANTEC Permitting System';
{
  const ws = dict.addWorksheet('안내');
  [
    'PLANTEC Permitting System — DB 필드 정의서 (Data Dictionary)',
    '',
    '· 이 정의서는 프로그램의 실제 DB 스키마(shared/schema.js)에서 자동 생성되었습니다. 컬럼명은 DB_Import_Template.xlsx 의 1행과 정확히 일치합니다.',
    '· 입력 예시의 "(조사값)"은 실제 법령 조사 후 채울 자리입니다. 이 문서는 어떠한 법령 기준값·조문·기한도 제시하지 않습니다.',
    '· 데이터 형식: 문자 / 긴 문자 / 정수 / 숫자 / 날짜(YYYY-MM-DD) / 예·아니오(Y/N) / 선택값(허용값 중 하나, 대소문자·띄어쓰기 정확히) / 참조 ID / 조건식',
    '· 숫자 칸에는 단위를 쓰지 않습니다. 기준 단위 열의 단위로 환산한 숫자만 입력합니다. (예: 30일 → 30)',
    '· 참조 ID: 참조 대상 DB에 먼저 등록되어 있거나 같은 업로드 파일 안에 있어야 합니다.',
    '· 모든 DB에 공통 메타 열이 있습니다: data_class(REAL/TEST), verification_status, source_ref, effective_date, expiry_date, remarks.',
    '· _rev 열: Export 파일로 수정할 때만 유지합니다. 새로 입력할 때는 비워 둡니다.',
    '',
    '시트: 전체 필드 / 참조 관계 / 기준공정 코드 / 조건식 변수 / 조건식 문법 / 판정 결과 코드 / 요구항목-DB 매핑',
  ].forEach((l) => ws.addRow([l]));
  ws.getColumn(1).width = 150; ws.getRow(1).font = { bold: true, size: 14 };
}
sheet(dict, '전체 필드', ['구분', 'DB명(시트명)', 'DB 설명', '컬럼명', 'PK', '한글 설명', '데이터 형식', '필수', '허용 입력값', '기준 단위', '입력 예시', '다른 DB와의 참조 관계', '비고'],
  dictRows, [9, 24, 20, 22, 5, 40, 13, 6, 40, 9, 34, 46, 10]);
const relRows = [];
for (const t of TABLE_ORDER) for (const f of MASTER_TABLES[t].fields) if (f.type === 'ref') relRows.push([t, f.name, f.ref, MASTER_TABLES[f.ref].pk, f.required ? '필수' : '선택', 'Master DB 참조 (업로드 시 참조 ID 검증)']);
for (const [k, v] of Object.entries(EXTRA_REF)) { const [t, c] = k.split('.'); relRows.push([t, c, '', '', '', v]); }
for (const r of [
  ['p_fluid (프로젝트 유체)', 'fluid_code', 'FLUID_DB', 'fluid_code', '선택', '프로젝트 데이터 → Master'],
  ['p_asset (프로젝트 설비/배관)', 'type_code', 'EQUIPMENT_DB / PIPING_DB', 'equip_type_code / pipe_type_code', '선택', '프로젝트 데이터 → Master'],
  ['p_asset', 'legal_facility', 'FACILITY_MASTER', 'facility_code', '선택', '프로젝트 데이터 → Master'],
  ['p_asset', 'fluid_id', 'p_fluid', 'id (Fluid ID)', '선택', '설비/배관 ↔ 유체'],
  ['p_asset (EXE)', 'design_ref_id', 'p_asset (ENG)', 'id', '', '설계 ↔ 실행 연계 (DESIGN_EXE_MAPPING)'],
  ['wp_asset', 'wp_id / asset_id', 'work_package / p_asset', 'id', '', 'Work Package ↔ 설비/배관'],
  ['project_permit', 'permit_code', 'PERMIT_MASTER', 'permit_code', '', '판정 결과 인허가 건'],
  ['permit_asset / permit_wp', 'permit_id', 'project_permit', 'id', '', '인허가 ↔ 설비/배관 · Work Package'],
  ['permit_doc_item', 'doc_code', 'PERMIT_DOCUMENT', 'doc_code', '', '제출서류 체크리스트'],
  ['project_inspection', 'insp_code', 'PERMIT_INSPECTION', 'insp_code', '', '검사·감리 일정'],
  ['eng_requirement', 'req_id', 'DESIGN_REQ_DB', 'req_id', '', '설계 요구조건 도출 결과'],
]) relRows.push(r);
sheet(dict, '참조 관계', ['DB(시트)', '컬럼', '참조 대상 DB', '참조 대상 ID 컬럼', '필수', '설명'], relRows, [30, 22, 26, 28, 7, 60]);
const { DEFAULT_VARIABLES } = await import('../shared/variableDefaults.js');
sheet(dict, '판정 변수(기본 제공)', ['판정 변수명 (var_name)', '조건식 사용', '입력 대상', '항목명', '형식', '기준 단위', '허용값', '화면 그룹', '설명'],
  DEFAULT_VARIABLES.map((v) => [v.var_name, `${v.target === 'FLUID' ? 'pf' : v.target === 'PROJECT' ? 'project' : 'asset'}.${v.var_name}`, v.target, v.label, v.data_type, v.unit || '', v.allowed_values || '', v.ui_group, v.description || '']),
  [26, 32, 11, 30, 8, 9, 40, 18, 50]);
sheet(dict, '기간·경계 코드', ['컬럼', '값', '의미'], [
  ['offset_unit / processing_unit', 'DAY', '일 (day_type 에 따라 달력일/영업일)'], ['offset_unit / processing_unit', 'MONTH', '개월 — 말일 보정 (예: 3/31 − 1개월 = 2/28)'], ['offset_unit / processing_unit', 'YEAR', '년 (12개월)'],
  ['day_type', 'CALENDAR', '달력일'], ['day_type', 'BUSINESS', '영업일: 토·일 및 HOLIDAY 제외 (DAY 단위에서만 허용)'],
  ['requirement_kind', 'SUBMIT', '기준일까지 제출'], ['requirement_kind', 'APPROVE', '기준일까지 승인(수리) 완료'],
  ['boundary (PERMIT_DEADLINE)', 'BY_DATE', '산정일 당일까지 완료 가능 ("~까지")'], ['boundary (PERMIT_DEADLINE)', 'BEFORE_EVENT', '기준 행위 개시 전 완료 ("착공 전", "사용 개시 전") → 산정일의 전일(영업일이면 직전 영업일)까지'],
  ['boundary (PERMIT_SEQUENCE)', 'BEFORE_EVENT', '후행은 선행 완료 다음 날부터 가능 (기본값)'], ['boundary (PERMIT_SEQUENCE)', 'BY_DATE', '선행 완료 당일 후행 가능'],
  ['end_on_holiday', 'NONE', '휴일이어도 그대로'], ['end_on_holiday', 'NEXT_BUSINESS', '기한일이 휴일이면 다음 영업일'], ['end_on_holiday', 'PREV_BUSINESS', '기한일이 휴일이면 직전 영업일'],
  ['value_type (DESIGN_REQ_DB)', 'MIN / MAX / EQ / TEXT', '이상 / 이하 / 일치 / 문장'], ['value_type (DESIGN_REQ_DB)', 'EXPERT', '전문 계산 필요 — 기준값을 출력하지 않고 "전문 검토 필요"'],
  ['verification_status', '검증 완료', 'REAL 데이터는 이 상태일 때만 운영 판정에 사용'], ['verification_status', '미검증 / 검증 중', '판정 제외 + 경고 (프로젝트 설정 "검증 전 데이터 포함" 시 검토용으로만 사용, 결과에 "미검증 포함")'],
], [30, 26, 80]);
sheet(dict, '기준공정 코드', ['코드 (milestone 입력값)', '의미', 'Work Package 공정일 필드'], MILESTONES.map((m) => [m.key, m.label, m.wpField || (m.key === 'PRIOR_APPROVAL' ? '(prior_permit_code 로 지정한 선행 인허가의 승인일)' : '(인허가 증명서 유효기간)')]), [24, 22, 50]);
sheet(dict, '조건식 변수', ['변수', '설명', '기준 단위 / 비고'], RULE_VARIABLES.map(([k, d]) => [k, d, /pressure/.test(k) ? 'MPa(게이지) — 입력 단위(kPa·bar·kgf/cm2)는 자동 환산' : /temp/.test(k) ? '°C' : /_kg/.test(k) ? 'kg (ton 입력 시 ×1000 환산)' : /_m3/.test(k) ? 'm3 (L 입력 시 ÷1000)' : /concentration/.test(k) ? 'wt%' : /nominal_size/.test(k) ? 'mm' : /length_m|depth|near_building/.test(k) ? 'm' : '']), [46, 60, 40]);
sheet(dict, '조건식 문법', ['구분', '문법', '의미', '예시'], [
  ['비교', '>=', '이상', 'asset.design_pressure >= 1'], ['비교', '<=', '이하', 'asset.design_pressure <= 1'], ['비교', '>', '초과', 'asset.design_pressure > 1'], ['비교', '<', '미만', 'asset.design_pressure < 1'],
  ['비교', '== / !=', '같음 / 다름 (문자는 작은따옴표)', "asset.pipe_install == '지하매설'"],
  ['논리', 'and / or / not ( )', '그리고 / 또는 / 아님, 괄호로 우선순위', "(fluid.flammable or fluid.toxic) and not (asset.inside_site == true)"],
  ['목록', "in [ ... ] / not in [ ... ]", '목록 중 하나', "fluid.code in ['NH3', 'H2']"],
  ['목록', 'contains', '목록·쉼표 문자열에 포함', "asset.roles contains '저장'"],
  ['함수', 'exists(x)', '값이 입력되어 있는지 (UNKNOWN 방지)', 'exists(asset.capacity)'],
  ['함수', 'coalesce(a, b)', '앞의 값이 없으면 다음 값', 'coalesce(asset.op_pressure, pf.op_pressure)'],
  ['함수', 'if(조건, 참값, 거짓값)', '구간별 기준값', 'if(asset.storage_kg < A, X, Y)'],
  ['함수', 'min / max / round(x, 자릿수) / floor / ceil / abs', '수학', 'round(asset.design_pressure * K, 2)'],
  ['함수', 'sqrt / cbrt / pow(x, y)', '제곱근 / 세제곱근 / 거듭제곱 (안전거리 계산식)', 'K * cbrt(asset.storage_kg)'],
  ['연산', '+ - * /', '사칙연산', 'agg.storage_kg / 1000'],
  ['3치 논리', '(값 없음) → UNKNOWN', '판정 "추가 정보 필요" — 비대상 아님', 'agg.storage_kg 미입력 시 UNKNOWN'],
], [10, 34, 44, 50]);
sheet(dict, '판정 결과 코드', ['구분', '값', '의미'], [
  ...S.APPLICABILITY.map((v) => ['인허가 판정 상태', v, ({ '적용 대상': '조건 충족', '적용 비대상': '조건 불충족 (판단 근거만 기록)', '적용 제외': 'PERMIT_EXEMPTION result=적용 제외', '면제': 'PERMIT_EXEMPTION result=면제', '추가 정보 필요': '조건식 변수 미입력(UNKNOWN)', '전문 검토 필요': 'PERMIT_APPLICABILITY result 값', '관할기관 협의 필요': 'PERMIT_APPLICABILITY result 값', '법령 DB 미구축': 'LAW_COVERAGE 미완료 분야 또는 적용조건 DB 없음', '의제처리 검토': 'PERMIT_DEEMED_APPROVAL 충족' })[v]]),
  ['설계 요구조건', '적용', '조건 충족, 기준값 산정'], ['설계 요구조건', '추가 정보 필요', '조건식 또는 기준값 계산식 변수 미입력'],
  ['일정 산정', 'OK / 일부 산정 / 산정 불가 / 해당 없음', '법정 기한·처리기간 DB 및 기준 공정일 입력 여부에 따름'],
], [16, 34, 60]);
sheet(dict, '요구항목-DB 매핑', ['구분', '입력할 내용', '시트(DB) 및 입력 방법'], TOPIC_MAP, [10, 34, 70]);
await dict.xlsx.writeFile(path.join(OUT, 'DB_Data_Dictionary.xlsx'));

/* ======================================================================
 * 3. DB_Sample_Data.xlsx — 실제 Import 경로로 검증
 * ==================================================================== */
const T = { data_class: 'TEST', verification_status: '미검증', source_ref: '테스트용 가상 데이터 (실제 법령 아님)', remarks: '⚠ 테스트 데이터 — 실제 법령 아님' };
const sampleRows = {};
for (const [t, rows] of Object.entries(TEST_DATA)) {
  sampleRows[t] = rows.map((r) => {
    const { row, errors } = coerceRow(t, { ...r, ...T });
    if (errors.length) throw new Error(`샘플 데이터 오류 ${t}: ${JSON.stringify(errors)}`);
    return row;
  });
}
for (const t of TABLE_ORDER) check(`샘플 데이터 행 수: ${t}`, (sampleRows[t] || []).length >= 3, `${(sampleRows[t] || []).length}행`);

async function upload(buf, name) {
  const v = validateSheets(await parseUpload(buf, name, null));
  const job = createImportJob(name, user.display_name, v);
  return { v, job };
}

// (1) 빈 양식 업로드
{
  const { v } = await upload(templateBuf, 'DB_Import_Template.xlsx');
  const total = Object.values(v.tables).reduce((a, x) => a + x.counts.total, 0);
  check('빈 Import Template 업로드: 오류 0, 데이터 0행', v.errorCount === 0 && total === 0, `인식 시트 ${Object.keys(v.tables).length}개`);
  check('Import Template 시트 = 전체 Master DB', Object.keys(v.tables).length === TABLE_ORDER.length);
}
// (2) 샘플 업로드 → 반영
const sampleWb0 = await workbookBuffer(TABLE_ORDER, { rows: sampleRows });
{
  const { v, job } = await upload(sampleWb0, 'DB_Sample_Data.xlsx');
  check('샘플 데이터 업로드 검증 오류 0', v.errorCount === 0, v.errorCount ? JSON.stringify(Object.values(v.tables).flatMap((x) => x.errors).slice(0, 3)) : '');
  const res = commitImportJob(job, user.display_name);
  for (const t of TABLE_ORDER) check(`샘플 반영 신규 등록: ${t}`, res[t]?.insert === sampleRows[t].length, `${res[t]?.insert}건`);
}
invalidateHolidays();

// (3) 샘플 프로젝트 → 설계 도출 · 판정 · 반영 · 일정
const pid = createSampleProject(user);
const caseOf = (tag) => (/NH3|TK-10/.test(tag) ? 'C 암모니아 취급설비' : /H2|V-20/.test(tag) ? 'A 수소 저장설비' : /NG/.test(tag) ? 'B 도시가스 지하 매설배관' : '-');
const permits = all('SELECT * FROM project_permit WHERE project_id = ? ORDER BY permit_uid', pid);
const permitCase = (p) => {
  const tags = all('SELECT a.tag_no FROM p_asset a JOIN permit_asset pa ON pa.asset_id = a.id WHERE pa.permit_id = ?', p.id).map((x) => x.tag_no);
  const cs = [...new Set(tags.map(caseOf))].filter((c) => c !== '-');
  return { tags: tags.join(', '), case: cs.length === 1 ? cs[0] : cs.length ? `사업장 공통 (${cs.join(' / ')})` : '사업장 공통' };
};
const byCode = (c) => permits.filter((p) => p.permit_code === c);
const reqs = all(`SELECT r.*, a.tag_no FROM eng_requirement r JOIN p_asset a ON a.id = r.asset_id WHERE r.project_id = ? ORDER BY a.tag_no, r.category`, pid);
check('[A 수소] 수소 저장설비 안전거리 (압력 구간 if) 10 m', reqs.some((r) => r.tag_no === 'V-201' && r.req_id === 'TEST-DR-SD-02' && r.value === 10));
check('[A 수소] 수소 저장설비 설치 신고 — 적용 대상', byCode('TEST-P-H2-STORE')[0]?.applicability === '적용 대상');
check('[A 수소] 설치일 14일 전 승인 필요 → 06-26(토) → 직전 영업일 2027-06-25 (end_on_holiday)', byCode('TEST-P-H2-STORE')[0]?.approval_required_date === '2027-06-25');
check('[A 수소] V-203 부피 단위(Nm3) → 수소 합산 불완전 → "추가 정보 필요" (비대상 아님)', byCode('TEST-P-H2-LARGE')[0]?.applicability === '추가 정보 필요');
check('[A 수소] 착공일이 법정기한 준수 불가 → "착공일 조정 필요" + 재조정안', (() => { const k = byCode('TEST-P-KGS').find((p) => p.unit_label.includes('H2')); return k?.adjust_status === '착공일 조정 필요' && JSON.parse(k.adjust_proposal)[0].field === 'start_date'; })());
check('[A 수소] MAWP 변수로 내압시험 압력 산정 (V-203: 22 × 1.5 = 33)', reqs.some((r) => r.tag_no === 'V-203' && r.req_id === 'TEST-DR-TI-01' && r.value === 33));
check('[A 수소] 압력용기 면제 (V-202 내용적 0.02 m3)', permits.some((p) => p.permit_code === 'TEST-P-PV' && p.unit_label === 'V-202' && p.applicability === '면제'));
check('[B 도시가스] 매설깊이 1.2 m → 보호판 완화 0.9 m, 계획 1.2 m 적합', reqs.some((r) => r.tag_no === '4"-NG-3001' && r.req_id === 'TEST-DR-BD-01' && r.value === 0.9 && r.compliance === '적합'));
check('[B 도시가스] 차량 통행 도로 횡단 1.5 m, 계획 1.2 m 부적합', reqs.some((r) => r.tag_no === '4"-NG-3001' && r.req_id === 'TEST-DR-BD-04' && r.value === 1.5 && r.compliance === '부적합'));
check('[B 도시가스] 교차 수직 이격 0.3 m (계획 0.5 적합) / 평행 수평 1.0 m (계획 0.8 부적합)', reqs.some((r) => r.req_id === 'TEST-DR-BD-03' && r.compliance === '적합') && reqs.some((r) => r.req_id === 'TEST-DR-BD-05' && r.compliance === '부적합'));
check('[B 도시가스] 도로 횡단 → 조건별 처리기간 10영업일 적용', byCode('TEST-P-CITY-PLAN')[0]?.legal_processing_days === 10);
check('[A 수소] 철도 횡단 매설배관 → 전문 검토 필요 (값 미출력)', reqs.some((r) => r.tag_no === '1"-H2-2001' && r.req_id === 'TEST-DR-BD-06' && r.result === '전문 검토 필요' && r.value == null));
check('[B 도시가스] 공사계획 신고 — 착공 7영업일 전 제출 2027-04-05', byCode('TEST-P-CITY-PLAN')[0]?.legal_deadline === '2027-04-05');
check('[B 도시가스] 도로점용 — 의제처리 검토 (산업단지 조건)', byCode('TEST-P-ROAD')[0]?.applicability === '의제처리 검토');
const cityInsp = all('SELECT * FROM project_inspection WHERE permit_id = ?', byCode('TEST-P-CITY-PLAN')[0].id);
check('[B 도시가스] 매설 전 중간검사 2027-05-18 Hold Point', cityInsp.some((i) => i.insp_code === 'TEST-I-CITY-MID' && i.planned_date === '2027-05-18' && i.hold_point === 1));
check('[C 암모니아] 안전거리 계산식 TK-101(25 ton) 17.4 m, 계획 20 m 적합', reqs.some((r) => r.tag_no === 'TK-101' && r.req_id === 'TEST-DR-SD-01' && r.value === 17.4 && r.compliance === '적합'));
check('[C 암모니아] TK-102 방호벽 완화 16 → 8 m', reqs.some((r) => r.tag_no === 'TK-102' && r.req_id === 'TEST-DR-SD-01' && r.value === 8));
check('[C 암모니아] TK-102 1차 누출·인공환기 → 위험장소 범위 "전문 검토 필요" (반경 미출력)', reqs.some((r) => r.tag_no === 'TK-102' && r.req_id === 'TEST-DR-EX-02' && r.result === '전문 검토 필요' && r.value == null));
check('[C 암모니아] 암모니아수(25 wt%) 성분 포함 합산 → 화학 예방계획서 적용', byCode('TEST-P-CHEM-PLAN')[0]?.applicability === '적용 대상');
check('[C 암모니아] 조건별 기한 중 개월 단위(2개월 전) 적용 → 2027-03-01', byCode('TEST-P-CHEM-PLAN')[0]?.legal_deadline === '2027-03-01');
check('[C 암모니아] 규정량 대비 비율 합산(ratio_sum) → PSM 적용', byCode('TEST-P-PSM')[0]?.applicability === '적용 대상');
check('[C 암모니아] 농도 조건 재질 제한 (99.5 wt%)', reqs.some((r) => r.tag_no === 'TK-101' && r.req_id === 'TEST-DR-MT-01'));
check('[C 암모니아] 2차 누출·자연환기·고희석 단순 조건에서만 위험장소 4.5 m', reqs.some((r) => r.tag_no === 'TK-101' && r.req_id === 'TEST-DR-EX-02' && r.value === 4.5));
check('[C 암모니아] 저장소 허가 시설 단위 1건 통합 (TK-101+102)', byCode('TEST-P-GAS-STORE').length === 1);
check('[C 암모니아] 사업장 PSM 적용 (NH3·H2 규정량 비율 합산 ≥ 1, 가상 규정량)', byCode('TEST-P-PSM')[0]?.applicability === '적용 대상');
check('[C 암모니아] 제조허가 "착공 전" 승인(BEFORE_EVENT) → 착공 05-01 전일 2027-04-30', byCode('TEST-P-GAS-MFG')[0]?.approval_required_date === '2027-04-30');
check('[공통] 의제처리는 상위 인허가와 같은 단위에만 (H2 시설 저장소 허가는 의제 아님)', byCode('TEST-P-GAS-STORE').filter((p) => p.applicability === '의제처리 검토').length === 1);
check('[공통] 위험물 분야 "법령 DB 미구축" 표시', permits.some((p) => p.applicability === '법령 DB 미구축' && p.name.includes('위험물')));
check('[공통] 정기검사 기준 공정 미등록 → 일정 산정 불가', get(`SELECT schedule_status s FROM project_inspection WHERE insp_code = 'TEST-I-MFG-REG' AND project_id = ?`, pid)?.s === '산정 불가');

// (4) 결과 CASE 시트 작성
const sampleWb = await buildWorkbook(TABLE_ORDER, { rows: sampleRows, title: 'PLANTEC — DB Sample Data (⚠ TEST 가상 데이터 · 실제 법령 아님 · 운영 DB에 반영 금지)' });
const fluids = all(`SELECT * FROM p_fluid WHERE project_id = ? AND module = 'EXE' ORDER BY fluid_uid`, pid);
const assets = all(`SELECT a.*, f.fluid_uid, f.fluid_code, (SELECT group_concat(w.wp_code) FROM wp_asset wa JOIN work_package w ON w.id = wa.wp_id WHERE wa.asset_id = a.id) wps FROM p_asset a LEFT JOIN p_fluid f ON f.id = a.fluid_id WHERE a.project_id = ? AND a.module = 'EXE' ORDER BY a.tag_no`, pid);
const wps = all('SELECT * FROM work_package WHERE project_id = ? ORDER BY wp_code', pid);
sheet(sampleWb, 'CASE_00_안내', ['항목', '내용'], [
  ['⚠ 주의', '이 파일의 모든 데이터는 기능 검증용 가상 데이터입니다 (키 TEST-, 명칭 [TEST], data_class=TEST). 실제 법령·기준값·기한이 아닙니다.'],
  ['업로드', 'DB 시트(FLUID_DB … SOURCE_HISTORY)만 업로드되며 CASE_ / VERIFY 시트는 무시됩니다. TEST 데이터는 프로젝트 설정 "테스트 법령 데이터 사용"이 켜진 프로젝트에서만 판정에 쓰입니다.'],
  ['사례 A', '수소 저장설비 — V-201 수소 저장용기(150 kg, 9.5 MPa), V-202 샘플링 용기(실내, 0.02 m3), V-203 수소 튜브(3000 Nm3, MAWP 22 MPa), 1"-H2-2001 사업소 내 매설배관(철도 인입선 횡단) / WP-004·WP-003'],
  ['사례 B', '도시가스 지하 매설배관 — 4"-NG-3001 사업소 밖 지하매설 PE 100 mm, 설계 0.8 MPa / WP-001'],
  ['사례 C', '암모니아 취급설비 — TK-101(25 ton, 2차 누출·자연환기)·TK-102(10 ton, 1차 누출·방호벽) 저장탱크, TK-103 암모니아수(8 ton, NH3 25 wt% 혼합물), 2"-NH3-1001 이송배관 / WP-002'],
  ['검토 반영 기능', '혼합물 성분 합산(TK-103 암모니아수 25 wt%) · 부피 단위 합산 불완전(V-203 Nm3) · 매설 조건 변수(도로·횡단·평행/교차·수평/수직·보호판) · 측정 기준점·예외·완화·계획값 적합성 · 방폭 누출등급/환기/희석 및 전문 검토 · MAWP·기준온도 압력 · 조건별·개월 단위 기한 · "착공 전" 경계 · 휴일 처리 · 착공일 조정 재조정안(WP-003)'],
  ['흐름', 'FLUID_DB·EQUIPMENT_DB·PIPING_DB → 프로젝트 유체/설비/배관 입력(CASE_01) → WP 공정일(CASE_02) → DESIGN_REQ_DB 조건식 → 설계 요구조건(CASE_03) → PERMIT_APPLICABILITY/EXEMPTION/DEEMED/LAW_COVERAGE → 판정(CASE_04) → PERMIT_DEADLINE/PROCESSING_TIME → 일정(CASE_05) → PERMIT_DOCUMENT → 서류(CASE_06) → PERMIT_INSPECTION → 검사(CASE_07) → PERMIT_SEQUENCE → 선후행·Hold(CASE_08) → 일정 재조정안(CASE_09)'],
  ['생성 방법', 'npm run gen:kit — 이 파일의 DB 시트를 실제 Import 로직으로 임시 DB에 업로드한 뒤 판정 엔진으로 계산한 결과입니다 (VERIFY 시트 참고).'],
], [14, 140]);
const extText = (e) => Object.entries(JSON.parse(e || '{}')).map(([k, v]) => `${k}=${Array.isArray(v) ? v.join('/') : v === true ? 'Y' : v === false ? 'N' : v}`).join('\n');
const compText = (fid) => all('SELECT * FROM p_fluid_component WHERE fluid_id = ? ORDER BY sort_order', fid).map((c) => `${c.component_code || c.component_name} ${c.wt_pct}wt%`).join(', ');
sheet(sampleWb, 'CASE_01_입력_유체설비', ['사례', '구분', 'ID', '명칭', '종류(DB 코드)', '유체', '저장량', '설계압력', '농도·혼합 성분', '설치형태', '사업소 내', '설치환경', '시설 역할', '법적 시설 단위', 'Work Package', 'Variable DB 추가 판정 변수'],
  [...fluids.map((f) => [caseOf(f.fluid_code), '유체', f.fluid_uid, f.name, f.fluid_code, '', '', `${f.design_pressure ?? ''} ${f.pressure_unit}`, compText(f.id) || (f.concentration != null ? `${f.concentration} wt%` : ''), '', '', '', '', '', '', extText(f.ext)]),
    ...assets.map((a) => [caseOf(a.tag_no), a.asset_kind === 'LINE' ? '배관' : '설비', a.tag_no, a.name, a.type_code, `${a.fluid_uid} ${a.fluid_code}`, a.storage_qty != null ? `${a.storage_qty} ${a.storage_unit}` : '', a.design_pressure != null ? `${a.design_pressure} ${a.pressure_unit}` : '(유체값)', '', a.pipe_install || '', a.inside_site == null ? '' : a.inside_site ? 'Y' : 'N', a.install_env || '', a.roles || '', a.facility_group || '', a.wps || '', extText(a.ext)])],
  [22, 6, 14, 22, 16, 16, 10, 12, 22, 10, 8, 9, 12, 14, 10, 50]);
sheet(sampleWb, 'CASE_02_WP_공정일', ['WP', '공사명', '착공(START)', '제작(FABRICATION)', '설치(INSTALLATION)', '용접(WELDING)', '매설(BURIAL)', '내압시험(PRESSURE_TEST)', '공사완료(COMPLETION)', '사용개시(USE_START)'],
  wps.map((w) => [w.wp_code, w.name, w.start_date, w.fabrication_date, w.installation_date, w.welding_date, w.burial_date, w.pressure_test_date, w.completion_date, w.use_start_date]), [8, 26, 12, 12, 12, 12, 12, 14, 14, 14]);
sheet(sampleWb, 'CASE_03_설계_요구조건', ['사례', 'Tag/Line', '분류', '요구조건 ID (DESIGN_REQ_DB)', '요구조건', '적용 조건식', '기준값 계산식', '판정', '기준값', '단위', '측정 기준', '계획값 적합성', '예외·완화·전문검토 비고', '필요 정보', '근거'],
  reqs.map((r) => { const m = JSON.parse(r.master_snapshot); const d = JSON.parse(r.detail || '{}'); return [caseOf(r.tag_no), r.tag_no, r.category, r.req_id, r.title, m.condition, m.value_expr || (m.value ?? ''), r.result, r.value ?? '', r.value_unit || '',
    [d.base_facility && d.target_facility ? `${d.base_facility} ↔ ${d.target_facility}` : '', d.measure_from && d.measure_to ? `${d.measure_from} → ${d.measure_to}` : '', d.measure_method || ''].filter(Boolean).join(' · '),
    r.compliance ? `${r.compliance}${r.actual_value != null ? ` (계획 ${r.actual_value})` : ''}` : '', (d.notes || []).join('\n'), JSON.parse(r.missing || '[]').join(', '), r.law_ref]; }),
  [22, 14, 16, 18, 32, 40, 40, 12, 8, 6, 34, 16, 40, 30, 30]);
const cands = all('SELECT * FROM permit_candidate WHERE project_id = ? AND run_id = (SELECT MAX(id) FROM determination_run WHERE project_id = ?) ORDER BY id', pid, pid);
const tagsOf = (ids) => JSON.parse(ids || '[]').map((id) => get('SELECT tag_no FROM p_asset WHERE id = ?', id)?.tag_no).filter(Boolean);
sheet(sampleWb, 'CASE_04_인허가_판정', ['사례', '인허가 (PERMIT_MASTER)', '신청 단위', '관련 설비', '판정', '적용 사유', '적용 규칙 · 조건식 → 결과'],
  cands.filter((c) => c.status !== '적용 비대상' || JSON.parse(c.trace).length).map((c) => {
    const tags = tagsOf(c.asset_ids);
    const cs = [...new Set(tags.map(caseOf))].filter((x) => x !== '-');
    const trace = JSON.parse(c.trace || '[]').map((t) => `[${t.id}] ${t.context || ''}: ${t.condition || ''} → ${t.result || ''}${t.missing?.length ? ` (누락 ${t.missing.join(',')})` : ''}${t.exemptions ? ` / 면제 ${t.exemptions.map((e) => `${e.id}=${e.result}`).join(',')}` : ''}`).join('\n');
    return [cs.length === 1 ? cs[0] : '사업장 공통', `${c.permit_code || ''}\n${c.permit_name}`, c.unit_label, tags.join(', '), c.status, JSON.parse(c.reasons).join('\n'), trace];
  }), [22, 34, 22, 26, 14, 50, 80]);
sheet(sampleWb, 'CASE_05_제출기한_일정', ['사례', 'Permit ID', '인허가', '판정', '기준 공정', '법정 제출기한', '승인 필요일', '법정 처리기간', '내부 목표 제출일', '승인 예상일', '산정 상태', '산정 근거 (PERMIT_DEADLINE / PROCESSING_TIME)'],
  permits.map((p) => { const pc = permitCase(p); return [pc.case, p.permit_uid, p.name, p.applicability, `${p.milestone_label || ''} ${p.milestone_date || ''}`, p.legal_deadline, p.approval_required_date, p.legal_processing_days != null ? `${p.legal_processing_days}${p.processing_day_type === 'BUSINESS' ? '영업일' : '일'}` : '', p.internal_target_submit, p.approval_target, p.schedule_status, JSON.parse(p.schedule_trace || '[]').join('\n')]; }),
  [22, 10, 32, 13, 22, 12, 12, 10, 12, 12, 10, 90]);
const docs = all('SELECT d.*, p.permit_uid, p.name pn, p.id pid2 FROM permit_doc_item d JOIN project_permit p ON p.id = d.permit_id WHERE p.project_id = ? ORDER BY p.permit_uid, d.sort_order', pid);
sheet(sampleWb, 'CASE_06_필요서류', ['사례', 'Permit ID', '인허가', 'Document ID', '서류 코드 (PERMIT_DOCUMENT)', '제출서류명', '구분', '조건식', '조건 판정', '담당부서', '공통 문서 유형'],
  docs.map((d) => [permitCase({ id: d.pid2 }).case, d.permit_uid, d.pn, d.doc_uid, d.doc_code, d.name, d.requirement, d.condition_text || '', d.requirement === '조건부' ? d.condition_result : '', d.dept || '', d.common_doc_type || '']), [22, 10, 30, 16, 18, 30, 8, 26, 10, 12, 14]);
const insps = all('SELECT i.*, p.permit_uid, p.id pid2 FROM project_inspection i JOIN project_permit p ON p.id = i.permit_id WHERE i.project_id = ? ORDER BY i.planned_date IS NULL, i.planned_date', pid);
sheet(sampleWb, 'CASE_07_검사일정', ['사례', 'Inspection ID', '검사 코드 (PERMIT_INSPECTION)', '검사명', '종류', '구분', '관련 인허가', '검사 시점', '기준 공정일', '검사 예정일', '신청기한', 'Hold Point', '산정 상태', '산정 근거'],
  insps.map((i) => [permitCase({ id: i.pid2 }).case, i.insp_uid, i.insp_code, i.name, i.kind, i.insp_class, i.permit_uid, i.timing_desc, i.milestone_date, i.planned_date, i.apply_deadline, i.hold_point ? 'Y' : '', i.schedule_status, JSON.parse(i.schedule_trace || '[]').join('\n')]), [22, 10, 18, 30, 10, 10, 10, 20, 12, 12, 12, 8, 10, 60]);
const { proposalsData } = await import('../server/routes/execution.js');
sheet(sampleWb, 'CASE_09_일정_재조정안', ['구분', '상태', '대상', '재조정안', '현재', '제안'], proposalsData(pid).map((x) => [x.source, x.status, x.permit_uid ? `${x.permit_uid} ${x.permit_name}` : `${x.pred || ''} → ${x.succ || ''}`, x.reason, x.current || '', x.proposed || '']), [14, 20, 36, 80, 12, 12]);
sheet(sampleWb, 'CASE_08_선후행_제한', ['구분', '성격', '선행', '선행일', '후행', '후행일', '상태', '내용', '근거'],
  analyzeConstraints(pid).map((c) => [({ SEQUENCE: '선후행', RESTRICTION: '착공 제한(승인 필요)', HOLD: 'Hold Point' })[c.type], c.relation === 'LEGAL' ? '법적 필수' : '내부 업무', c.pred, c.pred_date || '', c.succ, c.succ_date || '', c.status + (c.delay_days ? ` (${c.delay_days}일)` : ''), c.desc, c.law || '']), [16, 10, 36, 12, 36, 12, 12, 46, 30]);

// (5) 엑셀 수정 후 재업로드 → 변경 감지 · 반영 · 재산정
{
  const before = byCode('TEST-P-CITY-PLAN')[0].legal_deadline;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(sampleWb0);
  const ws = wb.getWorksheet('PERMIT_DEADLINE');
  const header = ws.getRow(1).values;
  const ci = header.indexOf('offset_days'); const ki = header.indexOf('deadline_id');
  ws.eachRow((r) => { if (r.getCell(ki).value === 'TEST-DL-CITY') r.getCell(ci).value = 10; });
  const buf = Buffer.from(await wb.xlsx.writeBuffer());
  const { v, job } = await upload(buf, 'DB_Sample_Data_edited.xlsx');
  const dl = v.tables.PERMIT_DEADLINE;
  const changed = dl.rows.filter((x) => x.action === 'update');
  check('엑셀 수정 재업로드: 오류 0 · 변경 1건(TEST-DL-CITY offset_days)', v.errorCount === 0 && changed.length === 1 && changed[0].key === 'TEST-DL-CITY' && changed[0].changed.join() === 'offset_days');
  const others = Object.entries(v.tables).filter(([t]) => t !== 'PERMIT_DEADLINE').every(([, x]) => x.counts.update === 0 && x.counts.insert === 0);
  check('엑셀 수정 재업로드: 다른 DB 변경 없음', others);
  commitImportJob(job, user.display_name);
  recalcProject(pid, user.display_name, 'KIT 검증 재산정');
  const after = get('SELECT legal_deadline d FROM project_permit WHERE id = ?', byCode('TEST-P-CITY-PLAN')[0].id).d;
  check('재반영 후 판정 엔진 재산정 (7 → 10영업일 전)', after !== before && after < before, `${before} → ${after}`);
  check('변경 이력(master_history) 기록', !!get(`SELECT 1 FROM master_history WHERE table_name = 'PERMIT_DEADLINE' AND record_key = 'TEST-DL-CITY' AND action = 'UPDATE'`));
}
// (6) Dictionary 컬럼명 ↔ Template 1행 일치
{
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(templateBuf);
  let ok = true;
  for (const t of TABLE_ORDER) {
    const cols = wb.getWorksheet(t).getRow(1).values.slice(1).filter((x) => x !== '_rev');
    const dcols = dictRows.filter((r) => r[1] === t).map((r) => r[3]);
    if (cols.join() !== dcols.join()) ok = false;
  }
  check('필드 정의서 컬럼명 = Import Template 1행 컬럼명 (전체 DB)', ok);
}

sheet(sampleWb, 'VERIFY', ['결과', '검증 항목', '상세'], checks.map((c) => [c.ok ? 'PASS' : 'FAIL', c.name, c.detail]), [8, 70, 50]);
const sampleBuf = Buffer.from(await sampleWb.xlsx.writeBuffer());
fs.writeFileSync(path.join(OUT, 'DB_Sample_Data.xlsx'), sampleBuf);

// (7) 최종 샘플 파일(CASE/VERIFY 시트 포함) 재업로드 — CASE 시트 무시, 수정값(10)이 원래값(7)으로 1건 변경
{
  const { v } = await upload(sampleBuf, 'DB_Sample_Data.xlsx');
  const upd = Object.values(v.tables).reduce((a, x) => a + x.counts.update, 0);
  const ins = Object.values(v.tables).reduce((a, x) => a + x.counts.insert, 0);
  check('최종 DB_Sample_Data.xlsx 재업로드: 오류 0, CASE/VERIFY 시트 무시', v.errorCount === 0 && Object.keys(v.tables).length === TABLE_ORDER.length && ins === 0 && upd === 1);
}

const failed = checks.filter((c) => !c.ok);
fs.writeFileSync(path.join(OUT, 'VERIFICATION.md'), `# DB 키트 호환성 검증 결과\n\n생성: ${new Date().toISOString()} · \`npm run gen:kit\`\n\n임시 DB에서 프로그램의 실제 Import 로직(parseUpload → validateSheets → commit)과 판정 엔진으로 검증했습니다.\n\n결과: **${checks.length - failed.length} / ${checks.length} PASS**\n\n\`\`\`\n${log.join('\n')}\n\`\`\`\n`);
closeDb();
fs.rmSync(tmp, { recursive: true, force: true });
console.log(log.join('\n'));
console.log(`\n${checks.length - failed.length}/${checks.length} PASS → db-kit/`);
if (failed.length) process.exit(1);
