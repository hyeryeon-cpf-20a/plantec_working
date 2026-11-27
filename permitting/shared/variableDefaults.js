// 기본 제공 판정 변수 정의 (VARIABLE_DEF 초기값)
// 법령 데이터가 아니라 "입력 항목" 정의입니다. 기준값·허용 범위 등 법적 판단 값은 포함하지 않습니다.
// DB 관리자는 Database → Variable DB 에서 항목명·단위·허용값을 수정하거나 새 변수를 추가할 수 있습니다.

const G_BURIED = '매설배관 조건';
const G_HAZ = '방폭 · 누출 및 환기';
const G_PRESS = '추가 압력 조건';
const G_DIST = '안전거리 조건';

export const DEFAULT_VARIABLES = [
  // 2. 매설배관
  { var_name: 'road_type', target: 'LINE', label: '도로 종류', data_type: 'text', ui_group: G_BURIED, description: '법령상 도로 종류. 허용값은 법령 조사 후 allowed_values 에 등록 (현재 자유 입력)', sort_order: 10 },
  { var_name: 'road_class', target: 'LINE', label: '도로 구분', data_type: 'text', ui_group: G_BURIED, description: '법령상 도로 구분 (예: 폭·차로 구분 등). 허용값은 조사 후 등록', sort_order: 11 },
  { var_name: 'vehicle_traffic', target: 'LINE', label: '차량 통행 여부', data_type: 'bool', ui_group: G_BURIED, sort_order: 12 },
  { var_name: 'road_crossing', target: 'LINE', label: '도로 횡단 여부', data_type: 'bool', ui_group: G_BURIED, sort_order: 13 },
  { var_name: 'rail_crossing', target: 'LINE', label: '철도 횡단 여부', data_type: 'bool', ui_group: G_BURIED, sort_order: 14 },
  { var_name: 'adjacent_utility_types', target: 'LINE', label: '인접 매설물 종류', data_type: 'multi', allowed_values: '상수도관,하수도관,가스배관,열배관,전력케이블,통신케이블,기타', ui_group: G_BURIED, description: "조건식: asset.adjacent_utility_types contains '전력케이블'", sort_order: 15 },
  { var_name: 'utility_relation', target: 'LINE', label: '인접 매설물과 평행·교차', data_type: 'enum', allowed_values: '평행,교차,평행 및 교차,해당 없음', ui_group: G_BURIED, sort_order: 16 },
  { var_name: 'horizontal_clearance_m', target: 'LINE', label: '인접 매설물 수평 이격거리 (계획)', data_type: 'num', unit: 'm', ui_group: G_BURIED, sort_order: 17 },
  { var_name: 'vertical_clearance_m', target: 'LINE', label: '인접 매설물 수직 이격거리 (계획)', data_type: 'num', unit: 'm', ui_group: G_BURIED, sort_order: 18 },
  { var_name: 'depth_reference', target: 'LINE', label: '매설깊이 측정 기준점', data_type: 'enum', allowed_values: '배관 상단,배관 중심선,배관 하단', ui_group: G_BURIED, description: '계획 매설깊이(burial_depth_m)를 어디서 잰 값인지', sort_order: 19 },
  { var_name: 'protection_pipe', target: 'LINE', label: '보호관 설치 여부', data_type: 'bool', ui_group: G_BURIED, sort_order: 20 },
  { var_name: 'protection_plate', target: 'LINE', label: '보호판 설치 여부', data_type: 'bool', ui_group: G_BURIED, sort_order: 21 },
  // 3. 안전거리 완화 등에 쓰는 설계 조건
  { var_name: 'protective_wall', target: 'EQUIPMENT', label: '방호벽 설치 여부', data_type: 'bool', ui_group: G_DIST, sort_order: 30 },
  { var_name: 'nearest_protected_m', target: 'EQUIPMENT', label: '보호시설까지 계획 거리', data_type: 'num', unit: 'm', ui_group: G_DIST, sort_order: 31 },
  // 4. 방폭
  { var_name: 'release_source', target: 'ASSET', label: '누출원', data_type: 'text', ui_group: G_HAZ, description: '예: 플랜지, 펌프 씰, 밸브 그랜드, 샘플링 포인트', sort_order: 40 },
  { var_name: 'release_grade', target: 'ASSET', label: '누출등급', data_type: 'enum', allowed_values: '연속,1차,2차', ui_group: G_HAZ, sort_order: 41 },
  { var_name: 'release_rate_kg_s', target: 'ASSET', label: '누출률', data_type: 'num', unit: 'kg/s', ui_group: G_HAZ, sort_order: 42 },
  { var_name: 'ventilation_type', target: 'ASSET', label: '환기 방식', data_type: 'enum', allowed_values: '자연환기,인공환기(전체),인공환기(국소)', ui_group: G_HAZ, sort_order: 43 },
  { var_name: 'ventilation_availability', target: 'ASSET', label: '환기 유효성(가용도)', data_type: 'enum', allowed_values: '양호,보통,불량', ui_group: G_HAZ, sort_order: 44 },
  { var_name: 'dilution_degree', target: 'ASSET', label: '희석 정도', data_type: 'enum', allowed_values: '고희석,중희석,저희석', ui_group: G_HAZ, sort_order: 45 },
  // 6. 압력
  { var_name: 'pressure_at_ref_temp', target: 'ASSET', label: '기준온도에서의 압력', data_type: 'num', unit: 'MPa', ui_group: G_PRESS, description: '법령이 정한 기준온도에서의 압력 (게이지압)', sort_order: 60 },
  { var_name: 'ref_temp_c', target: 'ASSET', label: '기준온도', data_type: 'num', unit: '°C', ui_group: G_PRESS, sort_order: 61 },
  { var_name: 'mawp', target: 'ASSET', label: '최대허용사용압력 (MAWP)', data_type: 'num', unit: 'MPa', ui_group: G_PRESS, sort_order: 62 },
];

// 조건식 기본 변수와 겹치면 안 되는 이름
export const RESERVED_VAR_NAMES = [
  'id', 'tag', 'kind', 'type', 'equip', 'pipe', 'capacity', 'capacity_unit', 'storage_kg', 'storage_m3', 'storage_nm3', 'handling_kg', 'manufacture_kg', 'use_kg',
  'op_pressure', 'design_pressure', 'op_temp', 'design_temp', 'nominal_size', 'pipe_install', 'length_m', 'material', 'roles', 'legal_facility', 'process_unit',
  'facility_group', 'inside_site', 'install_env', 'burial_depth_m', 'near_building_m', 'change_type', 'existing_permit_codes', 'code', 'state', 'mixture',
  'composition', 'concentration', 'components', 'industrial_complex', 'business_type', 'site_industry', 'site_location', 'ext',
];
export const VAR_NAME_PATTERN = /^[a-z][a-z0-9_]{1,40}$/;
