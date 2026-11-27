# PLANTEC DB 관계도 (DB Relationship / ERD)

> 프로그램 실제 스키마(`shared/schema.js`, `server/db.js`) 기준 · 필드 상세는 `DB_Data_Dictionary.xlsx` 참조

## 1. 전체 구조 — 어떤 ID로 연결되는가

```mermaid
flowchart LR
  subgraph COMMON["공통 DB"]
    FLUID["FLUID_DB<br/><b>fluid_code</b>"]
    EQUIP["EQUIPMENT_DB<br/><b>equip_type_code</b>"]
    PIPE["PIPING_DB<br/><b>pipe_type_code</b>"]
    FAC["FACILITY_MASTER<br/><b>facility_code</b>"]
    LAW["LAW_DB<br/><b>law_id</b>"]
    HOL["HOLIDAY<br/><b>holiday_date</b>"]
    COV["LAW_COVERAGE<br/><b>coverage_id</b>"]
    VAR["VARIABLE_DEF<br/><b>var_name</b>"]
  end
  subgraph DESIGN["설계 DB"]
    DR["DESIGN_REQ_DB<br/><b>req_id</b>"]
  end
  subgraph EXEC["실행 DB"]
    AUTH["PERMIT_AUTHORITY<br/><b>authority_code</b>"]
    PM["PERMIT_MASTER<br/><b>permit_code</b>"]
    RULES["APPLICABILITY · EXEMPTION<br/>CHANGE_RULE · DEEMED_APPROVAL"]
    SCHED["DEADLINE · PROCESSING_TIME"]
    DOCI["DOCUMENT · INSPECTION"]
    SEQ["PERMIT_SEQUENCE"]
  end
  subgraph PROJ["프로젝트 입력 (화면)"]
    PF["프로젝트 유체<br/>Fluid ID (F-001)<br/>+ 혼합 성분"]
    PA["설비·배관<br/>Tag No. / Line No."]
    WP["Work Package<br/>WP-001 공정일"]
  end

  LAW -- law_id --> DR & PM & RULES & SCHED & DOCI & SEQ & FAC & COV
  AUTH -- authority_code --> PM
  AUTH -- inspection_body --> DOCI
  PM -- permit_code --> RULES & SCHED & DOCI
  PM -- "pred_code / succ_code" --> SEQ
  DOCI -- "insp_code" --> SEQ

  FLUID -- "fluid_code" --> PF
  FLUID -- "component_code" --> PF
  VAR -- "var_name → 입력 항목 (ext)" --> PA & PF
  EQUIP -- "type_code" --> PA
  PIPE -- "type_code" --> PA
  FAC -- "legal_facility" --> PA
  PF -- "fluid_id" --> PA
  PA -- "wp_asset" --> WP

  VAR -. "asset.변수명 / pf.변수명 / project.변수명" .-> DR & RULES & SCHED
  PA -. "조건식 fluid.* / asset.* / agg.*" .-> DR
  PA -. "조건식 fluid.* / asset.* / agg.*" .-> RULES
  WP -. "milestone 기준공정 코드" .-> SCHED
  WP -. "milestone" .-> DOCI
  HOL -. "영업일 계산" .-> SCHED
```

- **실선**: 고유 ID 참조 (업로드 시 "참조 ID 오류" 검증 대상)
- **점선**: 판정 시점 연결 — 조건식 변수, 기준공정 코드, 공휴일

## 2. Master DB ER 다이어그램

```mermaid
erDiagram
  LAW_DB ||--o{ LAW_DB : "parent_law_id"
  LAW_DB ||--o{ FACILITY_MASTER : "law_id"
  LAW_DB ||--o{ DESIGN_REQ_DB : "law_id"
  LAW_DB ||--o{ PERMIT_MASTER : "law_id"
  LAW_DB ||--o{ LAW_COVERAGE : "law_id"
  PERMIT_AUTHORITY ||--o{ PERMIT_MASTER : "authority_code"
  PERMIT_AUTHORITY ||--o{ PERMIT_INSPECTION : "inspection_body"
  PERMIT_MASTER ||--o{ PERMIT_APPLICABILITY : "permit_code"
  PERMIT_MASTER ||--o{ PERMIT_EXEMPTION : "permit_code"
  PERMIT_MASTER ||--o{ PERMIT_CHANGE_RULE : "base_permit_code"
  PERMIT_MASTER ||--o{ PERMIT_CHANGE_RULE : "change_permit_code"
  PERMIT_MASTER ||--o{ PERMIT_DEEMED_APPROVAL : "host_permit_code"
  PERMIT_MASTER ||--o{ PERMIT_DEEMED_APPROVAL : "deemed_permit_code"
  PERMIT_MASTER ||--o{ PERMIT_DEADLINE : "permit_code"
  PERMIT_MASTER ||--o{ PERMIT_DEADLINE : "prior_permit_code"
  PERMIT_MASTER ||--o{ PERMIT_PROCESSING_TIME : "permit_code"
  PERMIT_MASTER ||--o{ PERMIT_DOCUMENT : "permit_code"
  PERMIT_MASTER ||--o{ PERMIT_INSPECTION : "permit_code"
  PERMIT_MASTER ||--o{ PERMIT_SEQUENCE : "pred/succ (PERMIT)"
  PERMIT_INSPECTION ||--o{ PERMIT_SEQUENCE : "pred/succ (INSPECTION)"

  FLUID_DB { text fluid_code PK }
  EQUIPMENT_DB { text equip_type_code PK }
  PIPING_DB { text pipe_type_code PK }
  FACILITY_MASTER { text facility_code PK }
  LAW_DB { text law_id PK }
  DESIGN_REQ_DB { text req_id PK }
  PERMIT_AUTHORITY { text authority_code PK }
  PERMIT_MASTER { text permit_code PK }
  PERMIT_APPLICABILITY { text rule_id PK }
  PERMIT_EXEMPTION { text exemption_id PK }
  PERMIT_CHANGE_RULE { text change_rule_id PK }
  PERMIT_DEEMED_APPROVAL { text deemed_id PK }
  PERMIT_DEADLINE { text deadline_id PK }
  PERMIT_PROCESSING_TIME { text proc_id PK }
  PERMIT_DOCUMENT { text doc_code PK }
  PERMIT_INSPECTION { text insp_code PK }
  PERMIT_SEQUENCE { text seq_id PK }
  HOLIDAY { date holiday_date PK }
  LAW_COVERAGE { text coverage_id PK }
  SOURCE_HISTORY { text history_id PK }
  VARIABLE_DEF { text var_name PK }
```

## 3. 프로젝트 데이터 ↔ Master DB

```mermaid
erDiagram
  FLUID_DB ||--o{ p_fluid : "fluid_code"
  p_fluid ||--o{ p_fluid_component : "혼합 성분"
  FLUID_DB ||--o{ p_fluid_component : "component_code"
  VARIABLE_DEF ||--o{ p_asset : "ext 의 var_name"
  VARIABLE_DEF ||--o{ p_fluid : "ext 의 var_name"
  VARIABLE_DEF ||--o{ PROJECT_MASTER : "ext 의 var_name"
  EQUIPMENT_DB ||--o{ p_asset : "type_code (설비)"
  PIPING_DB ||--o{ p_asset : "type_code (배관)"
  FACILITY_MASTER ||--o{ p_asset : "legal_facility"
  p_fluid ||--o{ p_asset : "fluid_id"
  p_asset ||--o{ wp_asset : ""
  work_package ||--o{ wp_asset : ""
  DESIGN_REQ_DB ||--o{ eng_requirement : "req_id"
  p_asset ||--o{ eng_requirement : "설계 요구조건 (ENG)"
  PERMIT_MASTER ||--o{ project_permit : "permit_code"
  project_permit ||--o{ permit_asset : ""
  p_asset ||--o{ permit_asset : "실행 설비 (EXE)"
  project_permit ||--o{ permit_wp : ""
  work_package ||--o{ permit_wp : ""
  PERMIT_DOCUMENT ||--o{ permit_doc_item : "doc_code"
  project_permit ||--o{ permit_doc_item : ""
  PERMIT_INSPECTION ||--o{ project_inspection : "insp_code"
  project_permit ||--o{ project_inspection : ""
  p_asset ||--o{ design_exe_mapping : "설계 id ↔ 실행 id"
```

## 4. 고유 ID 목록

| ID 컬럼 | 정의 DB | 참조하는 곳 | 권장 작성 규칙 (예) |
|---|---|---|---|
| `fluid_code` | FLUID_DB | 프로젝트 유체, 조건식 `fluid.code` | 화학식·약어 대문자 `NH3`, `H2`, `NG` |
| `equip_type_code` | EQUIPMENT_DB | 프로젝트 설비 `type_code`, 조건식 `asset.type` | `TANK-PRESS`, `PV-GEN` |
| `pipe_type_code` | PIPING_DB | 프로젝트 배관 `type_code` | `PIPE-SUPPLY` |
| `facility_code` | FACILITY_MASTER | 설비·배관 `legal_facility`, 조건식 `asset.legal_facility` | `FAC-STORE` |
| `law_id` | LAW_DB | 모든 규칙 DB의 `law_id`, `parent_law_id` | `LAW-GAS`, `LAW-GAS-R`(시행규칙), `STD-KGS-xxx` |
| `authority_code` | PERMIT_AUTHORITY | `PERMIT_MASTER.authority_code`, `PERMIT_INSPECTION.inspection_body` | `AUTH-CITY` |
| `permit_code` | PERMIT_MASTER | 적용조건·제외·변경·의제·기한·처리기간·서류·검사·선후행, 프로젝트 기존 인허가 코드 | `P-GAS-MFG` |
| `insp_code` | PERMIT_INSPECTION | `PERMIT_SEQUENCE` (INSPECTION 노드) | `I-GAS-MID` |
| `req_id` · `rule_id` · `exemption_id` · `change_rule_id` · `deemed_id` · `deadline_id` · `proc_id` · `doc_code` · `seq_id` | 각 규칙 DB | (자기 식별용) | `DR-SD-001`, `R-GAS-MFG-01` … |
| `var_name` | VARIABLE_DEF | 설비·배관·유체·프로젝트 입력 화면(ext), 조건식 `asset.<var_name>` / `pf.` / `project.`, `DESIGN_REQ_DB.actual_var` | 영문 소문자 `road_crossing`, `mawp` |
| 혼합 성분 `component_code` | (프로젝트 유체 성분표) → FLUID_DB.fluid_code | 조건식 `comp_kg('코드', …)`, `comp_pct`, `ratio_sum` | FLUID_DB 코드 그대로 |
| 기준공정 코드 `START` 등 | (고정 코드표) | `PERMIT_DEADLINE.milestone`, `PERMIT_INSPECTION.milestone`, `PERMIT_SEQUENCE` | Data Dictionary "기준공정 코드" 시트 |

## 5. 주의 — 값으로 연결되는 곳

조건식은 ID를 **문자 값**으로 사용합니다 (예: `fluid.code == 'NH3'`, `asset.type == 'TANK-PRESS'`, `project.existing_permit_codes contains 'P-GAS-MFG'`, `comp_kg('NH3', 'storage')`, `asset.road_crossing`).
Variable DB 의 `var_name` 을 바꾸면 이미 입력된 값과 그 변수를 쓰는 조건식·`actual_var` 가 연결되지 않으므로, 변수명은 바꾸지 말고 항목명(label)만 수정하십시오.
이 연결은 업로드 시 참조 검증 대상이 아니므로, ID를 바꾸면 해당 ID를 쓰는 조건식도 함께 수정해야 합니다. Rule Engine 화면의 조건식 시험기로 확인하세요.

또한 실제 운영 데이터의 ID에는 `TEST-` 접두사를 쓰지 마십시오 (샘플 데이터 전용).
