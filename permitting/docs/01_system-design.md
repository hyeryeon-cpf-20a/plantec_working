# PLANTEC Permitting System — 시스템 설계서

플랜텍 인허가 통합관리 시스템 · v0.1.0

| 문서 | 내용 |
|---|---|
| 01_system-design.md (본 문서) | 1. 시스템 아키텍처 · 2. DB 관계도 · 3. 화면 구성도 · 4. 설계↔실행 연계 구조 · 5. 기술 스택 · 8. 단계별 구현 범위 |
| [02_field-definitions.md](02_field-definitions.md) | 6. DB별 필드 정의서 (스키마에서 자동 생성) |
| [`templates/`](../templates) | 7. Excel Import Template (전체 / DB별) |
| [03_operation-guide.md](03_operation-guide.md) | 운영·법령 DB 구축 절차 |
| [04_install-guide.md](04_install-guide.md) | 사내 서버 설치 (Windows / Linux / Docker, 오프라인 패키지) |

---

## 1. 전체 시스템 아키텍처

```mermaid
flowchart LR
  subgraph Client["사내 PC 브라우저 (React SPA)"]
    UI1[프로젝트 관리] --- UI2[Engineering 설계]
    UI2 --- UI3[Execution 실행]
    UI3 --- UI4[Database 관리]
    UI4 --- UI5[Report / Settings]
  end

  subgraph Server["사내 서버 / 로컬 PC (Node.js · Express)"]
    API[REST API /api] --> AUTH[인증 · 권한<br/>프로젝트별 접근권한]
    API --> PRJ[프로젝트 · 설계 · 실행 업무 서비스]
    API --> MDB[Master DB 관리<br/>Import/Export · 버전]
    API --> RPT[결과물 출력<br/>Excel / PDF]
    PRJ --> ENG[[판정 엔진<br/>Rule Engine 3치 논리]]
    PRJ --> SCH[[일정 산정 엔진<br/>달력일/영업일 · 선후행]]
    ENG --> EXPR[(조건식 파서<br/>shared/expr.js)]
  end

  subgraph Storage["data/ (사내 저장소)"]
    DB[(SQLite plantec.db<br/>Master DB ⟂ 프로젝트 DB)]
    FILES[(files/<br/>첨부 원본 · Revision)]
    BK[(backups/ · law_versions/)]
  end

  Client -- "HTTP (사내망)" --> API
  PRJ --> DB
  MDB --> DB
  PRJ --> FILES
  API --> BK
  XL[[별도 조사·검증된<br/>법령 Excel/CSV]] -. 관리자 업로드 .-> MDB
```

**핵심 설계 원칙**

| 원칙 | 구현 |
|---|---|
| 외부 전송 없음 | 서버는 외부 API·AI·클라우드를 호출하지 않음. 브라우저는 동일 서버 `/api`만 호출. 첨부파일은 `data/files`에만 저장 |
| 오프라인 동작 | Node.js 내장 SQLite(`node:sqlite`) 사용, 외부 폰트·CDN 없음 |
| Master ⟂ 프로젝트 데이터 분리 | Master DB 테이블(법령·인허가 규칙)과 프로젝트 업무 테이블이 분리. 판정 시 근거를 `basis_snapshot`으로 인허가 건에 복사 보존 |
| 단일 스키마 정의 | `shared/schema.js` 하나로 DB 테이블·화면 폼·Excel Template·업로드 검증·필드 정의서를 모두 생성 |
| 판정 원칙 | 정보 부족 → "추가 정보 필요", DB 미구축 → "법령 DB 미구축", 기한 DB 없음 → "일정 산정 불가" (임의 값 생성 금지) |
| 이력 보존 | 실제 제출·승인·검사일 자동 변경 금지, Master 레코드 비활성화(삭제 아님) + rev 이력, 프로젝트 모든 변경 history 기록 |

### 1.1 판정 엔진 처리 흐름

```mermaid
flowchart TD
  A[실행 데이터<br/>유체·설비·배관·WP·사업장] --> B[컨텍스트 생성<br/>fluid / pf / asset / agg / project<br/>단위 환산 MPa·kg·m3]
  M[(PERMIT_APPLICABILITY<br/>유효: 시행일·REAL/TEST·폐기 제외)] --> C
  B --> C{규칙별 판정 단위<br/>ASSET · PROCESS · FACILITY<br/>WORK_PACKAGE · SITE · PROJECT}
  C -->|합산 SUM_BY_FLUID / SUM_ALL| D[조건식 평가<br/>TRUE / FALSE / UNKNOWN]
  D -->|TRUE| E[제외·면제 조건 PERMIT_EXEMPTION]
  D -->|UNKNOWN| F[추가 정보 필요<br/>+ 누락 변수]
  D -->|FALSE| G[적용 비대상<br/>근거만 기록]
  E --> H[신청 단위로 통합<br/>PERMIT_MASTER.application_unit<br/>중복 생성 방지]
  F --> H
  X[(PERMIT_CHANGE_RULE)] --> H
  H --> I[의제처리 PERMIT_DEEMED_APPROVAL<br/>→ 의제처리 검토]
  I --> J[법령 커버리지 LAW_COVERAGE<br/>미구축 분야 → 법령 DB 미구축]
  J --> K[판정 후보 permit_candidate<br/>담당자 검토]
  K -->|선택 반영| L[PROJECT_PERMIT 생성/갱신<br/>서류 체크리스트 · 검사 · 일정 자동 생성<br/>기존 건 삭제 없음 · 재검토 표시]
```

### 1.2 일정 산정 흐름

```mermaid
flowchart LR
  WP[Work Package 공정일<br/>착공·제작·설치·매설·시험·사용개시…] --> MS[기준일 해석<br/>연결 WP 중 가장 이른 날]
  PP[선행 인허가 승인일] --> MS
  CE[증명서 유효기간] --> MS
  DL[(PERMIT_DEADLINE<br/>기준일 ∓ N일<br/>달력일/영업일<br/>SUBMIT/APPROVE)] --> LD[법정 제출기한 / 승인 필요일]
  MS --> LD
  PT[(PERMIT_PROCESSING_TIME<br/>법정 처리기간)] --> LS[승인 필요일 − 처리기간 − 예상 보완<br/>= 최종 제출 가능일]
  LD --> LS
  LS --> IT[내부 목표 제출일<br/>= 법정 한계 − 내부 여유일]
  IT --> PR[서류 준비 · 내부 검토 기간<br/>회사 기준]
  IT --> AT[승인 예상일<br/>= 제출(실제/목표) + 처리기간 + 보완]
  LD -.없음.-> NA[일정 산정 불가<br/>임의 날짜 생성 안 함]
```

---

## 2. DB 관계도

### 2.1 Master DB (공통 법령 DB)

```mermaid
erDiagram
  LAW_DB ||--o{ LAW_DB : parent_law_id
  LAW_DB ||--o{ PERMIT_MASTER : law_id
  LAW_DB ||--o{ DESIGN_REQ_DB : law_id
  LAW_DB ||--o{ LAW_COVERAGE : law_id
  PERMIT_AUTHORITY ||--o{ PERMIT_MASTER : authority_code
  PERMIT_AUTHORITY ||--o{ PERMIT_INSPECTION : inspection_body
  PERMIT_MASTER ||--o{ PERMIT_APPLICABILITY : permit_code
  PERMIT_MASTER ||--o{ PERMIT_EXEMPTION : permit_code
  PERMIT_MASTER ||--o{ PERMIT_DEADLINE : permit_code
  PERMIT_MASTER ||--o{ PERMIT_PROCESSING_TIME : permit_code
  PERMIT_MASTER ||--o{ PERMIT_DOCUMENT : permit_code
  PERMIT_MASTER ||--o{ PERMIT_INSPECTION : permit_code
  PERMIT_MASTER ||--o{ PERMIT_CHANGE_RULE : "base / change"
  PERMIT_MASTER ||--o{ PERMIT_DEEMED_APPROVAL : "host / deemed"
  PERMIT_MASTER ||--o{ PERMIT_SEQUENCE : "pred / succ"
  FLUID_DB { text fluid_code PK }
  EQUIPMENT_DB { text equip_type_code PK }
  PIPING_DB { text pipe_type_code PK }
  FACILITY_MASTER { text facility_code PK }
  HOLIDAY { date holiday_date PK }
  SOURCE_HISTORY { text history_id PK }
```

모든 Master 테이블 공통 컬럼: `data_class`(REAL/TEST) · `verification_status` · `source_ref` · `effective_date` · `expiry_date` · `remarks` · `_rev` · `_active` · `_updated_at/_by` · `_import_id`
이력: `master_history`(레코드별 rev 이력), `import_job`(업로드 검증·반영), `law_version`(전체 스냅샷)

### 2.2 프로젝트 업무 DB

```mermaid
erDiagram
  PROJECT_MASTER ||--o{ project_members : ""
  users ||--o{ project_members : ""
  PROJECT_MASTER ||--o{ p_fluid : "module ENG/EXE"
  PROJECT_MASTER ||--o{ p_asset : "module ENG/EXE"
  p_fluid ||--o{ p_asset : fluid_id
  PROJECT_MASTER ||--o{ eng_requirement : ""
  p_asset ||--o{ eng_requirement : "설계 요구조건"
  PROJECT_MASTER ||--o{ WORK_PACKAGE : ""
  WORK_PACKAGE ||--o{ WORK_PACKAGE_ASSET : ""
  p_asset ||--o{ WORK_PACKAGE_ASSET : ""
  p_asset ||--o{ DESIGN_EXE_MAPPING : "design_id / exe_id"
  PROJECT_MASTER ||--o{ determination_run : ""
  determination_run ||--o{ permit_candidate : ""
  PROJECT_MASTER ||--o{ PROJECT_PERMIT : ""
  PROJECT_PERMIT ||--o{ PERMIT_ASSET_MAPPING : ""
  p_asset ||--o{ PERMIT_ASSET_MAPPING : ""
  PROJECT_PERMIT ||--o{ permit_wp : "여러 WP ↔ 하나의 인허가"
  WORK_PACKAGE ||--o{ permit_wp : ""
  PROJECT_PERMIT ||--o{ PROJECT_PERMIT : deemed_by_permit_id
  PROJECT_PERMIT ||--o{ permit_doc_item : "제출서류 체크리스트"
  PROJECT_PERMIT ||--o{ PROJECT_INSPECTION : ""
  PROJECT_PERMIT ||--o{ PERMIT_SUPPLEMENT : ""
  PERMIT_SUPPLEMENT ||--o{ PERMIT_SUPPLEMENT : parent_id
  PROJECT_PERMIT ||--o{ PERMIT_CERTIFICATE : ""
  PROJECT_PERMIT ||--o{ PROJECT_SCHEDULE_change : "변경 전/후"
  PROJECT_MASTER ||--o{ PROJECT_DOCUMENT : "공통 문서함 / 항목 첨부"
  PROJECT_DOCUMENT ||--o{ DOCUMENT_REVISION : ""
  PROJECT_DOCUMENT ||--o{ DOCUMENT_MAPPING : "doc_link"
  permit_doc_item ||--o{ DOCUMENT_MAPPING : "entity DOC_ITEM"
  PROJECT_INSPECTION ||--o{ DOCUMENT_MAPPING : "entity INSPECTION"
  PERMIT_SUPPLEMENT ||--o{ DOCUMENT_MAPPING : "entity SUPPLEMENT"
  PERMIT_CERTIFICATE ||--o{ DOCUMENT_MAPPING : "entity CERTIFICATE"
  PROJECT_MASTER ||--o{ PERMIT_HISTORY : "history"
```

### 2.3 요구사항 DB 명칭 ↔ 구현 테이블

| 요구 DB 명칭 | 구현 | 비고 |
|---|---|---|
| PROJECT_MASTER | `projects` | Project ID 자동 부여 (PJ-YYYY-NNNN), 불변 |
| WORK_PACKAGE / WORK_PACKAGE_ASSET | `work_package` / `wp_asset` | WP별 공정일 18종 |
| FACILITY_MASTER | `FACILITY_MASTER` | Master |
| PERMIT_MASTER ~ PERMIT_AUTHORITY | 동일 이름 Master 테이블 | Excel Import 대상 |
| PROJECT_PERMIT / PROJECT_SCHEDULE | `project_permit` (계획·실제 일정 컬럼 포함) + `schedule_change` | 일정 변경 전/후 기록 |
| PERMIT_ASSET_MAPPING | `permit_asset` (+ `permit_wp`) | 하나의 설비 ↔ 여러 인허가, 여러 설비 ↔ 하나의 인허가 |
| PROJECT_DOCUMENT / DOCUMENT_REVISION / DOCUMENT_MAPPING | `project_document` / `document_revision` / `doc_link` | 제출 당시 Revision `submitted_rev_id` 보존 |
| PERMIT_SUPPLEMENT / PROJECT_INSPECTION / PERMIT_CERTIFICATE | 동일 | |
| DESIGN_EXE_MAPPING | `design_exe_mapping` | 불러온 시점 스냅샷 + diff |
| PERMIT_HISTORY | `history` | 모든 엔터티 변경 이력 |
| LAW_COVERAGE / SOURCE_HISTORY | 동일 (Master) | |
| (추가) | `permit_doc_item`, `determination_run`, `permit_candidate`, `eng_requirement`, `master_history`, `import_job`, `law_version`, `HOLIDAY` | |

---

## 3. 화면 구성도

```mermaid
flowchart TD
  L[로그인] --> PL[프로젝트 관리<br/>카드/테이블 · 검색 · 정렬 · 필터 · 신규 · 보관]
  PL --> PH[프로젝트 선택<br/>Engineering / Execution 선택]
  PH --> SB{{좌측 사이드바 · 상단 프로젝트 전환 · 설계/실행 탭}}
  SB --> P1[Project<br/>개요 · 설정 · 공통 문서함]
  SB --> E[Engineering<br/>Dashboard · 유체 · 설비 · 배관 · 설치환경<br/>법적 요구조건 · 안전/이격거리 · 방폭 · 매설배관 · 기타 · DRS]
  SB --> X[Execution<br/>Dashboard · WP · 설계 불러오기 · 신규 등록 · 판정 결과<br/>Master List · Schedule · 제출서류 · 검사·감리 · 보완 · 허가증 · 미완료]
  SB --> D[Database<br/>Fluid · Equipment · Piping · Law · Design Req · Permit · Deadline<br/>Document · Inspection · Rule Engine · 법령 조사 현황 · Import/Export]
  SB --> R[Report<br/>DRS · Permit Master · Schedule · Checklist · Inspection Plan<br/>Outstanding · Completion Register]
  SB --> S[Settings<br/>사용자 · 프로그램 설정 · 백업/복구]
```

### 3.1 실행 Dashboard (요구사항 15장 화면 순서)

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ 상단: 프로젝트명 | 프로젝트 전환 | WP 선택 | 공사명 | 프로젝트 착공일 | 인허가 대상    │
│       공사 착공일 | 공사 완료예정일 | 담당자 | [설계 데이터 불러오기][신규 등록][일정 수정] │
├──────────────────────────────────────────────────────────────────────────────┤
│ 요약 KPI: 전체 대상 | 미확정 | 미착수 | 서류 준비 중 | 제출 완료 | 승인 완료 | 보완요청  │
│          기한 임박 | 기한 초과 | 검사 대기 | 검사 완료 | 착공 제한/Hold | 산정 불가    │
├──────────────────────────────────────────────────────────────────────────────┤
│ 중앙: 인허가 통합 Gantt (월/주/일) — WP 행(공사기간·착공·사용개시) + 인허가 행       │
│       서류 준비 ▒ | 내부 검토 ▓ | 기관 심사 █ | ◆내부목표 ◆법정기한 ◆승인필요 ◆승인   │
│       ● 검사 / ● Hold Point | │착공일 | 오늘선 — 클릭 시 상세                         │
├──────────────────────────────────────────────────────────────────────────────┤
│ 하단: 인허가 카드(펼침) — 기본정보 | 법적 근거·적용조건 | 제출기한·일정 | 제출서류      │
│       | 진행상태 | 보완요청 | 검사·감리 | 허가증·증명서 | 변경 이력                   │
└──────────────────────────────────────────────────────────────────────────────┘
```

상태 색상: 완료=녹색, 진행 중=파란색, 기한 임박=주황색, 지연·부적합=빨간색, 미착수=회색 (항상 상태명 병기). TEST 데이터 기반 결과는 점선 주황 "TEST" 배지.

---

## 4. 설계 ↔ 실행 데이터 연계 구조

```mermaid
sequenceDiagram
  participant ENG as 설계 모듈 (module=ENG)
  participant MAP as DESIGN_EXE_MAPPING
  participant EXE as 실행 모듈 (module=EXE)
  participant RE as 판정 엔진
  participant PP as PROJECT_PERMIT

  ENG->>ENG: 유체·설비·배관 등록 → 법적 요구조건 도출<br/>(design_laws, 요구조건 요약 저장)
  EXE->>ENG: 설계 데이터 불러오기 (전체/선택)
  ENG-->>EXE: 복사 (고유 ID 연동, 유체 자동 동반)
  EXE->>MAP: design_id ↔ exe_id + 불러온 시점 스냅샷
  Note over EXE: WP 착공일·공정일 별도 입력
  EXE->>RE: 판정 실행 (설계 단계 법령 목록은 참고만, 재판정)
  RE->>PP: 담당자 검토 후 반영
  ENG->>ENG: 설계 변경 (예: 저장량 25→40 ton)
  ENG->>MAP: 스냅샷 비교 → DESIGN_CHANGED + diff
  MAP-->>EXE: 실행 Dashboard·불러오기 화면에 변경 표시
  EXE->>MAP: 담당자 "변경 반영"
  MAP->>EXE: 실행 데이터 갱신 (변경 필드 이력 기록)
  MAP->>PP: 관련 인허가 needs_review=1<br/>(승인·검사 이력은 삭제하지 않음)
```

- 연계 키: `p_asset.design_ref_id`, `design_exe_mapping(entity, design_id, exe_id)`
- 비교 대상 필드: `engine.js`의 `FLUID_SYNC_FIELDS`, `ASSET_SYNC_FIELDS`
- 설계 삭제 시 `DESIGN_DELETED` 표시 — 실행 데이터는 유지, 담당자 확인
- 방식 B(신규 등록)로 만든 실행 데이터는 매핑 없이 독립 관리 (동일 공통 Fluid/Equipment/Law DB 사용)

---

## 5. 기술 스택

| 구분 | 선택 | 이유 |
|---|---|---|
| 런타임 | Node.js ≥ 22.13 | 내장 SQLite(`node:sqlite`) — 네이티브 빌드·외부 DB 서버 불필요 |
| 서버 | Express 5, Multer(파일 업로드), ExcelJS(xlsx), adm-zip(백업) | 오프라인 동작, 사내 서버 1대 또는 PC 로컬 실행 |
| DB | SQLite (WAL) 단일 파일 `data/plantec.db` | 백업·이관 용이. 향후 PostgreSQL 전환 시 `server/db.js`만 교체 |
| 클라이언트 | React 19 + TypeScript + Vite | 정적 빌드(`dist/`)를 서버가 함께 제공, CDN·외부 폰트 미사용 |
| 차트 | 자체 구현 Gantt (DOM) | 외부 라이브러리 의존 없이 월/주/일 전환 |
| 공용 로직 | `shared/` (스키마·조건식·날짜) | 서버·클라이언트가 동일 정의 사용 |
| PDF | 브라우저 인쇄(A4 가로) → PDF 저장 | 한글 폰트 임베딩 문제 없음 |
| 인증 | scrypt 해시 + 세션 토큰, 역할(ADMIN/DB_ADMIN/USER/VIEWER) + 프로젝트 권한(OWNER/EDITOR/VIEWER) | |
| 테스트 | `node --test` 통합/단위 테스트 | `npm test` |

---

## 8. 개발 단계별 구현 범위 (v0.1.0 현황)

| Phase | 범위 | 상태 |
|---|---|---|
| **1. 공통 프로젝트 구조** | 프로젝트 목록(카드/테이블·검색·정렬·필터·보관)·신규 등록(Project ID 자동·불변)·설정(정보·법령 기준일·내부 기준일수·권한)·공통 문서함·공통 DB 구조·영구 저장 | ✅ 구현 |
| **2. 설계 모듈** | 유체·설비·배관·설치환경 등록, Design Requirement DB 규칙 기반 법적 요구조건·기준값 도출(안전거리·이격·방폭·매설·재질·안전장치·기타), 검토 의견/확인, DRS 출력 | ✅ 구현 (※ 이전 "설계 프로그램 요구사항" 원문의 세부 항목은 저장소에 없어 본 요구사항 기준으로 구현 — 아래 참고) |
| **3. 실행 모듈** | WP 등록·공정일·설비 연결, 설계 불러오기, 신규 등록 10단계, 판정 엔진(다법령·합산·제외/면제·변경·의제·커버리지), 일정 자동 생성(달력일/영업일·SUBMIT/APPROVE·처리기간 분리), Gantt, 제출서류 체크리스트·준비율 3종, 첨부(드래그앤드롭·Revision·교체), 검사·감리(Hold Point), 보완요청(추가 보완·영향일), 허가증·증명서 | ✅ 구현 |
| **4. 설계·실행 연계** | 설계 변경 추적·diff·반영·재검토, 공통 문서 개정 시 연결 서류 재검토 + 제출본 Rev 보존, 중복 인허가 후보·통합(보관), 사업장 단위 합산, 선후행·착공 제한·Hold Point·지연 영향 | ✅ 구현 |
| **5. DB 관리·결과물** | Master DB CRUD(비활성화·rev 이력), Excel/CSV Import(9종 검증, 오류 시 반영 차단)·Export·Template·필드 정의서, 법령 버전 스냅샷, Rule Engine 시험기, 결과물 7종 Excel/PDF, 백업·복구 | ✅ 구현 |

### 다음 단계 / 확장 후보

| 항목 | 내용 |
|---|---|
| 실제 법령 DB 구축 | `templates/`로 조사·검증 데이터 작성 → Import. LAW_COVERAGE에 분야별 조사 상태 등록 |
| 공휴일 DB | 영업일 기한 산정 전 연도별 HOLIDAY 등록 (미등록 연도는 주말만 제외하며 산정 근거에 경고 표시) |
| 정기검사·갱신 자동 일정 | 현재는 증명서 유효기간 → `CERT_EXPIRY` 기준일 및 후속 관리일 등록까지. 주기 규칙 DB 추가 시 자동 생성 확장 |
| 사내 인증 연동 | AD/LDAP SSO (현재 자체 계정) |
| 다중 사용자 대규모 운영 | PostgreSQL 전환 (`server/db.js` 계층 교체) |
| 설계 모듈 세부 요구사항 | 이전에 전달된 설계 프로그램 요구사항 원문을 받으면 항목별 대조 후 보완 |
