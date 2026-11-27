# DB 키트 호환성 검증 결과

생성: 2026-11-27T08:05:40.355Z · `npm run gen:kit`

임시 DB에서 프로그램의 실제 Import 로직(parseUpload → validateSheets → commit)과 판정 엔진으로 검증했습니다.

결과: **80 / 80 PASS**

```
PASS  샘플 데이터 행 수: FLUID_DB — 5행
PASS  샘플 데이터 행 수: EQUIPMENT_DB — 5행
PASS  샘플 데이터 행 수: PIPING_DB — 3행
PASS  샘플 데이터 행 수: LAW_DB — 8행
PASS  샘플 데이터 행 수: FACILITY_MASTER — 4행
PASS  샘플 데이터 행 수: DESIGN_REQ_DB — 26행
PASS  샘플 데이터 행 수: PERMIT_AUTHORITY — 4행
PASS  샘플 데이터 행 수: PERMIT_MASTER — 15행
PASS  샘플 데이터 행 수: PERMIT_APPLICABILITY — 13행
PASS  샘플 데이터 행 수: PERMIT_EXEMPTION — 3행
PASS  샘플 데이터 행 수: PERMIT_CHANGE_RULE — 3행
PASS  샘플 데이터 행 수: PERMIT_DEEMED_APPROVAL — 3행
PASS  샘플 데이터 행 수: PERMIT_DEADLINE — 15행
PASS  샘플 데이터 행 수: PERMIT_PROCESSING_TIME — 12행
PASS  샘플 데이터 행 수: PERMIT_DOCUMENT — 21행
PASS  샘플 데이터 행 수: PERMIT_INSPECTION — 10행
PASS  샘플 데이터 행 수: PERMIT_SEQUENCE — 7행
PASS  샘플 데이터 행 수: VARIABLE_DEF — 3행
PASS  샘플 데이터 행 수: HOLIDAY — 3행
PASS  샘플 데이터 행 수: LAW_COVERAGE — 7행
PASS  샘플 데이터 행 수: SOURCE_HISTORY — 3행
PASS  빈 Import Template 업로드: 오류 0, 데이터 0행 — 인식 시트 21개
PASS  Import Template 시트 = 전체 Master DB
PASS  샘플 데이터 업로드 검증 오류 0
PASS  샘플 반영 신규 등록: FLUID_DB — 5건
PASS  샘플 반영 신규 등록: EQUIPMENT_DB — 5건
PASS  샘플 반영 신규 등록: PIPING_DB — 3건
PASS  샘플 반영 신규 등록: LAW_DB — 8건
PASS  샘플 반영 신규 등록: FACILITY_MASTER — 4건
PASS  샘플 반영 신규 등록: DESIGN_REQ_DB — 26건
PASS  샘플 반영 신규 등록: PERMIT_AUTHORITY — 4건
PASS  샘플 반영 신규 등록: PERMIT_MASTER — 15건
PASS  샘플 반영 신규 등록: PERMIT_APPLICABILITY — 13건
PASS  샘플 반영 신규 등록: PERMIT_EXEMPTION — 3건
PASS  샘플 반영 신규 등록: PERMIT_CHANGE_RULE — 3건
PASS  샘플 반영 신규 등록: PERMIT_DEEMED_APPROVAL — 3건
PASS  샘플 반영 신규 등록: PERMIT_DEADLINE — 15건
PASS  샘플 반영 신규 등록: PERMIT_PROCESSING_TIME — 12건
PASS  샘플 반영 신규 등록: PERMIT_DOCUMENT — 21건
PASS  샘플 반영 신규 등록: PERMIT_INSPECTION — 10건
PASS  샘플 반영 신규 등록: PERMIT_SEQUENCE — 7건
PASS  샘플 반영 신규 등록: VARIABLE_DEF — 3건
PASS  샘플 반영 신규 등록: HOLIDAY — 3건
PASS  샘플 반영 신규 등록: LAW_COVERAGE — 7건
PASS  샘플 반영 신규 등록: SOURCE_HISTORY — 3건
PASS  [A 수소] 수소 저장설비 안전거리 (압력 구간 if) 10 m
PASS  [A 수소] 수소 저장설비 설치 신고 — 적용 대상
PASS  [A 수소] 설치일 14일 전 승인 필요 → 06-26(토) → 직전 영업일 2027-06-25 (end_on_holiday)
PASS  [A 수소] V-203 부피 단위(Nm3) → 수소 합산 불완전 → "추가 정보 필요" (비대상 아님)
PASS  [A 수소] 착공일이 법정기한 준수 불가 → "착공일 조정 필요" + 재조정안
PASS  [A 수소] MAWP 변수로 내압시험 압력 산정 (V-203: 22 × 1.5 = 33)
PASS  [A 수소] 압력용기 면제 (V-202 내용적 0.02 m3)
PASS  [B 도시가스] 매설깊이 1.2 m → 보호판 완화 0.9 m, 계획 1.2 m 적합
PASS  [B 도시가스] 차량 통행 도로 횡단 1.5 m, 계획 1.2 m 부적합
PASS  [B 도시가스] 교차 수직 이격 0.3 m (계획 0.5 적합) / 평행 수평 1.0 m (계획 0.8 부적합)
PASS  [B 도시가스] 도로 횡단 → 조건별 처리기간 10영업일 적용
PASS  [A 수소] 철도 횡단 매설배관 → 전문 검토 필요 (값 미출력)
PASS  [B 도시가스] 공사계획 신고 — 착공 7영업일 전 제출 2027-04-05
PASS  [B 도시가스] 도로점용 — 의제처리 검토 (산업단지 조건)
PASS  [B 도시가스] 매설 전 중간검사 2027-05-18 Hold Point
PASS  [C 암모니아] 안전거리 계산식 TK-101(25 ton) 17.4 m, 계획 20 m 적합
PASS  [C 암모니아] TK-102 방호벽 완화 16 → 8 m
PASS  [C 암모니아] TK-102 1차 누출·인공환기 → 위험장소 범위 "전문 검토 필요" (반경 미출력)
PASS  [C 암모니아] 암모니아수(25 wt%) 성분 포함 합산 → 화학 예방계획서 적용
PASS  [C 암모니아] 조건별 기한 중 개월 단위(2개월 전) 적용 → 2027-03-01
PASS  [C 암모니아] 규정량 대비 비율 합산(ratio_sum) → PSM 적용
PASS  [C 암모니아] 농도 조건 재질 제한 (99.5 wt%)
PASS  [C 암모니아] 2차 누출·자연환기·고희석 단순 조건에서만 위험장소 4.5 m
PASS  [C 암모니아] 저장소 허가 시설 단위 1건 통합 (TK-101+102)
PASS  [C 암모니아] 사업장 PSM 적용 (NH3·H2 규정량 비율 합산 ≥ 1, 가상 규정량)
PASS  [C 암모니아] 제조허가 "착공 전" 승인(BEFORE_EVENT) → 착공 05-01 전일 2027-04-30
PASS  [공통] 의제처리는 상위 인허가와 같은 단위에만 (H2 시설 저장소 허가는 의제 아님)
PASS  [공통] 위험물 분야 "법령 DB 미구축" 표시
PASS  [공통] 정기검사 기준 공정 미등록 → 일정 산정 불가
PASS  엑셀 수정 재업로드: 오류 0 · 변경 1건(TEST-DL-CITY offset_days)
PASS  엑셀 수정 재업로드: 다른 DB 변경 없음
PASS  재반영 후 판정 엔진 재산정 (7 → 10영업일 전) — 2027-04-05 → 2027-03-31
PASS  변경 이력(master_history) 기록
PASS  필드 정의서 컬럼명 = Import Template 1행 컬럼명 (전체 DB)
PASS  최종 DB_Sample_Data.xlsx 재업로드: 오류 0, CASE/VERIFY 시트 무시
```
