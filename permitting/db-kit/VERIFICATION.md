# DB 키트 호환성 검증 결과

생성: 2026-11-27T07:22:32.135Z · `npm run gen:kit`

임시 DB에서 프로그램의 실제 Import 로직(parseUpload → validateSheets → commit)과 판정 엔진으로 검증했습니다.

결과: **66 / 66 PASS**

```
PASS  샘플 데이터 행 수: FLUID_DB — 4행
PASS  샘플 데이터 행 수: EQUIPMENT_DB — 4행
PASS  샘플 데이터 행 수: PIPING_DB — 3행
PASS  샘플 데이터 행 수: LAW_DB — 8행
PASS  샘플 데이터 행 수: FACILITY_MASTER — 4행
PASS  샘플 데이터 행 수: DESIGN_REQ_DB — 21행
PASS  샘플 데이터 행 수: PERMIT_AUTHORITY — 4행
PASS  샘플 데이터 행 수: PERMIT_MASTER — 14행
PASS  샘플 데이터 행 수: PERMIT_APPLICABILITY — 13행
PASS  샘플 데이터 행 수: PERMIT_EXEMPTION — 3행
PASS  샘플 데이터 행 수: PERMIT_CHANGE_RULE — 3행
PASS  샘플 데이터 행 수: PERMIT_DEEMED_APPROVAL — 3행
PASS  샘플 데이터 행 수: PERMIT_DEADLINE — 13행
PASS  샘플 데이터 행 수: PERMIT_PROCESSING_TIME — 10행
PASS  샘플 데이터 행 수: PERMIT_DOCUMENT — 21행
PASS  샘플 데이터 행 수: PERMIT_INSPECTION — 10행
PASS  샘플 데이터 행 수: PERMIT_SEQUENCE — 7행
PASS  샘플 데이터 행 수: HOLIDAY — 3행
PASS  샘플 데이터 행 수: LAW_COVERAGE — 7행
PASS  샘플 데이터 행 수: SOURCE_HISTORY — 3행
PASS  빈 Import Template 업로드: 오류 0, 데이터 0행 — 인식 시트 20개
PASS  Import Template 시트 = 전체 Master DB
PASS  샘플 데이터 업로드 검증 오류 0
PASS  샘플 반영 신규 등록: FLUID_DB — 4건
PASS  샘플 반영 신규 등록: EQUIPMENT_DB — 4건
PASS  샘플 반영 신규 등록: PIPING_DB — 3건
PASS  샘플 반영 신규 등록: LAW_DB — 8건
PASS  샘플 반영 신규 등록: FACILITY_MASTER — 4건
PASS  샘플 반영 신규 등록: DESIGN_REQ_DB — 21건
PASS  샘플 반영 신규 등록: PERMIT_AUTHORITY — 4건
PASS  샘플 반영 신규 등록: PERMIT_MASTER — 14건
PASS  샘플 반영 신규 등록: PERMIT_APPLICABILITY — 13건
PASS  샘플 반영 신규 등록: PERMIT_EXEMPTION — 3건
PASS  샘플 반영 신규 등록: PERMIT_CHANGE_RULE — 3건
PASS  샘플 반영 신규 등록: PERMIT_DEEMED_APPROVAL — 3건
PASS  샘플 반영 신규 등록: PERMIT_DEADLINE — 13건
PASS  샘플 반영 신규 등록: PERMIT_PROCESSING_TIME — 10건
PASS  샘플 반영 신규 등록: PERMIT_DOCUMENT — 21건
PASS  샘플 반영 신규 등록: PERMIT_INSPECTION — 10건
PASS  샘플 반영 신규 등록: PERMIT_SEQUENCE — 7건
PASS  샘플 반영 신규 등록: HOLIDAY — 3건
PASS  샘플 반영 신규 등록: LAW_COVERAGE — 7건
PASS  샘플 반영 신규 등록: SOURCE_HISTORY — 3건
PASS  [A 수소] 수소 저장설비 안전거리 (압력 구간 if) 10 m
PASS  [A 수소] 수소 저장설비 설치 신고 — 적용 대상
PASS  [A 수소] 설치일 14일 전 승인 필요 → 2027-06-26
PASS  [A 수소] 압력용기 면제 (V-202 내용적 0.02 m3)
PASS  [B 도시가스] 매설깊이 1.2 m (사업소 밖)
PASS  [B 도시가스] 지하매설물 이격 0.3 m
PASS  [B 도시가스] 공사계획 신고 — 착공 7영업일 전 제출 2027-04-05
PASS  [B 도시가스] 도로점용 — 의제처리 검토 (산업단지 조건)
PASS  [B 도시가스] 매설 전 중간검사 2027-05-18 Hold Point
PASS  [C 암모니아] 안전거리 계산식 TK-101(25 ton) 17.4 m
PASS  [C 암모니아] 농도 조건 재질 제한 (99.5 wt%)
PASS  [C 암모니아] 방폭 위험장소 4.5 m (1.8 MPa > 1)
PASS  [C 암모니아] 저장소 허가 시설 단위 1건 통합 (TK-101+102)
PASS  [C 암모니아] 사업장 합산 PSM 적용 (35 ton ≥ 20 ton 가상)
PASS  [C 암모니아] 제조허가 착공일 전 승인 2027-05-01
PASS  [공통] 위험물 분야 "법령 DB 미구축" 표시
PASS  [공통] 정기검사 기준 공정 미등록 → 일정 산정 불가
PASS  엑셀 수정 재업로드: 오류 0 · 변경 1건(TEST-DL-CITY offset_days)
PASS  엑셀 수정 재업로드: 다른 DB 변경 없음
PASS  재반영 후 판정 엔진 재산정 (7 → 10영업일 전) — 2027-04-05 → 2027-03-31
PASS  변경 이력(master_history) 기록
PASS  필드 정의서 컬럼명 = Import Template 1행 컬럼명 (전체 DB)
PASS  최종 DB_Sample_Data.xlsx 재업로드: 오류 0, CASE/VERIFY 시트 무시
```
