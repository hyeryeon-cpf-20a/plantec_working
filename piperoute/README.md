# PipeRoute 배관 플러그인 (SketchUp 2024+)

S-plus를 대체하는 SketchUp 배관 플러그인. 설계는 [docs/DESIGN.md](docs/DESIGN.md).

## 진행 상황
| 단계 | 내용 | 상태 |
|---|---|---|
| 1 | 경로 엔진 (연결 수집, 그래프, 점 판정, 자동 피팅 계획, 중심선 검사) | 완료 — [체크리스트](docs/CHECKLIST_phase1.md) |
| 2 | 회사 DB(CSV) 로더 + 초기 데이터, 라인번호 해석, 프로젝트 설정 | 완료 — [체크리스트](docs/CHECKLIST_phase2.md), [DB 출처·빈 값](docs/DB_SOURCES.md) |
| 3 | 형상 생성·재생성, 사양 지정, 메뉴·툴바 | 완료 |
| 4 | 인라인 부품 (밸브·스트레이너·플랜지 이음·앵글 밸브, 우클릭 수정, 위치 잃은 부품) | 완료 |
| 5 | 물량(MTO), 엑셀 출력 | 완료 |
| 6 | .rbz 패키징, 사용 설명서 | 완료 — **[최종 확인 순서](docs/CHECKLIST_final.md)** |

## 설치
1. `dist/piperoute-1.0.0.rbz`를 내려받습니다.
2. SketchUp > 창 > 확장 프로그램 관리자 > 확장 프로그램 설치 → 파일 선택.
3. 메뉴 **확장 프로그램 > PipeRoute 배관 > 사용 설명서** ([원본](src/piperoute/docs/USER_GUIDE.html)).
4. 처음이면 **연습용 예제 > 예제 중심선 그리기**부터.

.rbz 다시 만들기: `ruby tools/build_rbz.rb`

## 폴더
- `src/` — 플러그인 코드 (`piperoute/core` = 순수 Ruby 엔진, `piperoute/su` = SketchUp API 부분)
- `test/` — 순수 Ruby 테스트 (minitest, 개발용)
- `sketchup_scripts/` — SketchUp Ruby 콘솔에서 실행하는 확인·예제 스크립트
- `docs/` — 설계안, 단계별 체크리스트
- `tools/` — 테스트 실행, .rbz 만들기
- `dist/` — 설치 파일 (.rbz)

## 테스트 실행 (개발용, Ruby 3.2+)
```bash
ruby tools/run_tests.rb
```
