// ⚠ 테스트 데이터 — 실제 법령이 아님
// 프로그램 기능(판정·일정·검사·선후행·의제·면제·변경·커버리지) 시연용 가상 데이터.
// 모든 키는 'TEST-' 접두사, 모든 명칭에 '[TEST]' 표시, data_class = 'TEST'.
// 법령명·조문·기준값·기한·처리기간은 모두 가상의 값이며 어떠한 실제 법령도 반영하지 않는다.
import { all, get, run, now, tx, nextCode } from './db.js';
import { upsertMaster, deactivateMaster, coerceRow } from './master.js';
import { MASTER_TABLES } from '../shared/schema.js';
import { importDesignData, runDetermination, applyCandidates, POSITIVE_STATUSES, recalcProject, deriveDesignRequirements } from './engine.js';
import { logHistory } from './history.js';

const T = { data_class: 'TEST', verification_status: '미검증', source_ref: '테스트용 가상 데이터 (실제 법령 아님)' };
const L = (id) => ({ law_id: id, article: '[TEST] 가상 조문' });

export const TEST_DATA = {
  LAW_DB: [
    { law_id: 'TEST-LAW-GAS', law_name: '[TEST] 가스안전 테스트법 (가상 법령)', law_level: '법률', category: '고압가스' },
    { law_id: 'TEST-LAW-GAS-R', law_name: '[TEST] 가스안전 테스트법 시행규칙 (가상)', law_level: '시행규칙', parent_law_id: 'TEST-LAW-GAS', category: '고압가스' },
    { law_id: 'TEST-LAW-STD', law_name: '[TEST] 가스 테스트 기술기준 (가상)', law_level: '기술기준', category: '고압가스' },
    { law_id: 'TEST-LAW-CHEM', law_name: '[TEST] 화학물질 테스트법 (가상 법령)', law_level: '법률', category: '화학물질' },
    { law_id: 'TEST-LAW-SAFE', law_name: '[TEST] 산업안전 테스트법 (가상 법령)', law_level: '법률', category: '산업안전' },
    { law_id: 'TEST-LAW-ROAD', law_name: '[TEST] 도로 테스트법 (가상 법령)', law_level: '법률', category: '도로' },
  ],
  PERMIT_AUTHORITY: [
    { authority_code: 'TEST-AUTH-CITY', authority_name: '[TEST] 가상 지자체', authority_type: '지방자치단체', application_method: '[TEST] 전자민원 (가상)' },
    { authority_code: 'TEST-AUTH-INSP', authority_name: '[TEST] 가상 가스검사기관', authority_type: '검사기관', application_method: '[TEST] 검사기관 온라인 신청 (가상)' },
    { authority_code: 'TEST-AUTH-ENV', authority_name: '[TEST] 가상 환경관청', authority_type: '중앙행정기관' },
    { authority_code: 'TEST-AUTH-LABOR', authority_name: '[TEST] 가상 노동관청', authority_type: '중앙행정기관' },
  ],
  FLUID_DB: [
    { fluid_code: 'TEST-NH3', name_ko: '암모니아 [TEST]', name_en: 'Ammonia', formula: 'NH3', std_state: '기체', flammable: 1, toxic: 1, gas_group: 'IIA', temp_class: 'T1', chem_class: '사고대비물질(TEST)', gas_class: '가연성,독성,특정고압가스' },
    { fluid_code: 'TEST-H2', name_ko: '수소 [TEST]', name_en: 'Hydrogen', formula: 'H2', std_state: '기체', flammable: 1, toxic: 0, gas_group: 'IIC', temp_class: 'T1', gas_class: '가연성,특정고압가스' },
    { fluid_code: 'TEST-NG', name_ko: '도시가스(천연가스) [TEST]', name_en: 'Natural Gas', formula: 'CH4', std_state: '기체', flammable: 1, toxic: 0, gas_group: 'IIA', temp_class: 'T1', gas_class: '가연성' },
    { fluid_code: 'TEST-N2', name_ko: '질소 [TEST]', name_en: 'Nitrogen', formula: 'N2', std_state: '기체', flammable: 0, toxic: 0, gas_group: '해당없음', temp_class: '해당없음', gas_class: '불활성' },
  ],
  EQUIPMENT_DB: [
    { equip_type_code: 'TEST-TANK', name_ko: '저장탱크 [TEST]', category: '저장탱크', capacity_unit: 'm3', is_pressure_vessel: 1 },
    { equip_type_code: 'TEST-PV', name_ko: '압력용기 [TEST]', category: '압력용기', capacity_unit: 'm3', is_pressure_vessel: 1 },
    { equip_type_code: 'TEST-VAP', name_ko: '기화기 [TEST]', category: '기화기', is_pressure_vessel: 0 },
    { equip_type_code: 'TEST-COMP', name_ko: '압축기 [TEST]', category: '압축기', capacity_unit: 'Nm3/h', is_pressure_vessel: 0 },
  ],
  PIPING_DB: [
    { pipe_type_code: 'TEST-PIPE-PROC', name_ko: '공정배관 [TEST]', service: '공정배관' },
    { pipe_type_code: 'TEST-PIPE-SUP', name_ko: '공급배관 [TEST]', service: '공급배관' },
  ],
  FACILITY_MASTER: [
    { facility_code: 'TEST-FAC-STORE', name: '저장시설 [TEST]', ...L('TEST-LAW-GAS') },
    { facility_code: 'TEST-FAC-MFG', name: '제조시설 [TEST]', ...L('TEST-LAW-GAS') },
    { facility_code: 'TEST-FAC-USE', name: '사용시설 [TEST]', ...L('TEST-LAW-GAS') },
    { facility_code: 'TEST-FAC-SUP', name: '공급시설 [TEST]', ...L('TEST-LAW-GAS') },
  ],
  PERMIT_MASTER: [
    { permit_code: 'TEST-P-KGS', permit_name: '[TEST] 기술검토 (가상)', permit_type: '기술검토', category: '고압가스', ...L('TEST-LAW-STD'), authority_code: 'TEST-AUTH-INSP', application_unit: 'FACILITY', applicant: '사업자' },
    { permit_code: 'TEST-P-GAS-MFG', permit_name: '[TEST] 고압가스 제조허가 (가상)', permit_type: '허가', category: '고압가스', ...L('TEST-LAW-GAS'), decree_ref: '[TEST] 시행규칙 가상 조문', authority_code: 'TEST-AUTH-CITY', application_unit: 'FACILITY', applicant: '사업자' },
    { permit_code: 'TEST-P-GAS-STORE', permit_name: '[TEST] 고압가스 저장소 설치허가 (가상)', permit_type: '허가', category: '고압가스', ...L('TEST-LAW-GAS'), authority_code: 'TEST-AUTH-CITY', application_unit: 'FACILITY', applicant: '사업자' },
    { permit_code: 'TEST-P-GAS-USE', permit_name: '[TEST] 특정고압가스 사용신고 (가상)', permit_type: '신고', category: '고압가스', ...L('TEST-LAW-GAS'), authority_code: 'TEST-AUTH-CITY', application_unit: 'SITE', applicant: '사용자' },
    { permit_code: 'TEST-P-GAS-CHG', permit_name: '[TEST] 고압가스 변경허가 (가상)', permit_type: '허가', category: '고압가스', ...L('TEST-LAW-GAS'), authority_code: 'TEST-AUTH-CITY', application_unit: 'FACILITY' },
    { permit_code: 'TEST-P-CHEM-PLAN', permit_name: '[TEST] 화학사고 예방계획서 제출·심사 (가상)', permit_type: '심사', category: '화학물질', ...L('TEST-LAW-CHEM'), authority_code: 'TEST-AUTH-ENV', application_unit: 'SITE' },
    { permit_code: 'TEST-P-CHEM-INSP', permit_name: '[TEST] 화학물질 취급시설 설치검사 (가상)', permit_type: '검사', category: '화학물질', ...L('TEST-LAW-CHEM'), authority_code: 'TEST-AUTH-ENV', application_unit: 'SITE' },
    { permit_code: 'TEST-P-PSM', permit_name: '[TEST] 공정안전보고서 제출·심사 (가상)', permit_type: '심사', category: '산업안전', ...L('TEST-LAW-SAFE'), authority_code: 'TEST-AUTH-LABOR', application_unit: 'SITE' },
    { permit_code: 'TEST-P-PV', permit_name: '[TEST] 압력용기 안전인증 (가상)', permit_type: '검사', category: '산업안전', ...L('TEST-LAW-SAFE'), authority_code: 'TEST-AUTH-LABOR', application_unit: 'ASSET', applicant: '제조자' },
    { permit_code: 'TEST-P-ROAD', permit_name: '[TEST] 도로 굴착·점용 허가 (가상)', permit_type: '허가', category: '도로', ...L('TEST-LAW-ROAD'), authority_code: 'TEST-AUTH-CITY', application_unit: 'WORK_PACKAGE' },
  ],
  PERMIT_APPLICABILITY: [
    { rule_id: 'TEST-R-KGS', permit_code: 'TEST-P-KGS', target_kind: 'ANY', eval_scope: 'FACILITY', aggregate_basis: 'SUM_BY_FLUID', condition: "agg.max_design_pressure >= 1 and (fluid.flammable or fluid.toxic)", result: '적용 대상', reason_text: '[TEST] 가연성/독성 가스 설계압력 1 MPa 이상 시설 (가상 조건)', ...L('TEST-LAW-STD') },
    { rule_id: 'TEST-R-MFG', permit_code: 'TEST-P-GAS-MFG', target_kind: 'ANY', eval_scope: 'FACILITY', aggregate_basis: 'SUM_BY_FLUID', condition: "agg.roles contains '제조' and agg.max_design_pressure >= 1", result: '적용 대상', reason_text: '[TEST] 1 MPa 이상 가스 제조시설 (가상 조건)', ...L('TEST-LAW-GAS') },
    { rule_id: 'TEST-R-STORE', permit_code: 'TEST-P-GAS-STORE', target_kind: 'EQUIPMENT', eval_scope: 'FACILITY', aggregate_basis: 'SUM_BY_FLUID', condition: "agg.roles contains '저장' and agg.storage_kg >= 1000 and (fluid.flammable or fluid.toxic)", result: '적용 대상', reason_text: '[TEST] 시설 단위 동일 가스 합산 저장량 1,000 kg 이상 (가상 기준)', ...L('TEST-LAW-GAS') },
    { rule_id: 'TEST-R-USE', permit_code: 'TEST-P-GAS-USE', target_kind: 'EQUIPMENT', eval_scope: 'SITE', aggregate_basis: 'SUM_BY_FLUID', condition: "agg.roles contains '사용' and fluid.gas_class contains '특정고압가스' and agg.storage_kg >= 100", result: '적용 대상', reason_text: '[TEST] 사업장 합산 특정고압가스 저장량 100 kg 이상 사용 (가상 기준)', ...L('TEST-LAW-GAS') },
    { rule_id: 'TEST-R-CHEM', permit_code: 'TEST-P-CHEM-PLAN', target_kind: 'EQUIPMENT', eval_scope: 'SITE', aggregate_basis: 'SUM_BY_FLUID', condition: "fluid.chem_class contains '사고대비물질' and agg.storage_kg >= 10000", result: '적용 대상', reason_text: '[TEST] 사업장 합산 사고대비물질 10 ton 이상 (가상 기준)', ...L('TEST-LAW-CHEM') },
    { rule_id: 'TEST-R-CHEM-I', permit_code: 'TEST-P-CHEM-INSP', target_kind: 'EQUIPMENT', eval_scope: 'SITE', aggregate_basis: 'SUM_BY_FLUID', condition: "fluid.chem_class contains '사고대비물질' and agg.storage_kg >= 10000", result: '적용 대상', reason_text: '[TEST] 사고대비물질 취급시설 신설 (가상 기준)', ...L('TEST-LAW-CHEM') },
    { rule_id: 'TEST-R-PSM', permit_code: 'TEST-P-PSM', target_kind: 'EQUIPMENT', eval_scope: 'SITE', aggregate_basis: 'SUM_BY_FLUID', condition: "fluid.toxic and agg.storage_kg >= 20000", result: '적용 대상', reason_text: '[TEST] 독성물질 사업장 합산 20 ton 이상 (가상 기준)', ...L('TEST-LAW-SAFE') },
    { rule_id: 'TEST-R-PSM-H2', permit_code: 'TEST-P-PSM', target_kind: 'EQUIPMENT', eval_scope: 'SITE', aggregate_basis: 'SUM_BY_FLUID', condition: "fluid.code == 'TEST-H2' and agg.storage_kg >= 5000", result: '전문 검토 필요', reason_text: '[TEST] 수소 합산량 기준 검토 (가상)', ...L('TEST-LAW-SAFE') },
    { rule_id: 'TEST-R-PV', permit_code: 'TEST-P-PV', target_kind: 'EQUIPMENT', eval_scope: 'ASSET', aggregate_basis: 'NONE', condition: 'asset.equip.is_pressure_vessel and asset.design_pressure >= 0.2', result: '적용 대상', reason_text: '[TEST] 설계압력 0.2 MPa 이상 압력용기 (가상 기준)', ...L('TEST-LAW-SAFE') },
    { rule_id: 'TEST-R-ROAD', permit_code: 'TEST-P-ROAD', target_kind: 'LINE', eval_scope: 'ASSET', aggregate_basis: 'NONE', condition: "asset.pipe_install == '지하매설' and asset.inside_site == false", result: '적용 대상', reason_text: '[TEST] 사업소 밖 도로 하부 매설배관 (가상 조건)', ...L('TEST-LAW-ROAD') },
  ],
  PERMIT_EXEMPTION: [
    { exemption_id: 'TEST-X-PV', permit_code: 'TEST-P-PV', condition: 'asset.capacity < 0.04', result: '면제', reason_text: '[TEST] 내용적 0.04 m3 미만 소형 용기 (가상 면제조건)', ...L('TEST-LAW-SAFE') },
  ],
  PERMIT_CHANGE_RULE: [
    { change_rule_id: 'TEST-C-MFG', base_permit_code: 'TEST-P-GAS-MFG', change_permit_code: 'TEST-P-GAS-CHG', condition: "asset.change_type in ['증설','변경','개조'] and project.existing_permit_codes contains 'TEST-P-GAS-MFG'", description: '[TEST] 기존 제조허가 시설의 증설·변경 (가상 조건)', ...L('TEST-LAW-GAS') },
  ],
  PERMIT_DEEMED_APPROVAL: [
    { deemed_id: 'TEST-D-STORE', host_permit_code: 'TEST-P-GAS-MFG', deemed_permit_code: 'TEST-P-GAS-STORE', condition: '', needs_consultation: 1, description: '[TEST] 제조허가 시 동일 시설 저장소 허가 의제 가능 (가상 규정)', ...L('TEST-LAW-GAS') },
  ],
  PERMIT_DEADLINE: [
    { deadline_id: 'TEST-DL-KGS', permit_code: 'TEST-P-KGS', milestone: 'START', offset_days: 60, direction: 'BEFORE', day_type: 'CALENDAR', requirement_kind: 'APPROVE', ...L('TEST-LAW-STD') },
    { deadline_id: 'TEST-DL-MFG', permit_code: 'TEST-P-GAS-MFG', milestone: 'START', offset_days: 0, direction: 'BEFORE', day_type: 'CALENDAR', requirement_kind: 'APPROVE', ...L('TEST-LAW-GAS-R') },
    { deadline_id: 'TEST-DL-MFG2', permit_code: 'TEST-P-GAS-MFG', milestone: 'PRIOR_APPROVAL', prior_permit_code: 'TEST-P-KGS', offset_days: 0, direction: 'AFTER', day_type: 'CALENDAR', requirement_kind: 'SUBMIT', ...L('TEST-LAW-GAS-R') },
    { deadline_id: 'TEST-DL-STORE', permit_code: 'TEST-P-GAS-STORE', milestone: 'START', offset_days: 0, direction: 'BEFORE', day_type: 'CALENDAR', requirement_kind: 'APPROVE', ...L('TEST-LAW-GAS-R') },
    { deadline_id: 'TEST-DL-USE', permit_code: 'TEST-P-GAS-USE', milestone: 'USE_START', offset_days: 7, direction: 'BEFORE', day_type: 'BUSINESS', requirement_kind: 'SUBMIT', ...L('TEST-LAW-GAS-R') },
    { deadline_id: 'TEST-DL-CHEM', permit_code: 'TEST-P-CHEM-PLAN', milestone: 'START', offset_days: 30, direction: 'BEFORE', day_type: 'CALENDAR', requirement_kind: 'SUBMIT', ...L('TEST-LAW-CHEM') },
    { deadline_id: 'TEST-DL-CHEMI', permit_code: 'TEST-P-CHEM-INSP', milestone: 'USE_START', offset_days: 0, direction: 'BEFORE', day_type: 'CALENDAR', requirement_kind: 'APPROVE', ...L('TEST-LAW-CHEM') },
    { deadline_id: 'TEST-DL-PSM', permit_code: 'TEST-P-PSM', milestone: 'START', offset_days: 30, direction: 'BEFORE', day_type: 'CALENDAR', requirement_kind: 'SUBMIT', ...L('TEST-LAW-SAFE') },
    { deadline_id: 'TEST-DL-PV', permit_code: 'TEST-P-PV', milestone: 'FABRICATION', offset_days: 0, direction: 'BEFORE', day_type: 'CALENDAR', requirement_kind: 'APPROVE', ...L('TEST-LAW-SAFE') },
    { deadline_id: 'TEST-DL-ROAD', permit_code: 'TEST-P-ROAD', milestone: 'START', offset_days: 5, direction: 'BEFORE', day_type: 'BUSINESS', requirement_kind: 'APPROVE', ...L('TEST-LAW-ROAD') },
  ],
  PERMIT_PROCESSING_TIME: [
    { proc_id: 'TEST-PT-KGS', permit_code: 'TEST-P-KGS', processing_days: 15, day_type: 'BUSINESS', ...L('TEST-LAW-STD') },
    { proc_id: 'TEST-PT-MFG', permit_code: 'TEST-P-GAS-MFG', processing_days: 20, day_type: 'BUSINESS', ...L('TEST-LAW-GAS-R') },
    { proc_id: 'TEST-PT-STORE', permit_code: 'TEST-P-GAS-STORE', processing_days: 20, day_type: 'BUSINESS', ...L('TEST-LAW-GAS-R') },
    { proc_id: 'TEST-PT-USE', permit_code: 'TEST-P-GAS-USE', processing_days: 5, day_type: 'BUSINESS', ...L('TEST-LAW-GAS-R') },
    { proc_id: 'TEST-PT-CHEM', permit_code: 'TEST-P-CHEM-PLAN', processing_days: 30, day_type: 'CALENDAR', ...L('TEST-LAW-CHEM') },
    { proc_id: 'TEST-PT-PSM', permit_code: 'TEST-P-PSM', processing_days: 30, day_type: 'CALENDAR', ...L('TEST-LAW-SAFE') },
    { proc_id: 'TEST-PT-PV', permit_code: 'TEST-P-PV', processing_days: 10, day_type: 'BUSINESS', ...L('TEST-LAW-SAFE') },
    { proc_id: 'TEST-PT-ROAD', permit_code: 'TEST-P-ROAD', processing_days: 15, day_type: 'BUSINESS', ...L('TEST-LAW-ROAD') },
  ],
  PERMIT_DOCUMENT: [
    { doc_code: 'TEST-DOC-MFG-01', permit_code: 'TEST-P-GAS-MFG', doc_name: '[TEST] 허가 신청서', requirement: '필수', default_dept: '인허가팀', sort_order: 1 },
    { doc_code: 'TEST-DOC-MFG-02', permit_code: 'TEST-P-GAS-MFG', doc_name: '[TEST] 사업계획서', requirement: '필수', default_dept: '사업관리팀', sort_order: 2 },
    { doc_code: 'TEST-DOC-MFG-03', permit_code: 'TEST-P-GAS-MFG', doc_name: '[TEST] 기술검토 결과서', requirement: '필수', default_dept: '공정설계팀', sort_order: 3 },
    { doc_code: 'TEST-DOC-MFG-04', permit_code: 'TEST-P-GAS-MFG', doc_name: 'P&ID', requirement: '필수', common_doc_type: 'P&ID', default_dept: '공정설계팀', sort_order: 4 },
    { doc_code: 'TEST-DOC-MFG-05', permit_code: 'TEST-P-GAS-MFG', doc_name: 'Plot Plan', requirement: '필수', common_doc_type: 'Plot Plan', default_dept: '배관설계팀', sort_order: 5 },
    { doc_code: 'TEST-DOC-MFG-06', permit_code: 'TEST-P-GAS-MFG', doc_name: '[TEST] 독성가스 확산 영향 자료', requirement: '조건부', condition: 'fluid.toxic', requirement_desc: '[TEST] 독성가스 취급 시 제출 (가상 요건)', default_dept: '안전팀', sort_order: 6 },
    { doc_code: 'TEST-DOC-KGS-01', permit_code: 'TEST-P-KGS', doc_name: '[TEST] 기술검토 신청서', requirement: '필수', default_dept: '인허가팀', sort_order: 1 },
    { doc_code: 'TEST-DOC-KGS-02', permit_code: 'TEST-P-KGS', doc_name: 'P&ID', requirement: '필수', common_doc_type: 'P&ID', sort_order: 2 },
    { doc_code: 'TEST-DOC-KGS-03', permit_code: 'TEST-P-KGS', doc_name: 'Equipment List', requirement: '필수', common_doc_type: 'Equipment List', sort_order: 3 },
    { doc_code: 'TEST-DOC-KGS-04', permit_code: 'TEST-P-KGS', doc_name: '[TEST] 강도 계산서', requirement: '필수', default_dept: '기계설계팀', sort_order: 4 },
    { doc_code: 'TEST-DOC-STORE-01', permit_code: 'TEST-P-GAS-STORE', doc_name: '[TEST] 저장소 설치허가 신청서', requirement: '필수', sort_order: 1 },
    { doc_code: 'TEST-DOC-STORE-02', permit_code: 'TEST-P-GAS-STORE', doc_name: 'Plot Plan', requirement: '필수', common_doc_type: 'Plot Plan', sort_order: 2 },
    { doc_code: 'TEST-DOC-USE-01', permit_code: 'TEST-P-GAS-USE', doc_name: '[TEST] 사용신고서', requirement: '필수', sort_order: 1 },
    { doc_code: 'TEST-DOC-USE-02', permit_code: 'TEST-P-GAS-USE', doc_name: '[TEST] 사용시설 배치도', requirement: '필수', common_doc_type: 'Layout', sort_order: 2 },
    { doc_code: 'TEST-DOC-CHEM-01', permit_code: 'TEST-P-CHEM-PLAN', doc_name: '[TEST] 예방계획서 본문', requirement: '필수', default_dept: '안전팀', sort_order: 1 },
    { doc_code: 'TEST-DOC-CHEM-02', permit_code: 'TEST-P-CHEM-PLAN', doc_name: 'Equipment List', requirement: '필수', common_doc_type: 'Equipment List', sort_order: 2 },
    { doc_code: 'TEST-DOC-PSM-01', permit_code: 'TEST-P-PSM', doc_name: '[TEST] 공정안전자료', requirement: '필수', default_dept: '공정설계팀', sort_order: 1 },
    { doc_code: 'TEST-DOC-PSM-02', permit_code: 'TEST-P-PSM', doc_name: '[TEST] 위험성 평가서', requirement: '필수', default_dept: '안전팀', sort_order: 2 },
    { doc_code: 'TEST-DOC-PSM-03', permit_code: 'TEST-P-PSM', doc_name: 'P&ID', requirement: '필수', common_doc_type: 'P&ID', sort_order: 3 },
    { doc_code: 'TEST-DOC-PV-01', permit_code: 'TEST-P-PV', doc_name: '[TEST] 설계도면 및 강도계산서', requirement: '필수', default_dept: '기계설계팀', sort_order: 1 },
    { doc_code: 'TEST-DOC-ROAD-01', permit_code: 'TEST-P-ROAD', doc_name: '[TEST] 도로점용 허가 신청서', requirement: '필수', sort_order: 1 },
    { doc_code: 'TEST-DOC-ROAD-02', permit_code: 'TEST-P-ROAD', doc_name: '[TEST] 굴착 위치도', requirement: '필수', common_doc_type: '위치도', sort_order: 2 },
  ],
  PERMIT_INSPECTION: [
    { insp_code: 'TEST-I-MFG-MID', permit_code: 'TEST-P-GAS-MFG', insp_name: '[TEST] 중간검사 (매설 전)', insp_kind: '중간검사', insp_class: '법정 검사', condition: "agg.kinds contains 'LINE'", milestone: 'BURIAL', timing_offset_days: 3, timing_direction: 'BEFORE', apply_lead_days: 7, lead_day_type: 'CALENDAR', hold_point: 1, hold_restriction: '[TEST] 중간검사 합격 전 배관 매설 금지 (가상 규정)', inspection_body: 'TEST-AUTH-INSP', next_condition: '[TEST] 합격 후 매설 진행', ...L('TEST-LAW-GAS-R') },
    { insp_code: 'TEST-I-MFG-PT', permit_code: 'TEST-P-GAS-MFG', insp_name: '[TEST] 내압·기밀시험 입회', insp_kind: '내압시험', insp_class: '법정 시험', milestone: 'PRESSURE_TEST', timing_offset_days: 0, timing_direction: 'BEFORE', apply_lead_days: 5, lead_day_type: 'BUSINESS', inspection_body: 'TEST-AUTH-INSP', ...L('TEST-LAW-STD') },
    { insp_code: 'TEST-I-MFG-FIN', permit_code: 'TEST-P-GAS-MFG', insp_name: '[TEST] 완성검사', insp_kind: '완성검사', insp_class: '법정 검사', milestone: 'COMPLETION', timing_offset_days: 7, timing_direction: 'AFTER', apply_lead_days: 10, lead_day_type: 'CALENDAR', hold_point: 1, hold_restriction: '[TEST] 완성검사 합격 전 사용 개시 금지 (가상 규정)', inspection_body: 'TEST-AUTH-INSP', prep_items: '[TEST] 시험성적서, 비파괴검사 결과', ...L('TEST-LAW-GAS-R') },
    { insp_code: 'TEST-I-MFG-REG', permit_code: 'TEST-P-GAS-MFG', insp_name: '[TEST] 정기검사', insp_kind: '정기검사', insp_class: '법정 검사', inspection_body: 'TEST-AUTH-INSP', ...L('TEST-LAW-GAS-R') },
    { insp_code: 'TEST-I-CHEM', permit_code: 'TEST-P-CHEM-INSP', insp_name: '[TEST] 취급시설 설치검사', insp_kind: '설치검사', insp_class: '법정 검사', milestone: 'COMPLETION', timing_offset_days: 5, timing_direction: 'AFTER', apply_lead_days: 14, lead_day_type: 'CALENDAR', hold_point: 1, hold_restriction: '[TEST] 검사 전 가동 금지 (가상 규정)', ...L('TEST-LAW-CHEM') },
    { insp_code: 'TEST-I-PV-FAB', permit_code: 'TEST-P-PV', insp_name: '[TEST] 제작검사', insp_kind: '제작검사', insp_class: '법정 검사', milestone: 'FABRICATION', timing_offset_days: 14, timing_direction: 'AFTER', apply_lead_days: 7, lead_day_type: 'BUSINESS', ...L('TEST-LAW-SAFE') },
    { insp_code: 'TEST-I-QC', permit_code: 'TEST-P-PV', insp_name: '[TEST] 발주처 입회검사 (FAT)', insp_kind: '기타 법정 검사', insp_class: '발주처 검사', milestone: 'DELIVERY', timing_offset_days: 7, timing_direction: 'BEFORE' },
  ],
  PERMIT_SEQUENCE: [
    { seq_id: 'TEST-S-1', pred_type: 'PERMIT', pred_code: 'TEST-P-KGS', succ_type: 'PERMIT', succ_code: 'TEST-P-GAS-MFG', relation: 'LEGAL', lag_days: 0, relation_desc: '[TEST] 기술검토 완료 후 허가 신청 (가상)', ...L('TEST-LAW-GAS-R') },
    { seq_id: 'TEST-S-2', pred_type: 'PERMIT', pred_code: 'TEST-P-GAS-MFG', succ_type: 'MILESTONE', succ_code: 'START', relation: 'LEGAL', lag_days: 0, relation_desc: '[TEST] 허가 완료 후 착공 (가상)', ...L('TEST-LAW-GAS') },
    { seq_id: 'TEST-S-3', pred_type: 'INSPECTION', pred_code: 'TEST-I-MFG-MID', succ_type: 'MILESTONE', succ_code: 'BURIAL', relation: 'LEGAL', lag_days: 0, relation_desc: '[TEST] 중간검사 완료 후 매설 (가상)', ...L('TEST-LAW-GAS-R') },
    { seq_id: 'TEST-S-4', pred_type: 'MILESTONE', pred_code: 'PRESSURE_TEST', succ_type: 'INSPECTION', succ_code: 'TEST-I-MFG-FIN', relation: 'LEGAL', lag_days: 0, relation_desc: '[TEST] 시험 완료 후 완성검사 (가상)' },
    { seq_id: 'TEST-S-5', pred_type: 'INSPECTION', pred_code: 'TEST-I-MFG-FIN', succ_type: 'MILESTONE', succ_code: 'USE_START', relation: 'LEGAL', lag_days: 0, relation_desc: '[TEST] 완성검사 후 사용 개시 (가상)', ...L('TEST-LAW-GAS') },
    { seq_id: 'TEST-S-6', pred_type: 'PERMIT', pred_code: 'TEST-P-CHEM-PLAN', succ_type: 'PERMIT', succ_code: 'TEST-P-PSM', relation: 'INTERNAL', lag_days: 7, relation_desc: '[TEST] 사내 업무 순서: 예방계획서 작성 후 PSM 착수 (내부 기준)' },
  ],
  DESIGN_REQ_DB: [
    { req_id: 'TEST-DR-SD-01', category: '법정 안전거리', title: '[TEST] 저장설비 보호시설 안전거리', target_kind: 'EQUIPMENT', condition: "(fluid.flammable or fluid.toxic) and asset.roles contains '저장'", requirement_text: '[TEST] 저장량에 따른 보호시설까지 최소 안전거리 확보 (가상 산식: max(10, 저장량 ton × 1.2))', value_type: 'MIN', value_expr: 'max(10, asset.storage_kg / 1000 * 1.2)', value_unit: 'm', ...L('TEST-LAW-STD') },
    { req_id: 'TEST-DR-SP-01', category: '설비 이격거리', title: '[TEST] 가연성 설비 간 이격거리', target_kind: 'EQUIPMENT', condition: 'fluid.flammable', requirement_text: '[TEST] 가연성 가스 설비 상호 간 최소 이격 (가상 값)', value_type: 'MIN', value: 3, value_unit: 'm', ...L('TEST-LAW-STD') },
    { req_id: 'TEST-DR-EX-01', category: '방폭', title: '[TEST] 위험장소 구분 적용', target_kind: 'ANY', condition: 'fluid.flammable', requirement_text: '[TEST] 가연성 가스 취급 구역 위험장소 구분 및 방폭 적용 (가상)', value_type: 'TEXT', ...L('TEST-LAW-STD') },
    { req_id: 'TEST-DR-EX-02', category: '방폭기기 선정', title: '[TEST] 방폭기기 그룹/온도등급', target_kind: 'ANY', condition: 'fluid.flammable and exists(fluid.gas_group)', requirement_text: '[TEST] 유체 가스그룹·온도등급 이상의 방폭기기 선정 (가상)', value_type: 'TEXT', ...L('TEST-LAW-STD') },
    { req_id: 'TEST-DR-BD-01', category: '매설깊이', title: '[TEST] 매설배관 최소 매설깊이', target_kind: 'LINE', condition: "asset.pipe_install == '지하매설'", requirement_text: '[TEST] 지하매설 배관 최소 매설깊이 (가상 값)', value_type: 'MIN', value: 1.2, value_unit: 'm', ...L('TEST-LAW-STD') },
    { req_id: 'TEST-DR-BD-02', category: '매설물 이격거리', title: '[TEST] 타 지하매설물 이격거리', target_kind: 'LINE', condition: "asset.pipe_install == '지하매설'", requirement_text: '[TEST] 타 지하매설물과 최소 이격 (가상 값)', value_type: 'MIN', value: 0.3, value_unit: 'm', ...L('TEST-LAW-STD') },
    { req_id: 'TEST-DR-MT-01', category: '재질 및 구조기준', title: '[TEST] 암모니아 접액부 재질 제한', target_kind: 'ANY', condition: "fluid.code == 'TEST-NH3'", requirement_text: '[TEST] 구리·구리합금 접액부 사용 제한 (가상)', value_type: 'TEXT', ...L('TEST-LAW-STD') },
    { req_id: 'TEST-DR-SV-01', category: '안전장치', title: '[TEST] 안전밸브 설치', target_kind: 'EQUIPMENT', condition: 'asset.design_pressure >= 1', requirement_text: '[TEST] 설계압력 이하에서 작동하는 안전밸브 설치 (가상)', value_type: 'TEXT', ...L('TEST-LAW-STD') },
    { req_id: 'TEST-DR-IN-01', category: '설치기준', title: '[TEST] 독성가스 누출검지경보기', target_kind: 'ANY', condition: 'fluid.toxic', requirement_text: '[TEST] 독성가스 누출검지경보기 설치 (가상)', value_type: 'TEXT', ...L('TEST-LAW-STD') },
  ],
  LAW_COVERAGE: [
    { coverage_id: 'TEST-CV-GAS', category: '고압가스', law_id: 'TEST-LAW-GAS', topic: '[TEST] 고압가스 허가·검사', coverage_status: '구축 완료' },
    { coverage_id: 'TEST-CV-CHEM', category: '화학물질', law_id: 'TEST-LAW-CHEM', topic: '[TEST] 화학물질 취급시설', coverage_status: '구축 완료' },
    { coverage_id: 'TEST-CV-SAFE', category: '산업안전', law_id: 'TEST-LAW-SAFE', topic: '[TEST] PSM·압력용기', coverage_status: '구축 완료' },
    { coverage_id: 'TEST-CV-ROAD', category: '도로', law_id: 'TEST-LAW-ROAD', topic: '[TEST] 도로 점용·굴착', coverage_status: '구축 완료' },
    { coverage_id: 'TEST-CV-H2', category: '수소', topic: '[TEST] 수소 전용 법령 절차', trigger_condition: "fluid.code == 'TEST-H2'", coverage_status: '조사 중', gaps: '[TEST] 수소 관련 허가·검사 DB 미구축' },
    { coverage_id: 'TEST-CV-HAZ', category: '위험물', topic: '[TEST] 위험물 제조소·저장소', trigger_condition: 'fluid.flammable', coverage_status: '미조사' },
    { coverage_id: 'TEST-CV-CITY', category: '도시가스', topic: '[TEST] 도시가스 공급·사용시설', trigger_condition: "fluid.code == 'TEST-NG'", coverage_status: '미조사' },
  ],
};

export function loadTestMasterData(userName) {
  const counts = {};
  tx(() => {
    for (const [table, rows] of Object.entries(TEST_DATA)) {
      counts[table] = 0;
      for (const raw of rows) {
        // 업로드와 동일한 형변환·기본값·필수/조건식 검증 적용
        const { row, errors } = coerceRow(table, { ...raw, ...T, remarks: '⚠ 테스트 데이터 — 실제 법령 아님' });
        if (errors.length) throw new Error(`TEST 데이터 오류 ${table}: ${errors.map((e) => `${e.field} ${e.message}`).join(', ')}`);
        upsertMaster(table, row, userName);
        counts[table]++;
      }
    }
  });
  return counts;
}

/** 테스트 데이터 전체 비활성화 (삭제하지 않고 이력 보존) */
export function deactivateTestData(userName) {
  let n = 0;
  tx(() => {
    for (const table of Object.keys(TEST_DATA)) {
      const pk = MASTER_TABLES[table].pk;
      for (const r of all(`SELECT "${pk}" k FROM "${table}" WHERE data_class = 'TEST' AND _active = 1`)) {
        deactivateMaster(table, r.k, userName);
        n++;
      }
    }
  });
  return n;
}

/** 요구사항 4장 예시(가상 날짜) 기반 샘플 프로젝트 */
export function createSampleProject(user) {
  const year = new Date().getFullYear();
  const pid = nextCode('GLOBAL', `PJ-${year}`, 4);
  tx(() => {
    run(`INSERT INTO projects(id, name, project_no, client, business_type, site_location, industrial_complex, project_kind, site_industry, contract_date, start_date, construction_start_date, completion_date, manager, remarks, use_test_data, created_at, updated_at, created_by)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,?,?,?)`,
    pid, '[TEST] 샘플 암모니아·수소 설비 프로젝트', 'TEST-0001', '[TEST] 가상 발주처', '화학 플랜트 (가상)', '[TEST] 가상 산업단지', 1, '신규', '[TEST] 화학제품 제조업',
    '2026-12-01', '2027-01-04', '2027-03-01', '2027-12-31', user.display_name, '⚠ 테스트 데이터 시연용 프로젝트. 날짜는 기능 설명용 가상 예시입니다.', now(), now(), user.username);
    run('INSERT INTO project_members(project_id, user_id, role) VALUES(?,?,?)', pid, user.id, 'OWNER');
    const F = (uid, code, name, state, op, dp, ot, dt) => Number(run(`INSERT INTO p_fluid(project_id, module, fluid_uid, fluid_code, name, state, pressure_unit, op_pressure, design_pressure, op_temp, design_temp, created_at, updated_at, updated_by)
      VALUES(?, 'ENG', ?, ?, ?, ?, 'MPa', ?, ?, ?, ?, ?, ?, ?)`, pid, uid, code, name, state, op, dp, ot, dt, now(), now(), user.display_name).lastInsertRowid);
    const f1 = F('F-001', 'TEST-NH3', '액화 암모니아', '액화가스', 1.2, 1.8, 20, 50);
    const f2 = F('F-002', 'TEST-H2', '압축 수소', '압축가스', 7.0, 9.5, 25, 60);
    const f3 = F('F-003', 'TEST-NG', '도시가스', '기체', 0.4, 0.8, 15, 40);
    for (let i = 1; i <= 3; i++) nextCode(`${pid}:ENG`, 'F', 3);
    const A = (o) => {
      const cols = Object.keys(o);
      return Number(run(`INSERT INTO p_asset(project_id, module, ${cols.join(',')}, created_at, updated_at, updated_by) VALUES(?, 'ENG', ${cols.map(() => '?').join(',')}, ?, ?, ?)`, pid, ...cols.map((c) => o[c]), now(), now(), user.display_name).lastInsertRowid);
    };
    A({ asset_kind: 'EQUIPMENT', tag_no: 'TK-101', name: '암모니아 저장탱크 A', type_code: 'TEST-TANK', fluid_id: f1, capacity: 50, capacity_unit: 'm3', storage_qty: 25, storage_unit: 'ton', design_pressure: 1.8, pressure_unit: 'MPa', roles: '저장,제조', legal_facility: 'TEST-FAC-STORE', process_unit: 'U-100', facility_group: 'NH3 저장설비', inside_site: 1, install_env: '실외', change_type: '신규' });
    A({ asset_kind: 'EQUIPMENT', tag_no: 'TK-102', name: '암모니아 저장탱크 B', type_code: 'TEST-TANK', fluid_id: f1, capacity: 20, capacity_unit: 'm3', storage_qty: 10, storage_unit: 'ton', design_pressure: 1.8, pressure_unit: 'MPa', roles: '저장,제조', legal_facility: 'TEST-FAC-STORE', process_unit: 'U-100', facility_group: 'NH3 저장설비', inside_site: 1, install_env: '실외', change_type: '신규' });
    A({ asset_kind: 'EQUIPMENT', tag_no: 'V-201', name: '수소 버퍼 용기', type_code: 'TEST-PV', fluid_id: f2, capacity: 2, capacity_unit: 'm3', storage_qty: 150, storage_unit: 'kg', design_pressure: 9.5, pressure_unit: 'MPa', roles: '저장,사용', legal_facility: 'TEST-FAC-USE', process_unit: 'U-200', facility_group: 'H2 사용설비', inside_site: 1, install_env: '실외', change_type: '신규' });
    A({ asset_kind: 'EQUIPMENT', tag_no: 'V-202', name: '수소 샘플링 용기', type_code: 'TEST-PV', fluid_id: f2, capacity: 0.02, capacity_unit: 'm3', storage_qty: 1, storage_unit: 'kg', design_pressure: 9.5, pressure_unit: 'MPa', roles: '사용', process_unit: 'U-200', facility_group: 'H2 사용설비', inside_site: 1, install_env: '실내', change_type: '신규' });
    A({ asset_kind: 'LINE', tag_no: '2"-NH3-1001', name: '암모니아 이송배관', type_code: 'TEST-PIPE-PROC', fluid_id: f1, nominal_size: 50, pipe_install: '배관랙', length_m: 120, material: 'CS', roles: '제조', process_unit: 'U-100', facility_group: 'NH3 저장설비', inside_site: 1, change_type: '신규' });
    A({ asset_kind: 'LINE', tag_no: '1"-H2-2001', name: '수소 공급배관', type_code: 'TEST-PIPE-PROC', fluid_id: f2, nominal_size: 25, pipe_install: '지하매설', length_m: 80, material: 'SS316', burial_depth_m: 1.0, roles: '사용', process_unit: 'U-200', facility_group: 'H2 사용설비', inside_site: 1, change_type: '신규' });
    A({ asset_kind: 'LINE', tag_no: '4"-NG-3001', name: '도시가스 인입배관', type_code: 'TEST-PIPE-SUP', fluid_id: f3, nominal_size: 100, pipe_install: '지하매설', length_m: 300, material: 'PE', burial_depth_m: 1.2, roles: '공급', inside_site: 0, change_type: '신규' });
    // 공통 문서함 플레이스홀더 없음 (파일은 사용자가 업로드)
    const W = (name, scope, dates) => {
      const code = nextCode(pid, 'WP', 3);
      const cols = Object.keys(dates);
      return Number(run(`INSERT INTO work_package(project_id, wp_code, name, scope, ${cols.join(',')}, manager, created_at, updated_at, updated_by) VALUES(?,?,?,?,${cols.map(() => '?').join(',')},?,?,?,?)`,
        pid, code, name, scope, ...cols.map((c) => dates[c]), user.display_name, now(), now(), user.display_name).lastInsertRowid);
    };
    const w1 = W('도시가스 공급배관 공사', '[TEST] 사업소 외부 인입배관', { start_date: '2027-04-15', welding_date: '2027-05-03', burial_date: '2027-05-20', pressure_test_date: '2027-05-15', completion_date: '2027-06-10', use_start_date: '2027-07-01' });
    const w2 = W('암모니아 저장시설 공사', '[TEST] TK-101/102 및 이송배관', { start_date: '2027-05-01', fabrication_date: '2027-03-15', delivery_date: '2027-06-15', foundation_date: '2027-05-10', installation_date: '2027-07-01', welding_date: '2027-07-20', pressure_test_date: '2027-08-20', completion_date: '2027-09-10', commissioning_date: '2027-09-25', use_start_date: '2027-10-01' });
    const w3 = W('수소배관 설치공사', '[TEST] 수소 공급배관 지하매설', { start_date: '2027-06-01', welding_date: '2027-06-20', burial_date: '2027-07-15', pressure_test_date: '2027-07-05', completion_date: '2027-08-01', use_start_date: '2027-09-01' });
    const w4 = W('압력용기 설치공사', '[TEST] V-201/202', { start_date: '2027-07-01', fabrication_date: '2027-04-01', delivery_date: '2027-06-20', installation_date: '2027-07-10', pressure_test_date: '2027-07-25', completion_date: '2027-08-05', use_start_date: '2027-09-01' });
    logHistory({ projectId: pid, entity: 'PROJECT', entityId: pid, action: 'CREATE', note: '샘플 프로젝트 (TEST)', user: user.display_name });
    globalThis.__sampleWps = { w1, w2, w3, w4 };
  });
  deriveDesignRequirements(pid, user.display_name);
  importDesignData(pid, null, user.display_name);
  const { w1, w2, w3, w4 } = globalThis.__sampleWps;
  const exe = Object.fromEntries(all(`SELECT id, tag_no FROM p_asset WHERE project_id = ? AND module = 'EXE'`, pid).map((a) => [a.tag_no, a.id]));
  const link = (w, tags) => tags.forEach((t) => run('INSERT OR IGNORE INTO wp_asset(wp_id, asset_id) VALUES(?,?)', w, exe[t]));
  link(w1, ['4"-NG-3001']);
  link(w2, ['TK-101', 'TK-102', '2"-NH3-1001']);
  link(w3, ['1"-H2-2001']);
  link(w4, ['V-201', 'V-202']);
  const runId = runDetermination(pid, user.display_name);
  const cands = all('SELECT id, status FROM permit_candidate WHERE run_id = ?', runId).filter((c) => POSITIVE_STATUSES.includes(c.status) || ['면제', '적용 제외'].includes(c.status));
  applyCandidates(pid, runId, cands.map((c) => c.id), user.display_name);
  recalcProject(pid, user.display_name, '샘플 생성');
  return pid;
}

void get;
