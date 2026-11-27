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
    { law_id: 'TEST-LAW-GAS', law_name: '[TEST] 가스안전 테스트법 (가상 법령)', law_level: '법률', category: '고압가스', ministry: '[TEST] 가상 부처' },
    { law_id: 'TEST-LAW-GAS-R', law_name: '[TEST] 가스안전 테스트법 시행규칙 (가상)', law_level: '시행규칙', parent_law_id: 'TEST-LAW-GAS', category: '고압가스' },
    { law_id: 'TEST-LAW-STD', law_name: '[TEST] 가스 테스트 기술기준 (가상)', law_level: '기술기준', category: '고압가스' },
    { law_id: 'TEST-LAW-CITY', law_name: '[TEST] 도시가스 테스트법 (가상 법령)', law_level: '법률', category: '도시가스' },
    { law_id: 'TEST-LAW-H2', law_name: '[TEST] 수소 테스트법 (가상 법령)', law_level: '법률', category: '수소' },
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
    { fluid_code: 'TEST-NH3', name_ko: '암모니아 [TEST]', name_en: 'Ammonia', formula: 'NH3', std_state: '기체', flammable: 1, toxic: 1, oxidizing: 0, gas_group: 'IIA', temp_class: 'T1', chem_class: '사고대비물질(TEST)', gas_class: '가연성,독성,특정고압가스(TEST)' },
    { fluid_code: 'TEST-H2', name_ko: '수소 [TEST]', name_en: 'Hydrogen', formula: 'H2', std_state: '기체', flammable: 1, toxic: 0, oxidizing: 0, gas_group: 'IIC', temp_class: 'T1', gas_class: '가연성,특정고압가스(TEST)' },
    { fluid_code: 'TEST-NG', name_ko: '도시가스(천연가스) [TEST]', name_en: 'Natural Gas', formula: 'CH4', std_state: '기체', flammable: 1, toxic: 0, oxidizing: 0, gas_group: 'IIA', temp_class: 'T1', gas_class: '가연성' },
    { fluid_code: 'TEST-NH3-AQ', name_ko: '암모니아수 [TEST]', name_en: 'Aqueous Ammonia', std_state: '액체', flammable: 0, toxic: 1, oxidizing: 0, gas_group: '해당없음', temp_class: '해당없음', chem_class: '혼합물(TEST)' },
    { fluid_code: 'TEST-N2', name_ko: '질소 [TEST]', name_en: 'Nitrogen', formula: 'N2', std_state: '기체', flammable: 0, toxic: 0, oxidizing: 0, gas_group: '해당없음', temp_class: '해당없음', gas_class: '불활성' },
  ],
  EQUIPMENT_DB: [
    { equip_type_code: 'TEST-TANK', name_ko: '저장탱크 [TEST]', category: '저장탱크', capacity_unit: 'm3', is_pressure_vessel: 1 },
    { equip_type_code: 'TEST-PV', name_ko: '압력용기 [TEST]', category: '압력용기', capacity_unit: 'm3', is_pressure_vessel: 1 },
    { equip_type_code: 'TEST-VAP', name_ko: '기화기 [TEST]', category: '기화기', is_pressure_vessel: 0 },
    { equip_type_code: 'TEST-ATM', name_ko: '상압 저장탱크 [TEST]', category: '저장탱크', capacity_unit: 'm3', is_pressure_vessel: 0 },
    { equip_type_code: 'TEST-COMP', name_ko: '압축기 [TEST]', category: '압축기', capacity_unit: 'Nm3/h', is_pressure_vessel: 0 },
  ],
  PIPING_DB: [
    { pipe_type_code: 'TEST-PIPE-PROC', name_ko: '공정배관 [TEST]', service: '공정배관' },
    { pipe_type_code: 'TEST-PIPE-SUP', name_ko: '공급배관 [TEST]', service: '공급배관' },
    { pipe_type_code: 'TEST-PIPE-UTIL', name_ko: '유틸리티배관 [TEST]', service: '유틸리티' },
  ],
  FACILITY_MASTER: [
    { facility_code: 'TEST-FAC-STORE', name: '저장시설 [TEST]', ...L('TEST-LAW-GAS') },
    { facility_code: 'TEST-FAC-MFG', name: '제조시설 [TEST]', ...L('TEST-LAW-GAS') },
    { facility_code: 'TEST-FAC-USE', name: '사용시설 [TEST]', ...L('TEST-LAW-GAS') },
    { facility_code: 'TEST-FAC-SUP', name: '공급시설 [TEST]', ...L('TEST-LAW-CITY') },
  ],
  HOLIDAY: [
    { holiday_date: '2027-04-12', name: '[TEST] 가상 휴일 A (실제 공휴일 아님)' },
    { holiday_date: '2027-06-07', name: '[TEST] 가상 휴일 B (실제 공휴일 아님)' },
    { holiday_date: '2027-08-16', name: '[TEST] 가상 휴일 C (실제 공휴일 아님)' },
  ],
  PERMIT_MASTER: [
    { permit_code: 'TEST-P-KGS', permit_name: '[TEST] 기술검토 (가상)', permit_type: '기술검토', category: '고압가스', ...L('TEST-LAW-STD'), authority_code: 'TEST-AUTH-INSP', application_unit: 'FACILITY', applicant: '사업자' },
    { permit_code: 'TEST-P-GAS-MFG', permit_name: '[TEST] 고압가스 제조허가 (가상)', permit_type: '허가', category: '고압가스', ...L('TEST-LAW-GAS'), decree_ref: '[TEST] 시행규칙 가상 조문', authority_code: 'TEST-AUTH-CITY', application_unit: 'FACILITY', applicant: '사업자' },
    { permit_code: 'TEST-P-GAS-STORE', permit_name: '[TEST] 고압가스 저장소 설치허가 (가상)', permit_type: '허가', category: '고압가스', ...L('TEST-LAW-GAS'), authority_code: 'TEST-AUTH-CITY', application_unit: 'FACILITY', applicant: '사업자' },
    { permit_code: 'TEST-P-GAS-USE', permit_name: '[TEST] 특정고압가스 사용신고 (가상)', permit_type: '신고', category: '고압가스', ...L('TEST-LAW-GAS'), authority_code: 'TEST-AUTH-CITY', application_unit: 'SITE', applicant: '사용자' },
    { permit_code: 'TEST-P-GAS-CHG', permit_name: '[TEST] 고압가스 변경허가 (가상)', permit_type: '허가', category: '고압가스', ...L('TEST-LAW-GAS'), authority_code: 'TEST-AUTH-CITY', application_unit: 'FACILITY' },
    { permit_code: 'TEST-P-CITY-PLAN', permit_name: '[TEST] 도시가스 배관 공사계획 신고 (가상)', permit_type: '신고', category: '도시가스', ...L('TEST-LAW-CITY'), authority_code: 'TEST-AUTH-CITY', application_unit: 'WORK_PACKAGE', applicant: '공급자' },
    { permit_code: 'TEST-P-CITY-CHG', permit_name: '[TEST] 도시가스 공사계획 변경신고 (가상)', permit_type: '신고', category: '도시가스', ...L('TEST-LAW-CITY'), authority_code: 'TEST-AUTH-CITY', application_unit: 'WORK_PACKAGE' },
    { permit_code: 'TEST-P-H2-STORE', permit_name: '[TEST] 수소 저장설비 설치 신고 (가상)', permit_type: '신고', category: '수소', ...L('TEST-LAW-H2'), authority_code: 'TEST-AUTH-CITY', application_unit: 'FACILITY', applicant: '사업자' },
    { permit_code: 'TEST-P-H2-CHG', permit_name: '[TEST] 수소 저장설비 변경신고 (가상)', permit_type: '신고', category: '수소', ...L('TEST-LAW-H2'), authority_code: 'TEST-AUTH-CITY', application_unit: 'FACILITY' },
    { permit_code: 'TEST-P-H2-LARGE', permit_name: '[TEST] 수소 대량 저장 허가 (가상)', permit_type: '허가', category: '수소', ...L('TEST-LAW-H2'), authority_code: 'TEST-AUTH-CITY', application_unit: 'SITE' },
    { permit_code: 'TEST-P-CHEM-PLAN', permit_name: '[TEST] 화학사고 예방계획서 제출·심사 (가상)', permit_type: '심사', category: '화학물질', ...L('TEST-LAW-CHEM'), authority_code: 'TEST-AUTH-ENV', application_unit: 'SITE' },
    { permit_code: 'TEST-P-CHEM-INSP', permit_name: '[TEST] 화학물질 취급시설 설치검사 (가상)', permit_type: '검사', category: '화학물질', ...L('TEST-LAW-CHEM'), authority_code: 'TEST-AUTH-ENV', application_unit: 'SITE' },
    { permit_code: 'TEST-P-PSM', permit_name: '[TEST] 공정안전보고서 제출·심사 (가상)', permit_type: '심사', category: '산업안전', ...L('TEST-LAW-SAFE'), authority_code: 'TEST-AUTH-LABOR', application_unit: 'SITE' },
    { permit_code: 'TEST-P-PV', permit_name: '[TEST] 압력용기 안전인증 (가상)', permit_type: '검사', category: '산업안전', ...L('TEST-LAW-SAFE'), authority_code: 'TEST-AUTH-LABOR', application_unit: 'ASSET', applicant: '제조자' },
    { permit_code: 'TEST-P-ROAD', permit_name: '[TEST] 도로 굴착·점용 허가 (가상)', permit_type: '허가', category: '도로', ...L('TEST-LAW-ROAD'), authority_code: 'TEST-AUTH-CITY', application_unit: 'WORK_PACKAGE' },
  ],
  PERMIT_APPLICABILITY: [
    // 암모니아 취급설비 (시설·사업장 합산, 농도, 독성)
    { rule_id: 'TEST-R-KGS', permit_code: 'TEST-P-KGS', target_kind: 'ANY', eval_scope: 'FACILITY', aggregate_basis: 'SUM_BY_FLUID', condition: 'agg.max_design_pressure >= 1 and (fluid.flammable or fluid.toxic)', result: '적용 대상', reason_text: '[TEST] 가연성·독성 가스 설계압력 1 MPa 이상 시설 (가상 조건)', ...L('TEST-LAW-STD') },
    { rule_id: 'TEST-R-MFG', permit_code: 'TEST-P-GAS-MFG', target_kind: 'ANY', eval_scope: 'FACILITY', aggregate_basis: 'SUM_BY_FLUID', condition: "agg.roles contains '제조' and agg.max_design_pressure >= 1", result: '적용 대상', reason_text: '[TEST] 1 MPa 이상 가스 제조시설 (가상 조건)', ...L('TEST-LAW-GAS') },
    { rule_id: 'TEST-R-STORE', permit_code: 'TEST-P-GAS-STORE', target_kind: 'EQUIPMENT', eval_scope: 'FACILITY', aggregate_basis: 'SUM_BY_FLUID', condition: "agg.roles contains '저장' and agg.storage_kg >= 1000 and fluid.toxic", result: '적용 대상', reason_text: '[TEST] 시설 단위 동일 독성가스 합산 저장량 1,000 kg 이상 (가상 기준)', ...L('TEST-LAW-GAS') },
    { rule_id: 'TEST-R-USE', permit_code: 'TEST-P-GAS-USE', target_kind: 'EQUIPMENT', eval_scope: 'SITE', aggregate_basis: 'SUM_BY_FLUID', condition: "agg.roles contains '사용' and fluid.gas_class contains '특정고압가스(TEST)' and agg.storage_kg >= 100", result: '적용 대상', reason_text: '[TEST] 사업장 합산 특정고압가스 저장량 100 kg 이상 사용 (가상 기준)', ...L('TEST-LAW-GAS') },
    { rule_id: 'TEST-R-CHEM', permit_code: 'TEST-P-CHEM-PLAN', target_kind: 'EQUIPMENT', eval_scope: 'SITE', aggregate_basis: 'SUM_ALL', condition: "comp_kg('TEST-NH3', 'storage') >= 10000", result: '적용 대상', reason_text: '[TEST] 혼합물 포함 암모니아 성분량 사업장 합산 10 ton 이상 (가상 기준)', ...L('TEST-LAW-CHEM') },
    { rule_id: 'TEST-R-CHEM-I', permit_code: 'TEST-P-CHEM-INSP', target_kind: 'EQUIPMENT', eval_scope: 'SITE', aggregate_basis: 'SUM_ALL', condition: "comp_kg('TEST-NH3', 'storage') >= 10000 and comp_pct('TEST-NH3') >= 25", result: '적용 대상', reason_text: '[TEST] 농도 25 wt% 이상 성분 포함 취급시설 (가상 기준)', ...L('TEST-LAW-CHEM') },
    { rule_id: 'TEST-R-PSM', permit_code: 'TEST-P-PSM', target_kind: 'EQUIPMENT', eval_scope: 'SITE', aggregate_basis: 'SUM_ALL', condition: "ratio_sum('storage', 'TEST-NH3', 20000, 'TEST-H2', 5000) >= 1", result: '적용 대상', reason_text: '[TEST] 물질별 규정량 대비 비율 합산 1 이상 (가상 규정량: NH3 20 ton, H2 5 ton)', ...L('TEST-LAW-SAFE') },
    // 수소 저장설비
    { rule_id: 'TEST-R-H2', permit_code: 'TEST-P-H2-STORE', target_kind: 'EQUIPMENT', eval_scope: 'FACILITY', aggregate_basis: 'SUM_BY_FLUID', condition: "fluid.code == 'TEST-H2' and agg.roles contains '저장' and agg.storage_kg >= 100", result: '적용 대상', reason_text: '[TEST] 시설 단위 수소 합산 저장량 100 kg 이상 (가상 기준)', ...L('TEST-LAW-H2') },
    { rule_id: 'TEST-R-H2-LARGE', permit_code: 'TEST-P-H2-LARGE', target_kind: 'EQUIPMENT', eval_scope: 'SITE', aggregate_basis: 'SUM_ALL', condition: "comp_kg('TEST-H2', 'storage') >= 5000", result: '적용 대상', reason_text: '[TEST] 사업장 수소 합산 5 ton 이상 (가상 기준) — 부피 단위 설비 포함 시 합산 불완전 예시', ...L('TEST-LAW-H2') },
    { rule_id: 'TEST-R-PV', permit_code: 'TEST-P-PV', target_kind: 'EQUIPMENT', eval_scope: 'ASSET', aggregate_basis: 'NONE', condition: 'asset.equip.is_pressure_vessel and asset.design_pressure >= 0.2', result: '적용 대상', reason_text: '[TEST] 설계압력 0.2 MPa 이상 압력용기 (가상 기준)', ...L('TEST-LAW-SAFE') },
    // 도시가스 지하 매설배관
    { rule_id: 'TEST-R-CITY', permit_code: 'TEST-P-CITY-PLAN', target_kind: 'LINE', eval_scope: 'ASSET', aggregate_basis: 'NONE', condition: "fluid.code == 'TEST-NG' and asset.pipe_install == '지하매설' and asset.design_pressure < 1", result: '적용 대상', reason_text: '[TEST] 설계압력 1 MPa 미만 도시가스 지하매설 배관 (가상 조건)', ...L('TEST-LAW-CITY') },
    { rule_id: 'TEST-R-CITY-HP', permit_code: 'TEST-P-CITY-PLAN', target_kind: 'LINE', eval_scope: 'ASSET', aggregate_basis: 'NONE', condition: "fluid.code == 'TEST-NG' and asset.design_pressure >= 1", result: '관할기관 협의 필요', reason_text: '[TEST] 설계압력 1 MPa 이상 도시가스 배관 — 관할기관 협의 (가상 조건)', ...L('TEST-LAW-CITY') },
    { rule_id: 'TEST-R-ROAD', permit_code: 'TEST-P-ROAD', target_kind: 'LINE', eval_scope: 'ASSET', aggregate_basis: 'NONE', condition: "asset.pipe_install == '지하매설' and asset.inside_site == false", result: '적용 대상', reason_text: '[TEST] 사업소 밖 도로 하부 매설배관 (가상 조건)', ...L('TEST-LAW-ROAD') },
  ],
  PERMIT_EXEMPTION: [
    { exemption_id: 'TEST-X-PV', permit_code: 'TEST-P-PV', condition: 'asset.capacity < 0.04', result: '면제', reason_text: '[TEST] 내용적 0.04 m3 미만 소형 용기 (가상 면제조건)', ...L('TEST-LAW-SAFE') },
    { exemption_id: 'TEST-X-CITY', permit_code: 'TEST-P-CITY-PLAN', condition: 'asset.length_m < 1', result: '적용 제외', reason_text: '[TEST] 길이 1 m 미만 배관 교체 (가상 제외조건)', ...L('TEST-LAW-CITY') },
    { exemption_id: 'TEST-X-CHEM', permit_code: 'TEST-P-CHEM-PLAN', condition: 'agg.max_concentration < 1', result: '적용 제외', reason_text: '[TEST] 1 wt% 미만 희석 혼합물 (가상 제외조건)', ...L('TEST-LAW-CHEM') },
  ],
  PERMIT_CHANGE_RULE: [
    { change_rule_id: 'TEST-C-MFG', base_permit_code: 'TEST-P-GAS-MFG', change_permit_code: 'TEST-P-GAS-CHG', condition: "asset.change_type in ['증설','변경','개조'] and project.existing_permit_codes contains 'TEST-P-GAS-MFG'", description: '[TEST] 기존 제조허가 시설의 증설·변경 (가상 조건)', ...L('TEST-LAW-GAS') },
    { change_rule_id: 'TEST-C-CITY', base_permit_code: 'TEST-P-CITY-PLAN', change_permit_code: 'TEST-P-CITY-CHG', condition: "fluid.code == 'TEST-NG' and asset.change_type in ['변경','이설']", description: '[TEST] 도시가스 배관 경로 변경·이설 (가상 조건)', ...L('TEST-LAW-CITY') },
    { change_rule_id: 'TEST-C-H2', base_permit_code: 'TEST-P-H2-STORE', change_permit_code: 'TEST-P-H2-CHG', condition: "fluid.code == 'TEST-H2' and asset.change_type in ['증설','변경'] and asset.existing_permit_codes contains 'TEST-P-H2-STORE'", description: '[TEST] 신고된 수소 저장설비 증설 (가상 조건)', ...L('TEST-LAW-H2') },
  ],
  PERMIT_DEEMED_APPROVAL: [
    { deemed_id: 'TEST-D-STORE', host_permit_code: 'TEST-P-GAS-MFG', deemed_permit_code: 'TEST-P-GAS-STORE', condition: '', needs_consultation: 1, description: '[TEST] 제조허가 시 동일 시설 저장소 허가 의제 가능 (가상 규정)', ...L('TEST-LAW-GAS') },
    { deemed_id: 'TEST-D-ROAD', host_permit_code: 'TEST-P-CITY-PLAN', deemed_permit_code: 'TEST-P-ROAD', condition: 'project.industrial_complex == true', needs_consultation: 1, description: '[TEST] 산업단지 내 공사계획 신고 시 도로점용 협의 의제 (가상 규정)', ...L('TEST-LAW-CITY') },
    { deemed_id: 'TEST-D-CHEM', host_permit_code: 'TEST-P-PSM', deemed_permit_code: 'TEST-P-CHEM-PLAN', condition: 'project.test_fire_zone == true', needs_consultation: 0, description: '[TEST] 가상 지구 내 사업장 PSM 제출 시 예방계획서 의제 (가상 규정 — Variable DB 프로젝트 변수 예시, 샘플은 조건 불충족)', ...L('TEST-LAW-SAFE') },
  ],
  PERMIT_DEADLINE: [
    { deadline_id: 'TEST-DL-KGS', permit_code: 'TEST-P-KGS', milestone: 'START', offset_days: 60, direction: 'BEFORE', day_type: 'CALENDAR', requirement_kind: 'APPROVE', ...L('TEST-LAW-STD') },
    { deadline_id: 'TEST-DL-MFG', permit_code: 'TEST-P-GAS-MFG', milestone: 'START', offset_days: 0, direction: 'BEFORE', day_type: 'CALENDAR', requirement_kind: 'APPROVE', boundary: 'BEFORE_EVENT', ...L('TEST-LAW-GAS-R') },
    { deadline_id: 'TEST-DL-MFG2', permit_code: 'TEST-P-GAS-MFG', milestone: 'PRIOR_APPROVAL', prior_permit_code: 'TEST-P-KGS', offset_days: 0, direction: 'AFTER', day_type: 'CALENDAR', requirement_kind: 'SUBMIT', ...L('TEST-LAW-GAS-R') },
    { deadline_id: 'TEST-DL-STORE', permit_code: 'TEST-P-GAS-STORE', milestone: 'START', offset_days: 0, direction: 'BEFORE', day_type: 'CALENDAR', requirement_kind: 'APPROVE', ...L('TEST-LAW-GAS-R') },
    { deadline_id: 'TEST-DL-USE', permit_code: 'TEST-P-GAS-USE', milestone: 'USE_START', offset_days: 7, direction: 'BEFORE', day_type: 'BUSINESS', requirement_kind: 'SUBMIT', ...L('TEST-LAW-GAS-R') },
    { deadline_id: 'TEST-DL-CITY', permit_code: 'TEST-P-CITY-PLAN', milestone: 'START', offset_days: 7, direction: 'BEFORE', day_type: 'BUSINESS', requirement_kind: 'SUBMIT', ...L('TEST-LAW-CITY') },
    { deadline_id: 'TEST-DL-CITYCHG', permit_code: 'TEST-P-CITY-CHG', milestone: 'CHANGE_EVENT', offset_days: 0, direction: 'BEFORE', day_type: 'CALENDAR', requirement_kind: 'SUBMIT', ...L('TEST-LAW-CITY') },
    { deadline_id: 'TEST-DL-H2', permit_code: 'TEST-P-H2-STORE', milestone: 'INSTALLATION', offset_days: 14, direction: 'BEFORE', day_type: 'CALENDAR', requirement_kind: 'APPROVE', end_on_holiday: 'PREV_BUSINESS', ...L('TEST-LAW-H2') },
    { deadline_id: 'TEST-DL-H2L', permit_code: 'TEST-P-H2-LARGE', milestone: 'START', offset_days: 3, offset_unit: 'MONTH', direction: 'BEFORE', day_type: 'CALENDAR', requirement_kind: 'APPROVE', boundary: 'BEFORE_EVENT', ...L('TEST-LAW-H2') },
    { deadline_id: 'TEST-DL-CHEM', permit_code: 'TEST-P-CHEM-PLAN', milestone: 'START', offset_days: 30, direction: 'BEFORE', day_type: 'CALENDAR', requirement_kind: 'SUBMIT', condition: "comp_pct('TEST-NH3') >= 50", ...L('TEST-LAW-CHEM') },
    { deadline_id: 'TEST-DL-CHEM-M', permit_code: 'TEST-P-CHEM-PLAN', milestone: 'START', offset_days: 2, offset_unit: 'MONTH', direction: 'BEFORE', day_type: 'CALENDAR', requirement_kind: 'SUBMIT', condition: "asset.storage_kg >= 20000", ...L('TEST-LAW-CHEM') },
    { deadline_id: 'TEST-DL-CHEMI', permit_code: 'TEST-P-CHEM-INSP', milestone: 'USE_START', offset_days: 0, direction: 'BEFORE', day_type: 'CALENDAR', requirement_kind: 'APPROVE', ...L('TEST-LAW-CHEM') },
    { deadline_id: 'TEST-DL-PSM', permit_code: 'TEST-P-PSM', milestone: 'START', offset_days: 1, offset_unit: 'MONTH', direction: 'BEFORE', day_type: 'CALENDAR', requirement_kind: 'SUBMIT', ...L('TEST-LAW-SAFE') },
    { deadline_id: 'TEST-DL-PV', permit_code: 'TEST-P-PV', milestone: 'FABRICATION', offset_days: 0, direction: 'BEFORE', day_type: 'CALENDAR', requirement_kind: 'APPROVE', ...L('TEST-LAW-SAFE') },
    { deadline_id: 'TEST-DL-ROAD', permit_code: 'TEST-P-ROAD', milestone: 'START', offset_days: 5, direction: 'BEFORE', day_type: 'BUSINESS', requirement_kind: 'APPROVE', ...L('TEST-LAW-ROAD') },
  ],
  PERMIT_PROCESSING_TIME: [
    { proc_id: 'TEST-PT-KGS', permit_code: 'TEST-P-KGS', processing_days: 15, day_type: 'BUSINESS', ...L('TEST-LAW-STD') },
    { proc_id: 'TEST-PT-MFG', permit_code: 'TEST-P-GAS-MFG', processing_days: 20, day_type: 'BUSINESS', ...L('TEST-LAW-GAS-R') },
    { proc_id: 'TEST-PT-STORE', permit_code: 'TEST-P-GAS-STORE', processing_days: 20, day_type: 'BUSINESS', ...L('TEST-LAW-GAS-R') },
    { proc_id: 'TEST-PT-USE', permit_code: 'TEST-P-GAS-USE', processing_days: 5, day_type: 'BUSINESS', ...L('TEST-LAW-GAS-R') },
    { proc_id: 'TEST-PT-CITY', permit_code: 'TEST-P-CITY-PLAN', processing_days: 7, day_type: 'BUSINESS', condition: 'asset.road_crossing == false', ...L('TEST-LAW-CITY') },
    { proc_id: 'TEST-PT-CITY-X', permit_code: 'TEST-P-CITY-PLAN', processing_days: 10, day_type: 'BUSINESS', condition: 'asset.road_crossing == true', ...L('TEST-LAW-CITY') },
    { proc_id: 'TEST-PT-H2L', permit_code: 'TEST-P-H2-LARGE', processing_days: 1, processing_unit: 'MONTH', day_type: 'CALENDAR', ...L('TEST-LAW-H2') },
    { proc_id: 'TEST-PT-H2', permit_code: 'TEST-P-H2-STORE', processing_days: 10, day_type: 'BUSINESS', ...L('TEST-LAW-H2') },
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
    { doc_code: 'TEST-DOC-MFG-05', permit_code: 'TEST-P-GAS-MFG', doc_name: '[TEST] 독성가스 확산 영향 자료', requirement: '조건부', condition: 'fluid.toxic', requirement_desc: '[TEST] 독성가스 취급 시 제출 (가상 요건)', default_dept: '안전팀', sort_order: 5 },
    { doc_code: 'TEST-DOC-KGS-01', permit_code: 'TEST-P-KGS', doc_name: '[TEST] 기술검토 신청서', requirement: '필수', default_dept: '인허가팀', sort_order: 1 },
    { doc_code: 'TEST-DOC-KGS-02', permit_code: 'TEST-P-KGS', doc_name: 'Equipment List', requirement: '필수', common_doc_type: 'Equipment List', sort_order: 2 },
    { doc_code: 'TEST-DOC-KGS-03', permit_code: 'TEST-P-KGS', doc_name: '[TEST] 강도 계산서', requirement: '필수', default_dept: '기계설계팀', sort_order: 3 },
    { doc_code: 'TEST-DOC-STORE-01', permit_code: 'TEST-P-GAS-STORE', doc_name: '[TEST] 저장소 설치허가 신청서', requirement: '필수', sort_order: 1 },
    { doc_code: 'TEST-DOC-USE-01', permit_code: 'TEST-P-GAS-USE', doc_name: '[TEST] 사용신고서', requirement: '필수', sort_order: 1 },
    { doc_code: 'TEST-DOC-CITY-01', permit_code: 'TEST-P-CITY-PLAN', doc_name: '[TEST] 공사계획 신고서', requirement: '필수', default_dept: '인허가팀', sort_order: 1 },
    { doc_code: 'TEST-DOC-CITY-02', permit_code: 'TEST-P-CITY-PLAN', doc_name: '[TEST] 배관 평면도', requirement: '필수', common_doc_type: 'Layout', default_dept: '배관설계팀', sort_order: 2 },
    { doc_code: 'TEST-DOC-CITY-03', permit_code: 'TEST-P-CITY-PLAN', doc_name: '[TEST] 매설 단면도', requirement: '필수', default_dept: '배관설계팀', sort_order: 3 },
    { doc_code: 'TEST-DOC-CITY-04', permit_code: 'TEST-P-CITY-PLAN', doc_name: '[TEST] 도로관리청 협의 자료', requirement: '조건부', condition: 'asset.inside_site == false', requirement_desc: '[TEST] 사업소 밖 구간이 있을 때 (가상 요건)', sort_order: 4 },
    { doc_code: 'TEST-DOC-H2-01', permit_code: 'TEST-P-H2-STORE', doc_name: '[TEST] 저장설비 설치 신고서', requirement: '필수', default_dept: '인허가팀', sort_order: 1 },
    { doc_code: 'TEST-DOC-H2-02', permit_code: 'TEST-P-H2-STORE', doc_name: 'Plot Plan', requirement: '필수', common_doc_type: 'Plot Plan', sort_order: 2 },
    { doc_code: 'TEST-DOC-H2-03', permit_code: 'TEST-P-H2-STORE', doc_name: '[TEST] 압력용기 검사 서류', requirement: '조건부', condition: 'asset.equip.is_pressure_vessel', sort_order: 3 },
    { doc_code: 'TEST-DOC-CHEM-01', permit_code: 'TEST-P-CHEM-PLAN', doc_name: '[TEST] 예방계획서 본문', requirement: '필수', default_dept: '안전팀', sort_order: 1 },
    { doc_code: 'TEST-DOC-PSM-01', permit_code: 'TEST-P-PSM', doc_name: '[TEST] 공정안전자료', requirement: '필수', default_dept: '공정설계팀', sort_order: 1 },
    { doc_code: 'TEST-DOC-PV-01', permit_code: 'TEST-P-PV', doc_name: '[TEST] 설계도면 및 강도계산서', requirement: '필수', default_dept: '기계설계팀', sort_order: 1 },
    { doc_code: 'TEST-DOC-ROAD-01', permit_code: 'TEST-P-ROAD', doc_name: '[TEST] 도로점용 허가 신청서', requirement: '필수', sort_order: 1 },
  ],
  PERMIT_INSPECTION: [
    { insp_code: 'TEST-I-MFG-FIN', permit_code: 'TEST-P-GAS-MFG', insp_name: '[TEST] 완성검사', insp_kind: '완성검사', insp_class: '법정 검사', milestone: 'COMPLETION', timing_offset_days: 7, timing_direction: 'AFTER', apply_lead_days: 10, lead_day_type: 'CALENDAR', hold_point: 1, hold_restriction: '[TEST] 완성검사 합격 전 사용 개시 금지 (가상 규정)', inspection_body: 'TEST-AUTH-INSP', prep_items: '[TEST] 시험성적서, 비파괴검사 결과', ...L('TEST-LAW-GAS-R') },
    { insp_code: 'TEST-I-MFG-PT', permit_code: 'TEST-P-GAS-MFG', insp_name: '[TEST] 내압·기밀시험 입회', insp_kind: '내압시험', insp_class: '법정 시험', milestone: 'PRESSURE_TEST', timing_offset_days: 0, timing_direction: 'BEFORE', apply_lead_days: 5, lead_day_type: 'BUSINESS', inspection_body: 'TEST-AUTH-INSP', ...L('TEST-LAW-STD') },
    { insp_code: 'TEST-I-MFG-REG', permit_code: 'TEST-P-GAS-MFG', insp_name: '[TEST] 정기검사 (기준 공정 미등록 예시)', insp_kind: '정기검사', insp_class: '법정 검사', inspection_body: 'TEST-AUTH-INSP', ...L('TEST-LAW-GAS-R') },
    { insp_code: 'TEST-I-CITY-MID', permit_code: 'TEST-P-CITY-PLAN', insp_name: '[TEST] 중간검사 (매설 전)', insp_kind: '중간검사', insp_class: '법정 검사', milestone: 'BURIAL', timing_offset_days: 2, timing_direction: 'BEFORE', apply_lead_days: 7, lead_day_type: 'CALENDAR', hold_point: 1, hold_restriction: '[TEST] 중간검사 합격 전 배관 매설 금지 (가상 규정)', inspection_body: 'TEST-AUTH-INSP', next_condition: '[TEST] 합격 후 되메우기 진행', ...L('TEST-LAW-CITY') },
    { insp_code: 'TEST-I-CITY-SV', permit_code: 'TEST-P-CITY-PLAN', insp_name: '[TEST] 시공감리 (용접부)', insp_kind: '시공감리', insp_class: '법정 검사', milestone: 'WELDING', timing_offset_days: 0, timing_direction: 'AFTER', inspection_body: 'TEST-AUTH-INSP', ...L('TEST-LAW-CITY') },
    { insp_code: 'TEST-I-CITY-FIN', permit_code: 'TEST-P-CITY-PLAN', insp_name: '[TEST] 완성검사 (사용 전)', insp_kind: '완성검사', insp_class: '법정 검사', milestone: 'COMPLETION', timing_offset_days: 5, timing_direction: 'AFTER', apply_lead_days: 10, lead_day_type: 'CALENDAR', hold_point: 1, hold_restriction: '[TEST] 완성검사 합격 전 가스 공급 금지 (가상 규정)', inspection_body: 'TEST-AUTH-INSP', ...L('TEST-LAW-CITY') },
    { insp_code: 'TEST-I-H2-FIN', permit_code: 'TEST-P-H2-STORE', insp_name: '[TEST] 수소 저장설비 완성검사', insp_kind: '완성검사', insp_class: '법정 검사', milestone: 'USE_START', timing_offset_days: 10, timing_direction: 'BEFORE', apply_lead_days: 7, lead_day_type: 'BUSINESS', hold_point: 1, hold_restriction: '[TEST] 사용 개시 전 완성검사 합격 필요 (가상 규정)', inspection_body: 'TEST-AUTH-INSP', ...L('TEST-LAW-H2') },
    { insp_code: 'TEST-I-CHEM', permit_code: 'TEST-P-CHEM-INSP', insp_name: '[TEST] 취급시설 설치검사', insp_kind: '설치검사', insp_class: '법정 검사', milestone: 'COMPLETION', timing_offset_days: 5, timing_direction: 'AFTER', apply_lead_days: 14, lead_day_type: 'CALENDAR', hold_point: 1, hold_restriction: '[TEST] 검사 전 가동 금지 (가상 규정)', ...L('TEST-LAW-CHEM') },
    { insp_code: 'TEST-I-PV-FAB', permit_code: 'TEST-P-PV', insp_name: '[TEST] 제작검사', insp_kind: '제작검사', insp_class: '법정 검사', milestone: 'FABRICATION', timing_offset_days: 14, timing_direction: 'AFTER', apply_lead_days: 7, lead_day_type: 'BUSINESS', ...L('TEST-LAW-SAFE') },
    { insp_code: 'TEST-I-QC', permit_code: 'TEST-P-PV', insp_name: '[TEST] 발주처 입회검사 (FAT)', insp_kind: '기타 법정 검사', insp_class: '발주처 검사', milestone: 'DELIVERY', timing_offset_days: 7, timing_direction: 'BEFORE' },
  ],
  PERMIT_SEQUENCE: [
    { seq_id: 'TEST-S-1', pred_type: 'PERMIT', pred_code: 'TEST-P-KGS', succ_type: 'PERMIT', succ_code: 'TEST-P-GAS-MFG', relation: 'LEGAL', lag_days: 0, boundary: 'BY_DATE', relation_desc: '[TEST] 기술검토 완료 후 허가 신청 (가상)', ...L('TEST-LAW-GAS-R') },
    { seq_id: 'TEST-S-2', pred_type: 'PERMIT', pred_code: 'TEST-P-GAS-MFG', succ_type: 'MILESTONE', succ_code: 'START', relation: 'LEGAL', lag_days: 0, relation_desc: '[TEST] 허가 완료 후 착공 (가상)', ...L('TEST-LAW-GAS') },
    { seq_id: 'TEST-S-3', pred_type: 'INSPECTION', pred_code: 'TEST-I-CITY-MID', succ_type: 'MILESTONE', succ_code: 'BURIAL', relation: 'LEGAL', lag_days: 0, relation_desc: '[TEST] 중간검사 완료 후 매설 (가상)', ...L('TEST-LAW-CITY') },
    { seq_id: 'TEST-S-4', pred_type: 'MILESTONE', pred_code: 'PRESSURE_TEST', succ_type: 'INSPECTION', succ_code: 'TEST-I-CITY-FIN', relation: 'LEGAL', lag_days: 0, boundary: 'BY_DATE', relation_desc: '[TEST] 내압시험 완료 후 완성검사 (가상)' },
    { seq_id: 'TEST-S-5', pred_type: 'INSPECTION', pred_code: 'TEST-I-CITY-FIN', succ_type: 'MILESTONE', succ_code: 'USE_START', relation: 'LEGAL', lag_days: 0, relation_desc: '[TEST] 완성검사 후 사용 개시 (가상)', ...L('TEST-LAW-CITY') },
    { seq_id: 'TEST-S-6', pred_type: 'INSPECTION', pred_code: 'TEST-I-H2-FIN', succ_type: 'MILESTONE', succ_code: 'USE_START', relation: 'LEGAL', lag_days: 0, relation_desc: '[TEST] 완성검사 후 사용 개시 (가상)', ...L('TEST-LAW-H2') },
    { seq_id: 'TEST-S-7', pred_type: 'PERMIT', pred_code: 'TEST-P-CHEM-PLAN', succ_type: 'PERMIT', succ_code: 'TEST-P-PSM', relation: 'INTERNAL', lag_days: 7, relation_desc: '[TEST] 사내 업무 순서: 예방계획서 작성 후 PSM 착수 (내부 기준)' },
  ],
  DESIGN_REQ_DB: [
    // 안전거리 · 이격거리 (기준 설비 / 비교 대상 / 측정 시작·종료점 / 측정방법 / 예외 / 완화 / 계획값 적합성)
    { req_id: 'TEST-DR-SD-01', category: '법정 안전거리', title: '[TEST] 저장설비 보호시설 안전거리 (구간별 계산)', target_kind: 'EQUIPMENT', condition: "(fluid.flammable or fluid.toxic) and asset.roles contains '저장'", requirement_text: '[TEST] 저장량 구간별 보호시설까지 최소 안전거리 (가상 산식)', value_type: 'MIN', value_expr: 'round(if(asset.storage_kg < 1000, 8, if(asset.storage_kg < 10000, 12, 12 + 4 * cbrt(asset.storage_kg / 10000))), 1)', value_unit: 'm',
      base_facility: '[TEST] 저장설비', target_facility: '[TEST] 보호시설 (가상 구분)', measure_from: '저장설비 외면', measure_to: '건축물 외벽', measure_method: '수평거리',
      exception_condition: "asset.install_env == '지하'", exception_text: '[TEST] 지하 설치 저장설비 예외 (가상)', relaxation_condition: 'asset.protective_wall == true', relaxation_value_expr: 'round(if(asset.storage_kg < 1000, 8, if(asset.storage_kg < 10000, 12, 12 + 4 * cbrt(asset.storage_kg / 10000))) * 0.5, 1)', relaxation_text: '[TEST] 방호벽 설치 시 1/2 완화 (가상)', actual_var: 'asset.nearest_protected_m', ...L('TEST-LAW-STD') },
    { req_id: 'TEST-DR-SD-02', category: '법정 안전거리', title: '[TEST] 수소 저장설비 안전거리 (압력 구간)', target_kind: 'EQUIPMENT', condition: "fluid.code == 'TEST-H2' and asset.roles contains '저장'", requirement_text: '[TEST] 설계압력 10 MPa 이상 15 m, 미만 10 m (가상 값)', value_type: 'MIN', value_expr: 'if(asset.design_pressure >= 10, 15, 10)', value_unit: 'm', base_facility: '[TEST] 수소 저장설비', target_facility: '[TEST] 화기 취급 장소', measure_from: '설비 외면', measure_to: '부지 경계선', measure_method: '최단거리(직선)', ...L('TEST-LAW-H2') },
    { req_id: 'TEST-DR-SP-01', category: '설비 이격거리', title: '[TEST] 가연성 설비 간 이격거리', target_kind: 'EQUIPMENT', condition: 'fluid.flammable', requirement_text: '[TEST] 가연성 가스 설비 상호 간 최소 이격 (가상 값)', value_type: 'MIN', value: 3, value_unit: 'm', base_facility: '[TEST] 가연성 가스 설비', target_facility: '[TEST] 다른 가연성 가스 설비', measure_from: '설비 외면', measure_to: '설비 외면', measure_method: '수평거리', ...L('TEST-LAW-STD') },
    // 방폭 및 위험장소 (누출원·누출등급·환기·희석 — 전문 계산 필요 시 값 미출력)
    { req_id: 'TEST-DR-EX-01', category: '방폭 및 위험장소', title: '[TEST] 위험장소 구분 적용', target_kind: 'ANY', condition: 'fluid.flammable', requirement_text: '[TEST] 가연성 가스 취급 구역 위험장소 구분 및 방폭 적용 (가상)', value_type: 'TEXT', ...L('TEST-LAW-STD') },
    { req_id: 'TEST-DR-EX-02', category: '방폭 및 위험장소', title: '[TEST] 위험장소 범위 (단순 조건에서만 값 출력)', target_kind: 'EQUIPMENT', condition: 'fluid.flammable', requirement_text: "[TEST] 2차 누출·자연환기·고희석 조건에서만 가상 표준거리 적용, 그 외는 전문 계산", value_type: 'MIN', value_expr: 'if(asset.design_pressure > 1, 4.5, 3)', value_unit: 'm', expert_condition: "not (asset.release_grade == '2차' and asset.ventilation_type == '자연환기' and asset.dilution_degree == '고희석')", measure_from: '설비 외면', measure_to: '기타', measure_method: '최단거리(직선)', ...L('TEST-LAW-STD') },
    { req_id: 'TEST-DR-EX-04', category: '방폭 및 위험장소', title: '[TEST] 연속·1차 누출 위험장소 범위', target_kind: 'ANY', condition: "fluid.flammable and asset.release_grade in ['연속', '1차']", requirement_text: '[TEST] 연속·1차 누출원은 누출률·환기 조건으로 전문 계산 (가상)', value_type: 'EXPERT', ...L('TEST-LAW-STD') },
    { req_id: 'TEST-DR-EX-03', category: '방폭기기 선정', title: '[TEST] 방폭기기 그룹/온도등급', target_kind: 'ANY', condition: 'fluid.flammable and exists(fluid.gas_group)', requirement_text: '[TEST] 유체 가스그룹·온도등급 이상의 방폭기기 선정 (가상)', value_type: 'TEXT', ...L('TEST-LAW-STD') },
    // 매설깊이 · 지하매설물 이격 (도로·차량·횡단·평행/교차·수평/수직·측정 기준점·보호판)
    { req_id: 'TEST-DR-BD-01', category: '매설깊이', title: '[TEST] 사업소 밖 매설배관 매설깊이', target_kind: 'LINE', condition: "asset.pipe_install == '지하매설' and asset.inside_site == false", requirement_text: '[TEST] 사업소 밖 최소 매설깊이 (가상 값), 보호판 설치 시 완화', value_type: 'MIN', value: 1.2, value_unit: 'm', base_facility: '[TEST] 매설배관', target_facility: '[TEST] 노면', measure_from: '배관 상단', measure_to: '노면', measure_method: '노면 기준 깊이', relaxation_condition: 'asset.protection_plate == true', relaxation_value: 0.9, relaxation_text: '[TEST] 보호판 설치 시 완화 (가상 값)', actual_var: 'asset.burial_depth_m', ...L('TEST-LAW-CITY') },
    { req_id: 'TEST-DR-BD-02', category: '매설깊이', title: '[TEST] 사업소 내 매설배관 매설깊이', target_kind: 'LINE', condition: "asset.pipe_install == '지하매설' and asset.inside_site == true", requirement_text: '[TEST] 사업소 내 최소 매설깊이 (가상 값)', value_type: 'MIN', value: 0.6, value_unit: 'm', measure_from: '배관 상단', measure_to: '지표면', measure_method: '지표면 기준 깊이', actual_var: 'asset.burial_depth_m', ...L('TEST-LAW-STD') },
    { req_id: 'TEST-DR-BD-04', category: '매설깊이', title: '[TEST] 차량 통행 도로 횡단 매설깊이', target_kind: 'LINE', condition: "asset.pipe_install == '지하매설' and asset.road_crossing == true and asset.vehicle_traffic == true", requirement_text: '[TEST] 차량 통행 도로 횡단부 최소 매설깊이 (가상 값)', value_type: 'MIN', value: 1.5, value_unit: 'm', measure_from: '배관 상단', measure_to: '노면', measure_method: '노면 기준 깊이', exception_condition: 'asset.protection_pipe == true', exception_text: '[TEST] 보호관 내 설치 시 별도 기준 (가상)', actual_var: 'asset.burial_depth_m', ...L('TEST-LAW-CITY') },
    { req_id: 'TEST-DR-BD-03', category: '지하매설물 이격거리', title: '[TEST] 타 매설물 교차 시 수직 이격', target_kind: 'LINE', condition: "asset.pipe_install == '지하매설' and asset.utility_relation in ['교차', '평행 및 교차']", requirement_text: '[TEST] 교차 시 최소 수직 이격 (가상 값)', value_type: 'MIN', value: 0.3, value_unit: 'm', base_facility: '[TEST] 매설배관', target_facility: '[TEST] 타 지하매설물', measure_from: '배관 외면', measure_to: '타 매설물 외면', measure_method: '수직거리', actual_var: 'asset.vertical_clearance_m', ...L('TEST-LAW-STD') },
    { req_id: 'TEST-DR-BD-05', category: '지하매설물 이격거리', title: '[TEST] 타 매설물 평행 시 수평 이격', target_kind: 'LINE', condition: "asset.pipe_install == '지하매설' and asset.utility_relation in ['평행', '평행 및 교차']", requirement_text: '[TEST] 평행 시 최소 수평 이격 (가상 값)', value_type: 'MIN', value: 1.0, value_unit: 'm', base_facility: '[TEST] 매설배관', target_facility: '[TEST] 타 지하매설물', measure_from: '배관 외면', measure_to: '타 매설물 외면', measure_method: '수평거리', actual_var: 'asset.horizontal_clearance_m', ...L('TEST-LAW-STD') },
    { req_id: 'TEST-DR-BD-06', category: '매설깊이', title: '[TEST] 철도 횡단부', target_kind: 'LINE', condition: "asset.pipe_install == '지하매설' and asset.rail_crossing == true", requirement_text: '[TEST] 철도 횡단부는 관계기관 협의·별도 설계 (가상)', value_type: 'EXPERT', ...L('TEST-LAW-STD') },
    // 설치기준 · 재질 · 안전장치 · 환기 · 소방/전기 · 시험
    { req_id: 'TEST-DR-PI-01', category: '배관 설치기준', title: '[TEST] 가연성 가스 배관 표지', target_kind: 'LINE', condition: 'fluid.flammable', requirement_text: '[TEST] 배관 경로 표지판 설치 (가상)', value_type: 'TEXT', ...L('TEST-LAW-STD') },
    { req_id: 'TEST-DR-EQ-01', category: '설비 설치기준', title: '[TEST] 독성 저장탱크 방류둑', target_kind: 'EQUIPMENT', condition: "asset.equip.category == '저장탱크' and fluid.toxic", requirement_text: '[TEST] 독성 유체 저장탱크 방류둑 설치 (가상)', value_type: 'TEXT', ...L('TEST-LAW-STD') },
    { req_id: 'TEST-DR-MT-01', category: '재질 및 구조기준', title: '[TEST] 고농도 암모니아 접액부 재질 제한', target_kind: 'ANY', condition: "comp_pct('TEST-NH3') >= 50", requirement_text: '[TEST] 암모니아 성분 50 wt% 이상 시 구리·구리합금 사용 제한 (가상)', value_type: 'TEXT', ...L('TEST-LAW-STD') },
    { req_id: 'TEST-DR-MT-02', category: '재질 및 구조기준', title: '[TEST] 수소취성 고려 재질', target_kind: 'ANY', condition: "fluid.code == 'TEST-H2'", requirement_text: '[TEST] 수소취성 저항 재질 선정 (가상)', value_type: 'TEXT', ...L('TEST-LAW-H2') },
    { req_id: 'TEST-DR-MT-03', category: '재질 및 구조기준', title: '[TEST] 기준온도 압력 기준 구조 검토', target_kind: 'EQUIPMENT', condition: 'exists(asset.pressure_at_ref_temp) and asset.pressure_at_ref_temp >= 10', requirement_text: '[TEST] 기준온도에서의 압력 10 MPa 이상 시 구조 검토 (가상 — 추가 압력 변수 예시)', value_type: 'TEXT', ...L('TEST-LAW-STD') },
    { req_id: 'TEST-DR-SV-01', category: '안전장치', title: '[TEST] 안전밸브 설치', target_kind: 'EQUIPMENT', condition: 'coalesce(asset.mawp, asset.design_pressure) >= 1', requirement_text: '[TEST] MAWP(없으면 설계압력) 이하에서 작동하는 안전밸브 (가상)', value_type: 'TEXT', ...L('TEST-LAW-STD') },
    { req_id: 'TEST-DR-SV-02', category: '안전장치', title: '[TEST] 독성가스 누출검지경보기', target_kind: 'ANY', condition: 'fluid.toxic', requirement_text: '[TEST] 독성 유체 누출검지경보기 설치 (가상)', value_type: 'TEXT', ...L('TEST-LAW-STD') },
    { req_id: 'TEST-DR-VT-01', category: '환기 및 방출설비', title: '[TEST] 실내 설치 시 환기설비', target_kind: 'EQUIPMENT', condition: "fluid.flammable and asset.install_env in ['실내', '지하']", requirement_text: '[TEST] 실내·지하 설치 가연성 설비 강제환기 (가상)', value_type: 'TEXT', ...L('TEST-LAW-STD') },
    { req_id: 'TEST-DR-VT-02', category: '환기 및 방출설비', title: '[TEST] 방출관 높이', target_kind: 'EQUIPMENT', condition: 'asset.equip.is_pressure_vessel and fluid.flammable', requirement_text: '[TEST] 안전밸브 방출관 방출구 높이 (가상 값)', value_type: 'MIN', value: 5, value_unit: 'm', measure_from: '지표면', measure_to: '기타', measure_method: '수직거리', ...L('TEST-LAW-STD') },
    { req_id: 'TEST-DR-FE-01', category: '소방 및 전기안전', title: '[TEST] 정전기 제거 접지', target_kind: 'EQUIPMENT', condition: 'fluid.flammable', requirement_text: '[TEST] 가연성 가스 설비 접지 (가상)', value_type: 'TEXT', ...L('TEST-LAW-STD') },
    { req_id: 'TEST-DR-FE-02', category: '소방 및 전기안전', title: '[TEST] 대용량 저장설비 살수설비', target_kind: 'EQUIPMENT', condition: 'asset.storage_kg >= 5000', requirement_text: '[TEST] 저장량 5 ton 이상 살수설비 (가상 값)', value_type: 'TEXT', ...L('TEST-LAW-STD') },
    { req_id: 'TEST-DR-TI-01', category: '시험 및 검사 기준', title: '[TEST] 내압시험 압력', target_kind: 'ANY', condition: 'exists(asset.design_pressure) or exists(asset.mawp)', requirement_text: '[TEST] MAWP(없으면 설계압력) × 1.5 이상 (가상 배수)', value_type: 'MIN', value_expr: 'round(coalesce(asset.mawp, asset.design_pressure) * 1.5, 2)', value_unit: 'MPa', ...L('TEST-LAW-STD') },
    { req_id: 'TEST-DR-TI-02', category: '시험 및 검사 기준', title: '[TEST] 매설배관 용접부 비파괴검사', target_kind: 'LINE', condition: "asset.pipe_install == '지하매설'", requirement_text: '[TEST] 매설 전 용접부 전수 비파괴검사 (가상)', value_type: 'TEXT', ...L('TEST-LAW-STD') },
  ],
  LAW_COVERAGE: [
    { coverage_id: 'TEST-CV-GAS', category: '고압가스', law_id: 'TEST-LAW-GAS', topic: '[TEST] 고압가스 허가·검사', coverage_status: '구축 완료' },
    { coverage_id: 'TEST-CV-CITY', category: '도시가스', law_id: 'TEST-LAW-CITY', topic: '[TEST] 도시가스 배관 공사', coverage_status: '구축 완료' },
    { coverage_id: 'TEST-CV-H2', category: '수소', law_id: 'TEST-LAW-H2', topic: '[TEST] 수소 저장설비', coverage_status: '구축 완료' },
    { coverage_id: 'TEST-CV-CHEM', category: '화학물질', law_id: 'TEST-LAW-CHEM', topic: '[TEST] 화학물질 취급시설', coverage_status: '구축 완료' },
    { coverage_id: 'TEST-CV-SAFE', category: '산업안전', law_id: 'TEST-LAW-SAFE', topic: '[TEST] PSM·압력용기', coverage_status: '구축 완료' },
    { coverage_id: 'TEST-CV-ROAD', category: '도로', law_id: 'TEST-LAW-ROAD', topic: '[TEST] 도로 점용·굴착', coverage_status: '구축 완료' },
    { coverage_id: 'TEST-CV-HAZ', category: '위험물', topic: '[TEST] 위험물 제조소·저장소 (미조사 예시)', trigger_condition: 'fluid.flammable', coverage_status: '미조사', gaps: '[TEST] 조사 전 — 판정 시 "법령 DB 미구축"으로 표시되는 예시' },
  ],
  VARIABLE_DEF: [
    { var_name: 'test_fire_zone', target: 'PROJECT', label: '[TEST] 가상 지구 지정 여부', data_type: 'bool', ui_group: '[TEST] 추가 변수 예시', description: '[TEST] 프로젝트 단위 추가 판정 변수 예시 (가상)', sort_order: 900 },
    { var_name: 'test_soil_class', target: 'LINE', label: '[TEST] 가상 지반 구분', data_type: 'enum', allowed_values: '가상A,가상B', ui_group: '[TEST] 추가 변수 예시', description: '[TEST] 허용값 목록이 있는 추가 변수 예시', sort_order: 901 },
    { var_name: 'test_design_life_y', target: 'EQUIPMENT', label: '[TEST] 가상 설계수명', data_type: 'int', unit: '년', ui_group: '[TEST] 추가 변수 예시', sort_order: 902 },
  ],
  SOURCE_HISTORY: [
    { history_id: 'TEST-SH-1', table_name: 'PERMIT_DEADLINE', record_key: 'TEST-DL-MFG', action: '조사', verified_by: '[TEST] 담당자 A', verified_at: '2026-11-01', note: '[TEST] 가상 조사 기록' },
    { history_id: 'TEST-SH-2', table_name: 'PERMIT_APPLICABILITY', record_key: 'TEST-R-STORE', action: '검증', verified_by: '[TEST] 검토자 B', verified_at: '2026-11-15', note: '[TEST] 가상 검증 기록' },
    { history_id: 'TEST-SH-3', table_name: 'DESIGN_REQ_DB', record_key: 'TEST-DR-SD-01', action: '수정', verified_by: '[TEST] 담당자 A', verified_at: '2026-11-20', note: '[TEST] 가상 수정 기록' },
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
    run(`INSERT INTO projects(id, name, project_no, client, business_type, site_location, industrial_complex, project_kind, site_industry, contract_date, start_date, construction_start_date, completion_date, manager, remarks, use_test_data, ext, created_at, updated_at, created_by)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,'{"test_fire_zone":false}',?,?,?)`,
    pid, '[TEST] 샘플 암모니아·수소 설비 프로젝트', 'TEST-0001', '[TEST] 가상 발주처', '화학 플랜트 (가상)', '[TEST] 가상 산업단지', 1, '신규', '[TEST] 화학제품 제조업',
    '2026-12-01', '2027-01-04', '2027-03-01', '2027-12-31', user.display_name, '⚠ 테스트 데이터 시연용 프로젝트. 날짜는 기능 설명용 가상 예시입니다.', now(), now(), user.username);
    run('INSERT INTO project_members(project_id, user_id, role) VALUES(?,?,?)', pid, user.id, 'OWNER');
    const F = (uid, code, name, state, op, dp, ot, dt, conc, mix, comp) => Number(run(`INSERT INTO p_fluid(project_id, module, fluid_uid, fluid_code, name, state, pressure_unit, op_pressure, design_pressure, op_temp, design_temp, concentration, mixture, composition, created_at, updated_at, updated_by)
      VALUES(?, 'ENG', ?, ?, ?, ?, 'MPa', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, pid, uid, code, name, state, op, dp, ot, dt, conc, mix, comp, now(), now(), user.display_name).lastInsertRowid);
    const f1 = F('F-001', 'TEST-NH3', '액화 암모니아', '액화가스', 1.2, 1.8, 20, 50, 99.5, 0, null);
    const f2 = F('F-002', 'TEST-H2', '압축 수소', '압축가스', 7.0, 9.5, 25, 60, 99.99, 0, null);
    const f3 = F('F-003', 'TEST-NG', '도시가스', '기체', 0.4, 0.8, 15, 40, null, 1, 'CH4 90%, C2H6 6%, 기타 4% (TEST 가상 조성)');
    const f4 = F('F-004', 'TEST-NH3-AQ', '암모니아수', '액체', 0.05, 0.1, 20, 40, null, 1, null);
    run('INSERT INTO p_fluid_component(fluid_id, component_code, component_name, wt_pct, sort_order) VALUES(?,?,?,?,1)', f4, 'TEST-NH3', '암모니아 (TEST)', 25);
    run('INSERT INTO p_fluid_component(fluid_id, component_code, component_name, wt_pct, sort_order) VALUES(?,?,?,?,2)', f4, null, '물', 75);
    for (let i = 1; i <= 4; i++) nextCode(`${pid}:ENG`, 'F', 3);
    const A = (o) => {
      const cols = Object.keys(o);
      return Number(run(`INSERT INTO p_asset(project_id, module, ${cols.join(',')}, created_at, updated_at, updated_by) VALUES(?, 'ENG', ${cols.map(() => '?').join(',')}, ?, ?, ?)`, pid, ...cols.map((c) => o[c]), now(), now(), user.display_name).lastInsertRowid);
    };
    A({ asset_kind: 'EQUIPMENT', tag_no: 'TK-101', name: '암모니아 저장탱크 A', type_code: 'TEST-TANK', fluid_id: f1, capacity: 50, capacity_unit: 'm3', storage_qty: 25, storage_unit: 'ton', design_pressure: 1.8, pressure_unit: 'MPa', roles: '저장,제조', legal_facility: 'TEST-FAC-STORE', process_unit: 'U-100', facility_group: 'NH3 저장설비', inside_site: 1, install_env: '실외', change_type: '신규',
      ext: JSON.stringify({ release_source: '[TEST] 플랜지', release_grade: '2차', ventilation_type: '자연환기', ventilation_availability: '양호', dilution_degree: '고희석', protective_wall: false, nearest_protected_m: 20, test_design_life_y: 20 }) });
    A({ asset_kind: 'EQUIPMENT', tag_no: 'TK-102', name: '암모니아 저장탱크 B', type_code: 'TEST-TANK', fluid_id: f1, capacity: 20, capacity_unit: 'm3', storage_qty: 10, storage_unit: 'ton', design_pressure: 1.8, pressure_unit: 'MPa', roles: '저장,제조', legal_facility: 'TEST-FAC-STORE', process_unit: 'U-100', facility_group: 'NH3 저장설비', inside_site: 1, install_env: '실외', change_type: '신규',
      ext: JSON.stringify({ release_source: '[TEST] 펌프 씰', release_grade: '1차', release_rate_kg_s: 0.01, ventilation_type: '인공환기(국소)', ventilation_availability: '보통', dilution_degree: '중희석', protective_wall: true, nearest_protected_m: 12 }) });
    A({ asset_kind: 'EQUIPMENT', tag_no: 'TK-103', name: '암모니아수 탱크 (혼합물)', type_code: 'TEST-ATM', fluid_id: f4, capacity: 10, capacity_unit: 'm3', storage_qty: 8, storage_unit: 'ton', roles: '저장', process_unit: 'U-100', facility_group: 'NH3 저장설비', inside_site: 1, install_env: '실외', change_type: '신규' });
    A({ asset_kind: 'EQUIPMENT', tag_no: 'V-201', name: '수소 저장용기', type_code: 'TEST-PV', fluid_id: f2, capacity: 2, capacity_unit: 'm3', storage_qty: 150, storage_unit: 'kg', design_pressure: 9.5, pressure_unit: 'MPa', roles: '저장,사용', legal_facility: 'TEST-FAC-USE', process_unit: 'U-200', facility_group: 'H2 사용설비', inside_site: 1, install_env: '실외', change_type: '신규' });
    A({ asset_kind: 'EQUIPMENT', tag_no: 'V-203', name: '수소 튜브 (부피 단위 입력 예시)', type_code: 'TEST-PV', fluid_id: f2, capacity: 1.5, capacity_unit: 'm3', storage_qty: 3000, storage_unit: 'Nm3', design_pressure: 20, pressure_unit: 'MPa', roles: '저장', legal_facility: 'TEST-FAC-STORE', process_unit: 'U-200', facility_group: 'H2 사용설비', inside_site: 1, install_env: '실외', change_type: '신규',
      ext: JSON.stringify({ mawp: 22, pressure_at_ref_temp: 19.5, ref_temp_c: 35 }) });
    A({ asset_kind: 'EQUIPMENT', tag_no: 'V-202', name: '수소 샘플링 용기', type_code: 'TEST-PV', fluid_id: f2, capacity: 0.02, capacity_unit: 'm3', storage_qty: 1, storage_unit: 'kg', design_pressure: 9.5, pressure_unit: 'MPa', roles: '사용', process_unit: 'U-200', facility_group: 'H2 사용설비', inside_site: 1, install_env: '실내', change_type: '신규' });
    A({ asset_kind: 'LINE', tag_no: '2"-NH3-1001', name: '암모니아 이송배관', type_code: 'TEST-PIPE-PROC', fluid_id: f1, nominal_size: 50, pipe_install: '배관랙', length_m: 120, material: 'CS', roles: '제조', process_unit: 'U-100', facility_group: 'NH3 저장설비', inside_site: 1, change_type: '신규' });
    A({ asset_kind: 'LINE', tag_no: '1"-H2-2001', name: '수소 공급배관', type_code: 'TEST-PIPE-PROC', fluid_id: f2, nominal_size: 25, pipe_install: '지하매설', length_m: 80, material: 'SS316', burial_depth_m: 1.0, roles: '사용', process_unit: 'U-200', facility_group: 'H2 사용설비', inside_site: 1, change_type: '신규',
      ext: JSON.stringify({ road_crossing: false, vehicle_traffic: false, rail_crossing: true, utility_relation: '해당 없음', depth_reference: '배관 상단', test_soil_class: '가상A' }) });
    A({ asset_kind: 'LINE', tag_no: '4"-NG-3001', name: '도시가스 인입배관', type_code: 'TEST-PIPE-SUP', fluid_id: f3, nominal_size: 100, pipe_install: '지하매설', length_m: 300, material: 'PE', burial_depth_m: 1.2, roles: '공급', inside_site: 0, change_type: '신규',
      ext: JSON.stringify({ road_type: '[TEST] 가상 도로 A', road_class: '[TEST] 가상 구분 1', vehicle_traffic: true, road_crossing: true, rail_crossing: false, adjacent_utility_types: ['상수도관', '통신케이블'], utility_relation: '평행 및 교차', horizontal_clearance_m: 0.8, vertical_clearance_m: 0.5, depth_reference: '배관 상단', protection_pipe: false, protection_plate: true }) });
    // 공통 문서함 플레이스홀더 없음 (파일은 사용자가 업로드)
    const W = (name, scope, dates) => {
      const code = nextCode(pid, 'WP', 3);
      const cols = Object.keys(dates);
      return Number(run(`INSERT INTO work_package(project_id, wp_code, name, scope, ${cols.join(',')}, manager, created_at, updated_at, updated_by) VALUES(?,?,?,?,${cols.map(() => '?').join(',')},?,?,?,?)`,
        pid, code, name, scope, ...cols.map((c) => dates[c]), user.display_name, now(), now(), user.display_name).lastInsertRowid);
    };
    const w1 = W('도시가스 지하 매설배관 공사', '[TEST] 사업소 외부 인입배관 (지하매설)', { start_date: '2027-04-15', welding_date: '2027-05-03', burial_date: '2027-05-20', pressure_test_date: '2027-05-15', completion_date: '2027-06-10', use_start_date: '2027-07-01' });
    const w2 = W('암모니아 취급설비 공사', '[TEST] TK-101/102 및 이송배관', { start_date: '2027-05-01', fabrication_date: '2027-03-15', delivery_date: '2027-06-15', foundation_date: '2027-05-10', installation_date: '2027-07-01', welding_date: '2027-07-20', pressure_test_date: '2027-08-20', completion_date: '2027-09-10', commissioning_date: '2027-09-25', use_start_date: '2027-10-01' });
    const w3 = W('수소배관 설치공사', '[TEST] 수소 공급배관 지하매설 (착공일을 법정기한 준수 불가하게 이르게 설정한 재조정 예시)', { start_date: '2027-01-05', welding_date: '2027-06-20', burial_date: '2027-07-15', pressure_test_date: '2027-07-05', completion_date: '2027-08-01', use_start_date: '2027-09-01' });
    const w4 = W('수소 저장설비 설치공사', '[TEST] V-201/202 (수소 저장용기)', { start_date: '2027-07-01', fabrication_date: '2027-04-01', delivery_date: '2027-06-20', installation_date: '2027-07-10', pressure_test_date: '2027-07-25', completion_date: '2027-08-05', use_start_date: '2027-09-01' });
    logHistory({ projectId: pid, entity: 'PROJECT', entityId: pid, action: 'CREATE', note: '샘플 프로젝트 (TEST)', user: user.display_name });
    globalThis.__sampleWps = { w1, w2, w3, w4 };
  });
  deriveDesignRequirements(pid, user.display_name);
  importDesignData(pid, null, user.display_name);
  const { w1, w2, w3, w4 } = globalThis.__sampleWps;
  const exe = Object.fromEntries(all(`SELECT id, tag_no FROM p_asset WHERE project_id = ? AND module = 'EXE'`, pid).map((a) => [a.tag_no, a.id]));
  const link = (w, tags) => tags.forEach((t) => run('INSERT OR IGNORE INTO wp_asset(wp_id, asset_id) VALUES(?,?)', w, exe[t]));
  link(w1, ['4"-NG-3001']);
  link(w2, ['TK-101', 'TK-102', 'TK-103', '2"-NH3-1001']);
  link(w3, ['1"-H2-2001']);
  link(w4, ['V-201', 'V-202', 'V-203']);
  const runId = runDetermination(pid, user.display_name);
  const cands = all('SELECT id, status FROM permit_candidate WHERE run_id = ?', runId).filter((c) => POSITIVE_STATUSES.includes(c.status) || ['면제', '적용 제외'].includes(c.status));
  applyCandidates(pid, runId, cands.map((c) => c.id), user.display_name);
  recalcProject(pid, user.display_name, '샘플 생성');
  return pid;
}

void get;
