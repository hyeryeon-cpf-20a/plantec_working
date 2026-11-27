# 운영 가이드

## 1. 설치 (사내 서버 또는 PC)

> 회사 전체가 사용하는 서버 설치는 **[04_install-guide.md](04_install-guide.md)** 를 따르세요 (설치 스크립트·자동 실행·방화벽·자동 백업). 아래는 수동 실행 방법입니다.

요구사항: Node.js 22.13 이상 (인터넷은 최초 `npm install` 시에만 필요. 사내 npm 미러 사용 가능)

```bash
cd permitting
npm install
npm run build        # 화면 빌드 → dist/
npm start            # http://127.0.0.1:8080
```

| 환경변수 | 기본값 | 설명 |
|---|---|---|
| `PORT` | 8080 | 포트 |
| `HOST` | 127.0.0.1 | 사내망 공유 시 `0.0.0.0` |
| `PLANTEC_DATA_DIR` | `permitting/data` | DB·첨부파일·백업 저장 위치 (사내 저장소 경로 지정) |
| `PLANTEC_MAX_UPLOAD_MB` | 500 | 첨부파일 최대 크기 |

최초 실행 시 관리자 계정 `admin / admin`이 생성되며, 첫 로그인 때 비밀번호 변경이 강제됩니다.

오프라인 설치: 인터넷 가능한 PC에서 `npm install && npm run build` 후 `permitting/` 폴더(node_modules, dist 포함)를 통째로 사내 서버에 복사하면 됩니다.

## 2. 사용자 · 권한

| 시스템 권한 | 가능 작업 |
|---|---|
| ADMIN | 전체 프로젝트 접근, 사용자 관리, 백업/복구, Master DB |
| DB_ADMIN | Master(법령) DB 등록·수정·Import, 버전 관리 |
| USER | 권한 받은 프로젝트의 업무 데이터 |
| VIEWER | 조회만 |

프로젝트별 권한: OWNER(설정·권한·보관) / EDITOR(등록·수정) / VIEWER(조회). 프로젝트 생성자는 자동 OWNER.

## 3. 실제 법령 DB 구축 절차

1. **Database → Excel Import / Export → 전체 DB Import Template** 다운로드 (또는 `templates/` 폴더).
2. GUIDE · FIELDS 시트와 `docs/02_field-definitions.md`를 참고하여 조사·검증된 데이터만 작성.
   - `data_class = REAL`, `verification_status`, `source_ref`(공식 출처), `effective_date`(시행일) 필수 관리.
   - 확인되지 않은 법정 기한·처리기간은 **입력하지 않음** → 프로그램은 "일정 산정 불가"로 표시.
3. 조사 범위를 **LAW_COVERAGE**에 분야별로 등록 (`미조사/조사 중/구축 중` → 판정 시 "법령 DB 미구축" 경고).
4. 업로드 → 검증 결과 확인 → 오류 0건일 때 **DB 반영**.
5. 반영 후 **법령 버전 관리 → 현재 DB 버전 저장**으로 스냅샷 보존.
6. 각 프로젝트 **실행 Dashboard → 판정 실행** → 결과 검토 후 반영.

권장 등록 순서(참조 관계): LAW_DB → PERMIT_AUTHORITY → FLUID/EQUIPMENT/PIPING/FACILITY → PERMIT_MASTER → 나머지 규칙 DB. 한 파일에 여러 시트로 올리면 자동으로 순서가 정렬됩니다.

## 4. 테스트 데이터

**Database → 전체 Master DB → 테스트 데이터** 에서 가상 법령 데이터 등록 및 샘플 프로젝트 생성이 가능합니다. 모든 키는 `TEST-` 접두사, 명칭은 `[TEST]` 표시, `data_class=TEST`로 실제 데이터와 분리되며, 프로젝트 설정의 "테스트 법령 데이터 사용"을 켠 프로젝트에서만 판정에 사용됩니다. 결과 화면·보고서에는 TEST 경고가 표시됩니다.

## 5. 백업 · 복구

- **Settings → 백업 및 복구 → 지금 백업**: DB + 첨부 원본 + 법령 버전 스냅샷을 ZIP 하나로 `data/backups/`에 저장, 다운로드 가능.
- 복구 시 직전 상태가 자동 백업(pre-restore)된 후 교체됩니다.
- 정기 백업은 OS 스케줄러로 `data/` 폴더 또는 생성된 ZIP을 사내 백업 저장소에 복사하는 방식을 권장합니다.

## 6. 보안

- 서버는 외부 네트워크 호출을 하지 않습니다 (외부 API·AI·클라우드 업로드 없음).
- 첨부파일은 서버 `data/files/`에만 저장되며 다운로드 시 프로젝트 접근권한을 검사합니다.
- 모든 업무 데이터 변경은 `history`, Master DB 변경은 `master_history`에 사용자·일시와 함께 기록됩니다.

## 7. 테스트

```bash
npm test             # 판정·일정·Import 검증·백업/복구 통합 테스트 + 조건식/영업일 단위 테스트
npm run typecheck
npm run gen:docs     # 스키마 변경 후 필드 정의서·Template 재생성
```
