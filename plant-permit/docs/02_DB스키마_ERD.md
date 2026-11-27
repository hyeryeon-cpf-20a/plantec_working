# 2. DB 스키마 (ERD)

테이블은 세 영역으로 나뉜다.

- **A. 공통 법령 DB** — 모든 프로젝트가 공유. 법령·조항·기준 레코드·유체 물성·절차 템플릿
- **B. 프로젝트·설계** — 프로젝트, 사업장, 유체, 설비/배관, 판정 결과, 요구조건서
- **C. 실행** — 개별 공사, 공정일, 인허가 건, 일정, 제출서류, 검사

공통 규칙: 모든 테이블은 `id uuid`, `created_at`, `created_by`, `updated_at`, `updated_by`를 가진다(표에서는 생략). 수치는 **입력값 + 입력단위**와 **SI 환산값**을 함께 저장한다(예: `pressure_value=150, pressure_unit='kPa', pressure_basis='gauge', pressure_g_mpa=0.15`).

---

## 2.1 ERD — A. 공통 법령 DB

```mermaid
erDiagram
  law ||--o{ law_version : "개정"
  law_version ||--o{ provision : "조항"
  check_item ||--o{ criterion : "판정항목별 기준"
  provision ||--o{ criterion : "근거"
  criterion ||--o{ criterion_revision : "개정이력"
  criterion ||--o{ criterion_test_case : "테스트"
  criterion ||--o{ criterion_relation : "배제/우선"
  fact_definition ||..o{ criterion : "조건식이 참조"
  substance ||--o{ substance_property : "물성"
  substance ||--o{ substance_classification : "법령별 분류"
  procedure_template ||--o{ procedure_dependency : "선행조건"
  procedure_template ||--o{ document_template : "필수서류"
  procedure_template ||--o{ inspection_template : "검사"
  procedure_template }o--|| authority_type : "관할기관"
  criterion ||..o{ procedure_template : "적용조건·기한 기준"
  equipment_type ||--o{ attribute_definition : "입력항목"
```

### law (법령·기술기준 문서)
| 컬럼 | 설명 |
| --- | --- |
| name | 정식 명칭 (예: 고압가스 안전관리법 시행규칙) |
| short_name | 약칭 |
| doc_type | `법률` `시행령` `시행규칙` `고시` `KGS Code` `KOSHA GUIDE` `KS/IEC` `조례` `기타` |
| parent_law_id | 상위 법률 (시행령→법률) |
| ministry | 소관 부처 |
| source_url | 국가법령정보센터 등 |
| law_api_id | 법제처 Open API 식별자 (개정 감지용, 선택) |

### law_version (개정본)
| 컬럼 | 설명 |
| --- | --- |
| law_id | |
| version_label | 예: 2025-xx-xx 일부개정 |
| promulgated_on | 공포일 |
| effective_from / effective_to | 시행일 / 다음 개정 시행 전날 |
| amendment_summary | 개정 요지 |
| transitional_note | 경과조치 메모 |

### provision (조항·별표)
| 컬럼 | 설명 |
| --- | --- |
| law_version_id | |
| ref | 조항 표기 (예: `제○조 제○항 제○호`, `별표 ○ 제○호 가목`) |
| ref_sort_key | 정렬용 |
| title | 조 제목 |
| summary | 요약 (KGS Code는 원문 대신 요약) |

### check_item (판정 항목 카탈로그) ★ "판정 불가 – 기준 미등록"의 기준점
엔진이 **반드시 답해야 하는 질문** 목록. 예: "고압가스법 적용 여부", "1종 보호시설과의 안전거리", "방폭 위험장소 구분", "매설깊이".

| 컬럼 | 설명 |
| --- | --- |
| code | 고정 키. 예: `APPLY.HPGSA`, `DIST.PROTECTED_1`, `EX.ZONE`, `BURIED.DEPTH` |
| name | 화면 표시명 |
| category | `적용법령` `안전거리` `이격거리` `방폭` `매설` `재질` `두께` `안전장치` `환기` `접지` `소방` `절차` |
| target_scope | 대상: `site` `equipment` `piping` `fluid_stream` + 세부 종류 조건(AST) |
| result_kind | `boolean`(적용/비적용) `quantity`(수치 요구) `enum`(Zone 등) `text`(서술 요구) |
| combine_rule | 기준 여러 개가 맞을 때: `max`(거리·깊이) `min` `all`(요구사항 모두) `most_specific` |
| law_id | 주로 관련된 법령 (필터용) |

### criterion (기준 레코드) ★ 핵심
| 컬럼 | 설명 |
| --- | --- |
| code | 안정 키 (개정돼도 유지). 예: `HPGSA.DIST.PROT1.STORAGE` |
| check_item_id | 어느 질문에 답하는 기준인가 |
| law_id, law_version_id, provision_id | 법령명 · 개정본 · 조항(별표) |
| tech_code | 기술기준 번호 (예: KGS Code 번호와 절, KOSHA GUIDE 번호) |
| effective_from / effective_to | 이 기준의 시행 기간 |
| amended_on | 개정일 |
| condition | **적용조건 (jsonb, 조건식 AST)** — `03_판정엔진.md` |
| condition_text | 사람이 읽는 조건 설명 (자동 생성 + 수정 가능) |
| outcome | **결과 (jsonb)**: 적용/비적용, 상수 값, 구간표, 계산식 |
| value_display / unit | 대표 값과 단위 (목록 표시용) |
| polarity | `positive`(적용·요구) `negative`(명시적 비적용·제외) |
| priority | 같은 항목 내 우선순위 |
| source_url | 출처 |
| verification_status | `미검증` `검증완료` `재검증필요` `폐기` |
| verified_by / verified_at | 검증자 / 검증일 |
| revision_no | 개정 번호 (수정마다 +1) |
| notes | 해석 메모, 질의회신 근거 등 |

제약: `verification_status='검증완료'`로 바꾸는 사람 ≠ 마지막 수정자. 수정되면 자동으로 `재검증필요`로 돌아간다(트리거).

### criterion_revision (개정 이력)
`criterion`이 바뀔 때마다 트리거가 **이전 행 전체를 jsonb로** 보관. 컬럼: `criterion_id, revision_no, snapshot(jsonb), change_reason, changed_by, changed_at`. 판정 결과는 `criterion_id + revision_no`를 참조하므로 과거 판정 근거를 언제든 재현할 수 있다.

### criterion_relation (법령 간 관계)
| 컬럼 | 설명 |
| --- | --- |
| from_criterion_id / to_criterion_id | 또는 check_item 단위 (`from_check_item_id`) |
| relation | `excludes`(A가 적용되면 B 적용 제외) `overrides`(A가 B 값을 대체) `requires`(A이면 B도 판정) |
| condition | 관계가 성립하는 추가 조건 (AST, 선택) |
| provision_id | 근거 조항 (예: 적용 제외 조항) |
| verification_status 외 검증 필드 | criterion과 동일 |

### criterion_test_case
관리자가 기준마다 입력 사례와 기대 결과를 등록 → 저장·검증 전에 자동 실행. `criterion_id, name, input_facts(jsonb), expected(jsonb)`.

### fact_definition (사실 키 사전)
조건식이 참조할 수 있는 변수의 **등록부**. 등록되지 않은 키는 조건식에 쓸 수 없다(오타 방지).

| 컬럼 | 설명 |
| --- | --- |
| key | 예: `fluid.pressure_g`, `fluid.temperature`, `equip.type`, `install.indoor`, `site.sum_storage_mass` |
| data_type | `number` `quantity` `boolean` `enum` `text` `set` |
| dimension | `pressure` `temperature` `mass` `volume` `length` `flow` 등 (quantity일 때) |
| canonical_unit | `MPa`, `℃`, `kg`, `m³`, `m` … |
| enum_values | enum일 때 허용값 |
| derivation | 입력에서 어떻게 계산되는지 (예: 절대압 → 게이지압 변환, 사업장 합산) |
| label_ko | 화면 표시명 |

### unit / unit_conversion
단위와 환산식(배수·오프셋). 예: `kPa→MPa ×0.001`, `bar→MPa ×0.1`, `K→℃ −273.15`. 게이지/절대 변환은 대기압 값을 **설정값(DB)**으로 둔다.

### substance (물질)
`name_ko, name_en, synonyms[], cas_no, formula, molar_mass, is_mixture`.

### substance_property (물성)
`substance_id, property_key(LEL, UEL, 인화점, 끓는점, 발화점, 증기밀도, 폭발등급/가스그룹, 온도등급, 독성 지표 …), value, unit, condition_text, source, verification_status, verified_by, verified_at`.

### substance_classification (법령별 분류)
물질이 법령상 무엇에 해당하는지. `substance_id, law_id, provision_id, class_code(예: 가연성가스, 독성가스, 위험물 제○류 ○○, 유해화학물질-사고대비물질, PSM 대상물질), concentration_condition(AST, 예: 함량 ○% 이상), verification 필드`.

### equipment_type / attribute_definition (설비·배관 종류와 입력 항목)
설비 종류를 코드 수정 없이 추가하기 위한 테이블.
- `equipment_type`: `code, name, category(equipment|piping), parent_code` — 예: 설비 > 저장탱크 > 지상식 저장탱크
- `attribute_definition`: `equipment_type_id, fact_key, required, input_widget, help_text` — 종류별 입력 폼(설치조건 포함)이 이 테이블로 만들어진다.

### authority_type (관할기관 유형)
`code, name(시·도지사, 시장·군수·구청장, 한국가스안전공사, 소방본부/소방서, 지방고용노동관서, 안전보건공단, 지방환경관서, 화학물질안전원 …), note`.

### procedure_template (인허가 절차 템플릿)
| 컬럼 | 설명 |
| --- | --- |
| code / name | 예: 고압가스 제조허가, 완성검사, 공정안전보고서 제출·심사 |
| kind | `허가` `신고` `승인` `등록` `기술검토` `심사` `검사` `보고` |
| law_id, provision_id | 근거 |
| authority_type_id | 관할기관 유형 |
| applicability | 이 절차가 필요한 조건 (AST) — 보통 판정 결과를 참조 (`result.APPLY.HPGSA = true` 등) |
| anchor | 기한 기준점: `착공` `설치공사 착공` `사용개시` `시운전` `다른 절차 승인` 등 |
| deadline_rule | 법정 제출기한 (jsonb): `{anchor, offset_days, direction:'before', day_count:'calendar'\|'business'}` |
| processing_rule | 법정 처리기간 (jsonb): `{days, day_count, extendable_days, supplement_excluded:true}` |
| applicant_role | `발주처(사업자)` `시공사` `설계자` 등 |
| verification 필드 | criterion과 동일 |

`deadline_rule`, `processing_rule`의 숫자도 **기준 데이터**다. 값이 비어 있으면 일정 화면에 "기한 산정 불가 – 기준 미등록"으로 표시한다.

### procedure_dependency
`procedure_template_id, depends_on_template_id, type(finish_to_start 등), lag_rule, note` — 예: 기술검토 완료 → 허가 신청.

### document_template (필수 제출서류)
`procedure_template_id, name, form_ref(서식 번호), provision_id, required_condition(AST, 선택), prepared_by(발주처/당사/제작사), note`.

### inspection_template (검사)
`procedure_template_id, kind(중간검사, 시공감리, 완성검사, 사용전검사 …), trigger(공정 마일스톤 + 오프셋), predecessor_inspection_id, authority_type_id, provision_id, verification 필드`.

### holiday (공휴일 달력)
`date, name, is_substitute`. 근무일 계산에 사용. 관리자가 연 1회 등록.

---

## 2.2 ERD — B. 프로젝트·설계

```mermaid
erDiagram
  project ||--o{ project_member : "멤버"
  project ||--o{ site : "사업장"
  site ||--o{ fluid_stream : "유체"
  site ||--o{ equipment : "설비/배관"
  site ||--o{ surrounding_object : "보호시설·화기 등"
  fluid_stream ||--o{ fluid_component : "성분"
  fluid_component }o--|| substance : ""
  equipment }o--o| fluid_stream : "취급 유체"
  equipment }o--|| equipment_type : ""
  site ||--o{ assessment_run : "판정 실행"
  assessment_run ||--o{ assessment_result : "결과"
  assessment_result }o--|| check_item : ""
  assessment_result }o--o| criterion_revision : "근거 버전"
  assessment_run ||--o{ requirement_doc : "요구조건서"
  requirement_doc ||--o{ approval_step : "검토·승인"
```

### project
| 컬럼 | 설명 |
| --- | --- |
| name, code | 프로젝트명, 사내 코드 |
| client_name | 발주처 |
| location_address, sido, sigungu | 위치 |
| land_use_zone | 용도지역 |
| plant_type | 공장 종류 (자유 입력 + 분류) |
| overall_start_date | 전체 착공일 |
| reference_date | 판정 기준일 (기본: 오늘. 어느 시행 법령을 쓸지 결정) |
| supplement_buffer_days | 보완 대비 여유일 (일정 역산에 사용) |
| status | `준비` `진행` `완료` `보류` |

프로젝트 정보를 수정해도 하위 데이터는 그대로다. 단, 위치·용도지역·기준일이 바뀌면 기존 판정 결과에 **"입력 변경됨 – 재판정 필요"** 표시.

### project_member
`project_id, user_id, role(프로젝트관리자/설계담당/인허가담당/조회자)`.

### site (사업장·사업소)
| 컬럼 | 설명 |
| --- | --- |
| project_id | |
| name | 예: ○○공장 |
| is_existing | 발주처 기존 사업장 여부 (증설) |
| applicant_name | 인허가 신청인 (보통 발주처 법인) |
| business_types | 사업 형태 (다중): 제조, 저장, 판매, 사용 … — 법령별로 의미가 달라 `law_id`와 쌍으로 저장 |
| existing_permits | 이미 받은 허가 목록 (jsonb, 증설 시 변경허가 판단용) |

### fluid_stream (프로젝트 유체)
| 컬럼 | 설명 |
| --- | --- |
| site_id, name | 예: 원료 암모니아 |
| phase | 기체/액체/액화가스/2상 |
| pressure_value, pressure_unit, pressure_basis(`gauge`\|`absolute`), pressure_g_mpa | 압력 |
| temperature_value, temperature_unit, temperature_c | 온도 |
| is_mixture | 혼합물 여부 |

### fluid_component
`fluid_stream_id, substance_id, concentration_value, concentration_unit(wt%, vol%, mol%)`.

### equipment (설비·배관 공통)
| 컬럼 | 설명 |
| --- | --- |
| site_id, tag_no, name | |
| equipment_type_id | 세부 종류 |
| status | `신규` `기존` `변경` `철거` |
| fluid_stream_id | 취급 유체 |
| storage_qty_value / unit / storage_qty_si | 저장량 |
| handling_qty_value / unit / basis(`1일`, `시간당`, `1회`) | 취급량 |
| design_pressure…, design_temperature… | 설계 조건 |
| install_attrs | 설치조건 등 종류별 항목 (jsonb, `attribute_definition` 기준 검증): 옥내/옥외, 지상/매설, 방류둑 유무 … |
| piping_attrs | 배관: 호칭경, 길이, 매설 구간, 도로 하부 여부 … |
| layout | 개념도용 위치 (x, y, 크기) — 선택 |
| work_package_id | 실행 모듈 개별 공사와 연결 (선택) |

### surrounding_object (주변 대상물)
`site_id, kind(1종 보호시설, 2종 보호시설, 화기시설, 인접 설비, 지하매설물, 부지경계, 도로 …), name, actual_distance_m, layout, note`. 실제 거리를 넣으면 요구 거리와 비교해 **위반 여부**까지 표시.

### assessment_run (판정 실행)
| 컬럼 | 설명 |
| --- | --- |
| site_id | |
| reference_date | 사용한 기준일 |
| engine_version | 엔진 버전 |
| input_snapshot | 판정 시점 입력 전체 (jsonb) |
| criteria_snapshot_hash | 사용한 기준 레코드 버전들의 해시 |
| kind | `미리보기` `확정` |

### assessment_result (판정 결과)
| 컬럼 | 설명 |
| --- | --- |
| run_id | |
| target_type / target_id | site · equipment · fluid_stream |
| check_item_id | |
| status | `적용` `비적용` `요구사항` `적용제외` `판정불가_기준미등록` `판정불가_입력부족` `판정불가_혼합물` `확인필요` |
| value / unit / value_text | 요구 수치 (예: 거리, 깊이, Zone) |
| criterion_id / criterion_revision_no | 근거 기준과 그 버전 (여러 개면 `assessment_result_basis` 자식 테이블) |
| trace | 평가 과정 (jsonb): 어떤 사실이 어떤 기준값과 비교됐는지 |
| has_unverified_basis | 근거 중 미검증 포함 여부 → 화면 경고 |
| missing_facts | 입력 부족 시 필요한 입력 키 목록 |
| user_decision | 사용자 확정/이의 (`확정` `이의`) + `decision_note` + `decided_by` |
| compliance | 실제 거리 등이 있을 때 `충족` `위반` `미확인` |

### requirement_doc (설계 요구조건서)
`run_id, version, status(작성중/검토중/승인/폐기), title, issued_on, pdf_path`. 승인되면 해당 run과 결과는 수정할 수 없다(트리거로 잠금).

### approval_step
`requirement_doc_id(또는 다른 대상), step(작성/검토/승인), assignee, decided_at, decision, comment`. 프로젝트 설정에서 검토·승인 단계 생략 가능.

---

## 2.3 ERD — C. 실행

```mermaid
erDiagram
  project ||--o{ work_package : "개별 인허가 대상 공사"
  work_package ||--o{ milestone : "주요 공정일"
  work_package ||--o{ permit_case : "인허가 건"
  permit_case }o--|| procedure_template : ""
  permit_case }o--o| assessment_result : "도출 근거"
  permit_case ||--o{ permit_case_dependency : "선행"
  permit_case ||--o{ submission_document : "제출서류"
  submission_document ||--o{ document_file : "첨부 버전"
  submission_document ||--o{ status_history : "상태 이력"
  permit_case ||--o{ inspection : "검사"
  inspection ||--o{ inspection : "선행 검사"
  inspection }o--o| milestone : "실시 시점 기준"
```

### work_package (개별 인허가 대상 공사)
`project_id, site_id, name(예: 암모니아 저장탱크 설치공사), start_date(개별 착공일), linked_equipment_ids[], note`. 착공일을 바꾸면 하위 일정 전부 재계산.

### milestone (주요 공정일)
`work_package_id, kind(착공, 기초공사, 설비 반입, 설치 완료, 기계적 완료, 시운전, 사용개시 …), planned_date, actual_date`.

### permit_case (인허가 건)
| 컬럼 | 설명 |
| --- | --- |
| project_id, work_package_id | |
| procedure_template_id | 어떤 절차인가 |
| source | `자동도출` `수동추가` |
| derived_from_result_id | 어떤 판정 결과로 도출됐는지 |
| authority_name | 실제 관할기관명 (예: ○○시청 ○○과) |
| applicant_name | 신청인 |
| status | `미착수` `작성중` `제출` `보완요청` `보완제출` `승인` `반려` `불필요(사유)` |
| submitted_on, approved_on | 실제 일자 |
| **계산 필드** (스케줄러가 저장) | |
| need_by | 승인이 필요한 날 (기준 공정일 − 선행 리드타임) |
| latest_submit_on | 늦어도 제출해야 하는 날 (need_by − 처리기간 − 보완 여유) |
| legal_deadline | 법정 제출기한 (법에 "착공 ○일 전까지" 등이 있을 때) |
| expected_approval_on | 예상 승인일 (실제 제출일 + 처리기간 + 보완 소요) |
| risk | `정상` `주의` `초과` `산정불가` |
| risk_reasons | 위험 사유 목록 (jsonb) |
| calc_basis | 계산에 쓴 규칙과 버전 (jsonb) |

### permit_case_dependency
템플릿의 선후행을 복사한 인스턴스 + 수동 추가. `permit_case_id, depends_on_id, type, lag_days`.

### submission_document (제출서류)
`permit_case_id, document_template_id(없으면 수동), name, status(준비/제출/보완/승인), owner(담당자), due_on, note`.

### document_file (첨부 파일 버전)
`submission_document_id, storage_path, file_name, size, sha256, version_no, uploaded_by, uploaded_at`. 삭제는 논리 삭제만.

### status_history
`entity_type, entity_id, from_status, to_status, changed_by, changed_at, comment` — 서류·인허가 건 공통.

### inspection (검사)
`permit_case_id, inspection_template_id, kind(중간검사/시공감리/완성검사/사용전검사 …), trigger_milestone_id, planned_date(계산), actual_date, result(합격/불합격/조건부), predecessor_ids[], authority_name`.

### 공통: audit_log, download_log, app_setting
- `audit_log`: 테이블명, 행 id, 변경 전후 jsonb, 사용자, 시각
- `download_log`: 파일, 사용자, 시각, IP
- `app_setting`: 대기압 기준값, 주의 경고 기준일(예: 제출 마감 ○일 전부터 주의) 등. **판정용 법정 수치는 여기 두지 않는다** (모두 criterion).

---

## 2.4 설계 ↔ 실행 데이터 연결

| 방향 | 방식 |
| --- | --- |
| 설계 → 실행 | 확정 판정 결과(`assessment_result`)에서 `procedure_template.applicability`가 참인 절차를 `permit_case`로 생성. 설비는 `work_package`에 묶음 |
| 실행 단독 사용 | 실행 모듈에서 유체·설비를 직접 등록 → 같은 `fluid_stream`, `equipment` 테이블에 저장 (설계 모듈에서도 그대로 보임) |
| 실행 → 설계 | 인허가 협의 중 관할기관 요구로 바뀐 조건(예: 이격거리 추가 요구)을 `permit_case`의 메모 → 설계 모듈 "협의 반영 요구사항"으로 표시 |
| 변경 감지 | 설비·유체가 바뀌면 관련 판정 결과와 인허가 건에 "재판정 필요" 표시. 자동으로 지우거나 새로 만들지 않고 사용자에게 차이를 보여준다 |
