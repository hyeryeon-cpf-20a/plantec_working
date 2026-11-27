# DB별 필드 정의서 (Field Definitions)

> 이 문서는 `shared/schema.js` / `shared/projectSchema.js` 에서 자동 생성됩니다 (`npm run gen:docs`). 직접 수정하지 마십시오.
> Excel Import Template: `templates/PLANTEC_Import_Template_ALL.xlsx` (전체), `templates/by-table/<DB>.xlsx` (DB별)

## 1. 공통 규칙

- **PK**: 각 DB의 고유 ID. 업로드 파일 내 중복 불가. 기존 ID와 같으면 "수정"으로 처리.
- **형식**: 문자 / 정수 / 숫자 / 날짜(YYYY-MM-DD) / 예·아니오(Y/N) / 선택값(허용값 중 하나) / 참조 ID / 조건식.
- **단위**: 숫자 칸에는 숫자만 입력. 단위는 항목에 고정되어 있으며(예: `[일]`, `[ppm]`) 단위 문자열이 포함되면 "단위 오류".
- **참조 ID**: 다른 DB의 PK. 같은 파일에서 함께 업로드하는 레코드도 참조 가능.
- **조건식**: Rule Engine 문법. 업로드 시 구문 검증.
- **공통 메타 필드** (모든 DB): `data_class`(REAL/TEST), `verification_status`, `source_ref`, `effective_date`, `expiry_date`, `remarks`.
- **버전**: Export 파일의 `_rev` 열을 유지하면 다른 사용자의 선행 수정과 충돌 시 "버전 충돌"로 반영이 거부됩니다.
- **삭제**: Master 레코드는 삭제하지 않고 비활성화하며 모든 변경은 rev와 함께 이력으로 보존됩니다.

## 2. 기준 공정일 (milestone) 코드

| 코드 | 의미 | Work Package 필드 |
|---|---|---|
| `START` | 착공일 | `start_date` |
| `MATERIAL_ORDER` | 자재 발주일 | `material_order_date` |
| `FABRICATION` | 설비 제작일 | `fabrication_date` |
| `DELIVERY` | 설비 반입일 | `delivery_date` |
| `FOUNDATION` | 기초 시공일 | `foundation_date` |
| `INSTALLATION` | 설비 설치일 | `installation_date` |
| `WELDING` | 배관 용접일 | `welding_date` |
| `BURIAL` | 배관 매설일 | `burial_date` |
| `CONCEAL` | 은폐 공정일 | `conceal_date` |
| `INSULATION` | 보온 시공일 | `insulation_date` |
| `PRESSURE_TEST` | 내압시험일 | `pressure_test_date` |
| `LEAK_TEST` | 기밀시험일 | `leak_test_date` |
| `COMPLETION` | 공사 완료일 | `completion_date` |
| `TEST` | 시험일 | `test_date` |
| `COMMISSIONING` | 시운전일 | `commissioning_date` |
| `USE_START` | 사용개시일 | `use_start_date` |
| `OPERATION_START` | 가동개시일 | `operation_start_date` |
| `CHANGE_EVENT` | 변경사항 발생일 | `change_event_date` |
| `PRIOR_APPROVAL` | 선행 인허가 승인일 | (선행 인허가 / 증명서) |
| `CERT_EXPIRY` | 검사 유효기간 만료일 | (선행 인허가 / 증명서) |

## 3. 조건식 변수

| 변수 | 설명 |
|---|---|
| `fluid.code` | 유체 코드 (FLUID_DB.fluid_code) |
| `fluid.<필드>` | FLUID_DB의 모든 필드 (예: fluid.flammable, fluid.toxic, fluid.gas_class) |
| `pf.state` | 프로젝트 유체 상태 |
| `pf.concentration` | 농도 (wt%) |
| `pf.mixture` | 혼합물 여부 (bool) |
| `pf.op_pressure / pf.design_pressure` | 운전/설계 압력 (MPa 환산) |
| `pf.op_temp / pf.design_temp` | 운전/설계 온도 (°C) |
| `asset.kind` | 'EQUIPMENT' 또는 'LINE' |
| `asset.type` | 설비/배관 종류 코드 |
| `asset.equip.<필드>` | EQUIPMENT_DB 필드 (예: asset.equip.is_pressure_vessel) |
| `asset.design_pressure / asset.op_pressure` | 설비/배관 압력 (MPa 환산, 미입력 시 유체 조건 사용) |
| `asset.design_temp / asset.op_temp` | 온도 (°C) |
| `asset.capacity, asset.capacity_unit` | 설비 용량 |
| `asset.storage_kg / asset.storage_m3` | 저장량 (kg/ton→kg, m3/L→m3 환산) |
| `asset.handling_kg / asset.manufacture_kg / asset.use_kg` | 취급/제조/사용량 (kg) |
| `asset.nominal_size` | 배관 구경 (mm) |
| `asset.pipe_install` | 배관 설치 형태 |
| `asset.length_m` | 배관 길이 (m) |
| `asset.roles` | 시설 역할 목록 (예: asset.roles contains '저장') |
| `asset.legal_facility` | 법적 시설 분류 코드 |
| `asset.inside_site` | 사업소 내 여부 (bool) |
| `asset.install_env` | 설치환경 |
| `asset.change_type` | 신규/증설/변경 … |
| `asset.existing_permit_codes` | 기존 인허가 코드 목록 |
| `agg.storage_kg / agg.handling_kg / agg.manufacture_kg / agg.use_kg` | 판정 단위 합산량 (kg) |
| `agg.storage_m3` | 판정 단위 합산 저장량 (m3) |
| `agg.max_design_pressure` | 판정 단위 최대 설계압력 (MPa) |
| `agg.max_concentration / agg.min_concentration` | 판정 단위 내 최고/최저 농도 (wt%) |
| `agg.count` | 판정 단위 설비/배관 수 |
| `agg.roles / agg.kinds / agg.fluid_codes` | 판정 단위 내 시설 역할 · 설비/배관 구분 · 유체 코드 목록 (예: agg.kinds contains 'LINE') |
| `project.kind` | 신규/증설/개조/이설/철거 |
| `project.industrial_complex` | 산업단지 여부 (bool) |
| `project.business_type` | 사업 종류 |
| `project.site_industry` | 사업장 업종 |
| `project.existing_permit_codes` | 사업장 기존 인허가 코드 목록 |
| `asset.<변수명> / pf.<변수명> / project.<변수명>` | Variable DB(VARIABLE_DEF)에 등록한 추가 판정 변수 (예: asset.road_crossing, asset.mawp, asset.release_grade) |
| `agg.max_<변수명> / agg.min_<변수명> / agg.sum_<변수명>` | Variable DB 숫자 변수의 판정 단위 최대·최소·합계 |
| `comp_kg('성분코드', '기준')` | 혼합유체 성분량(kg). 기준: storage/handling/manufacture/use. 판정 단위 합산. 예: comp_kg('NH3', 'storage') |
| `comp_pct('성분코드')` | 성분 농도 wt% (판정 단위 최대값) |
| `ratio_sum('기준', '코드1', 규정량1, '코드2', 규정량2, ...)` | 규정량 대비 비율 합산 Σ(성분량/규정량) |

연산자: `and or not == != > >= < <= in [..] contains + - * /` · 함수: `exists(x) coalesce(a,b) min max lower upper`
3치 논리: 값이 없으면 UNKNOWN → 판정 "추가 정보 필요" (비대상 아님).

## 4. Master DB

### FLUID_DB — Fluid DB

유체 물성 및 위험성 분류. 설계/실행 공통. · PK: `fluid_code`

| 필드명 | 항목명 | 형식 | 필수 | 허용값 | 단위 | 참조 | 설명 |
|---|---|---|---|---|---|---|---|
| `fluid_code` (PK) | 유체 코드 | 문자 | Y |  |  |  | 예: NH3, H2, LNG |
| `name_ko` | 유체명(한글) | 문자 | Y |  |  |  |  |
| `name_en` | Fluid Name | 문자 |  |  |  |  |  |
| `cas_no` | CAS No. | 문자 |  |  |  |  |  |
| `formula` | 화학식 | 문자 |  |  |  |  |  |
| `std_state` | 상온 상태 | 선택값 |  | 기체 / 액체 / 액화가스 / 압축가스 / 고체 / 2상 / 기타 |  |  |  |
| `flammable` | 가연성 | 예/아니오(Y/N) |  | Y / N |  |  |  |
| `toxic` | 독성 | 예/아니오(Y/N) |  | Y / N |  |  |  |
| `oxidizing` | 산화성 | 예/아니오(Y/N) |  | Y / N |  |  |  |
| `lel_pct` | 폭발하한(LEL) | 숫자 |  |  | vol% |  |  |
| `uel_pct` | 폭발상한(UEL) | 숫자 |  |  | vol% |  |  |
| `tlv_ppm` | TLV-TWA | 숫자 |  |  | ppm |  |  |
| `lc50_ppm` | LC50 | 숫자 |  |  | ppm |  |  |
| `molecular_weight` | 분자량 | 숫자 |  |  | g/mol |  |  |
| `boiling_point_c` | 끓는점 | 숫자 |  |  | °C |  |  |
| `flash_point_c` | 인화점 | 숫자 |  |  | °C |  |  |
| `autoignition_c` | 발화점 | 숫자 |  |  | °C |  |  |
| `gas_group` | 가스 그룹 | 선택값 |  | IIA / IIB / IIC / 해당없음 |  |  |  |
| `temp_class` | 온도 등급 | 선택값 |  | T1 / T2 / T3 / T4 / T5 / T6 / 해당없음 |  |  |  |
| `hazmat_class` | 위험물 류별 | 문자 |  |  |  |  | 위험물 분류 (예: 제4류 제1석유류) |
| `chem_class` | 화학물질 분류 | 문자 |  |  |  |  | 유독물질/사고대비물질 등 (쉼표 구분) |
| `gas_class` | 가스 분류 | 문자 |  |  |  |  | 가연성/독성/특정고압가스 등 (쉼표 구분) |
| `data_class` | 데이터 구분 | 선택값 | Y | REAL / TEST |  |  | [공통] REAL=실제 법령 데이터, TEST=테스트 데이터 (판정 결과에 TEST 표시) |
| `verification_status` | 검증 상태 | 선택값 | Y | 미검증 / 검증 중 / 검증 완료 / 폐기 |  |  | [공통]  |
| `source_ref` | 출처 | 문자 |  |  |  |  | [공통] 공식 출처(법제처 조문, 고시 번호, KGS Code 등) |
| `effective_date` | 시행일 | 날짜(YYYY-MM-DD) |  |  |  |  | [공통] 이 데이터가 유효한 시행일. 프로젝트 기준일 이후 시행 데이터는 판정에서 제외 |
| `expiry_date` | 폐지일 | 날짜(YYYY-MM-DD) |  |  |  |  | [공통] 폐지/개정으로 효력이 없어진 날 |
| `remarks` | 비고 | 긴 문자 |  |  |  |  | [공통]  |

### EQUIPMENT_DB — Equipment DB

설비 종류 Master. · PK: `equip_type_code`

| 필드명 | 항목명 | 형식 | 필수 | 허용값 | 단위 | 참조 | 설명 |
|---|---|---|---|---|---|---|---|
| `equip_type_code` (PK) | 설비 종류 코드 | 문자 | Y |  |  |  |  |
| `name_ko` | 설비명(한글) | 문자 | Y |  |  |  |  |
| `name_en` | Equipment Type | 문자 |  |  |  |  |  |
| `category` | 분류 | 선택값 |  | 저장탱크 / 압력용기 / 열교환기 / 펌프 / 압축기 / 기화기 / 반응기 / 탑류 / 정압기 / 충전설비 / 배관부속 / 전기설비 / 기타 |  |  |  |
| `capacity_unit` | 용량 단위 | 선택값 |  | kg / ton / m3 / L / Nm3 / kW / m3/h / Nm3/h / ton/day / kg/h / 기타 |  |  |  |
| `is_pressure_vessel` | 압력용기 여부 | 예/아니오(Y/N) |  | Y / N |  |  |  |
| `description` | 설명 | 긴 문자 |  |  |  |  |  |
| `data_class` | 데이터 구분 | 선택값 | Y | REAL / TEST |  |  | [공통] REAL=실제 법령 데이터, TEST=테스트 데이터 (판정 결과에 TEST 표시) |
| `verification_status` | 검증 상태 | 선택값 | Y | 미검증 / 검증 중 / 검증 완료 / 폐기 |  |  | [공통]  |
| `source_ref` | 출처 | 문자 |  |  |  |  | [공통] 공식 출처(법제처 조문, 고시 번호, KGS Code 등) |
| `effective_date` | 시행일 | 날짜(YYYY-MM-DD) |  |  |  |  | [공통] 이 데이터가 유효한 시행일. 프로젝트 기준일 이후 시행 데이터는 판정에서 제외 |
| `expiry_date` | 폐지일 | 날짜(YYYY-MM-DD) |  |  |  |  | [공통] 폐지/개정으로 효력이 없어진 날 |
| `remarks` | 비고 | 긴 문자 |  |  |  |  | [공통]  |

### PIPING_DB — Piping DB

배관 종류 Master. · PK: `pipe_type_code`

| 필드명 | 항목명 | 형식 | 필수 | 허용값 | 단위 | 참조 | 설명 |
|---|---|---|---|---|---|---|---|
| `pipe_type_code` (PK) | 배관 종류 코드 | 문자 | Y |  |  |  |  |
| `name_ko` | 배관명(한글) | 문자 | Y |  |  |  |  |
| `name_en` | Piping Type | 문자 |  |  |  |  |  |
| `service` | 용도 | 선택값 |  | 공정배관 / 공급배관 / 사용시설배관 / 유틸리티 / 이송배관 / 기타 |  |  |  |
| `material_std` | 재질 규격 | 문자 |  |  |  |  |  |
| `description` | 설명 | 긴 문자 |  |  |  |  |  |
| `data_class` | 데이터 구분 | 선택값 | Y | REAL / TEST |  |  | [공통] REAL=실제 법령 데이터, TEST=테스트 데이터 (판정 결과에 TEST 표시) |
| `verification_status` | 검증 상태 | 선택값 | Y | 미검증 / 검증 중 / 검증 완료 / 폐기 |  |  | [공통]  |
| `source_ref` | 출처 | 문자 |  |  |  |  | [공통] 공식 출처(법제처 조문, 고시 번호, KGS Code 등) |
| `effective_date` | 시행일 | 날짜(YYYY-MM-DD) |  |  |  |  | [공통] 이 데이터가 유효한 시행일. 프로젝트 기준일 이후 시행 데이터는 판정에서 제외 |
| `expiry_date` | 폐지일 | 날짜(YYYY-MM-DD) |  |  |  |  | [공통] 폐지/개정으로 효력이 없어진 날 |
| `remarks` | 비고 | 긴 문자 |  |  |  |  | [공통]  |

### LAW_DB — Law DB

법령·시행령·시행규칙·고시·기술기준 목록. 실제 법령은 별도 조사/검증 후 등록. · PK: `law_id`

| 필드명 | 항목명 | 형식 | 필수 | 허용값 | 단위 | 참조 | 설명 |
|---|---|---|---|---|---|---|---|
| `law_id` (PK) | 법령 ID | 문자 | Y |  |  |  |  |
| `law_name` | 법령명 | 문자 | Y |  |  |  |  |
| `law_level` | 법령 단계 | 선택값 | Y | 법률 / 시행령 / 시행규칙 / 고시 / 기술기준 / 지침 / 조례 / 기타 |  |  |  |
| `parent_law_id` | 상위 법령 ID | 참조 ID |  |  |  | LAW_DB.law_id |  |
| `category` | 분야 | 선택값 |  | 고압가스 / 도시가스 / LPG / 수소 / 화학물질 / 위험물 / 산업안전 / 환경 / 건축 / 토목 / 소방 / 전기 / 도로 / 산업단지 / 에너지 / 기타 |  |  |  |
| `ministry` | 소관 부처 | 문자 |  |  |  |  |  |
| `promulgation_no` | 공포/고시 번호 | 문자 |  |  |  |  |  |
| `law_version` | 법령 버전 | 문자 |  |  |  |  | 개정 차수 또는 개정일 |
| `source_url` | 공식 출처 URL | 문자 |  |  |  |  |  |
| `data_class` | 데이터 구분 | 선택값 | Y | REAL / TEST |  |  | [공통] REAL=실제 법령 데이터, TEST=테스트 데이터 (판정 결과에 TEST 표시) |
| `verification_status` | 검증 상태 | 선택값 | Y | 미검증 / 검증 중 / 검증 완료 / 폐기 |  |  | [공통]  |
| `source_ref` | 출처 | 문자 |  |  |  |  | [공통] 공식 출처(법제처 조문, 고시 번호, KGS Code 등) |
| `effective_date` | 시행일 | 날짜(YYYY-MM-DD) |  |  |  |  | [공통] 이 데이터가 유효한 시행일. 프로젝트 기준일 이후 시행 데이터는 판정에서 제외 |
| `expiry_date` | 폐지일 | 날짜(YYYY-MM-DD) |  |  |  |  | [공통] 폐지/개정으로 효력이 없어진 날 |
| `remarks` | 비고 | 긴 문자 |  |  |  |  | [공통]  |

### FACILITY_MASTER — Facility DB

법적 시설 및 사업장 분류 (예: 제조시설, 저장시설, 사용시설, 공급시설). · PK: `facility_code`

| 필드명 | 항목명 | 형식 | 필수 | 허용값 | 단위 | 참조 | 설명 |
|---|---|---|---|---|---|---|---|
| `facility_code` (PK) | 시설 분류 코드 | 문자 | Y |  |  |  |  |
| `name` | 시설 분류명 | 문자 | Y |  |  |  |  |
| `law_id` | 근거 법령 ID | 참조 ID |  |  |  | LAW_DB.law_id | LAW_DB.law_id |
| `article` | 조문/별표 | 문자 |  |  |  |  | 예: 제00조 제0항, 별표 0 |
| `scope_desc` | 법적 시설 범위 | 긴 문자 |  |  |  |  |  |
| `data_class` | 데이터 구분 | 선택값 | Y | REAL / TEST |  |  | [공통] REAL=실제 법령 데이터, TEST=테스트 데이터 (판정 결과에 TEST 표시) |
| `verification_status` | 검증 상태 | 선택값 | Y | 미검증 / 검증 중 / 검증 완료 / 폐기 |  |  | [공통]  |
| `source_ref` | 출처 | 문자 |  |  |  |  | [공통] 공식 출처(법제처 조문, 고시 번호, KGS Code 등) |
| `effective_date` | 시행일 | 날짜(YYYY-MM-DD) |  |  |  |  | [공통] 이 데이터가 유효한 시행일. 프로젝트 기준일 이후 시행 데이터는 판정에서 제외 |
| `expiry_date` | 폐지일 | 날짜(YYYY-MM-DD) |  |  |  |  | [공통] 폐지/개정으로 효력이 없어진 날 |
| `remarks` | 비고 | 긴 문자 |  |  |  |  | [공통]  |

### DESIGN_REQ_DB — Design Requirement DB

법적 설계 요구조건 규칙. 조건식이 참이면 해당 요구조건과 기준값을 도출. · PK: `req_id`

| 필드명 | 항목명 | 형식 | 필수 | 허용값 | 단위 | 참조 | 설명 |
|---|---|---|---|---|---|---|---|
| `req_id` (PK) | 요구조건 ID | 문자 | Y |  |  |  |  |
| `category` | 분류 | 선택값 | Y | 법정 안전거리 / 설비 이격거리 / 방폭 및 위험장소 / 방폭기기 선정 / 매설깊이 / 지하매설물 이격거리 / 배관 설치기준 / 설비 설치기준 / 재질 및 구조기준 / 안전장치 / 환기 및 방출설비 / 소방 및 전기안전 / 시험 및 검사 기준 / 기타 |  |  |  |
| `title` | 요구조건명 | 문자 | Y |  |  |  |  |
| `target_kind` | 적용 대상 | 선택값 | Y | ANY / EQUIPMENT / LINE |  |  |  |
| `condition` | 적용 조건식 | 조건식 | Y |  |  |  | 예: fluid.flammable and asset.design_pressure >= 1 |
| `requirement_text` | 요구조건 내용 | 긴 문자 | Y |  |  |  |  |
| `value_type` | 기준값 유형 | 선택값 |  | MIN / MAX / EQ / TEXT / EXPERT |  |  | MIN=이상 확보, MAX=이하, EQ=일치, TEXT=문장 요구조건, EXPERT=전문 계산 필요(값을 출력하지 않음) |
| `value` | 기준값 | 숫자 |  |  |  |  |  |
| `value_expr` | 기준값 계산식 | 조건식 |  |  |  |  | 저장량 등에 따라 계산되거나 구간별로 달라지는 경우 (if, sqrt, cbrt, pow 사용 가능). value보다 우선 |
| `value_unit` | 단위 | 문자 |  |  |  |  |  |
| `base_facility` | 기준 설비 | 문자 |  |  |  |  | 거리 기준 (예: 저장설비, 처리설비, 매설배관) |
| `target_facility` | 비교 대상 시설 | 문자 |  |  |  |  | 예: 보호시설, 화기 취급장소, 타 지하매설물 |
| `measure_from` | 측정 시작점 | 선택값 |  | 배관 외면 / 배관 상단 / 배관 중심선 / 설비 외면 / 설비 중심 / 저장설비 외면 / 방류둑 내측 / 부지 경계선 / 건축물 외벽 / 도로 경계 / 지표면 / 노면 / 궤도 하면 / 타 매설물 외면 / 기타 |  |  |  |
| `measure_to` | 측정 종료점 | 선택값 |  | 배관 외면 / 배관 상단 / 배관 중심선 / 설비 외면 / 설비 중심 / 저장설비 외면 / 방류둑 내측 / 부지 경계선 / 건축물 외벽 / 도로 경계 / 지표면 / 노면 / 궤도 하면 / 타 매설물 외면 / 기타 |  |  |  |
| `measure_method` | 측정방법 | 선택값 |  | 수평거리 / 수직거리 / 최단거리(직선) / 지표면 기준 깊이 / 노면 기준 깊이 / 기타 |  |  |  |
| `exception_condition` | 예외조건식 | 조건식 |  |  |  |  | 참이면 이 요구조건을 "적용 제외"로 기록 (근거 유지) |
| `exception_text` | 예외 내용 | 긴 문자 |  |  |  |  |  |
| `relaxation_condition` | 완화조건식 | 조건식 |  |  |  |  | 참이면 완화 기준값 적용 (예: 방호벽·보호판 설치) |
| `relaxation_value` | 완화 기준값 | 숫자 |  |  |  |  |  |
| `relaxation_value_expr` | 완화 기준값 계산식 | 조건식 |  |  |  |  | 완화 시 값 계산식 (relaxation_value보다 우선) |
| `relaxation_text` | 완화 내용 | 긴 문자 |  |  |  |  |  |
| `expert_condition` | 전문 검토 조건식 | 조건식 |  |  |  |  | 참이면 기준값을 출력하지 않고 "전문 검토 필요" (예: 방폭 위험장소 범위 계산이 필요한 경우) |
| `actual_var` | 계획값 변수 | 문자 |  |  |  |  | 설계 계획값이 들어있는 판정 변수 (예: asset.burial_depth_m). 입력 시 기준값과 비교해 적합/부적합 표시 |
| `law_id` | 근거 법령 ID | 참조 ID |  |  |  | LAW_DB.law_id | LAW_DB.law_id |
| `article` | 조문/별표 | 문자 |  |  |  |  | 예: 제00조 제0항, 별표 0 |
| `data_class` | 데이터 구분 | 선택값 | Y | REAL / TEST |  |  | [공통] REAL=실제 법령 데이터, TEST=테스트 데이터 (판정 결과에 TEST 표시) |
| `verification_status` | 검증 상태 | 선택값 | Y | 미검증 / 검증 중 / 검증 완료 / 폐기 |  |  | [공통]  |
| `source_ref` | 출처 | 문자 |  |  |  |  | [공통] 공식 출처(법제처 조문, 고시 번호, KGS Code 등) |
| `effective_date` | 시행일 | 날짜(YYYY-MM-DD) |  |  |  |  | [공통] 이 데이터가 유효한 시행일. 프로젝트 기준일 이후 시행 데이터는 판정에서 제외 |
| `expiry_date` | 폐지일 | 날짜(YYYY-MM-DD) |  |  |  |  | [공통] 폐지/개정으로 효력이 없어진 날 |
| `remarks` | 비고 | 긴 문자 |  |  |  |  | [공통]  |

### PERMIT_AUTHORITY — Authority DB

신청기관 및 관할기관. · PK: `authority_code`

| 필드명 | 항목명 | 형식 | 필수 | 허용값 | 단위 | 참조 | 설명 |
|---|---|---|---|---|---|---|---|
| `authority_code` (PK) | 기관 코드 | 문자 | Y |  |  |  |  |
| `authority_name` | 기관명 | 문자 | Y |  |  |  |  |
| `authority_type` | 기관 유형 | 선택값 |  | 중앙행정기관 / 지방자치단체 / 검사기관 / 전문기관 / 기타 |  |  |  |
| `application_method` | 신청방법 | 문자 |  |  |  |  |  |
| `contact` | 연락처 | 문자 |  |  |  |  |  |
| `url` | 홈페이지 | 문자 |  |  |  |  |  |
| `data_class` | 데이터 구분 | 선택값 | Y | REAL / TEST |  |  | [공통] REAL=실제 법령 데이터, TEST=테스트 데이터 (판정 결과에 TEST 표시) |
| `verification_status` | 검증 상태 | 선택값 | Y | 미검증 / 검증 중 / 검증 완료 / 폐기 |  |  | [공통]  |
| `source_ref` | 출처 | 문자 |  |  |  |  | [공통] 공식 출처(법제처 조문, 고시 번호, KGS Code 등) |
| `effective_date` | 시행일 | 날짜(YYYY-MM-DD) |  |  |  |  | [공통] 이 데이터가 유효한 시행일. 프로젝트 기준일 이후 시행 데이터는 판정에서 제외 |
| `expiry_date` | 폐지일 | 날짜(YYYY-MM-DD) |  |  |  |  | [공통] 폐지/개정으로 효력이 없어진 날 |
| `remarks` | 비고 | 긴 문자 |  |  |  |  | [공통]  |

### PERMIT_MASTER — Permit DB

인허가 종류 및 기본정보. · PK: `permit_code`

| 필드명 | 항목명 | 형식 | 필수 | 허용값 | 단위 | 참조 | 설명 |
|---|---|---|---|---|---|---|---|
| `permit_code` (PK) | 인허가 코드 | 문자 | Y |  |  |  |  |
| `permit_name` | 인허가 명칭 | 문자 | Y |  |  |  |  |
| `permit_type` | 인허가 유형 | 선택값 | Y | 허가 / 신고 / 승인 / 협의 / 심사 / 검사 / 감리 / 기술검토 / 확인 / 등록 / 기타 |  |  |  |
| `category` | 분야 | 선택값 | Y | 고압가스 / 도시가스 / LPG / 수소 / 화학물질 / 위험물 / 산업안전 / 환경 / 건축 / 토목 / 소방 / 전기 / 도로 / 산업단지 / 에너지 / 기타 |  |  |  |
| `law_id` | 근거 법령 ID | 참조 ID |  |  |  | LAW_DB.law_id | LAW_DB.law_id |
| `article` | 조문/별표 | 문자 |  |  |  |  | 예: 제00조 제0항, 별표 0 |
| `decree_ref` | 시행령/시행규칙 | 문자 |  |  |  |  |  |
| `tech_standard` | 적용 기술기준 | 문자 |  |  |  |  |  |
| `authority_code` | 담당/관할기관 | 참조 ID |  |  |  | PERMIT_AUTHORITY.authority_code |  |
| `application_unit` | 신청 단위 | 선택값 | Y | ASSET / PROCESS / FACILITY / WORK_PACKAGE / SITE / PROJECT |  |  | 동일 신청 단위의 설비는 하나의 인허가 건으로 통합 |
| `applicant` | 신청 주체 | 문자 |  |  |  |  |  |
| `application_method` | 신청방법 | 문자 |  |  |  |  |  |
| `description` | 설명 | 긴 문자 |  |  |  |  |  |
| `data_class` | 데이터 구분 | 선택값 | Y | REAL / TEST |  |  | [공통] REAL=실제 법령 데이터, TEST=테스트 데이터 (판정 결과에 TEST 표시) |
| `verification_status` | 검증 상태 | 선택값 | Y | 미검증 / 검증 중 / 검증 완료 / 폐기 |  |  | [공통]  |
| `source_ref` | 출처 | 문자 |  |  |  |  | [공통] 공식 출처(법제처 조문, 고시 번호, KGS Code 등) |
| `effective_date` | 시행일 | 날짜(YYYY-MM-DD) |  |  |  |  | [공통] 이 데이터가 유효한 시행일. 프로젝트 기준일 이후 시행 데이터는 판정에서 제외 |
| `expiry_date` | 폐지일 | 날짜(YYYY-MM-DD) |  |  |  |  | [공통] 폐지/개정으로 효력이 없어진 날 |
| `remarks` | 비고 | 긴 문자 |  |  |  |  | [공통]  |

### PERMIT_APPLICABILITY — Applicability Rule

인허가 적용조건. 하나의 인허가에 여러 규칙, 하나의 설비에 여러 인허가 가능. · PK: `rule_id`

| 필드명 | 항목명 | 형식 | 필수 | 허용값 | 단위 | 참조 | 설명 |
|---|---|---|---|---|---|---|---|
| `rule_id` (PK) | 규칙 ID | 문자 | Y |  |  |  |  |
| `permit_code` | 인허가 코드 | 참조 ID | Y |  |  | PERMIT_MASTER.permit_code |  |
| `target_kind` | 대상 구분 | 선택값 | Y | ANY / EQUIPMENT / LINE |  |  |  |
| `eval_scope` | 판정 단위 | 선택값 | Y | ASSET / PROCESS / FACILITY / WORK_PACKAGE / SITE / PROJECT |  |  |  |
| `aggregate_basis` | 합산 방식 | 선택값 | Y | NONE / SUM_BY_FLUID / SUM_ALL |  |  | SUM_BY_FLUID=판정 단위 내 동일 유체 합산, SUM_ALL=전체 합산 |
| `condition` | 적용 조건식 | 조건식 | Y |  |  |  |  |
| `result` | 충족 시 판정 | 선택값 | Y | 적용 대상 / 전문 검토 필요 / 관할기관 협의 필요 |  |  |  |
| `reason_text` | 적용 사유 | 긴 문자 | Y |  |  |  |  |
| `law_id` | 근거 법령 ID | 참조 ID |  |  |  | LAW_DB.law_id | LAW_DB.law_id |
| `article` | 조문/별표 | 문자 |  |  |  |  | 예: 제00조 제0항, 별표 0 |
| `data_class` | 데이터 구분 | 선택값 | Y | REAL / TEST |  |  | [공통] REAL=실제 법령 데이터, TEST=테스트 데이터 (판정 결과에 TEST 표시) |
| `verification_status` | 검증 상태 | 선택값 | Y | 미검증 / 검증 중 / 검증 완료 / 폐기 |  |  | [공통]  |
| `source_ref` | 출처 | 문자 |  |  |  |  | [공통] 공식 출처(법제처 조문, 고시 번호, KGS Code 등) |
| `effective_date` | 시행일 | 날짜(YYYY-MM-DD) |  |  |  |  | [공통] 이 데이터가 유효한 시행일. 프로젝트 기준일 이후 시행 데이터는 판정에서 제외 |
| `expiry_date` | 폐지일 | 날짜(YYYY-MM-DD) |  |  |  |  | [공통] 폐지/개정으로 효력이 없어진 날 |
| `remarks` | 비고 | 긴 문자 |  |  |  |  | [공통]  |

### PERMIT_EXEMPTION — Exemption Rule

적용 제외 및 면제조건. · PK: `exemption_id`

| 필드명 | 항목명 | 형식 | 필수 | 허용값 | 단위 | 참조 | 설명 |
|---|---|---|---|---|---|---|---|
| `exemption_id` (PK) | 제외/면제 ID | 문자 | Y |  |  |  |  |
| `permit_code` | 인허가 코드 | 참조 ID | Y |  |  | PERMIT_MASTER.permit_code |  |
| `condition` | 조건식 | 조건식 | Y |  |  |  |  |
| `result` | 판정 | 선택값 | Y | 적용 제외 / 면제 |  |  |  |
| `reason_text` | 사유 | 긴 문자 | Y |  |  |  |  |
| `law_id` | 근거 법령 ID | 참조 ID |  |  |  | LAW_DB.law_id | LAW_DB.law_id |
| `article` | 조문/별표 | 문자 |  |  |  |  | 예: 제00조 제0항, 별표 0 |
| `data_class` | 데이터 구분 | 선택값 | Y | REAL / TEST |  |  | [공통] REAL=실제 법령 데이터, TEST=테스트 데이터 (판정 결과에 TEST 표시) |
| `verification_status` | 검증 상태 | 선택값 | Y | 미검증 / 검증 중 / 검증 완료 / 폐기 |  |  | [공통]  |
| `source_ref` | 출처 | 문자 |  |  |  |  | [공통] 공식 출처(법제처 조문, 고시 번호, KGS Code 등) |
| `effective_date` | 시행일 | 날짜(YYYY-MM-DD) |  |  |  |  | [공통] 이 데이터가 유효한 시행일. 프로젝트 기준일 이후 시행 데이터는 판정에서 제외 |
| `expiry_date` | 폐지일 | 날짜(YYYY-MM-DD) |  |  |  |  | [공통] 폐지/개정으로 효력이 없어진 날 |
| `remarks` | 비고 | 긴 문자 |  |  |  |  | [공통]  |

### PERMIT_CHANGE_RULE — Change Rule

변경허가 및 변경신고 조건. 조건 충족 시 변경 인허가 후보 도출. · PK: `change_rule_id`

| 필드명 | 항목명 | 형식 | 필수 | 허용값 | 단위 | 참조 | 설명 |
|---|---|---|---|---|---|---|---|
| `change_rule_id` (PK) | 변경규칙 ID | 문자 | Y |  |  |  |  |
| `base_permit_code` | 기존 인허가 코드 | 참조 ID | Y |  |  | PERMIT_MASTER.permit_code |  |
| `change_permit_code` | 변경 인허가 코드 | 참조 ID | Y |  |  | PERMIT_MASTER.permit_code |  |
| `condition` | 조건식 | 조건식 | Y |  |  |  | 예: asset.change_type in ["증설","변경"] and asset.existing_permit_codes contains "XXX" |
| `description` | 설명 | 긴 문자 | Y |  |  |  |  |
| `law_id` | 근거 법령 ID | 참조 ID |  |  |  | LAW_DB.law_id | LAW_DB.law_id |
| `article` | 조문/별표 | 문자 |  |  |  |  | 예: 제00조 제0항, 별표 0 |
| `data_class` | 데이터 구분 | 선택값 | Y | REAL / TEST |  |  | [공통] REAL=실제 법령 데이터, TEST=테스트 데이터 (판정 결과에 TEST 표시) |
| `verification_status` | 검증 상태 | 선택값 | Y | 미검증 / 검증 중 / 검증 완료 / 폐기 |  |  | [공통]  |
| `source_ref` | 출처 | 문자 |  |  |  |  | [공통] 공식 출처(법제처 조문, 고시 번호, KGS Code 등) |
| `effective_date` | 시행일 | 날짜(YYYY-MM-DD) |  |  |  |  | [공통] 이 데이터가 유효한 시행일. 프로젝트 기준일 이후 시행 데이터는 판정에서 제외 |
| `expiry_date` | 폐지일 | 날짜(YYYY-MM-DD) |  |  |  |  | [공통] 폐지/개정으로 효력이 없어진 날 |
| `remarks` | 비고 | 긴 문자 |  |  |  |  | [공통]  |

### PERMIT_DEEMED_APPROVAL — Deemed Approval

인허가 의제처리 조건. · PK: `deemed_id`

| 필드명 | 항목명 | 형식 | 필수 | 허용값 | 단위 | 참조 | 설명 |
|---|---|---|---|---|---|---|---|
| `deemed_id` (PK) | 의제 ID | 문자 | Y |  |  |  |  |
| `host_permit_code` | 의제처리하는 상위 인허가 | 참조 ID | Y |  |  | PERMIT_MASTER.permit_code |  |
| `deemed_permit_code` | 의제 대상 인허가 | 참조 ID | Y |  |  | PERMIT_MASTER.permit_code |  |
| `condition` | 적용조건식 | 조건식 |  |  |  |  | 비우면 항상 |
| `needs_consultation` | 관계기관 협의 필요 | 예/아니오(Y/N) |  | Y / N |  |  |  |
| `description` | 설명 | 긴 문자 | Y |  |  |  |  |
| `law_id` | 근거 법령 ID | 참조 ID |  |  |  | LAW_DB.law_id | LAW_DB.law_id |
| `article` | 조문/별표 | 문자 |  |  |  |  | 예: 제00조 제0항, 별표 0 |
| `data_class` | 데이터 구분 | 선택값 | Y | REAL / TEST |  |  | [공통] REAL=실제 법령 데이터, TEST=테스트 데이터 (판정 결과에 TEST 표시) |
| `verification_status` | 검증 상태 | 선택값 | Y | 미검증 / 검증 중 / 검증 완료 / 폐기 |  |  | [공통]  |
| `source_ref` | 출처 | 문자 |  |  |  |  | [공통] 공식 출처(법제처 조문, 고시 번호, KGS Code 등) |
| `effective_date` | 시행일 | 날짜(YYYY-MM-DD) |  |  |  |  | [공통] 이 데이터가 유효한 시행일. 프로젝트 기준일 이후 시행 데이터는 판정에서 제외 |
| `expiry_date` | 폐지일 | 날짜(YYYY-MM-DD) |  |  |  |  | [공통] 폐지/개정으로 효력이 없어진 날 |
| `remarks` | 비고 | 긴 문자 |  |  |  |  | [공통]  |

### PERMIT_DEADLINE — Deadline DB

법정 제출기한 및 기준일. 법정 기한 = 기준일 ∓ 일수. · PK: `deadline_id`

| 필드명 | 항목명 | 형식 | 필수 | 허용값 | 단위 | 참조 | 설명 |
|---|---|---|---|---|---|---|---|
| `deadline_id` (PK) | 기한 ID | 문자 | Y |  |  |  |  |
| `permit_code` | 인허가 코드 | 참조 ID | Y |  |  | PERMIT_MASTER.permit_code |  |
| `milestone` | 기준일 | 선택값 | Y | START / MATERIAL_ORDER / FABRICATION / DELIVERY / FOUNDATION / INSTALLATION / WELDING / BURIAL / CONCEAL / INSULATION / PRESSURE_TEST / LEAK_TEST / COMPLETION / TEST / COMMISSIONING / USE_START / OPERATION_START / CHANGE_EVENT / PRIOR_APPROVAL / CERT_EXPIRY |  |  | START=착공일, MATERIAL_ORDER=자재 발주일, FABRICATION=설비 제작일, DELIVERY=설비 반입일, FOUNDATION=기초 시공일, INSTALLATION=설비 설치일, WELDING=배관 용접일, BURIAL=배관 매설일, CONCEAL=은폐 공정일, INSULATION=보온 시공일, PRESSURE_TEST=내압시험일, LEAK_TEST=기밀시험일, COMPLETION=공사 완료일, TEST=시험일, COMMISSIONING=시운전일, USE_START=사용개시일, OPERATION_START=가동개시일, CHANGE_EVENT=변경사항 발생일, PRIOR_APPROVAL=선행 인허가 승인일, CERT_EXPIRY=검사 유효기간 만료일 |
| `prior_permit_code` | 선행 인허가 코드 | 참조 ID |  |  |  | PERMIT_MASTER.permit_code | milestone=PRIOR_APPROVAL일 때 |
| `offset_days` | 기간 (수) | 정수 | Y |  |  |  | 기간 단위(offset_unit)의 수. 컬럼명은 호환을 위해 offset_days 유지 |
| `offset_unit` | 기간 단위 | 선택값 | Y | DAY / MONTH / YEAR |  |  | DAY=일, MONTH=개월(말일 보정), YEAR=년 |
| `direction` | 방향 | 선택값 | Y | BEFORE / AFTER |  |  |  |
| `day_type` | 일수 계산 | 선택값 | Y | CALENDAR / BUSINESS |  |  | CALENDAR=달력일, BUSINESS=영업일(주말·HOLIDAY 제외, DAY 단위만) |
| `requirement_kind` | 기한 성격 | 선택값 | Y | SUBMIT / APPROVE |  |  | SUBMIT=기준일 전 제출만, APPROVE=기준일 전 승인 완료 |
| `boundary` | 완료 경계 | 선택값 | Y | BY_DATE / BEFORE_EVENT |  |  | BY_DATE=산정일 당일까지, BEFORE_EVENT="착공 전"처럼 기준 행위 개시 전(산정일 전일)까지 |
| `end_on_holiday` | 기한일이 휴일일 때 | 선택값 | Y | NONE / NEXT_BUSINESS / PREV_BUSINESS |  |  | NONE=그대로, NEXT_BUSINESS=다음 영업일로, PREV_BUSINESS=직전 영업일로 (법적 근거에 따라 선택) |
| `condition` | 적용 조건식 | 조건식 |  |  |  |  | 조건에 따라 기한이 다른 경우. 비우면 항상. 연결 설비 중 하나라도 참이면 적용 |
| `law_id` | 근거 법령 ID | 참조 ID |  |  |  | LAW_DB.law_id | LAW_DB.law_id |
| `article` | 조문/별표 | 문자 |  |  |  |  | 예: 제00조 제0항, 별표 0 |
| `data_class` | 데이터 구분 | 선택값 | Y | REAL / TEST |  |  | [공통] REAL=실제 법령 데이터, TEST=테스트 데이터 (판정 결과에 TEST 표시) |
| `verification_status` | 검증 상태 | 선택값 | Y | 미검증 / 검증 중 / 검증 완료 / 폐기 |  |  | [공통]  |
| `source_ref` | 출처 | 문자 |  |  |  |  | [공통] 공식 출처(법제처 조문, 고시 번호, KGS Code 등) |
| `effective_date` | 시행일 | 날짜(YYYY-MM-DD) |  |  |  |  | [공통] 이 데이터가 유효한 시행일. 프로젝트 기준일 이후 시행 데이터는 판정에서 제외 |
| `expiry_date` | 폐지일 | 날짜(YYYY-MM-DD) |  |  |  |  | [공통] 폐지/개정으로 효력이 없어진 날 |
| `remarks` | 비고 | 긴 문자 |  |  |  |  | [공통]  |

### PERMIT_PROCESSING_TIME — Processing Time DB

법정 처리기간. 제출기한과 구분하여 관리. · PK: `proc_id`

| 필드명 | 항목명 | 형식 | 필수 | 허용값 | 단위 | 참조 | 설명 |
|---|---|---|---|---|---|---|---|
| `proc_id` (PK) | 처리기간 ID | 문자 | Y |  |  |  |  |
| `permit_code` | 인허가 코드 | 참조 ID | Y |  |  | PERMIT_MASTER.permit_code |  |
| `processing_days` | 법정 처리기간 (수) | 정수 | Y |  |  |  | 처리기간 단위(processing_unit)의 수 |
| `processing_unit` | 기간 단위 | 선택값 | Y | DAY / MONTH / YEAR |  |  |  |
| `day_type` | 일수 계산 | 선택값 | Y | CALENDAR / BUSINESS |  |  |  |
| `condition` | 적용 조건식 | 조건식 |  |  |  |  | 조건에 따라 처리기간이 다른 경우. 비우면 항상 |
| `law_id` | 근거 법령 ID | 참조 ID |  |  |  | LAW_DB.law_id | LAW_DB.law_id |
| `article` | 조문/별표 | 문자 |  |  |  |  | 예: 제00조 제0항, 별표 0 |
| `data_class` | 데이터 구분 | 선택값 | Y | REAL / TEST |  |  | [공통] REAL=실제 법령 데이터, TEST=테스트 데이터 (판정 결과에 TEST 표시) |
| `verification_status` | 검증 상태 | 선택값 | Y | 미검증 / 검증 중 / 검증 완료 / 폐기 |  |  | [공통]  |
| `source_ref` | 출처 | 문자 |  |  |  |  | [공통] 공식 출처(법제처 조문, 고시 번호, KGS Code 등) |
| `effective_date` | 시행일 | 날짜(YYYY-MM-DD) |  |  |  |  | [공통] 이 데이터가 유효한 시행일. 프로젝트 기준일 이후 시행 데이터는 판정에서 제외 |
| `expiry_date` | 폐지일 | 날짜(YYYY-MM-DD) |  |  |  |  | [공통] 폐지/개정으로 효력이 없어진 날 |
| `remarks` | 비고 | 긴 문자 |  |  |  |  | [공통]  |

### PERMIT_DOCUMENT — Document DB

인허가별 필요 제출서류. · PK: `doc_code`

| 필드명 | 항목명 | 형식 | 필수 | 허용값 | 단위 | 참조 | 설명 |
|---|---|---|---|---|---|---|---|
| `doc_code` (PK) | 서류 코드 | 문자 | Y |  |  |  |  |
| `permit_code` | 인허가 코드 | 참조 ID | Y |  |  | PERMIT_MASTER.permit_code |  |
| `doc_name` | 제출서류명 | 문자 | Y |  |  |  |  |
| `requirement` | 필수/조건부/선택 | 선택값 | Y | 필수 / 조건부 / 선택 |  |  |  |
| `condition` | 조건식(조건부) | 조건식 |  |  |  |  |  |
| `requirement_desc` | 서류 요구조건 | 긴 문자 |  |  |  |  |  |
| `default_dept` | 작성 담당부서 | 문자 |  |  |  |  |  |
| `common_doc_type` | 공통 문서 유형 | 선택값 |  | P&ID / PFD / Plot Plan / Equipment List / Line List / Layout / Data Sheet / 배관도 / 구조계산서 / 위치도 / 안전성 평가 / 기타 |  |  | 공통 문서함 자동 연결 후보 |
| `sort_order` | 정렬순서 | 정수 |  |  |  |  |  |
| `law_id` | 근거 법령 ID | 참조 ID |  |  |  | LAW_DB.law_id | LAW_DB.law_id |
| `article` | 조문/별표 | 문자 |  |  |  |  | 예: 제00조 제0항, 별표 0 |
| `data_class` | 데이터 구분 | 선택값 | Y | REAL / TEST |  |  | [공통] REAL=실제 법령 데이터, TEST=테스트 데이터 (판정 결과에 TEST 표시) |
| `verification_status` | 검증 상태 | 선택값 | Y | 미검증 / 검증 중 / 검증 완료 / 폐기 |  |  | [공통]  |
| `source_ref` | 출처 | 문자 |  |  |  |  | [공통] 공식 출처(법제처 조문, 고시 번호, KGS Code 등) |
| `effective_date` | 시행일 | 날짜(YYYY-MM-DD) |  |  |  |  | [공통] 이 데이터가 유효한 시행일. 프로젝트 기준일 이후 시행 데이터는 판정에서 제외 |
| `expiry_date` | 폐지일 | 날짜(YYYY-MM-DD) |  |  |  |  | [공통] 폐지/개정으로 효력이 없어진 날 |
| `remarks` | 비고 | 긴 문자 |  |  |  |  | [공통]  |

### PERMIT_INSPECTION — Inspection DB

인허가별 검사·감리 종류 및 검사 시점. · PK: `insp_code`

| 필드명 | 항목명 | 형식 | 필수 | 허용값 | 단위 | 참조 | 설명 |
|---|---|---|---|---|---|---|---|
| `insp_code` (PK) | 검사 코드 | 문자 | Y |  |  |  |  |
| `permit_code` | 인허가 코드 | 참조 ID | Y |  |  | PERMIT_MASTER.permit_code |  |
| `insp_name` | 검사명 | 문자 | Y |  |  |  |  |
| `insp_kind` | 검사 종류 | 선택값 | Y | 제작검사 / 제품검사 / 설치검사 / 중간검사 / 시공감리 / 내압시험 / 기밀시험 / 비파괴검사 / 완성검사 / 사용전검사 / 가동 전 확인 / 정기검사 / 수시검사 / 기타 법정 검사 |  |  |  |
| `insp_class` | 검사 구분 | 선택값 | Y | 법정 검사 / 법정 시험 / 발주처 검사 / 자체 품질검사 |  |  |  |
| `condition` | 적용 조건식 | 조건식 |  |  |  |  |  |
| `milestone` | 검사 시점 기준 공정 | 선택값 |  | START / MATERIAL_ORDER / FABRICATION / DELIVERY / FOUNDATION / INSTALLATION / WELDING / BURIAL / CONCEAL / INSULATION / PRESSURE_TEST / LEAK_TEST / COMPLETION / TEST / COMMISSIONING / USE_START / OPERATION_START / CHANGE_EVENT / PRIOR_APPROVAL / CERT_EXPIRY |  |  | 비우면 일정 산정 불가 (수동 입력) |
| `timing_offset_days` | 기준 공정 대비 일수 | 정수 |  |  | 일 |  |  |
| `timing_direction` | 방향 | 선택값 |  | BEFORE / AFTER |  |  |  |
| `apply_lead_days` | 검사 신청기한(검사일 전) | 정수 |  |  | 일 |  |  |
| `lead_day_type` | 신청기한 일수 계산 | 선택값 |  | CALENDAR / BUSINESS |  |  |  |
| `hold_point` | Hold Point | 예/아니오(Y/N) |  | Y / N |  |  | 검사 완료 전 기준 공정 진행 불가 (법적 제한 있을 때만) |
| `hold_restriction` | 공사 제한 근거 | 긴 문자 |  |  |  |  |  |
| `inspection_body` | 검사기관 | 참조 ID |  |  |  | PERMIT_AUTHORITY.authority_code |  |
| `prep_items` | 검사 전 준비사항 | 긴 문자 |  |  |  |  |  |
| `required_docs` | 필요 제출서류 | 긴 문자 |  |  |  |  |  |
| `next_condition` | 후속공정 진행조건 | 긴 문자 |  |  |  |  |  |
| `law_id` | 근거 법령 ID | 참조 ID |  |  |  | LAW_DB.law_id | LAW_DB.law_id |
| `article` | 조문/별표 | 문자 |  |  |  |  | 예: 제00조 제0항, 별표 0 |
| `data_class` | 데이터 구분 | 선택값 | Y | REAL / TEST |  |  | [공통] REAL=실제 법령 데이터, TEST=테스트 데이터 (판정 결과에 TEST 표시) |
| `verification_status` | 검증 상태 | 선택값 | Y | 미검증 / 검증 중 / 검증 완료 / 폐기 |  |  | [공통]  |
| `source_ref` | 출처 | 문자 |  |  |  |  | [공통] 공식 출처(법제처 조문, 고시 번호, KGS Code 등) |
| `effective_date` | 시행일 | 날짜(YYYY-MM-DD) |  |  |  |  | [공통] 이 데이터가 유효한 시행일. 프로젝트 기준일 이후 시행 데이터는 판정에서 제외 |
| `expiry_date` | 폐지일 | 날짜(YYYY-MM-DD) |  |  |  |  | [공통] 폐지/개정으로 효력이 없어진 날 |
| `remarks` | 비고 | 긴 문자 |  |  |  |  | [공통]  |

### PERMIT_SEQUENCE — Sequence DB

인허가/검사/공정 선후행 관계. · PK: `seq_id`

| 필드명 | 항목명 | 형식 | 필수 | 허용값 | 단위 | 참조 | 설명 |
|---|---|---|---|---|---|---|---|
| `seq_id` (PK) | 선후행 ID | 문자 | Y |  |  |  |  |
| `pred_type` | 선행 구분 | 선택값 | Y | PERMIT / INSPECTION / MILESTONE |  |  |  |
| `pred_code` | 선행 코드 | 문자 | Y |  |  |  | PERMIT=permit_code, INSPECTION=insp_code, MILESTONE=기준일 key |
| `succ_type` | 후행 구분 | 선택값 | Y | PERMIT / INSPECTION / MILESTONE |  |  |  |
| `succ_code` | 후행 코드 | 문자 | Y |  |  |  |  |
| `relation` | 관계 성격 | 선택값 | Y | LEGAL / INTERNAL |  |  |  |
| `lag_days` | 최소 간격 | 정수 |  |  | 일 |  |  |
| `boundary` | 완료 경계 | 선택값 | Y | BY_DATE / BEFORE_EVENT |  |  | BEFORE_EVENT=선행 완료일이 후행일보다 앞서야 함, BY_DATE=같은 날 허용 |
| `relation_desc` | 관계 설명 | 긴 문자 | Y |  |  |  |  |
| `law_id` | 근거 법령 ID | 참조 ID |  |  |  | LAW_DB.law_id | LAW_DB.law_id |
| `article` | 조문/별표 | 문자 |  |  |  |  | 예: 제00조 제0항, 별표 0 |
| `data_class` | 데이터 구분 | 선택값 | Y | REAL / TEST |  |  | [공통] REAL=실제 법령 데이터, TEST=테스트 데이터 (판정 결과에 TEST 표시) |
| `verification_status` | 검증 상태 | 선택값 | Y | 미검증 / 검증 중 / 검증 완료 / 폐기 |  |  | [공통]  |
| `source_ref` | 출처 | 문자 |  |  |  |  | [공통] 공식 출처(법제처 조문, 고시 번호, KGS Code 등) |
| `effective_date` | 시행일 | 날짜(YYYY-MM-DD) |  |  |  |  | [공통] 이 데이터가 유효한 시행일. 프로젝트 기준일 이후 시행 데이터는 판정에서 제외 |
| `expiry_date` | 폐지일 | 날짜(YYYY-MM-DD) |  |  |  |  | [공통] 폐지/개정으로 효력이 없어진 날 |
| `remarks` | 비고 | 긴 문자 |  |  |  |  | [공통]  |

### VARIABLE_DEF — Variable DB (판정 변수)

프로젝트 입력 화면에 추가할 판정 변수. 법령 조사 중 새 입력값이 필요하면 여기에 등록 → 설비/배관/유체/프로젝트 입력 화면과 조건식에서 바로 사용. · PK: `var_name`

| 필드명 | 항목명 | 형식 | 필수 | 허용값 | 단위 | 참조 | 설명 |
|---|---|---|---|---|---|---|---|
| `var_name` (PK) | 판정 변수명 | 문자 | Y |  |  |  | 영문 소문자·숫자·_ (예: road_type). 조건식에서 asset.road_type / pf.<이름> / project.<이름> 으로 사용 |
| `target` | 입력 대상 | 선택값 | Y | EQUIPMENT / LINE / ASSET / FLUID / PROJECT |  |  | EQUIPMENT=설비, LINE=배관, ASSET=설비+배관, FLUID=프로젝트 유체, PROJECT=프로젝트(사업장) |
| `label` | 입력 항목명 | 문자 | Y |  |  |  |  |
| `data_type` | 데이터 형식 | 선택값 | Y | num / int / text / bool / enum / multi / date |  |  | num=숫자, int=정수, text=문자, bool=예/아니오, enum=선택(1개), multi=선택(여러 개), date=날짜 |
| `unit` | 기준 단위 | 문자 |  |  |  |  | 입력 화면에 표시. 숫자는 이 단위로 입력 (자동 환산 없음) |
| `allowed_values` | 허용값 | 긴 문자 |  |  |  |  | enum/multi 일 때 쉼표로 구분 (예: 평행,교차) |
| `ui_group` | 화면 그룹 | 문자 |  |  |  |  | 입력 화면에서 묶어 보여줄 제목 (예: 매설배관 조건) |
| `description` | 설명 | 긴 문자 |  |  |  |  |  |
| `sort_order` | 표시 순서 | 정수 |  |  |  |  |  |
| `data_class` | 데이터 구분 | 선택값 | Y | REAL / TEST |  |  | [공통] REAL=실제 법령 데이터, TEST=테스트 데이터 (판정 결과에 TEST 표시) |
| `verification_status` | 검증 상태 | 선택값 | Y | 미검증 / 검증 중 / 검증 완료 / 폐기 |  |  | [공통]  |
| `source_ref` | 출처 | 문자 |  |  |  |  | [공통] 공식 출처(법제처 조문, 고시 번호, KGS Code 등) |
| `effective_date` | 시행일 | 날짜(YYYY-MM-DD) |  |  |  |  | [공통] 이 데이터가 유효한 시행일. 프로젝트 기준일 이후 시행 데이터는 판정에서 제외 |
| `expiry_date` | 폐지일 | 날짜(YYYY-MM-DD) |  |  |  |  | [공통] 폐지/개정으로 효력이 없어진 날 |
| `remarks` | 비고 | 긴 문자 |  |  |  |  | [공통]  |

### HOLIDAY — Holiday DB

영업일 계산용 공휴일. 연도별로 관리자가 등록. · PK: `holiday_date`

| 필드명 | 항목명 | 형식 | 필수 | 허용값 | 단위 | 참조 | 설명 |
|---|---|---|---|---|---|---|---|
| `holiday_date` (PK) | 날짜 | 날짜(YYYY-MM-DD) | Y |  |  |  |  |
| `name` | 명칭 | 문자 | Y |  |  |  |  |
| `data_class` | 데이터 구분 | 선택값 | Y | REAL / TEST |  |  | [공통] REAL=실제 법령 데이터, TEST=테스트 데이터 (판정 결과에 TEST 표시) |
| `verification_status` | 검증 상태 | 선택값 | Y | 미검증 / 검증 중 / 검증 완료 / 폐기 |  |  | [공통]  |
| `source_ref` | 출처 | 문자 |  |  |  |  | [공통] 공식 출처(법제처 조문, 고시 번호, KGS Code 등) |
| `effective_date` | 시행일 | 날짜(YYYY-MM-DD) |  |  |  |  | [공통] 이 데이터가 유효한 시행일. 프로젝트 기준일 이후 시행 데이터는 판정에서 제외 |
| `expiry_date` | 폐지일 | 날짜(YYYY-MM-DD) |  |  |  |  | [공통] 폐지/개정으로 효력이 없어진 날 |
| `remarks` | 비고 | 긴 문자 |  |  |  |  | [공통]  |

### LAW_COVERAGE — Law Coverage

법령 조사 범위 및 누락 관리. 구축 완료 전 분야는 판정 시 "법령 DB 미구축"으로 표시. · PK: `coverage_id`

| 필드명 | 항목명 | 형식 | 필수 | 허용값 | 단위 | 참조 | 설명 |
|---|---|---|---|---|---|---|---|
| `coverage_id` (PK) | 조사 ID | 문자 | Y |  |  |  |  |
| `category` | 분야 | 선택값 | Y | 고압가스 / 도시가스 / LPG / 수소 / 화학물질 / 위험물 / 산업안전 / 환경 / 건축 / 토목 / 소방 / 전기 / 도로 / 산업단지 / 에너지 / 기타 |  |  |  |
| `law_id` | 법령 ID | 참조 ID |  |  |  | LAW_DB.law_id |  |
| `topic` | 조사 항목 | 문자 | Y |  |  |  |  |
| `trigger_condition` | 검토 필요 조건식 | 조건식 |  |  |  |  | 조건이 참/불명인 설비가 있으면 미구축 경고 표시. 비우면 항상 |
| `coverage_status` | 구축 상태 | 선택값 | Y | 미조사 / 조사 중 / 구축 중 / 구축 완료 / 검증 완료 / 해당 없음 |  |  |  |
| `db_tables` | 관련 DB | 문자 |  |  |  |  |  |
| `reviewer` | 검토자 | 문자 |  |  |  |  |  |
| `last_reviewed` | 최종 검토일 | 날짜(YYYY-MM-DD) |  |  |  |  |  |
| `gaps` | 누락/미비 사항 | 긴 문자 |  |  |  |  |  |
| `data_class` | 데이터 구분 | 선택값 | Y | REAL / TEST |  |  | [공통] REAL=실제 법령 데이터, TEST=테스트 데이터 (판정 결과에 TEST 표시) |
| `verification_status` | 검증 상태 | 선택값 | Y | 미검증 / 검증 중 / 검증 완료 / 폐기 |  |  | [공통]  |
| `source_ref` | 출처 | 문자 |  |  |  |  | [공통] 공식 출처(법제처 조문, 고시 번호, KGS Code 등) |
| `effective_date` | 시행일 | 날짜(YYYY-MM-DD) |  |  |  |  | [공통] 이 데이터가 유효한 시행일. 프로젝트 기준일 이후 시행 데이터는 판정에서 제외 |
| `expiry_date` | 폐지일 | 날짜(YYYY-MM-DD) |  |  |  |  | [공통] 폐지/개정으로 효력이 없어진 날 |
| `remarks` | 비고 | 긴 문자 |  |  |  |  | [공통]  |

### SOURCE_HISTORY — Source History

법적 근거 및 검증 이력. · PK: `history_id`

| 필드명 | 항목명 | 형식 | 필수 | 허용값 | 단위 | 참조 | 설명 |
|---|---|---|---|---|---|---|---|
| `history_id` (PK) | 이력 ID | 문자 | Y |  |  |  |  |
| `table_name` | 대상 DB | 선택값 | Y | FLUID_DB / EQUIPMENT_DB / PIPING_DB / FACILITY_MASTER / LAW_DB / DESIGN_REQ_DB / PERMIT_AUTHORITY / PERMIT_MASTER / PERMIT_APPLICABILITY / PERMIT_EXEMPTION / PERMIT_CHANGE_RULE / PERMIT_DEEMED_APPROVAL / PERMIT_DEADLINE / PERMIT_PROCESSING_TIME / PERMIT_DOCUMENT / PERMIT_INSPECTION / PERMIT_SEQUENCE / VARIABLE_DEF / HOLIDAY / LAW_COVERAGE |  |  |  |
| `record_key` | 대상 레코드 키 | 문자 | Y |  |  |  |  |
| `action` | 구분 | 선택값 | Y | 조사 / 검증 / 수정 / 폐기 / 재검증 |  |  |  |
| `verified_by` | 검증자 | 문자 |  |  |  |  |  |
| `verified_at` | 검증일 | 날짜(YYYY-MM-DD) |  |  |  |  |  |
| `note` | 내용 | 긴 문자 |  |  |  |  |  |
| `data_class` | 데이터 구분 | 선택값 | Y | REAL / TEST |  |  | [공통] REAL=실제 법령 데이터, TEST=테스트 데이터 (판정 결과에 TEST 표시) |
| `verification_status` | 검증 상태 | 선택값 | Y | 미검증 / 검증 중 / 검증 완료 / 폐기 |  |  | [공통]  |
| `source_ref` | 출처 | 문자 |  |  |  |  | [공통] 공식 출처(법제처 조문, 고시 번호, KGS Code 등) |
| `effective_date` | 시행일 | 날짜(YYYY-MM-DD) |  |  |  |  | [공통] 이 데이터가 유효한 시행일. 프로젝트 기준일 이후 시행 데이터는 판정에서 제외 |
| `expiry_date` | 폐지일 | 날짜(YYYY-MM-DD) |  |  |  |  | [공통] 폐지/개정으로 효력이 없어진 날 |
| `remarks` | 비고 | 긴 문자 |  |  |  |  | [공통]  |

## 5. 프로젝트 업무 데이터 (화면 입력 항목)

Master DB와 분리된 프로젝트별 데이터입니다. (SQLite 테이블: projects, p_fluid, p_asset, work_package, project_permit, permit_doc_item, project_inspection, permit_supplement, permit_certificate)

### 프로젝트 (PROJECT_MASTER)

| 필드명 | 항목명 | 형식 | 필수 | 허용값 / 참조 | 단위 | 설명 |
|---|---|---|---|---|---|---|
| `id` | Project ID | text (자동) |  |  |  | 시스템 자동 부여 (변경 불가) |
| `name` | Project Name | text | Y |  |  |  |
| `project_no` | Project No. | text |  |  |  |  |
| `client` | Client (발주처) | text |  |  |  |  |
| `business_type` | 사업 종류 | text |  |  |  |  |
| `site_location` | 사업장 소재지 | text |  |  |  |  |
| `industrial_complex` | 산업단지 여부 | bool |  |  |  |  |
| `project_kind` | 신규/증설/개조/이설/철거 | enum |  | 신규 / 증설 / 개조 / 이설 / 철거 |  |  |
| `site_industry` | 사업장 업종 | text |  |  |  |  |
| `existing_permit_codes` | 사업장 기존 인허가 코드 | text |  |  |  | 쉼표 구분 (Permit DB 코드) |
| `contract_date` | 프로젝트 계약일 | date |  |  |  |  |
| `start_date` | 프로젝트 시작일 | date |  |  |  |  |
| `construction_start_date` | 프로젝트 착공일 | date |  |  |  | 프로젝트 전체 착공일 — 인허가 일정 기준일로 사용하지 않음 |
| `completion_date` | 프로젝트 준공예정일 | date |  |  |  |  |
| `manager` | 프로젝트 담당자 | text |  |  |  |  |
| `remarks` | 비고 | longtext |  |  |  |  |

### 프로젝트 설정

| 필드명 | 항목명 | 형식 | 필수 | 허용값 / 참조 | 단위 | 설명 |
|---|---|---|---|---|---|---|
| `law_basis_date` | 기본 적용 법령 기준일 | date |  |  |  | 이 날짜 기준 시행 중인 Master 데이터만 판정에 사용 (비우면 전체) |
| `use_test_data` | 테스트 법령 데이터 사용 | bool |  |  |  | TEST 데이터 사용 시 모든 판정 결과에 TEST 표시 |
| `allow_unverified` | 검증 전 법령 데이터 포함 (검토용 판정) | bool |  |  |  | 기본: 검증 완료 REAL 데이터만 사용. 켜면 미검증·검증 중 데이터도 사용하며 결과에 "미검증 포함" 표시 |
| `internal_buffer_days` | 내부 목표 여유일 | int |  |  | 일 | 법정 기한 대비 내부 목표일 (회사 기준, 법정값 아님) |
| `doc_prep_days` | 서류 준비기간 | int |  |  | 일 |  |
| `internal_review_days` | 내부 검토기간 | int |  |  | 일 |  |
| `supplement_days` | 예상 보완기간 | int |  |  | 일 |  |
| `imminent_days` | 기한 임박 기준 | int |  |  | 일 |  |

### 프로젝트 유체 (p_fluid)

| 필드명 | 항목명 | 형식 | 필수 | 허용값 / 참조 | 단위 | 설명 |
|---|---|---|---|---|---|---|
| `fluid_uid` | Fluid ID | text | Y |  |  |  |
| `fluid_code` | 유체 종류 (Fluid DB) | ref |  | FLUID_DB |  |  |
| `name` | 유체명/서비스명 | text |  |  |  |  |
| `state` | 유체 상태 | enum |  | 기체 / 액체 / 액화가스 / 압축가스 / 고체 / 2상 / 기타 |  |  |
| `mixture` | 혼합물 | bool |  |  |  |  |
| `composition` | 혼합물 구성 | text |  |  |  | 예: H2 75%, N2 25% |
| `concentration` | 농도 | num |  |  | wt% |  |
| `pressure_unit` | 압력 단위 | enum |  | MPa / kPa / bar / kgf/cm2 |  |  |
| `op_pressure` | 운전압력 | num |  |  | (g) |  |
| `design_pressure` | 설계압력 | num |  |  | (g) |  |
| `op_temp` | 운전온도 | num |  |  | °C |  |
| `design_temp` | 설계온도 | num |  |  | °C |  |
| `remarks` | 비고 | longtext |  |  |  |  |

### 설비·배관 (p_asset)

| 필드명 | 항목명 | 형식 | 필수 | 허용값 / 참조 | 단위 | 설명 |
|---|---|---|---|---|---|---|
| `tag_no` | Tag No. / Line No. | text | Y |  |  |  |
| `name` | 명칭 | text |  |  |  |  |
| `type_code` | 종류 | ref |  | EQUIPMENT_DB |  |  |
| `fluid_id` | 유체 (Fluid ID) | fluid |  |  |  |  |
| `capacity` | 설비 용량 | num |  |  |  |  |
| `capacity_unit` | 용량 단위 | text |  |  |  |  |
| `storage_qty` | 저장량 | num |  |  |  |  |
| `storage_unit` | 저장량 단위 | enum |  | kg / ton / m3 / L / Nm3 |  |  |
| `handling_qty` | 취급량 | num |  |  |  |  |
| `handling_unit` | 취급량 단위 | enum |  | kg / ton / m3 / L / Nm3 |  |  |
| `manufacture_qty` | 제조량 | num |  |  |  |  |
| `manufacture_unit` | 제조량 단위 | enum |  | kg / ton / m3 / L / Nm3 |  |  |
| `use_qty` | 사용량 | num |  |  |  |  |
| `use_unit` | 사용량 단위 | enum |  | kg / ton / m3 / L / Nm3 |  |  |
| `pressure_unit` | 압력 단위 | enum |  | MPa / kPa / bar / kgf/cm2 |  |  |
| `op_pressure` | 운전압력 | num |  |  |  | 비우면 유체 조건 사용 |
| `design_pressure` | 설계압력 | num |  |  |  |  |
| `op_temp` | 운전온도 | num |  |  | °C |  |
| `design_temp` | 설계온도 | num |  |  | °C |  |
| `nominal_size` | 배관 구경 | num |  |  | mm |  |
| `pipe_install` | 배관 설치 형태 | enum |  | 지상 / 지하매설 / 배관랙 / 트렌치 / 슬리브 / 건물 내 / 기타 |  |  |
| `length_m` | 배관 길이 | num |  |  | m |  |
| `material` | 재질 | text |  |  |  |  |
| `roles` | 시설 역할 | multi |  | 제조 / 저장 / 사용 / 공급 / 취급 / 판매 / 운송 |  |  |
| `legal_facility` | 법적 시설 분류 | ref |  | FACILITY_MASTER |  |  |
| `process_unit` | 공정 단위 | text |  |  |  |  |
| `facility_group` | 법적 시설 단위(그룹) | text |  |  |  | 동일 그룹은 시설 단위 인허가로 통합 |
| `inside_site` | 사업소 내 | bool |  |  |  |  |
| `install_env` | 설치환경 | enum |  | 실외 / 실내 / 지하 / 지붕 / 밀폐공간 / 기타 |  |  |
| `install_location` | 설치 위치 | text |  |  |  |  |
| `burial_depth_m` | 계획 매설깊이 | num |  |  | m |  |
| `near_building_m` | 인접 건축물 거리 | num |  |  | m |  |
| `adjacent_utilities` | 인접 지하매설물 | text |  |  |  |  |
| `env_notes` | 설치환경 비고 | longtext |  |  |  |  |
| `change_type` | 공사 범위 | enum |  | 신규 / 증설 / 변경 / 개조 / 이설 / 철거 / 기존 유지 |  |  |
| `existing_permit_codes` | 기존 허가 (Permit 코드) | text |  |  |  | 쉼표 구분 |
| `remarks` | 비고 | longtext |  |  |  |  |

### Work Package (WORK_PACKAGE)

| 필드명 | 항목명 | 형식 | 필수 | 허용값 / 참조 | 단위 | 설명 |
|---|---|---|---|---|---|---|
| `wp_code` | Work Package ID | text (자동) |  |  |  |  |
| `name` | 공사명 | text | Y |  |  |  |
| `scope` | 공사 범위 | longtext |  |  |  |  |
| `start_date` | 인허가 대상 공사 착공일 | date |  |  |  |  |
| `material_order_date` | 자재 발주예정일 | date |  |  |  |  |
| `fabrication_date` | 설비 제작예정일 | date |  |  |  |  |
| `delivery_date` | 설비 반입예정일 | date |  |  |  |  |
| `foundation_date` | 기초 시공예정일 | date |  |  |  |  |
| `installation_date` | 설치예정일 | date |  |  |  |  |
| `welding_date` | 배관 용접예정일 | date |  |  |  |  |
| `burial_date` | 매설예정일 | date |  |  |  |  |
| `conceal_date` | 은폐예정일 | date |  |  |  |  |
| `insulation_date` | 보온 시공예정일 | date |  |  |  |  |
| `pressure_test_date` | 내압시험예정일 | date |  |  |  |  |
| `leak_test_date` | 기밀시험예정일 | date |  |  |  |  |
| `completion_date` | 공사 완료예정일 | date |  |  |  |  |
| `test_date` | 시험예정일 | date |  |  |  |  |
| `commissioning_date` | 시운전예정일 | date |  |  |  |  |
| `use_start_date` | 사용개시예정일 | date |  |  |  |  |
| `operation_start_date` | 가동개시예정일 | date |  |  |  |  |
| `change_event_date` | 변경사항 발생일 | date |  |  |  |  |
| `manager` | 공사 담당자 | text |  |  |  |  |
| `remarks` | 비고 | longtext |  |  |  |  |

### 프로젝트 인허가 (PROJECT_PERMIT)

| 필드명 | 항목명 | 형식 | 필수 | 허용값 / 참조 | 단위 | 설명 |
|---|---|---|---|---|---|---|
| `name` | 인허가 명칭 | text | Y |  |  |  |
| `permit_type` | 인허가 유형 | enum |  | 허가 / 신고 / 승인 / 협의 / 심사 / 검사 / 감리 / 기술검토 / 확인 / 등록 / 기타 |  |  |
| `category` | 분야 | enum |  | 고압가스 / 도시가스 / LPG / 수소 / 화학물질 / 위험물 / 산업안전 / 환경 / 건축 / 토목 / 소방 / 전기 / 도로 / 산업단지 / 에너지 / 기타 |  |  |
| `applicability` | 판정 상태 | enum |  | 적용 대상 / 적용 비대상 / 적용 제외 / 면제 / 추가 정보 필요 / 전문 검토 필요 / 관할기관 협의 필요 / 법령 DB 미구축 / 의제처리 검토 |  |  |
| `status` | 진행상태 | enum |  | 미검토 / 대상 여부 검토 중 / 사전협의 중 / 미착수 / 서류 준비 중 / 내부 검토 중 / 제출 완료 / 기관 심사 중 / 보완 요청 / 보완 중 / 보완서 제출 완료 / 승인 완료 / 불허 / 검사 대기 / 검사 진행 중 / 검사 부적합 / 재검사 / 검사 완료 / 종료 |  |  |
| `owner` | 사내 담당자 | text |  |  |  |  |
| `authority` | 담당/관할기관 | text |  |  |  |  |
| `applicant` | 신청 주체 | text |  |  |  |  |
| `application_method` | 신청방법 | text |  |  |  |  |
| `law_ref` | 적용 법령 | text |  |  |  |  |
| `decree_ref` | 시행령/시행규칙 | text |  |  |  |  |
| `tech_standard` | 적용 기술기준 | text |  |  |  |  |
| `internal_target_submit_override` | 내부 목표 제출일 (직접 지정) | date |  |  |  | 비우면 자동 산정 |
| `supplement_days` | 예상 보완기간 (건별) | int |  |  | 일 | 비우면 프로젝트 설정값 |
| `actual_submit` | 실제 제출일 | date |  |  |  |  |
| `actual_approval` | 실제 승인일 | date |  |  |  |  |
| `unit_scope` | 신청 단위 | enum (자동) |  | ASSET / PROCESS / FACILITY / WORK_PACKAGE / SITE / PROJECT |  |  |
| `remarks` | 비고 | longtext |  |  |  |  |

### 제출서류 항목

| 필드명 | 항목명 | 형식 | 필수 | 허용값 / 참조 | 단위 | 설명 |
|---|---|---|---|---|---|---|
| `name` | 제출서류명 | text | Y |  |  |  |
| `requirement` | 필수/조건부/선택 | enum |  | 필수 / 조건부 / 선택 |  |  |
| `requirement_desc` | 서류 요구조건 | longtext |  |  |  |  |
| `law_ref` | 관련 법령 및 근거 | text |  |  |  |  |
| `dept` | 작성 담당부서 | text |  |  |  |  |
| `owner` | 작성 담당자 | text |  |  |  |  |
| `target_date` | 작성 목표일 | date |  |  |  |  |
| `status` | 서류 준비상태 | enum |  | 미작성 / 작성 중 / 작성 완료 / 내부 검토 중 / 내부 검토 완료 / 제출 완료 / 보완 요청 / 보완 중 / 보완 완료 / 최종 접수 / 해당 없음 |  |  |
| `review_status` | 내부 검토상태 | enum |  | 검토 전 / 검토 중 / 검토 완료 / 반려 |  |  |
| `revision` | Revision | text |  |  |  |  |
| `actual_submit` | 실제 제출일 | date |  |  |  |  |
| `supplement_needed` | 보완 필요 | bool |  |  |  |  |
| `received` | 기관 접수 | bool |  |  |  |  |
| `remarks` | 비고 | longtext |  |  |  |  |

### 검사·감리 (PROJECT_INSPECTION)

| 필드명 | 항목명 | 형식 | 필수 | 허용값 / 참조 | 단위 | 설명 |
|---|---|---|---|---|---|---|
| `name` | 검사명 | text | Y |  |  |  |
| `kind` | 검사 종류 | enum |  | 제작검사 / 제품검사 / 설치검사 / 중간검사 / 시공감리 / 내압시험 / 기밀시험 / 비파괴검사 / 완성검사 / 사용전검사 / 가동 전 확인 / 정기검사 / 수시검사 / 기타 법정 검사 |  |  |
| `insp_class` | 검사 구분 | enum |  | 법정 검사 / 법정 시험 / 발주처 검사 / 자체 품질검사 |  |  |
| `targets` | 검사 대상 설비/배관 | text |  |  |  |  |
| `inspection_body` | 검사기관 | text |  |  |  |  |
| `milestone` | 검사 시점 기준 공정 | enum |  | START / MATERIAL_ORDER / FABRICATION / DELIVERY / FOUNDATION / INSTALLATION / WELDING / BURIAL / CONCEAL / INSULATION / PRESSURE_TEST / LEAK_TEST / COMPLETION / TEST / COMMISSIONING / USE_START / OPERATION_START / CHANGE_EVENT / PRIOR_APPROVAL / CERT_EXPIRY |  |  |
| `planned_override` | 검사 예정일 (직접 지정) | date |  |  |  |  |
| `apply_date` | 검사 신청일 | date |  |  |  |  |
| `actual_date` | 실제 검사일 | date |  |  |  |  |
| `prep_items` | 검사 전 준비사항 | longtext |  |  |  |  |
| `required_docs` | 필요 제출서류 | longtext |  |  |  |  |
| `result` | 검사 결과 | enum |  | 미실시 / 적합 / 조건부 적합 / 부적합 |  |  |
| `findings` | 지적사항 | longtext |  |  |  |  |
| `reinspection` | 재검사 | bool |  |  |  |  |
| `completed_date` | 검사 완료일 | date |  |  |  |  |
| `hold_point` | Hold Point | bool |  |  |  |  |
| `hold_restriction` | 공사 제한 근거 | longtext |  |  |  |  |
| `next_condition` | 후속공정 진행조건 | longtext |  |  |  |  |
| `status` | 상태 | enum |  | 미계획 / 계획 / 신청 완료 / 검사 대기 / 검사 진행 중 / 부적합 / 재검사 / 완료 / 해당 없음 |  |  |
| `owner` | 담당자 | text |  |  |  |  |
| `law_ref` | 근거 | text |  |  |  |  |
| `remarks` | 비고 | longtext |  |  |  |  |

### 보완요청 (PERMIT_SUPPLEMENT)

| 필드명 | 항목명 | 형식 | 필수 | 허용값 / 참조 | 단위 | 설명 |
|---|---|---|---|---|---|---|
| `request_date` | 보완요청일 | date | Y |  |  |  |
| `content` | 보완요청 내용 | longtext | Y |  |  |  |
| `related_docs` | 관련 제출서류 | text |  |  |  |  |
| `dept` | 담당부서 | text |  |  |  |  |
| `owner` | 담당자 | text |  |  |  |  |
| `due_date` | 보완 제출기한 | date |  |  |  |  |
| `actual_submit` | 실제 보완 제출일 | date |  |  |  |  |
| `status` | 보완상태 | enum |  | 접수 / 보완 중 / 보완서 제출 완료 / 추가 보완 요청 / 완료 |  |  |
| `impact_days` | 일정 영향(일) | int |  |  | 일 |  |
| `remarks` | 비고 | longtext |  |  |  |  |

### 허가증·증명서 (PERMIT_CERTIFICATE)

| 필드명 | 항목명 | 형식 | 필수 | 허용값 / 참조 | 단위 | 설명 |
|---|---|---|---|---|---|---|
| `cert_type` | 결과물 종류 | enum | Y | 허가증 / 신고증명서 / 승인서 / 심사 결과서 / 기술검토 결과서 / 검사증명서 / 감리 결과물 / 시험성적서 / 기관 공문 / 승인 조건 및 부대조건 / 기타 |  |  |
| `cert_no` | 발급번호 | text |  |  |  |  |
| `issue_date` | 발급일 | date |  |  |  |  |
| `valid_until` | 유효기간 | date |  |  |  |  |
| `issuer` | 발급기관 | text |  |  |  |  |
| `conditions` | 승인 조건 및 부대조건 | longtext |  |  |  |  |
| `next_action` | 후속 관리 (정기검사/갱신) | text |  |  |  |  |
| `next_action_date` | 후속 관리일 | date |  |  |  |  |
| `remarks` | 비고 | longtext |  |  |  |  |
