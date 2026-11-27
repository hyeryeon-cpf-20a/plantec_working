// 프로젝트 업무 데이터 필드 정의 (폼 생성 + 서버 입력 검증 공용)
import {
  PROJECT_KINDS, FLUID_STATES, PRESSURE_UNITS, QTY_UNITS, PIPE_INSTALL, INSTALL_ENV, CHANGE_TYPES, FACILITY_ROLES,
  PERMIT_STATUS, APPLICABILITY, PERMIT_TYPES, PERMIT_CATEGORIES, DOC_STATUS, DOC_REQUIREMENT, INSPECTION_KINDS, INSPECTION_CLASS,
  INSPECTION_RESULT, INSPECTION_STATUS, SUPPLEMENT_STATUS, CERT_TYPES, MILESTONE_KEYS, COMMON_DOC_TYPES, EVAL_SCOPES,
} from './schema.js';

export const PROJECT_FIELDS = [
  { name: 'id', label: 'Project ID', type: 'text', readonly: true, desc: '시스템 자동 부여 (변경 불가)' },
  { name: 'name', label: 'Project Name', type: 'text', required: true },
  { name: 'project_no', label: 'Project No.', type: 'text' },
  { name: 'client', label: 'Client (발주처)', type: 'text' },
  { name: 'business_type', label: '사업 종류', type: 'text' },
  { name: 'site_location', label: '사업장 소재지', type: 'text' },
  { name: 'industrial_complex', label: '산업단지 여부', type: 'bool' },
  { name: 'project_kind', label: '신규/증설/개조/이설/철거', type: 'enum', enum: PROJECT_KINDS },
  { name: 'site_industry', label: '사업장 업종', type: 'text' },
  { name: 'existing_permit_codes', label: '사업장 기존 인허가 코드', type: 'text', desc: '쉼표 구분 (Permit DB 코드)' },
  { name: 'contract_date', label: '프로젝트 계약일', type: 'date' },
  { name: 'start_date', label: '프로젝트 시작일', type: 'date' },
  { name: 'construction_start_date', label: '프로젝트 착공일', type: 'date', desc: '프로젝트 전체 착공일 — 인허가 일정 기준일로 사용하지 않음' },
  { name: 'completion_date', label: '프로젝트 준공예정일', type: 'date' },
  { name: 'manager', label: '프로젝트 담당자', type: 'text' },
  { name: 'remarks', label: '비고', type: 'longtext' },
];

export const PROJECT_SETTING_FIELDS = [
  { name: 'law_basis_date', label: '기본 적용 법령 기준일', type: 'date', desc: '이 날짜 기준 시행 중인 Master 데이터만 판정에 사용 (비우면 전체)' },
  { name: 'use_test_data', label: '테스트 법령 데이터 사용', type: 'bool', desc: 'TEST 데이터 사용 시 모든 판정 결과에 TEST 표시' },
  { name: 'allow_unverified', label: '검증 전 법령 데이터 포함 (검토용 판정)', type: 'bool', desc: '기본: 검증 완료 REAL 데이터만 사용. 켜면 미검증·검증 중 데이터도 사용하며 결과에 "미검증 포함" 표시' },
  { name: 'internal_buffer_days', label: '내부 목표 여유일', type: 'int', unit: '일', desc: '법정 기한 대비 내부 목표일 (회사 기준, 법정값 아님)' },
  { name: 'doc_prep_days', label: '서류 준비기간', type: 'int', unit: '일' },
  { name: 'internal_review_days', label: '내부 검토기간', type: 'int', unit: '일' },
  { name: 'supplement_days', label: '예상 보완기간', type: 'int', unit: '일' },
  { name: 'imminent_days', label: '기한 임박 기준', type: 'int', unit: '일' },
];

export const FLUID_FIELDS = [
  { name: 'fluid_uid', label: 'Fluid ID', type: 'text', required: true },
  { name: 'fluid_code', label: '유체 종류 (Fluid DB)', type: 'ref', ref: 'FLUID_DB' },
  { name: 'name', label: '유체명/서비스명', type: 'text' },
  { name: 'state', label: '유체 상태', type: 'enum', enum: FLUID_STATES },
  { name: 'mixture', label: '혼합물', type: 'bool' },
  { name: 'composition', label: '혼합물 구성', type: 'text', desc: '예: H2 75%, N2 25%' },
  { name: 'concentration', label: '농도', type: 'num', unit: 'wt%' },
  { name: 'pressure_unit', label: '압력 단위', type: 'enum', enum: PRESSURE_UNITS, default: 'MPa' },
  { name: 'op_pressure', label: '운전압력', type: 'num', unit: '(g)' },
  { name: 'design_pressure', label: '설계압력', type: 'num', unit: '(g)' },
  { name: 'op_temp', label: '운전온도', type: 'num', unit: '°C' },
  { name: 'design_temp', label: '설계온도', type: 'num', unit: '°C' },
  { name: 'remarks', label: '비고', type: 'longtext' },
];

const QTY = (name, label) => [
  { name: `${name}_qty`, label, type: 'num', group: '용량/수량' },
  { name: `${name}_unit`, label: `${label} 단위`, type: 'enum', enum: QTY_UNITS, group: '용량/수량' },
];

export const ASSET_FIELDS = [
  { name: 'tag_no', label: 'Tag No. / Line No.', type: 'text', required: true, group: '기본' },
  { name: 'name', label: '명칭', type: 'text', group: '기본' },
  { name: 'type_code', label: '종류', type: 'ref', ref: 'EQUIPMENT_DB', refLine: 'PIPING_DB', group: '기본' },
  { name: 'fluid_id', label: '유체 (Fluid ID)', type: 'fluid', group: '기본' },
  { name: 'capacity', label: '설비 용량', type: 'num', group: '용량/수량', kind: 'EQUIPMENT' },
  { name: 'capacity_unit', label: '용량 단위', type: 'text', group: '용량/수량', kind: 'EQUIPMENT' },
  ...QTY('storage', '저장량'), ...QTY('handling', '취급량'), ...QTY('manufacture', '제조량'), ...QTY('use', '사용량'),
  { name: 'pressure_unit', label: '압력 단위', type: 'enum', enum: PRESSURE_UNITS, default: 'MPa', group: '운전조건' },
  { name: 'op_pressure', label: '운전압력', type: 'num', group: '운전조건', desc: '비우면 유체 조건 사용' },
  { name: 'design_pressure', label: '설계압력', type: 'num', group: '운전조건' },
  { name: 'op_temp', label: '운전온도', type: 'num', unit: '°C', group: '운전조건' },
  { name: 'design_temp', label: '설계온도', type: 'num', unit: '°C', group: '운전조건' },
  { name: 'nominal_size', label: '배관 구경', type: 'num', unit: 'mm', group: '배관', kind: 'LINE' },
  { name: 'pipe_install', label: '배관 설치 형태', type: 'enum', enum: PIPE_INSTALL, group: '배관', kind: 'LINE' },
  { name: 'length_m', label: '배관 길이', type: 'num', unit: 'm', group: '배관', kind: 'LINE' },
  { name: 'material', label: '재질', type: 'text', group: '배관' },
  { name: 'roles', label: '시설 역할', type: 'multi', enum: FACILITY_ROLES, group: '법적 분류' },
  { name: 'legal_facility', label: '법적 시설 분류', type: 'ref', ref: 'FACILITY_MASTER', group: '법적 분류' },
  { name: 'process_unit', label: '공정 단위', type: 'text', group: '법적 분류' },
  { name: 'facility_group', label: '법적 시설 단위(그룹)', type: 'text', group: '법적 분류', desc: '동일 그룹은 시설 단위 인허가로 통합' },
  { name: 'inside_site', label: '사업소 내', type: 'bool', group: '설치환경' },
  { name: 'install_env', label: '설치환경', type: 'enum', enum: INSTALL_ENV, group: '설치환경' },
  { name: 'install_location', label: '설치 위치', type: 'text', group: '설치환경' },
  { name: 'burial_depth_m', label: '계획 매설깊이', type: 'num', unit: 'm', group: '설치환경', kind: 'LINE' },
  { name: 'near_building_m', label: '인접 건축물 거리', type: 'num', unit: 'm', group: '설치환경' },
  { name: 'adjacent_utilities', label: '인접 지하매설물', type: 'text', group: '설치환경' },
  { name: 'env_notes', label: '설치환경 비고', type: 'longtext', group: '설치환경' },
  { name: 'change_type', label: '공사 범위', type: 'enum', enum: CHANGE_TYPES, group: '공사 범위' },
  { name: 'existing_permit_codes', label: '기존 허가 (Permit 코드)', type: 'text', group: '공사 범위', desc: '쉼표 구분' },
  { name: 'remarks', label: '비고', type: 'longtext', group: '공사 범위' },
];

export const WP_DATE_FIELDS = [
  ['start_date', '인허가 대상 공사 착공일'], ['material_order_date', '자재 발주예정일'], ['fabrication_date', '설비 제작예정일'],
  ['delivery_date', '설비 반입예정일'], ['foundation_date', '기초 시공예정일'], ['installation_date', '설치예정일'],
  ['welding_date', '배관 용접예정일'], ['burial_date', '매설예정일'], ['conceal_date', '은폐예정일'], ['insulation_date', '보온 시공예정일'],
  ['pressure_test_date', '내압시험예정일'], ['leak_test_date', '기밀시험예정일'], ['completion_date', '공사 완료예정일'],
  ['test_date', '시험예정일'], ['commissioning_date', '시운전예정일'], ['use_start_date', '사용개시예정일'],
  ['operation_start_date', '가동개시예정일'], ['change_event_date', '변경사항 발생일'],
];

export const WP_FIELDS = [
  { name: 'wp_code', label: 'Work Package ID', type: 'text', readonly: true },
  { name: 'name', label: '공사명', type: 'text', required: true },
  { name: 'scope', label: '공사 범위', type: 'longtext' },
  ...WP_DATE_FIELDS.map(([name, label]) => ({ name, label, type: 'date', group: '공정일' })),
  { name: 'manager', label: '공사 담당자', type: 'text' },
  { name: 'remarks', label: '비고', type: 'longtext' },
];

export const PERMIT_EDIT_FIELDS = [
  { name: 'name', label: '인허가 명칭', type: 'text', required: true },
  { name: 'permit_type', label: '인허가 유형', type: 'enum', enum: PERMIT_TYPES },
  { name: 'category', label: '분야', type: 'enum', enum: PERMIT_CATEGORIES },
  { name: 'applicability', label: '판정 상태', type: 'enum', enum: APPLICABILITY },
  { name: 'status', label: '진행상태', type: 'enum', enum: PERMIT_STATUS },
  { name: 'owner', label: '사내 담당자', type: 'text' },
  { name: 'authority', label: '담당/관할기관', type: 'text' },
  { name: 'applicant', label: '신청 주체', type: 'text' },
  { name: 'application_method', label: '신청방법', type: 'text' },
  { name: 'law_ref', label: '적용 법령', type: 'text' },
  { name: 'decree_ref', label: '시행령/시행규칙', type: 'text' },
  { name: 'tech_standard', label: '적용 기술기준', type: 'text' },
  { name: 'internal_target_submit_override', label: '내부 목표 제출일 (직접 지정)', type: 'date', desc: '비우면 자동 산정' },
  { name: 'supplement_days', label: '예상 보완기간 (건별)', type: 'int', unit: '일', desc: '비우면 프로젝트 설정값' },
  { name: 'actual_submit', label: '실제 제출일', type: 'date' },
  { name: 'actual_approval', label: '실제 승인일', type: 'date' },
  { name: 'unit_scope', label: '신청 단위', type: 'enum', enum: EVAL_SCOPES, readonly: true },
  { name: 'remarks', label: '비고', type: 'longtext' },
];

export const DOC_ITEM_FIELDS = [
  { name: 'name', label: '제출서류명', type: 'text', required: true },
  { name: 'requirement', label: '필수/조건부/선택', type: 'enum', enum: DOC_REQUIREMENT },
  { name: 'requirement_desc', label: '서류 요구조건', type: 'longtext' },
  { name: 'law_ref', label: '관련 법령 및 근거', type: 'text' },
  { name: 'dept', label: '작성 담당부서', type: 'text' },
  { name: 'owner', label: '작성 담당자', type: 'text' },
  { name: 'target_date', label: '작성 목표일', type: 'date' },
  { name: 'status', label: '서류 준비상태', type: 'enum', enum: DOC_STATUS },
  { name: 'review_status', label: '내부 검토상태', type: 'enum', enum: ['', '검토 전', '검토 중', '검토 완료', '반려'] },
  { name: 'revision', label: 'Revision', type: 'text' },
  { name: 'actual_submit', label: '실제 제출일', type: 'date' },
  { name: 'supplement_needed', label: '보완 필요', type: 'bool' },
  { name: 'received', label: '기관 접수', type: 'bool' },
  { name: 'remarks', label: '비고', type: 'longtext' },
];

export const INSPECTION_FIELDS = [
  { name: 'name', label: '검사명', type: 'text', required: true },
  { name: 'kind', label: '검사 종류', type: 'enum', enum: INSPECTION_KINDS },
  { name: 'insp_class', label: '검사 구분', type: 'enum', enum: INSPECTION_CLASS },
  { name: 'targets', label: '검사 대상 설비/배관', type: 'text' },
  { name: 'inspection_body', label: '검사기관', type: 'text' },
  { name: 'milestone', label: '검사 시점 기준 공정', type: 'enum', enum: ['', ...MILESTONE_KEYS] },
  { name: 'planned_override', label: '검사 예정일 (직접 지정)', type: 'date' },
  { name: 'apply_date', label: '검사 신청일', type: 'date' },
  { name: 'actual_date', label: '실제 검사일', type: 'date' },
  { name: 'prep_items', label: '검사 전 준비사항', type: 'longtext' },
  { name: 'required_docs', label: '필요 제출서류', type: 'longtext' },
  { name: 'result', label: '검사 결과', type: 'enum', enum: INSPECTION_RESULT },
  { name: 'findings', label: '지적사항', type: 'longtext' },
  { name: 'reinspection', label: '재검사', type: 'bool' },
  { name: 'completed_date', label: '검사 완료일', type: 'date' },
  { name: 'hold_point', label: 'Hold Point', type: 'bool' },
  { name: 'hold_restriction', label: '공사 제한 근거', type: 'longtext' },
  { name: 'next_condition', label: '후속공정 진행조건', type: 'longtext' },
  { name: 'status', label: '상태', type: 'enum', enum: INSPECTION_STATUS },
  { name: 'owner', label: '담당자', type: 'text' },
  { name: 'law_ref', label: '근거', type: 'text' },
  { name: 'remarks', label: '비고', type: 'longtext' },
];

export const SUPPLEMENT_FIELDS = [
  { name: 'request_date', label: '보완요청일', type: 'date', required: true },
  { name: 'content', label: '보완요청 내용', type: 'longtext', required: true },
  { name: 'related_docs', label: '관련 제출서류', type: 'text' },
  { name: 'dept', label: '담당부서', type: 'text' },
  { name: 'owner', label: '담당자', type: 'text' },
  { name: 'due_date', label: '보완 제출기한', type: 'date' },
  { name: 'actual_submit', label: '실제 보완 제출일', type: 'date' },
  { name: 'status', label: '보완상태', type: 'enum', enum: SUPPLEMENT_STATUS },
  { name: 'impact_days', label: '일정 영향(일)', type: 'int', unit: '일' },
  { name: 'remarks', label: '비고', type: 'longtext' },
];

export const CERT_FIELDS = [
  { name: 'cert_type', label: '결과물 종류', type: 'enum', enum: CERT_TYPES, required: true },
  { name: 'cert_no', label: '발급번호', type: 'text' },
  { name: 'issue_date', label: '발급일', type: 'date' },
  { name: 'valid_until', label: '유효기간', type: 'date' },
  { name: 'issuer', label: '발급기관', type: 'text' },
  { name: 'conditions', label: '승인 조건 및 부대조건', type: 'longtext' },
  { name: 'next_action', label: '후속 관리 (정기검사/갱신)', type: 'text' },
  { name: 'next_action_date', label: '후속 관리일', type: 'date' },
  { name: 'remarks', label: '비고', type: 'longtext' },
];

export const DOCUMENT_FIELDS = [
  { name: 'title', label: '문서명', type: 'text', required: true },
  { name: 'doc_no', label: '문서 번호', type: 'text' },
  { name: 'doc_type', label: '문서 유형', type: 'enum', enum: ['', ...COMMON_DOC_TYPES] },
];
