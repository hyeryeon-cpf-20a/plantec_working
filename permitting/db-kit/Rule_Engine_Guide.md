# PLANTEC Rule Engine 작성 가이드

판정조건 작성 및 일정 계산 규칙 설명서 · 프로그램 판정 엔진(`server/engine.js`, `shared/expr.js`) 기준

> **이 문서의 모든 숫자·코드·조문은 문법 설명용 가상 값입니다.** 실제 기준값·조문·기한은 법령 조사 결과로 입력하십시오.
> 예시에서 `A`, `B`, `N`처럼 표시한 자리는 조사값이 들어갈 자리입니다. 조건식에는 반드시 **숫자**로 입력합니다 (문자 `A`를 그대로 넣으면 "없는 변수"가 되어 판정이 "추가 정보 필요"로 나옵니다).

---

## 0. 기본 원칙 — 엔진이 결과를 내는 방식

| 상황 | 엔진 결과 | 의미 |
|---|---|---|
| 조건식이 참(TRUE) | 적용 대상 / 적용 (또는 규칙의 `result` 값) | |
| 조건식이 거짓(FALSE) | 적용 비대상 | 판단 근거는 판정 결과 화면 "근거"에 기록 |
| 조건식에 쓴 값이 프로젝트에 입력되지 않음 | **추가 정보 필요** (UNKNOWN) | 비대상으로 처리하지 않음 |
| 해당 분야 법령 DB 미완료 (LAW_COVERAGE) | **법령 DB 미구축** | 인허가 없음으로 처리하지 않음 |
| 기한 DB 또는 기준 공정일 없음 | **일정 산정 불가** | 임의 날짜를 만들지 않음 |

**판정에 사용되는 Master 데이터 (모든 DB 공통)**

- `_active` = 활성 (비활성화한 레코드는 제외)
- `verification_status` ≠ `폐기` (※ `미검증` · `검증 중` 데이터도 판정에 사용됩니다. 검증 전 데이터를 쓰지 않으려면 업로드하지 말거나 `폐기`로 두십시오.)
- `data_class` = `REAL` (프로젝트 설정 "테스트 법령 데이터 사용"이 켜진 경우에만 `TEST` 추가)
- `effective_date` ≤ 프로젝트 "기본 적용 법령 기준일" < `expiry_date` (기준일을 비워 두면 날짜 제한 없음)

---

## 1. 조건식 문법

### 1.1 연산자

| 법령 표현 | 조건식 | 예 (가상 값) |
|---|---|---|
| 이상 | `>=` | `asset.design_pressure >= 1` |
| 이하 | `<=` | `asset.design_pressure <= 1` |
| 초과 | `>` | `asset.design_pressure > 1` |
| 미만 | `<` | `asset.design_pressure < 1` |
| 같음 / 다름 | `==` / `!=` | `asset.pipe_install == '지하매설'` (문자는 작은따옴표) |
| 그리고 / 또는 / 아님 | `and` / `or` / `not` | 아래 1.2 |
| 목록 중 하나 / 아닌 것 | `in [..]` / `not in [..]` | `fluid.code in ['NH3', 'H2']` |
| 포함 | `contains` | `asset.roles contains '저장'` · `fluid.gas_class contains '독성'` |
| 사칙연산 | `+ - * /` | `agg.storage_kg / 1000` |

### 1.2 AND / OR / NOT 복합조건

괄호로 우선순위를 명확히 합니다. 괄호가 없으면 `not` → `and` → `or` 순서입니다.

```
(fluid.flammable or fluid.toxic) and asset.design_pressure >= 1
fluid.toxic and not (asset.install_env == '실외')
fluid.code in ['NH3', 'CL2'] and (agg.storage_kg >= 1000 or agg.handling_kg >= 1000)
```

**3치 논리 (값이 없을 때)** — `and`는 하나라도 거짓이면 거짓, `or`는 하나라도 참이면 참입니다. 나머지 경우 값이 없으면 UNKNOWN입니다.

| A | B | A and B | A or B |
|---|---|---|---|
| 참 | (없음) | UNKNOWN → 추가 정보 필요 | **참** |
| 거짓 | (없음) | **거짓** | UNKNOWN |

값이 없을 때 판단을 분리하려면 `exists()`를 씁니다: `exists(asset.capacity) and asset.capacity >= 1`

### 1.3 함수

| 함수 | 용도 | 예 (가상) |
|---|---|---|
| `exists(x)` | 값 입력 여부 (항상 참/거짓) | `not exists(asset.design_pressure)` |
| `coalesce(a, b)` | a 가 없으면 b | `coalesce(asset.op_pressure, pf.op_pressure)` |
| `if(조건, 참값, 거짓값)` | 구간별 기준값 | `if(asset.storage_kg < 1000, 8, 12)` |
| `min`, `max` | 최소/최대 | `max(10, asset.storage_kg / 1000)` |
| `round(x, 자릿수)`, `floor`, `ceil`, `abs` | 반올림 등 | `round(asset.design_pressure * 1.5, 2)` |
| `sqrt`, `cbrt`, `pow(x, y)` | 제곱근, 세제곱근, 거듭제곱 | `4 * cbrt(asset.storage_kg)` |
| `lower`, `upper` | 대소문자 | |

### 1.4 변수 (프로젝트 입력값)

| 변수 | 내용 | 기준 단위 |
|---|---|---|
| `fluid.code`, `fluid.<FLUID_DB 컬럼>` | 유체 DB 값 (`fluid.flammable`, `fluid.toxic`, `fluid.gas_class`, `fluid.chem_class`, `fluid.lel_pct` …) | DB 정의 |
| `pf.state`, `pf.mixture`, `pf.concentration` | 프로젝트 유체 상태·혼합물·농도 | wt% |
| `pf.op_pressure`, `pf.design_pressure`, `pf.op_temp`, `pf.design_temp` | 프로젝트 유체 운전조건 | MPa(게이지) / °C |
| `asset.kind` | `'EQUIPMENT'` 또는 `'LINE'` | |
| `asset.type`, `asset.equip.<컬럼>`, `asset.pipe.<컬럼>` | 설비/배관 종류 코드 및 종류 DB 값 (`asset.equip.is_pressure_vessel`) | |
| `asset.design_pressure`, `asset.op_pressure` | 설비/배관 압력 — 미입력 시 유체 조건 값 사용 | MPa (kPa·bar·kgf/cm² 입력은 자동 환산) |
| `asset.design_temp`, `asset.op_temp` | 온도 | °C |
| `asset.capacity`, `asset.capacity_unit` | 설비 용량 (환산 없음 — 단위 조건을 함께 쓰십시오) | 입력 단위 |
| `asset.storage_kg`, `asset.handling_kg`, `asset.manufacture_kg`, `asset.use_kg` | 저장·취급·제조·사용량 | kg (ton → ×1000) |
| `asset.storage_m3` | 저장량 (부피) | m³ (L → ÷1000) |
| `asset.nominal_size`, `asset.length_m`, `asset.pipe_install` | 배관 구경 · 길이 · 설치형태 | mm · m |
| `asset.roles` | 시설 역할 목록 (제조/저장/사용/공급/취급/판매/운송) | `contains` 사용 |
| `asset.legal_facility`, `asset.process_unit`, `asset.facility_group` | 법적 시설 분류·공정·시설 단위 | |
| `asset.inside_site`, `asset.install_env`, `asset.burial_depth_m`, `asset.near_building_m` | 사업소 내 여부 · 설치환경 · 매설깊이 · 인접 건축물 거리 | m |
| `asset.change_type`, `asset.existing_permit_codes` | 신규/증설/변경… · 기존 인허가 코드 목록 | |
| `agg.storage_kg`, `agg.handling_kg`, `agg.manufacture_kg`, `agg.use_kg`, `agg.storage_m3` | 판정 단위 합산량 (3장) | kg / m³ |
| `agg.max_design_pressure`, `agg.max_concentration`, `agg.min_concentration` | 판정 단위 최대 압력 · 최고/최저 농도 | MPa / wt% |
| `agg.roles`, `agg.kinds`, `agg.fluid_codes`, `agg.count` | 판정 단위 내 역할·구분·유체 목록 · 개수 | |
| `project.kind`, `project.industrial_complex`, `project.business_type`, `project.site_industry`, `project.existing_permit_codes` | 프로젝트(사업장) 정보 | |

---

## 2. 압력 · 농도 · 수량 구간 조건

**압력 이상·이하·초과·미만** — 모든 압력은 MPa 게이지압으로 비교됩니다. 법령 기준이 다른 단위이면 MPa로 환산해 입력하십시오.

```
asset.design_pressure >= 1            # 1 MPa 이상
asset.design_pressure > 0.1 and asset.design_pressure < 1   # 0.1 초과 1 미만
```

**농도별 적용조건**

```
pf.concentration >= 25                        # 개별 설비 (ASSET 단위)
agg.max_concentration >= 25                   # 시설·사업장 단위 (합산 규칙)
pf.mixture == false or pf.concentration >= 25 # 순물질 또는 25 wt% 이상
```

**저장량·취급량 구간별 조건** — 구간마다 규칙 행을 나누는 것을 권장합니다. 경계값 포함 여부(이상/미만)를 겹치지 않게 작성합니다.

| rule_id | condition (가상 값) | result |
|---|---|---|
| R-X-01 | `agg.storage_kg >= 1000 and agg.storage_kg < 10000` | 적용 대상 (인허가 P-X-REPORT) |
| R-X-02 | `agg.storage_kg >= 10000` | 적용 대상 (인허가 P-X-PERMIT) |

저장량을 ton으로 입력한 설비는 kg으로 자동 환산되며, m³ 입력 설비는 `storage_kg`가 아닌 `storage_m3`에만 들어갑니다. 질량 기준 조건에는 질량 단위로 입력된 설비만 합산됩니다.

---

## 3. 판정 단위와 사업장 단위 합산조건 (PERMIT_APPLICABILITY)

| 컬럼 | 값 | 엔진 동작 |
|---|---|---|
| `target_kind` | ANY / EQUIPMENT / LINE | 대상 설비/배관 필터 |
| `eval_scope` | `ASSET` | 설비·배관 1개씩 평가. `asset.*`, `pf.*` 사용 |
| | `PROCESS` | 설비의 "공정 단위" 값이 같은 것끼리 묶어 평가 |
| | `FACILITY` | "법적 시설 단위(그룹)" 값이 같은 것끼리 |
| | `WORK_PACKAGE` | 같은 Work Package끼리 |
| | `SITE` / `PROJECT` | 프로젝트 전체 (사업장) |
| `aggregate_basis` | `SUM_BY_FLUID` | 판정 단위 안에서 **유체별로** 다시 묶어 합산 → `fluid.*` 사용 가능 |
| | `SUM_ALL` (또는 `NONE`) | 유체 구분 없이 전체 합산. `fluid.*`는 모든 설비가 같은 유체일 때만 값이 있음 |

**사업장 합산 예 (가상 값)**

```
eval_scope = SITE, aggregate_basis = SUM_BY_FLUID
condition  = fluid.toxic and agg.storage_kg >= 20000
```

- 묶음 평가(PROCESS 이상)에서 설비가 2개 이상이면 `asset.*`는 값이 없습니다 → `agg.*`를 사용하십시오. (설비가 1개뿐이면 `asset.*`도 사용 가능)
- 묶음 안의 **설비**에 수량이 비어 있으면, 조건이 거짓으로 나와도 "추가 정보 필요"로 바뀝니다 (일부 설비 수량 미입력 → 합산 불확실). 압력·농도도 같습니다.
- 설비에 "공정 단위" / "법적 시설 단위"가 입력되지 않으면 그 설비는 단독으로 평가되고 판정 결과에 "(미입력)"이 표시됩니다.

**신청 단위 (PERMIT_MASTER.application_unit)** — 판정 결과를 몇 건의 인허가로 만들지 정합니다. 같은 신청 단위의 설비는 1건으로 통합되어 중복 생성되지 않습니다. 예: 판정은 `SITE` 합산으로 하고 신청은 `FACILITY`별로 할 수 있습니다.

---

## 4. 유체별 복수 법령 적용

하나의 유체·설비에 여러 법령이 적용되면 **법령(인허가)마다 규칙 행을 따로** 작성합니다. 엔진은 모든 규칙을 독립적으로 평가합니다.

| rule_id | permit_code | condition (가상) |
|---|---|---|
| R-NH3-GAS | P-GAS-MFG | `fluid.code == 'NH3' and agg.max_design_pressure >= 1` |
| R-NH3-CHEM | P-CHEM-PLAN | `fluid.chem_class contains '사고대비물질' and agg.storage_kg >= 10000` |
| R-NH3-PSM | P-PSM | `fluid.toxic and agg.storage_kg >= 20000` |

같은 인허가를 여러 조건 중 하나만 충족해도 적용하려면 규칙 행을 여러 개 두면 됩니다 (OR와 동일). 판정 상태가 다르면 우선순위는 `적용 대상 > 관할기관 협의 필요 > 전문 검토 필요 > 의제처리 검토 > 추가 정보 필요 > 법령 DB 미구축 > 적용 제외 > 면제 > 적용 비대상` 입니다.

`result` 컬럼으로 "전문 검토 필요" · "관할기관 협의 필요"를 지정할 수 있습니다 (법령이 협의를 요구하는 경우).

---

## 5. 적용 제외 및 면제조건 (PERMIT_EXEMPTION)

- 같은 `permit_code`의 적용조건이 **참일 때만** 평가되며, 적용조건과 같은 판정 단위·같은 변수를 사용합니다.
- 참이면 `result`(적용 제외 / 면제)로 바뀌고 사유가 기록됩니다. 여러 행 중 처음 참인 것이 적용됩니다.
- 제외조건 값이 없으면 판정은 그대로 두고 "면제 조건 확인 필요"가 사유에 추가됩니다.

```
permit_code = P-PV-CERT, condition = asset.capacity < 0.04, result = 면제       (가상 값)
```

**변경허가 · 변경신고 (PERMIT_CHANGE_RULE)** — 설비별로 평가합니다. 참이면 `change_permit_code` 인허가가 "적용 대상"으로 추가됩니다.

```
asset.change_type in ['증설', '변경'] and asset.existing_permit_codes contains 'P-GAS-MFG'
```

**의제처리 (PERMIT_DEEMED_APPROVAL)** — `host_permit_code`가 "적용 대상"으로 판정되면, `deemed_permit_code` 인허가는 삭제되지 않고 "의제처리 검토"로 표시됩니다. `condition`은 **프로젝트 변수(`project.*`)만** 사용할 수 있습니다 (비우면 항상). `needs_consultation = Y`이면 관계기관 협의 필요로 표시됩니다.

**법령 DB 미구축 표시 (LAW_COVERAGE)** — `coverage_status`가 `구축 완료` · `검증 완료` · `해당 없음`이 아닌 분야는 `trigger_condition`이 참이거나 값이 없는 설비가 있으면 "법령 DB 미구축"으로 표시됩니다 (조건을 비우면 항상). 조사를 마치면 상태를 `구축 완료`로 바꾸십시오.

---

## 6. 설계 기준값 · 안전거리 계산식 (DESIGN_REQ_DB)

| 컬럼 | 입력 |
|---|---|
| `category` | 법정 안전거리 / 설비 이격거리 / 방폭 및 위험장소 / 방폭기기 선정 / 매설깊이 / 지하매설물 이격거리 / 배관 설치기준 / 설비 설치기준 / 재질 및 구조기준 / 안전장치 / 환기 및 방출설비 / 소방 및 전기안전 / 시험 및 검사 기준 / 기타 |
| `target_kind` | ANY / EQUIPMENT / LINE |
| `condition` | 적용 조건 (설비·배관 1개 기준: `asset.*`, `pf.*`, `fluid.*`, `project.*`) |
| `value_type` | `MIN`(이상 확보) / `MAX`(이하) / `EQ` / `TEXT`(문장 요구조건) |
| `value` | 고정 기준값 (숫자) |
| `value_expr` | 계산식 — 있으면 `value`보다 우선 |
| `value_unit` | m, mm, MPa … |

**조건별 기준값** — 방법 1: 조건을 나눈 여러 행 / 방법 2: `if()` 한 행

```
# 방법 1 (권장: 조문 별표 행마다 1행)
DR-BD-01  condition: asset.pipe_install == '지하매설' and asset.inside_site == false   value: 1.2
DR-BD-02  condition: asset.pipe_install == '지하매설' and asset.inside_site == true    value: 0.6

# 방법 2 (구간이 많을 때)
value_expr: if(asset.design_pressure >= 10, 15, if(asset.design_pressure >= 1, 10, 8))
```
(숫자는 모두 가상 값)

**안전거리 계산식 예 (가상 계수)**

```
value_expr: if(asset.storage_kg < 1000, 8, round(12 + 4 * cbrt(asset.storage_kg / 10000), 1))
value_expr: max(A, K * sqrt(asset.storage_kg))      → A, K 자리에 조사값 숫자 입력
```

계산에 필요한 값이 없으면 기준값은 비워지고 판정은 "추가 정보 필요"가 됩니다. 결과는 설계 모듈 각 메뉴와 Design Requirement Sheet에 출력됩니다.

---

## 7. 법정 제출기한 계산 (PERMIT_DEADLINE / PERMIT_PROCESSING_TIME)

### 7.1 입력

| 컬럼 | 값 |
|---|---|
| `milestone` | 기준공정 코드: `START`(착공) `FABRICATION` `INSTALLATION` `WELDING` `BURIAL`(매설) `CONCEAL` `PRESSURE_TEST` `COMPLETION` `COMMISSIONING` `USE_START`(사용개시) `OPERATION_START` `CHANGE_EVENT` `PRIOR_APPROVAL`(선행 인허가 승인일) `CERT_EXPIRY`(증명서 유효기간) 등 |
| `offset_days` · `direction` | N일 · `BEFORE`(전) / `AFTER`(후) |
| `day_type` | `CALENDAR`(달력일) / `BUSINESS`(영업일: 토·일 및 HOLIDAY DB 제외) |
| `requirement_kind` | `SUBMIT`(기준일까지 **제출**) / `APPROVE`(기준일까지 **승인 완료**) |
| `prior_permit_code` | `milestone = PRIOR_APPROVAL`일 때 선행 인허가 코드 |

법정 처리기간은 `PERMIT_PROCESSING_TIME`에 **따로** 입력합니다 (제출기한과 혼동 금지).

### 7.2 계산식

```
기준일          = 인허가에 연결된 Work Package 들의 해당 공정일 중 가장 이른 날
                 (PRIOR_APPROVAL: 선행 인허가 실제 승인일, 없으면 승인 예상일)
법정 제출기한   = 기준일 − N (BEFORE) 또는 + N (AFTER)       … SUBMIT 행 중 가장 이른 날
승인 필요일     = 기준일 ∓ N                                 … APPROVE 행 중 가장 이른 날
최종 제출 가능일 = 승인 필요일 − 법정 처리기간 − 예상 보완기간(회사 기준)
내부 목표 제출일 = min(법정 제출기한, 최종 제출 가능일) − 내부 여유일(회사 기준)
내부 검토 시작   = 내부 목표 제출일 − 내부 검토기간
서류 준비 시작   = 내부 검토 시작 − 서류 준비기간
승인 예상일     = (실제 제출일 또는 내부 목표 제출일) + 처리기간 + 예상 보완 + 보완요청 영향일
```

- 내부 여유일·검토기간·준비기간·예상 보완기간은 프로젝트 설정의 회사 기준이며 법정 값이 아닙니다.
- 처리기간 행이 여러 개면 가장 긴 값을 사용합니다.
- 영업일 계산 대상 연도의 HOLIDAY가 비어 있으면 주말만 제외하고, 산정 근거에 경고가 표시됩니다.
- 기한 DB가 없거나 기준 공정일이 입력되지 않으면 "일정 산정 불가"로 표시되고 날짜를 만들지 않습니다.
- 실제 제출일·승인일은 공정일이 바뀌어도 변경되지 않으며, 이미 제출한 건은 "재검토 필요"로 표시됩니다.

### 7.3 착공일 이전 제출 / 승인 조건

| 법령 요건 | 입력 (N은 조사값) |
|---|---|
| 착공 N일 전까지 **제출(신고)** | `milestone=START, direction=BEFORE, offset_days=N, requirement_kind=SUBMIT` |
| 착공 전 **승인(허가) 완료** | `milestone=START, direction=BEFORE, offset_days=0, requirement_kind=APPROVE` |
| 착공 N영업일 전 승인 | 위 + `day_type=BUSINESS` |
| 선행 인허가 승인 후 N일 이내 제출 | `milestone=PRIOR_APPROVAL, prior_permit_code=<선행>, direction=AFTER, offset_days=N, requirement_kind=SUBMIT` |

`APPROVE` 기한이 있는 인허가는 승인 전까지 실행 Dashboard의 "착공 제한" 항목으로 표시됩니다.

---

## 8. 검사 일정 (PERMIT_INSPECTION)

```
검사 예정일   = 기준 공정일 ∓ timing_offset_days   (달력일)
검사 신청기한 = 검사 예정일 − apply_lead_days       (lead_day_type: 달력일/영업일)
```

검사 시점(`milestone`)이 비어 있으면 착공일로 계산하지 않고 "산정 불가"로 둡니다 (담당자가 예정일 직접 입력).
`insp_kind`: 제작검사 · 설치검사 · 중간검사 · **시공감리** · 내압시험 · 기밀시험 · 비파괴검사 · 완성검사 · 사용전검사 · 정기검사 등
`insp_class`: 법정 검사 / 법정 시험 / 발주처 검사 / 자체 품질검사
`condition`: 해당 인허가에 연결된 설비 중 하나라도 참이면 적용 (예: `asset.kind == 'LINE'`). 거짓이면 "해당 없음"으로 생성됩니다.

**매설 전 검사조건**

```
PERMIT_INSPECTION : milestone=BURIAL, timing_direction=BEFORE, timing_offset_days=N,
                    hold_point=Y, hold_restriction='(근거 조문)'
PERMIT_SEQUENCE   : pred_type=INSPECTION, pred_code=<insp_code>, succ_type=MILESTONE, succ_code=BURIAL, relation=LEGAL
```

**사용 개시 전 완성검사 조건** (두 방법 중 법령 문구에 맞게)

```
방법 1 (공사 완료 후 N일 이내 검사): milestone=COMPLETION, timing_direction=AFTER, timing_offset_days=N
방법 2 (사용 개시 N일 전까지 검사): milestone=USE_START,  timing_direction=BEFORE, timing_offset_days=N
공통: hold_point=Y  +  PERMIT_SEQUENCE: INSPECTION <insp_code> → MILESTONE USE_START (LEGAL)
```

`hold_point=Y`는 **법적 제한 근거가 있을 때만** 입력합니다. 검사 완료 전까지 Hold Point로 표시됩니다.

---

## 9. 인허가 선후행 관계 (PERMIT_SEQUENCE)

| 관계 | pred_type / pred_code | succ_type / succ_code |
|---|---|---|
| 기술검토 후 허가 신청 | PERMIT / `P-KGS` | PERMIT / `P-GAS-MFG` |
| 허가 완료 후 착공 | PERMIT / `P-GAS-MFG` | MILESTONE / `START` |
| 검사 완료 후 매설 | INSPECTION / `I-GAS-MID` | MILESTONE / `BURIAL` |
| 시험 완료 후 완성검사 | MILESTONE / `PRESSURE_TEST` | INSPECTION / `I-GAS-FIN` |
| 완성검사 후 사용 개시 | INSPECTION / `I-GAS-FIN` | MILESTONE / `USE_START` |

- `relation`: `LEGAL`(법적 필수 선행조건) / `INTERNAL`(회사 내부 업무 순서) — 화면에서 구분 표시됩니다.
- `lag_days`: 선행 완료 후 최소 간격(일).
- 비교 날짜: 선행 인허가 = 승인일(실제 → 예상), 후행 인허가 = 제출일(실제 → 내부 목표), 검사 = 완료/실제/예정일, 공정 = 관련 Work Package 공정일.
- 선행 날짜 + lag > 후행 날짜이면 "충돌 N일"(지연 영향)로 표시됩니다. `LEGAL` + 후행 `START`이고 선행이 미완료이면 "착공 제한"으로 표시됩니다.

---

## 10. 제출서류 조건 (PERMIT_DOCUMENT)

`requirement`: 필수 / 조건부 / 선택. 조건부만 `condition`을 평가하며, 인허가에 연결된 설비 중 하나라도 참이면 "충족"입니다. 충족되지 않은 조건부 서류는 준비율 계산에서 빠지고, 값이 없으면 "확인 필요"로 준비율에 포함됩니다. `common_doc_type`을 지정하면 프로젝트 공통 문서함의 같은 유형 문서가 자동으로 연결됩니다.

---

## 11. 작성 · 검증 절차

1. `DB_Import_Template.xlsx`에 작성 → `data_class=REAL`, `verification_status`, `source_ref`, `effective_date` 기재.
2. 프로그램 **Database → Rule Engine → 조건식 시험기**에서 조건식을 실제 설비로 평가해 봅니다.
3. **Excel Import / Export**에서 업로드 → 검증 결과 확인 (오류가 하나라도 있으면 반영 안 됨) → DB 반영.
4. 시험용 프로젝트에서 판정 실행 → "판정 결과 → 근거" 버튼으로 규칙별 평가 과정을 확인합니다.
5. **법령 버전 관리 → 현재 DB 버전 저장**.

`DB_Sample_Data.xlsx`의 `CASE_` 시트는 위 과정을 TEST 데이터로 실제 실행한 결과입니다 (수소 저장설비 / 도시가스 지하 매설배관 / 암모니아 취급설비).

## 12. 자주 하는 실수

| 실수 | 결과 | 바르게 |
|---|---|---|
| `storage_kg >= 1000` (접두어 없음) | 없는 변수 → 추가 정보 필요 | `agg.storage_kg >= 1000` 또는 `asset.storage_kg` |
| 문자 비교에 따옴표 없음 `asset.pipe_install == 지하매설` | 구문 오류 (업로드 거부) | `'지하매설'` |
| 숫자 칸에 `30일`, `1.2m` | 단위 오류 (업로드 거부) | `30`, `1.2` |
| 묶음 평가(SITE 등)에서 `asset.*` 사용 | 설비 2개 이상이면 추가 정보 필요 | `agg.*` 사용 |
| 경계값 중복 (`>= 1000` 과 `<= 1000`) | 같은 설비가 두 구간에 해당 | `>=` / `<` 로 겹치지 않게 |
| `milestone` 미입력 검사 | 검사 일정 산정 불가 | 법정 검사 시점 공정 코드 입력 |
| 허용값 철자 차이 (`적용대상`) | 허용값 오류 (업로드 거부) | 목록에서 선택 (`적용 대상`) |
