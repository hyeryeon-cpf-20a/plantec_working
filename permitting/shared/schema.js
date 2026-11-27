// PLANTEC Permitting System — shared schema registry
// 하나의 정의에서 다음을 모두 생성한다:
//   - SQLite Master 테이블 (server/db.js)
//   - DB 관리자 화면의 테이블/폼 (client)
//   - Excel / CSV Import Template 및 업로드 검증 (server/importer.js)
//   - 필드 정의서 (docs/field-definitions.md, scripts/gen-docs.js)
//
// 필드 type: text | longtext | int | num | date | bool | enum | ref | expr
//   ref  : 다른 Master 테이블의 PK 참조. ref: 'TABLE'
//   expr : 규칙 엔진 조건식 (shared/expr.js 문법). 업로드 시 구문 검증.

/* ------------------------------------------------------------------ */
/* 공통 열거값                                                          */
/* ------------------------------------------------------------------ */

export const DATA_CLASS = ['REAL', 'TEST'];
export const VERIFICATION = ['미검증', '검증 중', '검증 완료', '폐기'];

export const PRESSURE_UNITS = ['MPa', 'kPa', 'bar', 'kgf/cm2'];
export const QTY_UNITS = ['kg', 'ton', 'm3', 'L', 'Nm3'];
export const FLUID_STATES = ['기체', '액체', '액화가스', '압축가스', '고체', '2상', '기타'];

export const PERMIT_TYPES = ['허가', '신고', '승인', '협의', '심사', '검사', '감리', '기술검토', '확인', '등록', '기타'];
export const PERMIT_CATEGORIES = ['고압가스', '도시가스', 'LPG', '수소', '화학물질', '위험물', '산업안전', '환경', '건축', '토목', '소방', '전기', '도로', '산업단지', '에너지', '기타'];

// 판정 단위 (5.2)
export const EVAL_SCOPES = ['ASSET', 'PROCESS', 'FACILITY', 'WORK_PACKAGE', 'SITE', 'PROJECT'];
export const EVAL_SCOPE_LABEL = {
  ASSET: '개별 설비/배관', PROCESS: '공정 단위', FACILITY: '법적 시설 단위',
  WORK_PACKAGE: 'Work Package 단위', SITE: '사업장 단위', PROJECT: '프로젝트 단위',
};
export const AGG_BASIS = ['NONE', 'SUM_BY_FLUID', 'SUM_ALL'];
export const TARGET_KINDS = ['ANY', 'EQUIPMENT', 'LINE'];

// 인허가 판정 상태 (5.3)
export const APPLICABILITY = [
  '적용 대상', '적용 비대상', '적용 제외', '면제', '추가 정보 필요',
  '전문 검토 필요', '관할기관 협의 필요', '법령 DB 미구축', '의제처리 검토',
];

// 인허가 진행상태 (13)
export const PERMIT_STATUS = [
  '미검토', '대상 여부 검토 중', '사전협의 중', '미착수', '서류 준비 중', '내부 검토 중',
  '제출 완료', '기관 심사 중', '보완 요청', '보완 중', '보완서 제출 완료', '승인 완료', '불허',
  '검사 대기', '검사 진행 중', '검사 부적합', '재검사', '검사 완료', '종료',
];
export const PERMIT_DONE_STATUS = ['승인 완료', '검사 완료', '종료'];
export const PERMIT_SUBMITTED_STATUS = ['제출 완료', '기관 심사 중', '보완 요청', '보완 중', '보완서 제출 완료', '승인 완료', '검사 대기', '검사 진행 중', '검사 부적합', '재검사', '검사 완료', '종료', '불허'];

// 제출서류 상태 (9.2)
export const DOC_STATUS = ['미작성', '작성 중', '작성 완료', '내부 검토 중', '내부 검토 완료', '제출 완료', '보완 요청', '보완 중', '보완 완료', '최종 접수', '해당 없음'];
export const DOC_READY_STATUS = ['작성 완료', '내부 검토 중', '내부 검토 완료', '제출 완료', '보완 완료', '최종 접수'];
export const DOC_SUBMITTED_STATUS = ['제출 완료', '보완 요청', '보완 중', '보완 완료', '최종 접수'];
export const DOC_REQUIREMENT = ['필수', '조건부', '선택'];

// 검사 (10)
export const INSPECTION_KINDS = ['제작검사', '제품검사', '설치검사', '중간검사', '시공감리', '내압시험', '기밀시험', '비파괴검사', '완성검사', '사용전검사', '가동 전 확인', '정기검사', '수시검사', '기타 법정 검사'];
export const INSPECTION_CLASS = ['법정 검사', '법정 시험', '발주처 검사', '자체 품질검사'];
export const INSPECTION_RESULT = ['미실시', '적합', '조건부 적합', '부적합'];
export const INSPECTION_STATUS = ['미계획', '계획', '신청 완료', '검사 대기', '검사 진행 중', '부적합', '재검사', '완료', '해당 없음'];

export const SUPPLEMENT_STATUS = ['접수', '보완 중', '보완서 제출 완료', '추가 보완 요청', '완료'];
export const CERT_TYPES = ['허가증', '신고증명서', '승인서', '심사 결과서', '기술검토 결과서', '검사증명서', '감리 결과물', '시험성적서', '기관 공문', '승인 조건 및 부대조건', '기타'];

export const PROJECT_KINDS = ['신규', '증설', '개조', '이설', '철거'];
export const CHANGE_TYPES = ['신규', '증설', '변경', '개조', '이설', '철거', '기존 유지'];
export const FACILITY_ROLES = ['제조', '저장', '사용', '공급', '취급', '판매', '운송'];
export const PIPE_INSTALL = ['지상', '지하매설', '배관랙', '트렌치', '슬리브', '건물 내', '기타'];
export const INSTALL_ENV = ['실외', '실내', '지하', '지붕', '밀폐공간', '기타'];

// 기준 공정일 (7.2, 10). key → Work Package 날짜 필드
export const MILESTONES = [
  { key: 'START', label: '착공일', wpField: 'start_date' },
  { key: 'MATERIAL_ORDER', label: '자재 발주일', wpField: 'material_order_date' },
  { key: 'FABRICATION', label: '설비 제작일', wpField: 'fabrication_date' },
  { key: 'DELIVERY', label: '설비 반입일', wpField: 'delivery_date' },
  { key: 'FOUNDATION', label: '기초 시공일', wpField: 'foundation_date' },
  { key: 'INSTALLATION', label: '설비 설치일', wpField: 'installation_date' },
  { key: 'WELDING', label: '배관 용접일', wpField: 'welding_date' },
  { key: 'BURIAL', label: '배관 매설일', wpField: 'burial_date' },
  { key: 'CONCEAL', label: '은폐 공정일', wpField: 'conceal_date' },
  { key: 'INSULATION', label: '보온 시공일', wpField: 'insulation_date' },
  { key: 'PRESSURE_TEST', label: '내압시험일', wpField: 'pressure_test_date' },
  { key: 'LEAK_TEST', label: '기밀시험일', wpField: 'leak_test_date' },
  { key: 'COMPLETION', label: '공사 완료일', wpField: 'completion_date' },
  { key: 'TEST', label: '시험일', wpField: 'test_date' },
  { key: 'COMMISSIONING', label: '시운전일', wpField: 'commissioning_date' },
  { key: 'USE_START', label: '사용개시일', wpField: 'use_start_date' },
  { key: 'OPERATION_START', label: '가동개시일', wpField: 'operation_start_date' },
  { key: 'CHANGE_EVENT', label: '변경사항 발생일', wpField: 'change_event_date' },
  { key: 'PRIOR_APPROVAL', label: '선행 인허가 승인일', wpField: null },
  { key: 'CERT_EXPIRY', label: '검사 유효기간 만료일', wpField: null },
];
export const MILESTONE_KEYS = MILESTONES.map((m) => m.key);
export const MILESTONE_BY_KEY = Object.fromEntries(MILESTONES.map((m) => [m.key, m]));

export const DAY_TYPES = ['CALENDAR', 'BUSINESS'];
export const DIRECTIONS = ['BEFORE', 'AFTER'];
export const DEADLINE_REQUIREMENT = ['SUBMIT', 'APPROVE'];
export const PERIOD_UNITS = ['DAY', 'MONTH', 'YEAR'];
export const BOUNDARY = ['BY_DATE', 'BEFORE_EVENT'];
export const BOUNDARY_LABEL = { BY_DATE: '기준일 당일까지 완료 가능', BEFORE_EVENT: '기준 행위 개시 전(전일까지) 완료' };
export const HOLIDAY_SHIFT = ['NONE', 'NEXT_BUSINESS', 'PREV_BUSINESS'];
export const MEASURE_POINTS = ['배관 외면', '배관 상단', '배관 중심선', '설비 외면', '설비 중심', '저장설비 외면', '방류둑 내측', '부지 경계선', '건축물 외벽', '도로 경계', '지표면', '노면', '궤도 하면', '타 매설물 외면', '기타'];
export const MEASURE_METHODS = ['수평거리', '수직거리', '최단거리(직선)', '지표면 기준 깊이', '노면 기준 깊이', '기타'];
export const VAR_TARGETS = ['EQUIPMENT', 'LINE', 'ASSET', 'FLUID', 'PROJECT'];
export const VAR_TYPES = ['num', 'int', 'text', 'bool', 'enum', 'multi', 'date'];
export const DEADLINE_REQUIREMENT_LABEL = { SUBMIT: '기준일 전 제출', APPROVE: '기준일 전 승인 완료' };
export const SEQ_NODE_TYPES = ['PERMIT', 'INSPECTION', 'MILESTONE'];
export const SEQ_RELATION = ['LEGAL', 'INTERNAL'];
export const SEQ_RELATION_LABEL = { LEGAL: '법적 필수 선행조건', INTERNAL: '회사 내부 업무 순서' };

export const COVERAGE_STATUS = ['미조사', '조사 중', '구축 중', '구축 완료', '검증 완료', '해당 없음'];
export const COVERAGE_DONE = ['구축 완료', '검증 완료', '해당 없음'];
export const COMMON_DOC_TYPES = ['P&ID', 'PFD', 'Plot Plan', 'Equipment List', 'Line List', 'Layout', 'Data Sheet', '배관도', '구조계산서', '위치도', '안전성 평가', '기타'];

export const DESIGN_REQ_CATEGORIES = [
  '법정 안전거리', '설비 이격거리', '방폭 및 위험장소', '방폭기기 선정', '매설깊이', '지하매설물 이격거리',
  '배관 설치기준', '설비 설치기준', '재질 및 구조기준', '안전장치', '환기 및 방출설비', '소방 및 전기안전', '시험 및 검사 기준', '기타',
];
// 설계 메뉴(안전거리/방폭/매설배관/기타) → 카테고리 묶음
export const DESIGN_MENU_CATEGORIES = {
  distance: ['법정 안전거리', '설비 이격거리'],
  hazloc: ['방폭 및 위험장소', '방폭기기 선정'],
  buried: ['매설깊이', '지하매설물 이격거리'],
  other: ['배관 설치기준', '설비 설치기준', '재질 및 구조기준', '안전장치', '환기 및 방출설비', '소방 및 전기안전', '시험 및 검사 기준', '기타'],
};

/* ------------------------------------------------------------------ */
/* Master DB 정의                                                       */
/* ------------------------------------------------------------------ */

const basis = [
  { name: 'law_id', label: '근거 법령 ID', type: 'ref', ref: 'LAW_DB', desc: 'LAW_DB.law_id' },
  { name: 'article', label: '조문/별표', type: 'text', desc: '예: 제00조 제0항, 별표 0' },
];

export const META_FIELDS = [
  { name: 'data_class', label: '데이터 구분', type: 'enum', enum: DATA_CLASS, required: true, default: 'REAL', desc: 'REAL=실제 법령 데이터, TEST=테스트 데이터 (판정 결과에 TEST 표시)' },
  { name: 'verification_status', label: '검증 상태', type: 'enum', enum: VERIFICATION, required: true, default: '미검증' },
  { name: 'source_ref', label: '출처', type: 'text', desc: '공식 출처(법제처 조문, 고시 번호, KGS Code 등)' },
  { name: 'effective_date', label: '시행일', type: 'date', desc: '이 데이터가 유효한 시행일. 프로젝트 기준일 이후 시행 데이터는 판정에서 제외' },
  { name: 'expiry_date', label: '폐지일', type: 'date', desc: '폐지/개정으로 효력이 없어진 날' },
  { name: 'remarks', label: '비고', type: 'longtext' },
];

/** @type {Record<string, {label:string, group:string, pk:string, desc:string, fields:any[], display?:string}>} */
export const MASTER_TABLES = {
  FLUID_DB: {
    label: 'Fluid DB', group: '공통 DB', pk: 'fluid_code', display: 'name_ko',
    desc: '유체 물성 및 위험성 분류. 설계/실행 공통.',
    fields: [
      { name: 'fluid_code', label: '유체 코드', type: 'text', required: true, desc: '예: NH3, H2, LNG' },
      { name: 'name_ko', label: '유체명(한글)', type: 'text', required: true },
      { name: 'name_en', label: 'Fluid Name', type: 'text' },
      { name: 'cas_no', label: 'CAS No.', type: 'text' },
      { name: 'formula', label: '화학식', type: 'text' },
      { name: 'std_state', label: '상온 상태', type: 'enum', enum: FLUID_STATES },
      { name: 'flammable', label: '가연성', type: 'bool' },
      { name: 'toxic', label: '독성', type: 'bool' },
      { name: 'oxidizing', label: '산화성', type: 'bool' },
      { name: 'lel_pct', label: '폭발하한(LEL)', type: 'num', unit: 'vol%' },
      { name: 'uel_pct', label: '폭발상한(UEL)', type: 'num', unit: 'vol%' },
      { name: 'tlv_ppm', label: 'TLV-TWA', type: 'num', unit: 'ppm' },
      { name: 'lc50_ppm', label: 'LC50', type: 'num', unit: 'ppm' },
      { name: 'molecular_weight', label: '분자량', type: 'num', unit: 'g/mol' },
      { name: 'boiling_point_c', label: '끓는점', type: 'num', unit: '°C' },
      { name: 'flash_point_c', label: '인화점', type: 'num', unit: '°C' },
      { name: 'autoignition_c', label: '발화점', type: 'num', unit: '°C' },
      { name: 'gas_group', label: '가스 그룹', type: 'enum', enum: ['IIA', 'IIB', 'IIC', '해당없음'] },
      { name: 'temp_class', label: '온도 등급', type: 'enum', enum: ['T1', 'T2', 'T3', 'T4', 'T5', 'T6', '해당없음'] },
      { name: 'hazmat_class', label: '위험물 류별', type: 'text', desc: '위험물 분류 (예: 제4류 제1석유류)' },
      { name: 'chem_class', label: '화학물질 분류', type: 'text', desc: '유독물질/사고대비물질 등 (쉼표 구분)' },
      { name: 'gas_class', label: '가스 분류', type: 'text', desc: '가연성/독성/특정고압가스 등 (쉼표 구분)' },
    ],
  },
  EQUIPMENT_DB: {
    label: 'Equipment DB', group: '공통 DB', pk: 'equip_type_code', display: 'name_ko',
    desc: '설비 종류 Master.',
    fields: [
      { name: 'equip_type_code', label: '설비 종류 코드', type: 'text', required: true },
      { name: 'name_ko', label: '설비명(한글)', type: 'text', required: true },
      { name: 'name_en', label: 'Equipment Type', type: 'text' },
      { name: 'category', label: '분류', type: 'enum', enum: ['저장탱크', '압력용기', '열교환기', '펌프', '압축기', '기화기', '반응기', '탑류', '정압기', '충전설비', '배관부속', '전기설비', '기타'] },
      { name: 'capacity_unit', label: '용량 단위', type: 'enum', enum: [...QTY_UNITS, 'kW', 'm3/h', 'Nm3/h', 'ton/day', 'kg/h', '기타'] },
      { name: 'is_pressure_vessel', label: '압력용기 여부', type: 'bool' },
      { name: 'description', label: '설명', type: 'longtext' },
    ],
  },
  PIPING_DB: {
    label: 'Piping DB', group: '공통 DB', pk: 'pipe_type_code', display: 'name_ko',
    desc: '배관 종류 Master.',
    fields: [
      { name: 'pipe_type_code', label: '배관 종류 코드', type: 'text', required: true },
      { name: 'name_ko', label: '배관명(한글)', type: 'text', required: true },
      { name: 'name_en', label: 'Piping Type', type: 'text' },
      { name: 'service', label: '용도', type: 'enum', enum: ['공정배관', '공급배관', '사용시설배관', '유틸리티', '이송배관', '기타'] },
      { name: 'material_std', label: '재질 규격', type: 'text' },
      { name: 'description', label: '설명', type: 'longtext' },
    ],
  },
  FACILITY_MASTER: {
    label: 'Facility DB', group: '공통 DB', pk: 'facility_code', display: 'name',
    desc: '법적 시설 및 사업장 분류 (예: 제조시설, 저장시설, 사용시설, 공급시설).',
    fields: [
      { name: 'facility_code', label: '시설 분류 코드', type: 'text', required: true },
      { name: 'name', label: '시설 분류명', type: 'text', required: true },
      ...basis,
      { name: 'scope_desc', label: '법적 시설 범위', type: 'longtext' },
    ],
  },
  LAW_DB: {
    label: 'Law DB', group: '공통 DB', pk: 'law_id', display: 'law_name',
    desc: '법령·시행령·시행규칙·고시·기술기준 목록. 실제 법령은 별도 조사/검증 후 등록.',
    fields: [
      { name: 'law_id', label: '법령 ID', type: 'text', required: true },
      { name: 'law_name', label: '법령명', type: 'text', required: true },
      { name: 'law_level', label: '법령 단계', type: 'enum', enum: ['법률', '시행령', '시행규칙', '고시', '기술기준', '지침', '조례', '기타'], required: true },
      { name: 'parent_law_id', label: '상위 법령 ID', type: 'ref', ref: 'LAW_DB' },
      { name: 'category', label: '분야', type: 'enum', enum: PERMIT_CATEGORIES },
      { name: 'ministry', label: '소관 부처', type: 'text' },
      { name: 'promulgation_no', label: '공포/고시 번호', type: 'text' },
      { name: 'law_version', label: '법령 버전', type: 'text', desc: '개정 차수 또는 개정일' },
      { name: 'source_url', label: '공식 출처 URL', type: 'text' },
    ],
  },
  DESIGN_REQ_DB: {
    label: 'Design Requirement DB', group: '설계 DB', pk: 'req_id', display: 'title',
    desc: '법적 설계 요구조건 규칙. 조건식이 참이면 해당 요구조건과 기준값을 도출.',
    fields: [
      { name: 'req_id', label: '요구조건 ID', type: 'text', required: true },
      { name: 'category', label: '분류', type: 'enum', enum: DESIGN_REQ_CATEGORIES, required: true },
      { name: 'title', label: '요구조건명', type: 'text', required: true },
      { name: 'target_kind', label: '적용 대상', type: 'enum', enum: TARGET_KINDS, required: true, default: 'ANY' },
      { name: 'condition', label: '적용 조건식', type: 'expr', required: true, desc: '예: fluid.flammable and asset.design_pressure >= 1' },
      { name: 'requirement_text', label: '요구조건 내용', type: 'longtext', required: true },
      { name: 'value_type', label: '기준값 유형', type: 'enum', enum: ['MIN', 'MAX', 'EQ', 'TEXT', 'EXPERT'], default: 'TEXT', desc: 'MIN=이상 확보, MAX=이하, EQ=일치, TEXT=문장 요구조건, EXPERT=전문 계산 필요(값을 출력하지 않음)' },
      { name: 'value', label: '기준값', type: 'num' },
      { name: 'value_expr', label: '기준값 계산식', type: 'expr', desc: '저장량 등에 따라 계산되거나 구간별로 달라지는 경우 (if, sqrt, cbrt, pow 사용 가능). value보다 우선' },
      { name: 'value_unit', label: '단위', type: 'text' },
      { name: 'base_facility', label: '기준 설비', type: 'text', group: '거리 측정', desc: '거리 기준 (예: 저장설비, 처리설비, 매설배관)' },
      { name: 'target_facility', label: '비교 대상 시설', type: 'text', group: '거리 측정', desc: '예: 보호시설, 화기 취급장소, 타 지하매설물' },
      { name: 'measure_from', label: '측정 시작점', type: 'enum', enum: MEASURE_POINTS, group: '거리 측정' },
      { name: 'measure_to', label: '측정 종료점', type: 'enum', enum: MEASURE_POINTS, group: '거리 측정' },
      { name: 'measure_method', label: '측정방법', type: 'enum', enum: MEASURE_METHODS, group: '거리 측정' },
      { name: 'exception_condition', label: '예외조건식', type: 'expr', group: '예외·완화', desc: '참이면 이 요구조건을 "적용 제외"로 기록 (근거 유지)' },
      { name: 'exception_text', label: '예외 내용', type: 'longtext', group: '예외·완화' },
      { name: 'relaxation_condition', label: '완화조건식', type: 'expr', group: '예외·완화', desc: '참이면 완화 기준값 적용 (예: 방호벽·보호판 설치)' },
      { name: 'relaxation_value', label: '완화 기준값', type: 'num', group: '예외·완화' },
      { name: 'relaxation_value_expr', label: '완화 기준값 계산식', type: 'expr', group: '예외·완화', desc: '완화 시 값 계산식 (relaxation_value보다 우선)' },
      { name: 'relaxation_text', label: '완화 내용', type: 'longtext', group: '예외·완화' },
      { name: 'expert_condition', label: '전문 검토 조건식', type: 'expr', group: '예외·완화', desc: '참이면 기준값을 출력하지 않고 "전문 검토 필요" (예: 방폭 위험장소 범위 계산이 필요한 경우)' },
      { name: 'actual_var', label: '계획값 변수', type: 'text', group: '적합성', desc: '설계 계획값이 들어있는 판정 변수 (예: asset.burial_depth_m). 입력 시 기준값과 비교해 적합/부적합 표시' },
      ...basis,
    ],
  },
  PERMIT_AUTHORITY: {
    label: 'Authority DB', group: '실행 DB', pk: 'authority_code', display: 'authority_name',
    desc: '신청기관 및 관할기관.',
    fields: [
      { name: 'authority_code', label: '기관 코드', type: 'text', required: true },
      { name: 'authority_name', label: '기관명', type: 'text', required: true },
      { name: 'authority_type', label: '기관 유형', type: 'enum', enum: ['중앙행정기관', '지방자치단체', '검사기관', '전문기관', '기타'] },
      { name: 'application_method', label: '신청방법', type: 'text' },
      { name: 'contact', label: '연락처', type: 'text' },
      { name: 'url', label: '홈페이지', type: 'text' },
    ],
  },
  PERMIT_MASTER: {
    label: 'Permit DB', group: '실행 DB', pk: 'permit_code', display: 'permit_name',
    desc: '인허가 종류 및 기본정보.',
    fields: [
      { name: 'permit_code', label: '인허가 코드', type: 'text', required: true },
      { name: 'permit_name', label: '인허가 명칭', type: 'text', required: true },
      { name: 'permit_type', label: '인허가 유형', type: 'enum', enum: PERMIT_TYPES, required: true },
      { name: 'category', label: '분야', type: 'enum', enum: PERMIT_CATEGORIES, required: true },
      ...basis,
      { name: 'decree_ref', label: '시행령/시행규칙', type: 'text' },
      { name: 'tech_standard', label: '적용 기술기준', type: 'text' },
      { name: 'authority_code', label: '담당/관할기관', type: 'ref', ref: 'PERMIT_AUTHORITY' },
      { name: 'application_unit', label: '신청 단위', type: 'enum', enum: EVAL_SCOPES, required: true, default: 'FACILITY', desc: '동일 신청 단위의 설비는 하나의 인허가 건으로 통합' },
      { name: 'applicant', label: '신청 주체', type: 'text' },
      { name: 'application_method', label: '신청방법', type: 'text' },
      { name: 'description', label: '설명', type: 'longtext' },
    ],
  },
  PERMIT_APPLICABILITY: {
    label: 'Applicability Rule', group: '실행 DB', pk: 'rule_id', display: 'reason_text',
    desc: '인허가 적용조건. 하나의 인허가에 여러 규칙, 하나의 설비에 여러 인허가 가능.',
    fields: [
      { name: 'rule_id', label: '규칙 ID', type: 'text', required: true },
      { name: 'permit_code', label: '인허가 코드', type: 'ref', ref: 'PERMIT_MASTER', required: true },
      { name: 'target_kind', label: '대상 구분', type: 'enum', enum: TARGET_KINDS, required: true, default: 'ANY' },
      { name: 'eval_scope', label: '판정 단위', type: 'enum', enum: EVAL_SCOPES, required: true, default: 'ASSET' },
      { name: 'aggregate_basis', label: '합산 방식', type: 'enum', enum: AGG_BASIS, required: true, default: 'NONE', desc: 'SUM_BY_FLUID=판정 단위 내 동일 유체 합산, SUM_ALL=전체 합산' },
      { name: 'condition', label: '적용 조건식', type: 'expr', required: true },
      { name: 'result', label: '충족 시 판정', type: 'enum', enum: ['적용 대상', '전문 검토 필요', '관할기관 협의 필요'], required: true, default: '적용 대상' },
      { name: 'reason_text', label: '적용 사유', type: 'longtext', required: true },
      ...basis,
    ],
  },
  PERMIT_EXEMPTION: {
    label: 'Exemption Rule', group: '실행 DB', pk: 'exemption_id', display: 'reason_text',
    desc: '적용 제외 및 면제조건.',
    fields: [
      { name: 'exemption_id', label: '제외/면제 ID', type: 'text', required: true },
      { name: 'permit_code', label: '인허가 코드', type: 'ref', ref: 'PERMIT_MASTER', required: true },
      { name: 'condition', label: '조건식', type: 'expr', required: true },
      { name: 'result', label: '판정', type: 'enum', enum: ['적용 제외', '면제'], required: true },
      { name: 'reason_text', label: '사유', type: 'longtext', required: true },
      ...basis,
    ],
  },
  PERMIT_CHANGE_RULE: {
    label: 'Change Rule', group: '실행 DB', pk: 'change_rule_id', display: 'description',
    desc: '변경허가 및 변경신고 조건. 조건 충족 시 변경 인허가 후보 도출.',
    fields: [
      { name: 'change_rule_id', label: '변경규칙 ID', type: 'text', required: true },
      { name: 'base_permit_code', label: '기존 인허가 코드', type: 'ref', ref: 'PERMIT_MASTER', required: true },
      { name: 'change_permit_code', label: '변경 인허가 코드', type: 'ref', ref: 'PERMIT_MASTER', required: true },
      { name: 'condition', label: '조건식', type: 'expr', required: true, desc: '예: asset.change_type in ["증설","변경"] and asset.existing_permit_codes contains "XXX"' },
      { name: 'description', label: '설명', type: 'longtext', required: true },
      ...basis,
    ],
  },
  PERMIT_DEEMED_APPROVAL: {
    label: 'Deemed Approval', group: '실행 DB', pk: 'deemed_id', display: 'description',
    desc: '인허가 의제처리 조건.',
    fields: [
      { name: 'deemed_id', label: '의제 ID', type: 'text', required: true },
      { name: 'host_permit_code', label: '의제처리하는 상위 인허가', type: 'ref', ref: 'PERMIT_MASTER', required: true },
      { name: 'deemed_permit_code', label: '의제 대상 인허가', type: 'ref', ref: 'PERMIT_MASTER', required: true },
      { name: 'condition', label: '적용조건식', type: 'expr', desc: '비우면 항상' },
      { name: 'needs_consultation', label: '관계기관 협의 필요', type: 'bool' },
      { name: 'description', label: '설명', type: 'longtext', required: true },
      ...basis,
    ],
  },
  PERMIT_DEADLINE: {
    label: 'Deadline DB', group: '실행 DB', pk: 'deadline_id', display: 'permit_code',
    desc: '법정 제출기한 및 기준일. 법정 기한 = 기준일 ∓ 일수.',
    fields: [
      { name: 'deadline_id', label: '기한 ID', type: 'text', required: true },
      { name: 'permit_code', label: '인허가 코드', type: 'ref', ref: 'PERMIT_MASTER', required: true },
      { name: 'milestone', label: '기준일', type: 'enum', enum: MILESTONE_KEYS, required: true, desc: MILESTONES.map((m) => `${m.key}=${m.label}`).join(', ') },
      { name: 'prior_permit_code', label: '선행 인허가 코드', type: 'ref', ref: 'PERMIT_MASTER', desc: 'milestone=PRIOR_APPROVAL일 때' },
      { name: 'offset_days', label: '기간 (수)', type: 'int', required: true, desc: '기간 단위(offset_unit)의 수. 컬럼명은 호환을 위해 offset_days 유지' },
      { name: 'offset_unit', label: '기간 단위', type: 'enum', enum: PERIOD_UNITS, required: true, default: 'DAY', desc: 'DAY=일, MONTH=개월(말일 보정), YEAR=년' },
      { name: 'direction', label: '방향', type: 'enum', enum: DIRECTIONS, required: true, default: 'BEFORE' },
      { name: 'day_type', label: '일수 계산', type: 'enum', enum: DAY_TYPES, required: true, default: 'CALENDAR', desc: 'CALENDAR=달력일, BUSINESS=영업일(주말·HOLIDAY 제외, DAY 단위만)' },
      { name: 'requirement_kind', label: '기한 성격', type: 'enum', enum: DEADLINE_REQUIREMENT, required: true, default: 'SUBMIT', desc: 'SUBMIT=기준일 전 제출만, APPROVE=기준일 전 승인 완료' },
      { name: 'boundary', label: '완료 경계', type: 'enum', enum: BOUNDARY, required: true, default: 'BY_DATE', desc: 'BY_DATE=산정일 당일까지, BEFORE_EVENT="착공 전"처럼 기준 행위 개시 전(산정일 전일)까지' },
      { name: 'end_on_holiday', label: '기한일이 휴일일 때', type: 'enum', enum: HOLIDAY_SHIFT, required: true, default: 'NONE', desc: 'NONE=그대로, NEXT_BUSINESS=다음 영업일로, PREV_BUSINESS=직전 영업일로 (법적 근거에 따라 선택)' },
      { name: 'condition', label: '적용 조건식', type: 'expr', desc: '조건에 따라 기한이 다른 경우. 비우면 항상. 연결 설비 중 하나라도 참이면 적용' },
      ...basis,
    ],
  },
  PERMIT_PROCESSING_TIME: {
    label: 'Processing Time DB', group: '실행 DB', pk: 'proc_id', display: 'permit_code',
    desc: '법정 처리기간. 제출기한과 구분하여 관리.',
    fields: [
      { name: 'proc_id', label: '처리기간 ID', type: 'text', required: true },
      { name: 'permit_code', label: '인허가 코드', type: 'ref', ref: 'PERMIT_MASTER', required: true },
      { name: 'processing_days', label: '법정 처리기간 (수)', type: 'int', required: true, desc: '처리기간 단위(processing_unit)의 수' },
      { name: 'processing_unit', label: '기간 단위', type: 'enum', enum: PERIOD_UNITS, required: true, default: 'DAY' },
      { name: 'day_type', label: '일수 계산', type: 'enum', enum: DAY_TYPES, required: true, default: 'CALENDAR' },
      { name: 'condition', label: '적용 조건식', type: 'expr', desc: '조건에 따라 처리기간이 다른 경우. 비우면 항상' },
      ...basis,
    ],
  },
  PERMIT_DOCUMENT: {
    label: 'Document DB', group: '실행 DB', pk: 'doc_code', display: 'doc_name',
    desc: '인허가별 필요 제출서류.',
    fields: [
      { name: 'doc_code', label: '서류 코드', type: 'text', required: true },
      { name: 'permit_code', label: '인허가 코드', type: 'ref', ref: 'PERMIT_MASTER', required: true },
      { name: 'doc_name', label: '제출서류명', type: 'text', required: true },
      { name: 'requirement', label: '필수/조건부/선택', type: 'enum', enum: DOC_REQUIREMENT, required: true, default: '필수' },
      { name: 'condition', label: '조건식(조건부)', type: 'expr' },
      { name: 'requirement_desc', label: '서류 요구조건', type: 'longtext' },
      { name: 'default_dept', label: '작성 담당부서', type: 'text' },
      { name: 'common_doc_type', label: '공통 문서 유형', type: 'enum', enum: COMMON_DOC_TYPES, desc: '공통 문서함 자동 연결 후보' },
      { name: 'sort_order', label: '정렬순서', type: 'int' },
      ...basis,
    ],
  },
  PERMIT_INSPECTION: {
    label: 'Inspection DB', group: '실행 DB', pk: 'insp_code', display: 'insp_name',
    desc: '인허가별 검사·감리 종류 및 검사 시점.',
    fields: [
      { name: 'insp_code', label: '검사 코드', type: 'text', required: true },
      { name: 'permit_code', label: '인허가 코드', type: 'ref', ref: 'PERMIT_MASTER', required: true },
      { name: 'insp_name', label: '검사명', type: 'text', required: true },
      { name: 'insp_kind', label: '검사 종류', type: 'enum', enum: INSPECTION_KINDS, required: true },
      { name: 'insp_class', label: '검사 구분', type: 'enum', enum: INSPECTION_CLASS, required: true, default: '법정 검사' },
      { name: 'condition', label: '적용 조건식', type: 'expr' },
      { name: 'milestone', label: '검사 시점 기준 공정', type: 'enum', enum: MILESTONE_KEYS, desc: '비우면 일정 산정 불가 (수동 입력)' },
      { name: 'timing_offset_days', label: '기준 공정 대비 일수', type: 'int', unit: '일', default: 0 },
      { name: 'timing_direction', label: '방향', type: 'enum', enum: DIRECTIONS, default: 'BEFORE' },
      { name: 'apply_lead_days', label: '검사 신청기한(검사일 전)', type: 'int', unit: '일' },
      { name: 'lead_day_type', label: '신청기한 일수 계산', type: 'enum', enum: DAY_TYPES, default: 'CALENDAR' },
      { name: 'hold_point', label: 'Hold Point', type: 'bool', desc: '검사 완료 전 기준 공정 진행 불가 (법적 제한 있을 때만)' },
      { name: 'hold_restriction', label: '공사 제한 근거', type: 'longtext' },
      { name: 'inspection_body', label: '검사기관', type: 'ref', ref: 'PERMIT_AUTHORITY' },
      { name: 'prep_items', label: '검사 전 준비사항', type: 'longtext' },
      { name: 'required_docs', label: '필요 제출서류', type: 'longtext' },
      { name: 'next_condition', label: '후속공정 진행조건', type: 'longtext' },
      ...basis,
    ],
  },
  PERMIT_SEQUENCE: {
    label: 'Sequence DB', group: '실행 DB', pk: 'seq_id', display: 'relation_desc',
    desc: '인허가/검사/공정 선후행 관계.',
    fields: [
      { name: 'seq_id', label: '선후행 ID', type: 'text', required: true },
      { name: 'pred_type', label: '선행 구분', type: 'enum', enum: SEQ_NODE_TYPES, required: true },
      { name: 'pred_code', label: '선행 코드', type: 'text', required: true, desc: 'PERMIT=permit_code, INSPECTION=insp_code, MILESTONE=기준일 key' },
      { name: 'succ_type', label: '후행 구분', type: 'enum', enum: SEQ_NODE_TYPES, required: true },
      { name: 'succ_code', label: '후행 코드', type: 'text', required: true },
      { name: 'relation', label: '관계 성격', type: 'enum', enum: SEQ_RELATION, required: true, default: 'LEGAL' },
      { name: 'lag_days', label: '최소 간격', type: 'int', unit: '일', default: 0 },
      { name: 'boundary', label: '완료 경계', type: 'enum', enum: BOUNDARY, required: true, default: 'BEFORE_EVENT', desc: 'BEFORE_EVENT=선행 완료일이 후행일보다 앞서야 함, BY_DATE=같은 날 허용' },
      { name: 'relation_desc', label: '관계 설명', type: 'longtext', required: true },
      ...basis,
    ],
  },
  VARIABLE_DEF: {
    label: 'Variable DB (판정 변수)', group: '공통 DB', pk: 'var_name', display: 'label', noVerification: true,
    desc: '프로젝트 입력 화면에 추가할 판정 변수. 법령 조사 중 새 입력값이 필요하면 여기에 등록 → 설비/배관/유체/프로젝트 입력 화면과 조건식에서 바로 사용.',
    fields: [
      { name: 'var_name', label: '판정 변수명', type: 'text', required: true, desc: '영문 소문자·숫자·_ (예: road_type). 조건식에서 asset.road_type / pf.<이름> / project.<이름> 으로 사용' },
      { name: 'target', label: '입력 대상', type: 'enum', enum: VAR_TARGETS, required: true, desc: 'EQUIPMENT=설비, LINE=배관, ASSET=설비+배관, FLUID=프로젝트 유체, PROJECT=프로젝트(사업장)' },
      { name: 'label', label: '입력 항목명', type: 'text', required: true },
      { name: 'data_type', label: '데이터 형식', type: 'enum', enum: VAR_TYPES, required: true, default: 'text', desc: 'num=숫자, int=정수, text=문자, bool=예/아니오, enum=선택(1개), multi=선택(여러 개), date=날짜' },
      { name: 'unit', label: '기준 단위', type: 'text', desc: '입력 화면에 표시. 숫자는 이 단위로 입력 (자동 환산 없음)' },
      { name: 'allowed_values', label: '허용값', type: 'longtext', desc: 'enum/multi 일 때 쉼표로 구분 (예: 평행,교차)' },
      { name: 'ui_group', label: '화면 그룹', type: 'text', desc: '입력 화면에서 묶어 보여줄 제목 (예: 매설배관 조건)' },
      { name: 'description', label: '설명', type: 'longtext' },
      { name: 'sort_order', label: '표시 순서', type: 'int' },
    ],
  },
  HOLIDAY: {
    label: 'Holiday DB', group: '공통 DB', pk: 'holiday_date', display: 'name',
    desc: '영업일 계산용 공휴일. 연도별로 관리자가 등록.',
    fields: [
      { name: 'holiday_date', label: '날짜', type: 'date', required: true },
      { name: 'name', label: '명칭', type: 'text', required: true },
    ],
  },
  LAW_COVERAGE: {
    label: 'Law Coverage', group: '공통 DB', pk: 'coverage_id', display: 'topic',
    desc: '법령 조사 범위 및 누락 관리. 구축 완료 전 분야는 판정 시 "법령 DB 미구축"으로 표시.',
    fields: [
      { name: 'coverage_id', label: '조사 ID', type: 'text', required: true },
      { name: 'category', label: '분야', type: 'enum', enum: PERMIT_CATEGORIES, required: true },
      { name: 'law_id', label: '법령 ID', type: 'ref', ref: 'LAW_DB' },
      { name: 'topic', label: '조사 항목', type: 'text', required: true },
      { name: 'trigger_condition', label: '검토 필요 조건식', type: 'expr', desc: '조건이 참/불명인 설비가 있으면 미구축 경고 표시. 비우면 항상' },
      { name: 'coverage_status', label: '구축 상태', type: 'enum', enum: COVERAGE_STATUS, required: true, default: '미조사' },
      { name: 'db_tables', label: '관련 DB', type: 'text' },
      { name: 'reviewer', label: '검토자', type: 'text' },
      { name: 'last_reviewed', label: '최종 검토일', type: 'date' },
      { name: 'gaps', label: '누락/미비 사항', type: 'longtext' },
    ],
  },
  SOURCE_HISTORY: {
    label: 'Source History', group: '공통 DB', pk: 'history_id', display: 'record_key',
    desc: '법적 근거 및 검증 이력.',
    fields: [
      { name: 'history_id', label: '이력 ID', type: 'text', required: true },
      { name: 'table_name', label: '대상 DB', type: 'enum', enum: [], required: true },
      { name: 'record_key', label: '대상 레코드 키', type: 'text', required: true },
      { name: 'action', label: '구분', type: 'enum', enum: ['조사', '검증', '수정', '폐기', '재검증'], required: true },
      { name: 'verified_by', label: '검증자', type: 'text' },
      { name: 'verified_at', label: '검증일', type: 'date' },
      { name: 'note', label: '내용', type: 'longtext' },
    ],
  },
};
MASTER_TABLES.SOURCE_HISTORY.fields[1].enum = Object.keys(MASTER_TABLES).filter((t) => t !== 'SOURCE_HISTORY');

// 모든 Master 테이블에 공통 메타 필드 부착
for (const t of Object.values(MASTER_TABLES)) {
  t.fields = [...t.fields, ...META_FIELDS.map((f) => ({ ...f, meta: true }))];
}

export const MASTER_TABLE_NAMES = Object.keys(MASTER_TABLES);

/** 테이블에서 expr 형 필드 목록 */
export function exprFields(table) {
  return MASTER_TABLES[table].fields.filter((f) => f.type === 'expr').map((f) => f.name);
}

/* ------------------------------------------------------------------ */
/* 규칙 엔진 변수 사전 (Rule Engine 화면 / 필드 정의서용)                 */
/* ------------------------------------------------------------------ */
export const RULE_VARIABLES = [
  ['fluid.code', '유체 코드 (FLUID_DB.fluid_code)'],
  ['fluid.<필드>', 'FLUID_DB의 모든 필드 (예: fluid.flammable, fluid.toxic, fluid.gas_class)'],
  ['pf.state', '프로젝트 유체 상태'],
  ['pf.concentration', '농도 (wt%)'],
  ['pf.mixture', '혼합물 여부 (bool)'],
  ['pf.op_pressure / pf.design_pressure', '운전/설계 압력 (MPa 환산)'],
  ['pf.op_temp / pf.design_temp', '운전/설계 온도 (°C)'],
  ['asset.kind', "'EQUIPMENT' 또는 'LINE'"],
  ['asset.type', '설비/배관 종류 코드'],
  ['asset.equip.<필드>', 'EQUIPMENT_DB 필드 (예: asset.equip.is_pressure_vessel)'],
  ['asset.design_pressure / asset.op_pressure', '설비/배관 압력 (MPa 환산, 미입력 시 유체 조건 사용)'],
  ['asset.design_temp / asset.op_temp', '온도 (°C)'],
  ['asset.capacity, asset.capacity_unit', '설비 용량'],
  ['asset.storage_kg / asset.storage_m3', '저장량 (kg/ton→kg, m3/L→m3 환산)'],
  ['asset.handling_kg / asset.manufacture_kg / asset.use_kg', '취급/제조/사용량 (kg)'],
  ['asset.nominal_size', '배관 구경 (mm)'],
  ['asset.pipe_install', '배관 설치 형태'],
  ['asset.length_m', '배관 길이 (m)'],
  ['asset.roles', "시설 역할 목록 (예: asset.roles contains '저장')"],
  ['asset.legal_facility', '법적 시설 분류 코드'],
  ['asset.inside_site', '사업소 내 여부 (bool)'],
  ['asset.install_env', '설치환경'],
  ['asset.change_type', '신규/증설/변경 …'],
  ['asset.existing_permit_codes', '기존 인허가 코드 목록'],
  ['agg.storage_kg / agg.handling_kg / agg.manufacture_kg / agg.use_kg', '판정 단위 합산량 (kg)'],
  ['agg.storage_m3', '판정 단위 합산 저장량 (m3)'],
  ['agg.max_design_pressure', '판정 단위 최대 설계압력 (MPa)'],
  ['agg.max_concentration / agg.min_concentration', '판정 단위 내 최고/최저 농도 (wt%)'],
  ['agg.count', '판정 단위 설비/배관 수'],
  ['agg.roles / agg.kinds / agg.fluid_codes', "판정 단위 내 시설 역할 · 설비/배관 구분 · 유체 코드 목록 (예: agg.kinds contains 'LINE')"],
  ['project.kind', '신규/증설/개조/이설/철거'],
  ['project.industrial_complex', '산업단지 여부 (bool)'],
  ['project.business_type', '사업 종류'],
  ['project.site_industry', '사업장 업종'],
  ['project.existing_permit_codes', '사업장 기존 인허가 코드 목록'],
  ['asset.<변수명> / pf.<변수명> / project.<변수명>', 'Variable DB(VARIABLE_DEF)에 등록한 추가 판정 변수 (예: asset.road_crossing, asset.mawp, asset.release_grade)'],
  ['agg.max_<변수명> / agg.min_<변수명> / agg.sum_<변수명>', 'Variable DB 숫자 변수의 판정 단위 최대·최소·합계'],
  ["comp_kg('성분코드', '기준')", "혼합유체 성분량(kg). 기준: storage/handling/manufacture/use. 판정 단위 합산. 예: comp_kg('NH3', 'storage')"],
  ["comp_pct('성분코드')", '성분 농도 wt% (판정 단위 최대값)'],
  ["ratio_sum('기준', '코드1', 규정량1, '코드2', 규정량2, ...)", '규정량 대비 비율 합산 Σ(성분량/규정량)'],
];
