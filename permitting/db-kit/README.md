# 법령 DB 구축 키트 (DB Kit)

| 파일 | 용도 |
|---|---|
| `DB_Import_Template.xlsx` | **실제 법령 데이터 입력용 빈 양식.** DB별 시트, 프로그램 Import 컬럼명과 동일. 드롭다운(허용값) 포함 |
| `DB_Data_Dictionary.xlsx` | 컬럼별 한글 설명·형식·필수·허용값·단위·입력 예시·참조 관계, 기준공정 코드, 조건식 변수·문법 |
| `DB_Sample_Data.xlsx` | ⚠ TEST 가상 데이터 샘플 + `CASE_` 시트(수소 저장설비 / 도시가스 지하 매설배관 / 암모니아 취급설비가 판정·설계·일정·서류·검사까지 출력되는 과정) + `VERIFY` 시트 |
| `DB_Relationship.pdf` (+ `.md`, `_1~3.png`) | DB 관계도 — 고유 ID 연결 구조 |
| `Rule_Engine_Guide.pdf` (+ `.md`) | 판정조건 작성법 및 일정 계산 규칙 |
| `VERIFICATION.md` | 프로그램 실제 Import 로직·판정 엔진으로 검증한 결과 |

사용 순서: Template 작성 → 프로그램 Database → Excel Import / Export 업로드 → 검증 결과 확인 → DB 반영.
샘플 데이터는 모든 키가 `TEST-`, 명칭이 `[TEST]`, `data_class=TEST`로 실제 운영 데이터와 분리되며 실제 법령이 아닙니다.

재생성: `npm run gen:kit` (스키마 변경 시 Template·Dictionary·Sample·검증이 함께 갱신됨)
