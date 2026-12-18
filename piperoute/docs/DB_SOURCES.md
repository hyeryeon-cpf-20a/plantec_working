# 회사 공통 DB — 시트 구성, 출처, 빈 값 목록 (2단계)

위치: `src/piperoute/db/*.csv` (UTF-8 BOM). 엑셀에서 열고 고친 뒤 **"CSV UTF-8(쉼표로 분리)"** 로 저장하면 된다.
첫 줄 = 열 이름(영문 키, 바꾸지 말 것), 둘째 줄 `#…` = 한국어 머리글(무시됨). 빈 칸 = 값 없음.
PC마다 공유 폴더를 지정하면 그 폴더에 있는 파일이 우선 적용된다 (파일 단위).

## 1. 값의 신뢰도 — 먼저 읽어 주세요
- 이 세션의 네트워크는 일반 웹사이트 접속이 막혀 있어 표준 원문이나 제조사 표를 **직접 열어 대조하지 못했다.**
  웹 검색 요약에서 확인된 일부 값만 대조했다 (아래 ✔ 표시).
- 나머지는 공개된 표준 치수표(ASME B36.10M/B36.19M, B16.9, B16.5, B16.10, ISO 4427/4065 등)의 값을 정리해 넣었고
  모두 **확인상태 = 대표값** 이다. 설계에 쓰기 전에 회사 기준표와 대조해 `확인됨`으로 바꿔 주세요.
- 확신이 없는 값은 **지어내지 않고 비워 두었다** (확인상태 = `미입력` 또는 비고에 사유). 3장 목록.
- 밸브 면간거리는 요청대로 표시용 대략값을 허용했다. 표준 값이 아닌 것은 비고에 `대략값`으로 표시.

검색으로 대조된 값 ✔: B16.9 이경 티 ¾×½ M = 28.6 mm(검색 29), 6×4 M = 130.2(검색 130), 18×8 M = 298.5(검색 298).

## 2. 시트별 열 구성 (설계안 7장 대비 바뀐 점 ★)

| 파일 | 내용 | 행 수 | 주요 열 |
|---|---|---|---|
| sizes.csv | 사이즈 대응 | 20 | dn, nps, ★nps_label(1-1/2"), a_name, pe_od, ★pvc_nominal |
| piping_classes.csv | 배관 스펙 | 10 | class_id, material_id, pipe_std, fitting_std, flange_std, thk_class, joint_id, flange_rating, flange_type, elbow_default, reducer_default, fittings_allowed, gasket_type, dn_min, dn_max |
| class_sizes.csv | 스펙 사이즈별 예외 | 2 | class_id, dn_from, dn_to, thk_class, joint_id, flange_type, elbow_default |
| materials.csv | 재질 | 12 | material_id, name, group, standard, density, stock_length_m, color, ★default_class(간편 모드에서 재질만 지정했을 때 쓸 스펙) |
| pipe_dims.csv | 관 치수 | 388 | pipe_std, dn, ★nominal(호칭 표기: 1/2", 100A, d110 — PE처럼 DN 대응이 없는 외경도 담기 위해 키로 사용), od, thk_class, thk, unit_wt |
| fittings.csv | 피팅 | 317 | fitting_std, type, dn1, dn2, thk_class, a, b, h, unit_wt |
| flanges.csv | 플랜지 | 98 | flange_std, rating, type, dn, od, thk, hub_x, len_thru_hub, rf_dia, rf_h, bcd, bolt_n, bolt_size, bolt_len, unit_wt |
| gaskets.csv | 가스켓 | 60 | flange_std, rating, gasket_type, dn, id, od, thk, unit_wt |
| components.csv | 부품 종류 | 14 | type_id, name, placement, shape, flanged_default, handle, tag, mto_group, lib_file |
| component_dims.csv | 밸브·부품 치수 | 161 | type_id, rating, end_type, dn, ftf, height, wheel_d, lever_l, weight |
| joints.csv | 접합 방식 | 24 | joint_id, name, dn, insert_depth, gap |
| part_materials.csv | 피팅 재질 대응 | 12 | material_id, fitting, flange, bolt, nut, gasket, valve_body |

모든 시트 끝 공통 열: `source`(출처), `status`(대표값/확인됨/미입력), `note`(비고).

열 의미 약속
- 피팅 `a` = 중심 ~ 관이 맞닿는 끝면(맞대기 용접형은 용접 끝면). 티 `b` = 분기 중심~끝(M). 리듀서 `h` = 전체 길이.
- 플랜지 `len_thru_hub` = 배치에 쓰는 길이 (WN = 허브 포함 길이 Y, SO = Y, KS 판형 SOP·블라인드 = 두께).
- 밸브 `ftf` = 면간거리. 앵글 밸브는 중심~면 거리.
- 단위중량이 빈 칸이면: 관은 외경·두께·밀도로 계산, 피팅·플랜지는 5단계에서 형상 부피 × 밀도로 추정("추정" 표시).

## 3. 출처 요약
| 시트 | 출처 |
|---|---|
| ASME 관 | ASME B36.10M (SCH10/20/40/STD/80/XS), B36.19M (5S/10S/40S/80S) |
| KS 관 | KS D 3507 SPP, KS D 3562 Sch40/80, KS D 3576 5S/10S/Sch40 — 각각 JIS G 3452/3454/3459와 같은 치수 체계로 정리 |
| PE / PP | ISO 4427-2 (ISO 4065 공칭 두께) SDR11·SDR17, DIN 8077 PP-R SDR11 |
| 피팅 | ASME B16.9 (inch 값을 mm로 환산). KS 스펙도 같은 중심~끝 치수 사용 (KS B 1541·JIS B 2312와 같은 체계) |
| 플랜지 | ASME B16.5 150#(WN·SO·BL), 300#(WN) / KS B 1503 10K 판형 SO (JIS B 2220 10K와 같은 체계) |
| 가스켓 | ASME B16.20 스파이럴 운드 공칭 4.5 mm / 비석면 시트 3.0 mm |
| 밸브 | ASME B16.10 Class 150 RF (게이트·글로브·스윙체크·볼·플러그), API 609(버터플라이), API 594(웨이퍼 체크) |
| 접합 | ASME B16.11 소켓 깊이 J, B31.3 간격 1.6 mm, ASME B1.20.1 NPT 유효 나사 길이 |

## 4. 비워 둔 값 (입력 필요)
| 시트 | 비운 항목 | 영향 |
|---|---|---|
| pipe_dims | **KS M 3401 PVC VG1/VG2 외경·두께 전부 (24행)** — KS 원문 확인 불가 | PVC 라인은 관 치수가 없어 생성 불가 |
| pipe_dims | **FRP 외경·두께 전부 (14행)** — 제조사·등급마다 다름 | FRP 라인 생성 불가 |
| pipe_dims | KS D 3507 SPP 600A, KS D 3562 Sch40/80 600A, KS D 3576 Sch40 600A | 해당 사이즈만 불가 |
| fittings | ASME B16.9 ¾" 45° 엘보 B값 | 90° 엘보를 잘라 쓰는 방식으로 대체됨 |
| fittings | 캡(CAP) 길이 E 전부 | 캡은 아직 쓰지 않음 |
| fittings | DN90(3-1/2") 헤더 이경 티, 표에 없는 작은 분기 (예: DN300×DN25) | 빨간 표시 (올렛은 다음 범위) |
| fittings | **PVC·PE·PP·FRP 피팅 전부** (소켓·융착 피팅 치수는 제조사별) | 플라스틱 라인은 엘보·티 없이 빨간 표시 |
| fittings / flanges | 단위중량 전부, 볼트 길이 전부 | 중량은 5단계에서 추정 |
| flanges | ASME 300# DN90·DN125, 300# SO·BL, KS 10K WN, **KS 20K 전부** | 해당 조합 플랜지 불가 |
| gaskets | 내경·외경·중량 | 배치에는 두께만 씀 |
| component_dims | KS 10K 밸브 면간거리 (150# 값으로 대체하고 "다른 등급 값 사용" 표시) | 대략 위치만 |
| component_dims | 니들 밸브, T형 스트레이너, 익스펜션 조인트, 원형 댐퍼 치수 전부 | 해당 부품 배치 불가 (4단계 전에 입력 필요) |
| component_dims | 모든 밸브 높이·핸들 치수·중량 | 형상은 사이즈 비례 기본값, 물량은 "중량 미포함" |
| joints | 접착 소켓, 소켓 융착, 전기 융착, 슬립온 플랜지 삽입 깊이 | 물량 직관 길이에 삽입 깊이 미반영 |
| materials | PVC·PP 정척 4 m, HDPE 6 m는 관례값 — 확인 필요 | 본수 계산 |

## 5. 기본 배관 스펙 (예시 — 회사 기준에 맞게 고치세요)
| 스펙 코드(템플릿) | class_id | 내용 |
|---|---|---|
| A1 | CS150-SCH40 | A106B, SCH40 (DN15~40은 SCH80, DN300 이상 STD), BW, 150# WN |
| A2 | CS300-SCH80 | A106B, SCH80, BW, 300# WN |
| B1 | SS150-10S | A312 TP304, 10S, BW, 150# WN |
| K1 / K2 / K3 | KS-SPP-10K / KS-SPPS40-10K / KS-STS10S-10K | KS 관, 10K 판형 SO |
| P1 / E1 / R1 / F1 | PVC-VG1 / PE-SDR11 / PP-SDR11 / FRP-REP | 플라스틱·FRP (치수 입력 필요) |
