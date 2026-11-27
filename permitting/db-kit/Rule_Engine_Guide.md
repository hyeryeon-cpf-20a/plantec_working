# PLANTEC Rule Engine 작성 가이드

판정조건 작성 및 일정 계산 규칙 설명서 · v0.2 · 프로그램 판정 엔진(`server/engine.js`, `shared/expr.js`) 기준

> **이 문서의 모든 숫자·코드·조문은 문법 설명용 가상 값입니다.** 실제 기준값·조문·기한은 법령 조사 결과로 입력하십시오.
> 조건식에는 반드시 **숫자**를 넣습니다 (`A`, `N` 같은 글자를 넣으면 "없는 변수"가 되어 "추가 정보 필요"가 됩니다).

---

## 0. 기본 원칙

| 상황 | 엔진 결과 |
|---|---|
| 조건식 참 | 적용 대상 / 적용 (또는 규칙의 `result` 값) |
| 조건식 거짓 | 적용 비대상 (판단 근거는 "근거" 버튼에 기록) |
| 조건식에 쓴 값이 입력되지 않음 | **추가 정보 필요** — 비대상으로 처리하지 않음 |
| 합산값이 불완전(부피 단위 혼용, 일부 설비 미입력) | 결과가 그 값에 좌우되면 **추가 정보 필요** |
| 해당 분야 법령 DB 미완료 (LAW_COVERAGE) | **법령 DB 미구축** |
| 기한 DB · 기준 공정일 없음 | **일정 산정 불가** — 임의 날짜 생성 안 함 |
| 전문 계산이 필요한 기준 (방폭 범위 등) | **전문 검토 필요** — 임의 기준값 출력 안 함 |
| 법정기한을 지킬 수 없음 | **착공일 조정 필요** 등 + 일정 재조정안 |

### 0.1 판정에 사용되는 Master 데이터 (검증 상태)

| 데이터 | 기본 운영 판정 | 프로젝트 설정 "검증 전 법령 데이터 포함 (검토용 판정)" ON |
|---|---|---|
| REAL · **검증 완료** | 사용 | 사용 |
| REAL · 미검증 / 검증 중 | **사용 안 함** + 판정 결과·Dashboard·Database 화면에 "N건 판정 제외" 경고 | 사용 · 결과에 **"미검증 포함"** 표시 · 운영 판정 사용 금지 경고 |
| REAL · 폐기, 비활성 | 사용 안 함 | 사용 안 함 |
| TEST | 프로젝트가 "테스트 법령 데이터 사용" 일 때만 (결과에 TEST 표시) | 동일 |

추가로 `effective_date` ≤ 프로젝트 "기본 적용 법령 기준일" < `expiry_date` 인 데이터만 사용합니다. Variable DB(입력 항목 정의)는 법령 데이터가 아니므로 검증 상태와 무관하게 사용됩니다.

---

## 1. 조건식 문법

| 법령 표현 | 조건식 | 예 (가상 값) |
|---|---|---|
| 이상 / 이하 | `>=` / `<=` | `asset.design_pressure >= 1` |
| 초과 / 미만 | `>` / `<` | `asset.design_pressure > 0.1 and asset.design_pressure < 1` |
| 같음 / 다름 | `==` / `!=` | `asset.pipe_install == '지하매설'` (문자는 작은따옴표) |
| 그리고 / 또는 / 아님 | `and` / `or` / `not` (괄호) | `(fluid.flammable or fluid.toxic) and asset.design_pressure >= 1` |
| 목록 | `in [..]` / `not in [..]` | `fluid.code in ['NH3', 'H2']` |
| 포함 | `contains` | `asset.roles contains '저장'` |
| 값 입력 여부 | `exists(x)` | `exists(asset.mawp) and asset.mawp >= 1` |
| 대체값 | `coalesce(a, b)` | `coalesce(asset.mawp, asset.design_pressure)` |
| 구간 | `if(조건, 참값, 거짓값)` | `if(asset.storage_kg < 1000, 8, 12)` |
| 수학 | `min max round(x,자릿수) floor ceil abs sqrt cbrt pow(x,y)` | `round(12 + 4 * cbrt(asset.storage_kg / 10000), 1)` |
| 혼합물 성분 | `comp_kg('코드', '기준')`, `comp_pct('코드')`, `ratio_sum(...)` | 5장 |

**3치 논리** — `and`는 하나라도 거짓이면 거짓, `or`는 하나라도 참이면 참, 나머지는 값이 없으면 UNKNOWN입니다.

| A | B | A and B | A or B |
|---|---|---|---|
| 참 | (없음) | UNKNOWN → 추가 정보 필요 | **참** |
| 거짓 | (없음) | **거짓** | UNKNOWN |

**선택 입력 변수** — 입력하지 않았으면 "해당 없음"으로 보고 싶은 변수는 `exists()`로 감쌉니다: `exists(asset.pressure_at_ref_temp) and asset.pressure_at_ref_temp >= 10`. 법령상 반드시 확인해야 하는 값에는 `exists()`를 쓰지 마십시오 (그래야 미입력 시 "추가 정보 필요"가 됩니다).

---

## 2. 판정 변수 — 기본 변수와 Variable DB (보완 2·4·6·10)

### 2.1 기본 변수 (프로그램 고정)

| 변수 | 내용 | 기준 단위 |
|---|---|---|
| `fluid.code`, `fluid.<FLUID_DB 컬럼>` | 유체 DB 값 | |
| `pf.state` `pf.mixture` `pf.concentration` `pf.op_pressure` `pf.design_pressure` `pf.op_temp` `pf.design_temp` | 프로젝트 유체 | wt% · MPa(게이지) · °C |
| `asset.kind` `asset.type` `asset.equip.<컬럼>` `asset.pipe.<컬럼>` | 설비/배관 구분·종류 | |
| `asset.design_pressure` `asset.op_pressure` `asset.design_temp` `asset.op_temp` | 압력·온도 (미입력 시 유체 조건) | MPa (kPa·bar·kgf/cm² 자동 환산) · °C |
| `asset.storage_kg` `asset.handling_kg` `asset.manufacture_kg` `asset.use_kg` / `asset.storage_m3` | 수량 | kg (ton 자동 환산) / m³ (L 환산). Nm³ 은 질량·부피 어디에도 합산되지 않음 |
| `asset.nominal_size` `asset.length_m` `asset.pipe_install` `asset.burial_depth_m` | 배관 | mm · m |
| `asset.roles` `asset.legal_facility` `asset.process_unit` `asset.facility_group` `asset.inside_site` `asset.install_env` `asset.change_type` `asset.existing_permit_codes` | 분류·환경·공사범위 | |
| `agg.*` | 판정 단위 합산 (3장) | |
| `project.kind` `project.industrial_complex` `project.site_industry` `project.existing_permit_codes` | 사업장 | |

### 2.2 Variable DB (VARIABLE_DEF) — 관리자가 추가하는 판정 변수

법령을 조사하다 새 입력값이 필요하면 **Database → Variable DB**에 한 줄 등록합니다. 저장 즉시:

- 설비/배관/유체/프로젝트 입력 화면에 해당 항목이 나타나고 (화면 그룹·단위·허용값 드롭다운 포함),
- 입력값이 형식·허용값으로 검증되며,
- 조건식에서 `asset.<변수명>` (EQUIPMENT/LINE/ASSET), `pf.<변수명>` (FLUID), `project.<변수명>` (PROJECT)으로 쓸 수 있고,
- 숫자형은 판정 단위 합산 `agg.max_<변수명>`, `agg.min_<변수명>`, `agg.sum_<변수명>`이 자동 생성됩니다.

| 컬럼 | 규칙 |
|---|---|
| `var_name` | 영문 소문자로 시작, 소문자·숫자·_ 만. 기본 변수명과 중복 불가 |
| `target` | EQUIPMENT / LINE / ASSET(둘 다) / FLUID / PROJECT |
| `data_type` | num · int · text · bool · enum · multi · date (enum/multi 는 `allowed_values` 필수) |
| `unit` | 화면에 표시. 숫자는 이 단위로 입력 (자동 환산 없음) |

**기본 제공 변수** (입력 항목 정의일 뿐 법적 값이 아닙니다. 허용값은 수정 가능)

| 그룹 | 변수 (조건식) |
|---|---|
| 매설배관 조건 (보완 2) | `asset.road_type` 도로 종류 · `asset.road_class` 도로 구분 · `asset.vehicle_traffic` 차량 통행 · `asset.road_crossing` 도로 횡단 · `asset.rail_crossing` 철도 횡단 · `asset.adjacent_utility_types` 인접 매설물 종류 · `asset.utility_relation` 평행/교차 · `asset.horizontal_clearance_m` / `asset.vertical_clearance_m` 계획 수평/수직 이격 · `asset.depth_reference` 매설깊이 측정 기준점 · `asset.protection_pipe` 보호관 · `asset.protection_plate` 보호판 |
| 안전거리 조건 | `asset.protective_wall` 방호벽 · `asset.nearest_protected_m` 보호시설까지 계획 거리 |
| 방폭 (보완 4) | `asset.release_source` 누출원 · `asset.release_grade` 누출등급(연속/1차/2차) · `asset.release_rate_kg_s` 누출률 · `asset.ventilation_type` 환기 방식 · `asset.ventilation_availability` 환기 유효성 · `asset.dilution_degree` 희석 정도 |
| 추가 압력 (보완 6) | `asset.pressure_at_ref_temp` 기준온도에서의 압력 · `asset.ref_temp_c` 기준온도 · `asset.mawp` 최대허용사용압력 |

`road_type`, `road_class`는 법령상 구분값이 확인되면 `allowed_values`에 등록해 드롭다운으로 바꾸십시오.

---

## 3. 판정 단위 · 사업장 합산 (PERMIT_APPLICABILITY)

| 컬럼 | 값 | 동작 |
|---|---|---|
| `eval_scope` | ASSET | 설비·배관 1개씩. `asset.*`, `pf.*` |
| | PROCESS / FACILITY / WORK_PACKAGE / SITE / PROJECT | 공정·법적 시설 단위·WP·사업장으로 묶어 평가 → `agg.*` |
| `aggregate_basis` | SUM_BY_FLUID | 묶음 안에서 유체별로 다시 묶어 합산 (`fluid.*` 사용 가능) |
| | SUM_ALL / NONE | 유체 구분 없이 합산. 혼합물 성분 합산(`comp_kg`)은 이 방식 권장 |

- 묶음에 설비가 2개 이상이면 `asset.*`는 값이 없습니다 → `agg.*` 사용.
- **합산 불완전 처리**: 묶음 안 설비의 수량이 비어 있거나 부피 단위이면, 그 합산값을 "모름"으로 두고 다시 평가해 **결과가 달라질 수 있을 때만** "추가 정보 필요"로 표시합니다 (예: `fluid.toxic and agg.storage_kg >= X`에서 `fluid.toxic`이 거짓이면 수량과 무관하게 비대상). 사유에 어느 설비가 왜 불완전한지 표시됩니다.
- 신청 단위(`PERMIT_MASTER.application_unit`)가 같은 설비는 인허가 1건으로 통합됩니다.

---

## 4. 압력 · 농도 · 수량 구간 · 복수 법령

```
asset.design_pressure >= 1                               # 1 MPa 이상
coalesce(asset.mawp, asset.design_pressure) >= 1         # MAWP 우선 (보완 6)
exists(asset.pressure_at_ref_temp) and asset.pressure_at_ref_temp >= 10
agg.storage_kg >= 1000 and agg.storage_kg < 10000        # 구간 (경계 겹치지 않게 >= / <)
```

같은 유체에 여러 법령이 적용되면 **인허가마다 규칙 행을 따로** 작성합니다. 같은 인허가를 여러 조건 중 하나만 충족해도 적용하려면 행을 여러 개 둡니다 (OR). 판정 우선순위: 적용 대상 > 관할기관 협의 필요 > 전문 검토 필요 > 의제처리 검토 > 추가 정보 필요 > 법령 DB 미구축 > 적용 제외 > 면제 > 적용 비대상.

---

## 5. 혼합유체 — 성분량 · 물질별 합산 · 규정량 비율 합산 (보완 5)

프로젝트 유체 화면의 **혼합물 구성 성분** 표에 성분(Fluid DB 코드)과 질량농도 wt%를 입력합니다.

```
성분 질량(설비) = 설비 수량(질량 단위) × 성분 wt% / 100
```

| 함수 | 의미 | 예 (가상 규정량) |
|---|---|---|
| `comp_kg('코드', '기준')` | 판정 단위 내 성분 질량 합계 (kg). 기준: storage / handling / manufacture / use | `comp_kg('NH3', 'storage') >= 10000` |
| `comp_pct('코드')` | 성분 농도 wt% (판정 단위 최대) | `comp_pct('NH3') >= 25` |
| `ratio_sum('기준', '코드1', 규정량1, '코드2', 규정량2, …)` | Σ(성분 질량 ÷ 규정량) | `ratio_sum('storage', 'NH3', 20000, 'H2', 5000) >= 1` |

- 성분을 등록하지 않은 유체는 유체 코드 자체를 성분으로 보고 `농도(wt%)` 값을 사용합니다. 농도가 없으면 "혼합물 = 아니오"일 때만 100%로 봅니다.
- **불완전 처리**: 수량이 부피 단위(m³, L, Nm³)인 설비, wt%가 없는 성분은 합산에서 빠지며 "불완전"으로 기록됩니다. 합계가 기준 미만이어도 결과가 그 값에 좌우되면 **비대상이 아니라 "추가 정보 필요"**입니다 (예: 샘플 V-203 수소 튜브 3000 Nm³).
- 부피·몰 농도(vol%)는 참고용으로 저장되며 질량 합산에는 쓰지 않습니다.

---

## 6. 제외·면제 · 변경 · 의제 · 커버리지

| DB | 평가 방식 |
|---|---|
| PERMIT_EXEMPTION | 같은 인허가 적용조건이 **참일 때만**, 같은 판정 단위로 평가. 참 → `result`(적용 제외/면제). 값 없음 → 판정 유지 + "확인 필요" |
| PERMIT_CHANGE_RULE | 설비별 평가, 참 → `change_permit_code` 적용 대상 |
| PERMIT_DEEMED_APPROVAL | 상위 인허가가 "적용 대상"이고 **같은 신청 단위 또는 같은 설비를 포함할 때만** 해당 인허가를 "의제처리 검토"로 표시 (삭제 안 함). `condition` 은 `project.*` 만 사용 |
| LAW_COVERAGE | 구축 완료가 아닌 분야는 `trigger_condition` 이 참/불명인 설비가 있으면 "법령 DB 미구축" |

---

## 7. 설계 기준 (DESIGN_REQ_DB) — 안전거리 · 이격 · 방폭 · 매설 (보완 2·3·4)

### 7.1 평가 순서

```
적용조건(condition) 거짓 → 출력 안 함 / 값 없음 → 추가 정보 필요
→ 예외조건(exception_condition) 참 → "적용 제외" (근거 유지)
→ value_type = EXPERT → "전문 검토 필요" (값 미출력)
→ 전문 검토 조건(expert_condition) 참 → "전문 검토 필요" / 값 없음 → "추가 정보 필요" (둘 다 값 미출력)
→ 완화조건(relaxation_condition) 참 → 완화 기준값(relaxation_value_expr / relaxation_value)
→ 기준값(value_expr / value) 산정
→ 계획값 변수(actual_var)가 있으면 MIN/MAX/EQ 비교 → 적합 / 부적합 / 계획값 미입력
```

### 7.2 거리 측정 필드 (보완 3) — 독립 필드로 관리

| 컬럼 | 예 |
|---|---|
| `base_facility` 기준 설비 | 저장설비 |
| `target_facility` 비교 대상 시설 | (법령상 보호시설 구분) |
| `measure_from` / `measure_to` 측정 시작점 / 종료점 | 저장설비 외면 → 건축물 외벽, 배관 상단 → 노면, 배관 외면 → 타 매설물 외면 |
| `measure_method` 측정방법 | 수평거리 / 수직거리 / 최단거리(직선) / 지표면·노면 기준 깊이 |
| `exception_condition` · `exception_text` | 예외 |
| `relaxation_condition` · `relaxation_value(_expr)` · `relaxation_text` | 완화 (예: 방호벽·보호판 설치) |
| `actual_var` | 계획값 변수 (예: `asset.nearest_protected_m`, `asset.burial_depth_m`, `asset.vertical_clearance_m`) |

### 7.3 매설배관 예 (가상 값)

| req_id | condition | 값 | 측정 | 완화/예외 | actual_var |
|---|---|---|---|---|---|
| BD-01 | `asset.pipe_install == '지하매설' and asset.inside_site == false` | MIN 1.2 | 배관 상단 → 노면 | 완화 `asset.protection_plate == true` → 0.9 | `asset.burial_depth_m` |
| BD-04 | `… and asset.road_crossing == true and asset.vehicle_traffic == true` | MIN 1.5 | 배관 상단 → 노면 | 예외 `asset.protection_pipe == true` | `asset.burial_depth_m` |
| BD-03 | `… and asset.utility_relation in ['교차', '평행 및 교차']` | MIN 0.3 | 수직거리 | | `asset.vertical_clearance_m` |
| BD-05 | `… and asset.utility_relation in ['평행', '평행 및 교차']` | MIN 1.0 | 수평거리 | | `asset.horizontal_clearance_m` |
| BD-06 | `asset.pipe_install == '지하매설' and asset.rail_crossing == true` | EXPERT | | | |

`asset.depth_reference`(측정 기준점)와 DB의 `measure_from`이 다르면 계획값을 DB 기준점으로 환산해 입력하십시오. 조건에 `asset.depth_reference == '배관 상단'`을 넣어 기준점이 다를 때 "추가 정보 필요/비적용"이 되도록 할 수도 있습니다.

### 7.4 방폭 위험장소 (보완 4)

위험장소 범위처럼 누출률·환기·희석에 따라 계산이 필요한 기준은 **임의 반경을 출력하지 않도록** 작성합니다.

```
# 방법 1: 항상 전문 계산
value_type = EXPERT,  condition = fluid.flammable and asset.release_grade in ['연속', '1차']

# 방법 2: 법령·기준이 정한 단순 조건에서만 값 출력, 나머지는 전문 검토
expert_condition = not (asset.release_grade == '2차' and asset.ventilation_type == '자연환기' and asset.dilution_degree == '고희석')
value_expr       = (법령·기준의 단순 조건 값)
```

누출등급·환기 등이 입력되지 않으면 expert_condition 판단이 불가하므로 값을 출력하지 않고 "추가 정보 필요"가 됩니다.

### 7.5 안전거리 계산식 (가상 계수)

```
value_expr: round(if(asset.storage_kg < 1000, 8, if(asset.storage_kg < 10000, 12, 12 + 4 * cbrt(asset.storage_kg / 10000))), 1)
relaxation_condition: asset.protective_wall == true
relaxation_value_expr: round(<위 식> * 0.5, 1)
```

---

## 8. 법정 제출기한 · 처리기간 (보완 8·9)

### 8.1 PERMIT_DEADLINE

| 컬럼 | 값 |
|---|---|
| `milestone` | 기준공정 코드 (START 착공, INSTALLATION 설치, BURIAL 매설, USE_START 사용개시, PRIOR_APPROVAL 선행 승인일 …) |
| `offset_days` + `offset_unit` | 기간 수 + **DAY / MONTH / YEAR** (보완 9) |
| `direction` | BEFORE / AFTER |
| `day_type` | CALENDAR / BUSINESS (영업일은 DAY 단위만 — 업로드 시 검증) |
| `requirement_kind` | SUBMIT 제출 / APPROVE 승인 완료 |
| `boundary` | **BY_DATE** 산정일 당일까지 / **BEFORE_EVENT** 기준 행위 개시 전 (보완 8) |
| `end_on_holiday` | NONE / NEXT_BUSINESS / PREV_BUSINESS (법적 근거에 따라) |
| `condition` | 조건별 기한 (보완 9). 인허가에 연결된 설비 중 하나라도 참이면 적용. 값 없음 → "조건 확인 필요", 해당 행 미산정 |

### 8.2 계산

```
기간 이동      = 기준일 ∓ N (일/영업일/개월/년, 개월은 말일 보정: 3/31 − 1개월 = 2/28)
BEFORE_EVENT  → 위 결과의 전일 (영업일 계산이면 직전 영업일)
end_on_holiday → 휴일이면 다음/직전 영업일
법정 제출기한   = SUBMIT 행 중 가장 이른 날      승인 필요일 = APPROVE 행 중 가장 이른 날
최종 제출 가능일 = 승인 필요일 − 처리기간 − 예상 보완기간(회사 기준)
내부 목표 제출일 = min(법정 제출기한, 최종 제출 가능일) − 내부 여유일, 단 법적 선행 인허가 승인일 이후로 자동 배치
승인 예상일     = (실제 제출일 또는 내부 목표 제출일) + 처리기간 + 예상 보완 + 보완요청 영향일
```

**"착공 전" vs "착공일까지"** (가상 예)

| 법령 표현 | 입력 | 착공 2027-05-01 일 때 |
|---|---|---|
| 착공일까지 승인 | `START, BEFORE, 0, APPROVE, BY_DATE` | 2027-05-01 |
| 착공 **전** 승인 | `START, BEFORE, 0, APPROVE, BEFORE_EVENT` | 2027-04-30 |
| 착공 30일 전까지 제출 | `START, BEFORE, 30, DAY, SUBMIT, BY_DATE` | 2027-04-01 |
| 착공 2개월 전까지 제출 | `START, BEFORE, 2, MONTH, SUBMIT` | 2027-03-01 |
| 사용 개시 전 완성검사 승인 | `USE_START, BEFORE, 0, APPROVE, BEFORE_EVENT` | 사용개시 전일 |

**조건별 기한 · 처리기간** (가상 예)

| ID | condition | 기간 |
|---|---|---|
| PT-CITY | `asset.road_crossing == false` | 처리기간 7영업일 |
| PT-CITY-X | `asset.road_crossing == true` | 처리기간 10영업일 |
| DL-CHEM | `comp_pct('NH3') >= 50` | 착공 30일 전 |
| DL-CHEM-M | `asset.storage_kg >= 20000` | 착공 2개월 전 |

처리기간 행이 여러 개 적용되면 가장 긴 기간을 사용합니다.

### 8.3 일정 재조정 (보완 7)

일정 산정 시 **가장 이른 제출 가능일** = max(오늘, 법적 선행 인허가 승인일) 을 기준으로 법정기한 준수 여부를 검사합니다.

| 상황 | 표시 | 재조정안 |
|---|---|---|
| 가장 이른 제출일 > 법정 제출기한 | 착공일 조정 필요 / 공정일 조정 필요(공정명) / 선행 절차 조정 필요 | 기준 공정일을 역산한 날짜 이후로 조정 |
| 가장 이른 승인 가능일 > 승인 필요일 | 위와 동일 | `기준공정 ≥ 가장 이른 승인일 ± N (+1일 BEFORE_EVENT)` |
| 선행 절차보다 후속이 먼저 배치 (PERMIT_SEQUENCE) | 선후행 충돌 / 착공일 조정 필요 | ① 후행 공정·제출일을 선행 완료 이후로 ② 선행 인허가를 언제까지 제출하면 되는지 ③ 처리기간상 불가하면 착공일 조정 필요 |
| 내부 목표 제출일 경과 (법정기한은 가능) | 내부 일정 재조정 필요 | 즉시 제출 |

재조정안은 실행 Dashboard 경고, **인허가 통합 Schedule → 일정 재조정안**, 인허가 카드 "제출기한 · 일정" 탭, Work Package 목록에 표시되며, 공정일 조정안은 담당자 확인 후 **[적용]** 버튼으로 Work Package에 반영할 수 있습니다 (실제 제출·승인일은 변경되지 않음).

---

## 9. 검사 일정 (PERMIT_INSPECTION)

```
검사 예정일   = 기준 공정일 ∓ timing_offset_days
검사 신청기한 = 검사 예정일 − apply_lead_days (lead_day_type)
```

| 조건 | 입력 |
|---|---|
| 매설 전 검사 | `milestone=BURIAL, timing_direction=BEFORE, hold_point=Y` + PERMIT_SEQUENCE `INSPECTION → MILESTONE BURIAL (LEGAL, BEFORE_EVENT)` |
| 사용 개시 전 완성검사 | `milestone=USE_START, BEFORE, N` 또는 `milestone=COMPLETION, AFTER, N` + `hold_point=Y` + PERMIT_SEQUENCE `INSPECTION → MILESTONE USE_START` |

검사 시점이 비어 있으면 착공일로 계산하지 않고 "산정 불가"입니다.

---

## 10. 인허가 선후행 (PERMIT_SEQUENCE)

| 관계 | pred | succ | boundary |
|---|---|---|---|
| 기술검토 승인 후 (당일 가능) 허가 신청 | PERMIT `P-KGS` | PERMIT `P-GAS-MFG` | BY_DATE |
| 허가 완료 후 착공 | PERMIT `P-GAS-MFG` | MILESTONE `START` | BEFORE_EVENT |
| 검사 완료 후 매설 | INSPECTION `I-MID` | MILESTONE `BURIAL` | BEFORE_EVENT |
| 시험 완료 후 완성검사 | MILESTONE `PRESSURE_TEST` | INSPECTION `I-FIN` | BY_DATE |
| 완성검사 후 사용 개시 | INSPECTION `I-FIN` | MILESTONE `USE_START` | BEFORE_EVENT |

- `relation`: LEGAL(법적 필수) / INTERNAL(회사 내부 순서). LEGAL 선행 인허가는 후속 인허가의 내부 목표 제출일에 자동 반영됩니다.
- `boundary`: BEFORE_EVENT(기본) = 선행 완료 **다음 날**부터 후행 가능, BY_DATE = 같은 날 허용.
- 같은 코드의 인허가가 여러 건이면 설비·Work Package를 공유하는 건끼리만 비교합니다.

---

## 11. 제출서류 (PERMIT_DOCUMENT)

조건부 서류는 인허가에 연결된 설비 중 하나라도 `condition`이 참이면 "충족". 미충족은 준비율에서 제외, 값 없음은 "확인 필요"로 포함됩니다.

---

## 12. 작성 · 검증 절차

1. `DB_Import_Template.xlsx` 작성 — `data_class=REAL`, `verification_status`(검증 끝나면 **검증 완료**), `source_ref`, `effective_date`.
2. 새 입력값이 필요하면 VARIABLE_DEF 시트(또는 Database → Variable DB)에 먼저 등록.
3. Database → Rule Engine → 조건식 시험기로 실제 설비 대상 평가.
4. Excel Import → 검증 결과 확인 (오류가 있으면 반영 안 됨) → DB 반영.
5. 시험 프로젝트에서 "검증 전 법령 데이터 포함"을 켜고 검토 판정 → 근거 확인 → 검증 완료 처리 → 옵션 끄고 운영 판정.
6. 법령 버전 저장.

## 13. 자주 하는 실수

| 실수 | 결과 | 바르게 |
|---|---|---|
| `storage_kg >= 1000` | 없는 변수 → 추가 정보 필요 | `agg.storage_kg` / `asset.storage_kg` |
| 따옴표 없는 문자 | 구문 오류 (업로드 거부) | `'지하매설'` |
| 숫자 칸에 `30일`, `1.2m` | 단위 오류 (업로드 거부) | `30`, `1.2` |
| 묶음 평가에서 `asset.*` | 추가 정보 필요 | `agg.*` |
| 경계값 중복 | 두 구간 동시 해당 | `>=` / `<` |
| 혼합물 성분을 Nm³ 로 입력 | 합산 불완전 | 질량 단위로 입력 |
| 방폭 범위를 고정값으로 입력 | 근거 없는 반경 출력 위험 | `EXPERT` 또는 `expert_condition` |
| 개월 단위에 BUSINESS | 업로드 거부 | CALENDAR |
| 검증 끝났는데 `미검증` 그대로 | 운영 판정에서 제외 | `검증 완료` 로 변경 |
| Variable DB 변수명 `Road-Type` | 업로드 거부 | `road_type` |
