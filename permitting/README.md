# PLANTEC Permitting System — 플랜텍 인허가 통합관리 시스템

국내 플랜트 EPC 사업의 **법적 설계 요구조건(Engineering)** 과 **인허가·검사 절차(Execution)** 를 하나의 프로젝트 안에서 누락 없이 관리하는 사내망 전용 웹 프로그램입니다.

- **Engineering**: 유체·설비·배관·설치환경 → 법정 안전거리, 이격거리, 방폭, 매설깊이, 재질·구조, 안전장치 등 요구조건과 기준값 도출, Design Requirement Sheet
- **Execution**: Work Package별 착공일·공정일 기준 인허가 판정, 법정 제출기한/처리기간 분리 산정, Gantt, 제출서류 체크리스트·첨부, 검사·감리(Hold Point), 보완요청, 허가증 관리
- **Database**: 공통 법령 DB, Rule Engine, Excel/CSV Import(검증)·Export, 법령 버전 관리
- **Report**: Permit Master List · Schedule · Document Checklist · Inspection Plan · Outstanding · Completion Register · DRS (Excel / PDF)

> ⚠ 실제 법령 DB는 포함되어 있지 않습니다. 별도 조사·검증된 데이터를 Excel로 등록하는 구조이며, DB가 없을 때 프로그램은 "인허가 없음"이 아니라 **법령 DB 미구축 / 추가 정보 필요 / 일정 산정 불가**로 표시합니다. 기능 확인용 TEST 데이터는 가상 데이터이며 실제 법령이 아닙니다.

## 빠른 시작

```bash
cd permitting
npm install
npm run build
npm start
```

브라우저에서 http://127.0.0.1:8080 → `admin` / `admin` (첫 로그인 시 비밀번호 변경) → **Database → 전체 Master DB → TEST 샘플 프로젝트 생성**으로 전체 흐름을 확인할 수 있습니다.

개발 모드: `npm run dev:server` + `npm run dev:client` (http://localhost:5173)

## 문서

| 문서 | 내용 |
|---|---|
| [docs/01_system-design.md](docs/01_system-design.md) | 시스템 아키텍처, DB 관계도, 화면 구성도, 설계↔실행 연계, 기술 스택, 단계별 구현 범위 |
| [docs/02_field-definitions.md](docs/02_field-definitions.md) | DB별 필드 정의서 (자동 생성) |
| [templates/](templates) | Excel Import Template (전체 / DB별) |
| [docs/03_operation-guide.md](docs/03_operation-guide.md) | 설치·권한·법령 DB 구축·백업·보안 |

## 폴더 구조

```
permitting/
├─ shared/        스키마 레지스트리(schema.js) · 조건식 엔진(expr.js) · 날짜(dates.js) · 화면 필드(projectSchema.js)
├─ server/        Express API · SQLite · 판정/일정 엔진(engine.js) · Import(importer.js) · 테스트 데이터
│  └─ routes/     projects · execution · files · master · reports · system
├─ client/src/    React 화면 (pages/project, eng, exe, db, report, settings)
├─ docs/ templates/ scripts/ test/
└─ data/          (실행 시 생성, git 제외) plantec.db · files/ · backups/ · law_versions/
```
