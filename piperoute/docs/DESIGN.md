# PipeRoute 배관 플러그인 — 설계안 (v0.1, 확인 요청용)

> 이 문서는 코딩 전에 확인받기 위한 제안이다. 끝의 **13장 질문**에 답을 주면 1단계(경로 엔진)부터 시작한다.
> 표기: **[제안]** 내가 권하는 방식, **[질문]** 결정이 필요한 것.

---

## 1. 전체 구조 한눈에

```
SketchUp Edge (사용자가 그린 중심선 + 속성)
        │  su/adapter : Edge → 순수 데이터(점 좌표 mm, 속성 해시)로 변환
        ▼
core (순수 Ruby, SketchUp API 금지) ─────────────────────────────────
  graph   : 연결 그래프 → 라인별 분리 → 점 판정 → 직관 구간(run) 묶기
  check   : 중심선 검사 → 확인표시 목록
  plan    : 자동 부품(엘보/티/리듀서/플랜지) + 인라인 기록 → "배치 계획(Plan)"
  mesh    : 부품 형상 메시 (로컬 좌표, 닫힌 메시)
  mto     : 물량·중량 집계  /  export : .xlsx 작성
  db, project : CSV DB 읽기, 프로젝트 설정, 라인번호 해석
        │  Plan = [부품 종류, 형상 키, 절대좌표 원점·축, 물량 속성] 목록 + 확인표시 목록
        ▼
su (SketchUp API) : 그룹/컴포넌트/태그/색 생성, UI, 툴, 우클릭, 속성 저장, Undo
```

- 나중에 넣을 "클릭해서 그리는 도구"도 같은 `core`에 점 목록만 넘기면 된다 (엔진 공용).
- `core`는 이 저장소에서 minitest로 테스트한다. minitest는 **테스트할 때만** 쓰고 플러그인 실행에는 들어가지 않는다.

---

## 2. 폴더 구조 [제안]

```
piperoute/
├─ src/                              ← .rbz에 들어가는 것 (이 폴더 = SketchUp Plugins 폴더 내용)
│  ├─ piperoute.rb                   ← SketchupExtension 등록 (로더)
│  └─ piperoute/
│     ├─ main.rb                     ← 메뉴·툴바·우클릭 등록, 전체 require
│     ├─ version.rb
│     ├─ core/                       ← 순수 Ruby
│     │  ├─ geom/      vec3.rb, tol.rb, frame.rb(로컬 좌표계), angle.rb
│     │  ├─ graph/     builder.rb(공간 해시로 같은 점 판정), splitter.rb(라인별),
│     │  │             classifier.rb(점 판정), runs.rb(직관 구간)
│     │  ├─ check/     inspector.rb
│     │  ├─ plan/      planner.rb, fittings.rb, inline.rb, segments.rb, plan.rb
│     │  ├─ inline/    record.rb(기록), matcher.rb(재생성 시 자리 찾기)
│     │  ├─ mesh/      mesh.rb, primitives.rb(원통·원뿔·토러스 조각·원판·박스·링),
│     │  │             shapes/(elbow, tee, reducer, flange, gasket, valves/*.rb ...)
│     │  ├─ db/        csv_reader.rb, schema.rb, company_db.rb, lookup.rb
│     │  ├─ project/   settings.rb, line_number.rb(해석·조립)
│     │  ├─ mto/       calculator.rb, aggregator.rb, report.rb
│     │  ├─ export/    zip_writer.rb, xlsx_writer.rb
│     │  └─ util/      uid.rb, json_io.rb, log.rb
│     ├─ su/                         ← SketchUp API 사용
│     │  ├─ attrs.rb                 ← 속성 사전 이름·키 상수, 읽기/쓰기 (한 곳에서만)
│     │  ├─ units.rb, adapter.rb     ← inch↔mm, Edge→순수 데이터
│     │  ├─ operation.rb             ← Undo 1회 래퍼 + 한국어 오류 메시지 + 콘솔 상세
│     │  ├─ builder/  model_builder.rb, definition_cache.rb, tags.rb, colors.rb, markers.rb
│     │  ├─ commands/ assign_spec, inspect, generate, regenerate, mto, settings
│     │  ├─ tools/    inline_place_tool.rb, angle_valve_tool.rb, end_flange_tool.rb
│     │  └─ ui/       *.rb + html/(설정, 사양 지정, 물량 미리보기, 위치 잃음 목록)
│     ├─ db/          ← 회사 공통 DB 기본본 (CSV, UTF-8)
│     ├─ templates/   ← 회사 기본 프로젝트 템플릿 (유체 코드표, 스펙 코드표, 라인번호 형식)
│     ├─ library/     ← (향후) 정해진 이름의 .skp 부품 모델
│     └─ icons/
├─ test/              ← minitest (core만)
├─ sketchup_scripts/  ← SketchUp Ruby 콘솔에서 돌리는 예제 모델 생성·확인 스크립트
├─ tools/             build_rbz.rb, run_tests.rb
└─ docs/              DESIGN.md, CHECKLIST_단계N.md, DB_출처.md
```

- 모듈 네임스페이스: 기존 안전난간 플러그인과 같은 회사 네임스페이스를 따라 **`HyeRyeonTools::PipeRoute`** [질문 Q1].
  전역 변수, 최상위 상수 없음. 모든 `require`는 `__dir__` 기준 상대 경로.
- 회사 DB 위치: 기본은 플러그인 안 `db/`. 설정에서 **공유 폴더 경로(예: 네트워크 드라이브)** 를 지정하면 그쪽을 우선 읽는다
  (`Sketchup.write_default`로 PC별 저장). 회사 DB를 엑셀에서 고쳐 CSV로 내보내면 모든 사람이 같은 값을 쓴다.

---

## 3. 좌표·단위·허용오차 원칙

| 항목 | 방식 |
|---|---|
| 내부 단위 | `core`는 전부 **mm, Float(64bit)**. SketchUp(inch)과의 변환은 `su/units.rb` 한 곳에서만 |
| 좌표 | 모든 계산은 **모델 절대좌표**. 큰 좌표(예: 1,000,000 mm)에서도 Float64 정밀도는 약 1e-10 mm라 충분 |
| 같은 점 판정 | 기본 0.01 mm (설정). 공간 해시(격자)로 O(n) 판정 → 수천 개 선도 빠름 |
| 근접 미연결 경고 | 기본 10 mm 이내인데 연결 안 됨 → 빨간 표시 (설정) |
| 일직선 판정 | 꺾임 0.5° 미만 = 일직선 통과점 (설정). 0.5°~5° = 미세 꺾임 경고 |

### 오차 누적 금지 원칙의 구현 (S-plus 문제 해결 방식)
모든 부품의 접속점은 **해당 꼭짓점의 절대좌표 + 그 점에서의 단위 방향벡터 × DB 치수** 하나의 식으로 계산한다.

- 엘보 (꼭짓점 V, 들어오는 방향 d₁, 나가는 방향 d₂, 중심~끝 A): 입구 = V − A·d₁, 출구 = V + A·d₂
- 티 (분기점 V, 헤더 방향 h, 분기 방향 b, 헤더 중심~끝 C, 분기 중심~끝 M): V ± C·h, V + M·b
- 직관: 앞 부품의 출구 ~ 다음 부품의 입구. 두 점 모두 각자의 꼭짓점에서 직접 계산한 값
- 인라인 부품: 기준 꼭짓점 V + 거리·d (d = 구간 방향)

앞 부품 끝점을 받아 다음 부품을 붙이는 코드는 **존재하지 않는다**. 1단계 테스트에서
"좌표 10⁶ mm대, 꺾임 200개 이상 무작위 3D 경로에서 모든 접속점의 중심선까지 거리 ≤ 1e-6 mm"를 증명한다.
같은 테스트를 "끝점 이어 붙이기" 방식으로 돌려 오차가 커지는 것도 비교로 보여준다.

---

## 4. 데이터 모델 (속성 저장 방식)

SketchUp 속성 사전 이름은 `PipeRoute` 하나로 통일하고, 값에 `v`(스키마 버전)를 둔다. 복잡한 값은 JSON 문자열.

### 4.1 중심선 Edge — 사전 `PipeRoute`
| 키 | 예 | 설명 |
|---|---|---|
| `v` | 1 | 스키마 버전 |
| `line_uid` | `L-7f3a9c21` | 라인 식별자 (사양 지정 시 부여). 라인번호를 바꿔도 유지 → 재생성 때 기존 라인 그룹·인라인 기록을 찾는 열쇠 |
| `line_no` | `4"-CW-101-A1` | 라인번호 (비면 간편 모드) |
| `size` | `100` | 사이즈 = **호칭 DN(mm 정수)** [질문 Q3] |
| `spec` | `A1` 또는 `CS150-SCH40` | 스펙 코드(프로젝트 코드표) 또는 배관 스펙 ID 직접 |
| `material` | `CS` | 간편 모드에서 스펙 없이 재질만 줄 때 |
| `fluid` | `CW` | 라인번호에서 해석 (직접 지정도 가능) |
| `run_id` | `R-1c9e0b44` | 마지막 생성 때 이 선이 속한 직관 구간 ID (인라인 기록 식별용, 5장) |

- 사이즈별 선 색: Edge에 `material`(SketchUp 재질 "PR_DN100" 등)을 칠한다. 사양 없는 선은 진한 빨강 점선 느낌의 재질 "PR_미지정".
  (선 색은 스타일에서 "재질별 색"이 켜져 있어야 보이므로, 사양 지정 명령이 스타일 설정을 확인해 안내한다.)

### 4.2 모델 — 사전 `PipeRoute_Project` (프로젝트 설정)
| 키 | 내용 |
|---|---|
| `settings` | JSON: 허용오차, 각도 기준, 상세도 기본값, 수직관 핸들 방향, 표시 자릿수, 회사 DB 경로 덮어쓰기 등 |
| `fluids` | JSON 배열: `{code, name, color:[r,g,b], tag}` |
| `spec_codes` | JSON 배열: `{code:"A1", class_id:"CS150-SCH40", note}` |
| `line_format` | JSON: `{separator:"-", fields:["size","fluid","seq","spec"], size_style:"inch"|"A"}` |
| `seq` | 간편 모드 LINE-### 다음 번호 |

### 4.3 그룹·컴포넌트
```
[유체 그룹] "CW 냉각수"         사전 PipeRoute: role=fluid, fluid=CW           태그: "PR-유체-CW"
 └ [라인 그룹] "4"-CW-101-A1"   role=line, line_uid, line_no, spec, size_main,
    │                           gen_opts(JSON: 상세도, 끝점 플랜지 등),
    │                           inline(JSON: 인라인 기록 배열), lost(JSON: 위치 잃음),
    │                           end_parts(JSON: 끝점별 플랜지 지정), gen_at(생성 시각)
    ├ [중심선 사본 그룹] "중심선"  태그 "PR-중심선" (run_id가 붙은 Edge 사본 = 마지막 생성 스냅샷)
    └ 부품 ComponentInstance ×N   사전 PipeRoute_Part (물량 속성, 아래)
[확인표시 그룹] "PipeRoute 확인표시"  태그 "PR-확인표시"   (검사·생성마다 지우고 다시 만듦)
```
- 태그: 유체별 `PR-유체-<코드>` + 종류별 `PR-중심선`, `PR-배관`(직관·피팅), `PR-밸브부품`, `PR-확인표시`.
  그룹에는 유체 태그, 그 안의 인스턴스에는 종류 태그 → 유체별로 끄기 / 종류별로 끄기 둘 다 됨. 라인별 태그는 만들지 않는다.
- 간편 모드: 유체 그룹 "미지정", 라인 그룹 "LINE-001"… 나중에 라인번호를 넣고 재생성하면 `line_uid`로 옛 그룹을 찾아
  알맞은 유체 그룹으로 옮긴다 (SketchUp은 그룹을 다른 그룹으로 옮길 수 없으므로, 새 그룹을 만들고 속성을 복사한 뒤 옛 그룹을 지움).

### 4.4 부품 인스턴스 — 사전 `PipeRoute_Part` (물량에 필요한 모든 값)
`kind`(PIPE/ELL/TEE/RED/FLG/GSK/VALVE/…), `subtype`(LR90, TEE_RED, RED_ECC_FOT, GATE…), `class_id`, `material`(관 재질),
`part_material`(A234 WPB 등), `size1`, `size2`(이경), `od1`, `od2`, `thk_class`(SCH40/VG1/SDR11…), `thk`, `length`(직관·면간),
`cut_length`(물량 길이 = 삽입 깊이 반영), `angle`, `rating`(플랜지 등급), `joint`, `line_no`, `line_uid`, `fluid`,
`unit_wt`, `wt`, `wt_src`(DB/추정/미포함), `record_id`(인라인 부품이면 기록 ID), `owner`(경계 부품 집계 라인).

→ 물량은 인스턴스 속성만 읽어서 계산한다. 형상(.skp 대체 포함)과 무관.

### 4.5 컴포넌트 정의 공유
형상 키 = `종류|사이즈|두께|각도|등급|상세도|…` 문자열. 같은 키면 같은 ComponentDefinition 재사용.
직관은 길이마다 형상이 다르므로 **단위 길이(1 m) 정의 하나를 X축으로 늘려 배치**하는 방식 [제안] — 정의 수가 사이즈당 1개로 줄어 수백 라인에서도 가볍다.
(물량 길이는 스케일이 아니라 속성 `length`로 기록. 늘린 인스턴스가 싫으면 길이별 정의로 바꿀 수 있게 옵션)

---

## 5. 인라인 부품 기록과 식별 방법 [제안 — 확인 필요]

### 5.1 문제
SketchUp Edge는 사용자가 선을 나누거나(교차선) 지우고 다시 그리면 다른 객체가 된다. entityID·persistent_id만으로는
"이 밸브가 원래 있던 직관 구간"을 안정적으로 찾을 수 없다. 그래서 **두 가지 열쇠를 함께** 쓴다.

### 5.2 열쇠 1 — 직관 구간 ID (`run_id`)를 Edge 속성으로 심기
- 생성할 때 직관 구간(꺾임점·분기점·끝점 사이)마다 `run_id`를 정하고 그 구간을 이루는 **모든 원본 Edge**에 쓴다.
- 사용자가 선을 둘로 나누면 SketchUp은 속성 사전을 새 조각에도 복사한다(1단계에서 SketchUp 확인 스크립트로 검증; 안 되면 열쇠 2만으로 동작).
- 재생성 때 새 직관 구간마다 소속 Edge들의 `run_id`를 모아 "옛 구간 → 새 구간" 대응을 만든다.
  - 구간 중간에 꺾임을 새로 넣어 하나가 둘로 갈라지면 두 새 구간 모두 같은 옛 `run_id`를 가진다 → 기준점 쪽 구간을 고른다.

### 5.3 열쇠 2 — 기하 정보 (보조, 열쇠 1이 없을 때)
기록에 배치 당시의 **기준 꼭짓점 좌표, 구간 방향, 반대쪽 꼭짓점 좌표**를 함께 저장한다. Edge 속성이 사라진 경우
(선을 지우고 다시 그림) "기준점 위치가 허용거리 안이고 방향이 평행한 구간"을 찾는다.

### 5.4 기록 형식 (라인 그룹 `inline` 속성, JSON)
```json
{
  "id": "P-2b81d0e7",
  "type": "GATE",                 // 부품 종류 시트의 type_id
  "size": null,                   // null = 라인 사이즈를 따라감
  "anchor": {
    "run": "R-1c9e0b44",          // 열쇠 1
    "pos": [1200000.0, 35000.0, 4500.0],   // 열쇠 2: 기준 꼭짓점 (mm, 절대)
    "far": [1206000.0, 35000.0, 4500.0],   // 열쇠 2: 반대쪽 꼭짓점
    "node": "elbow"               // 기준점 종류(엘보/티/끝단/리듀서)
  },
  "dist": 1500.0,                 // 기준 꼭짓점 → 부품 중심 (mm)  [질문 Q4: 기준 = 꼭짓점]
  "rot": 0.0,                     // 핸들 회전각(°), 기본 방향 기준
  "flanged": true,                // 양쪽 플랜지·가스켓 포함
  "opts": {}
}
```

### 5.5 재생성 때 자리 찾기 순서
1. `run` 열쇠로 후보 구간을 찾는다. 없으면 `pos`/`far` + 방향으로 찾는다.
2. 후보 구간의 두 끝 중 **기록의 `pos`에 가까운 끝**(또는 `far`에서 먼 끝)을 기준점으로 정한다.
   → 사용자가 Move로 꼭짓점을 옮겨도 "같은 쪽 꺾임점에서 같은 거리"가 유지된다.
3. 기준점에서 `dist`만큼 떨어진 곳에 놓는다. 부품 앞뒤 공간이 모자라면 **위치를 옮기지 않고** 빨간 표시 + 건너뜀
   (기록은 그대로 남아, 선을 고치면 다시 들어감).
4. 후보 구간을 못 찾으면 `lost`(위치 잃음)로 옮기고 목록 창에 보여준다 (다시 배치 / 삭제 선택).
5. 매칭이 끝나면 기록의 `run`, `pos`, `far`를 새 값으로 갱신하고 Edge의 `run_id`도 다시 쓴다.
   기준점은 "가까운 쪽"을 배치할 때 한 번 정하고, 이후엔 사용자가 "반대쪽 기준으로 바꾸기"를 하기 전까지 고정
   (선을 고쳐서 가까운 쪽이 바뀌어도 기준을 몰래 바꾸지 않음).

끝점 플랜지(`end_parts`)와 앵글 밸브(꺾임점 대체)도 같은 방식으로 저장한다. 앵글 밸브는 `run` 대신 꺾임점 좌표 +
인접 두 구간의 `run_id`로 식별.

---

## 6. 경로 엔진 상세 (1단계 범위)

1. **그래프**: 선택된 Edge → 꼭짓점 공간 해시로 노드 병합. 호·원 조각(`edge.curve`)은 검사 대상으로 표시.
2. **라인 분리**: 라인번호(없으면 `line_uid`)별. 다른 라인과 만나는 점은 분기 후보로 기억.
3. **점 판정**: 차수(연결 수) + 각도 + 사이즈로
   - 차수1 = 끝점 / 차수2 & 0.5° 미만 & 같은 사이즈 = 일직선 통과점(병합) / 차수2 & 사이즈 다름 = 사이즈 변화점 /
     차수2 & 꺾임 = 꺾임점 / 차수3 = T 분기점 / 차수≥4 = 오류
4. **직관 구간(run)**: 끝점·꺾임점·분기점·변화점 사이를 하나로 묶음 (끊어 그린 선도 하나의 직관).
5. **자동 부품 계획**: 엘보(LR/SR, 90/45 표준, 그 외 각도는 90°를 잘라 씀: A = R·tan(θ/2)), 티(동경/이경, 헤더 소속),
   리듀서(큰 쪽 소속), 끝점 플랜지(선택).
6. **직관 계산**: 구간 길이 − 양 끝 부품 점유 − 인라인 부품 점유 = 남은 직관. 음수면 빨간 표시, 해당 부품 건너뜀.
7. **결과**: `Plan` (부품 배치 목록 + 확인표시 목록). SketchUp 없이 테스트 가능.

### T 분기 헤더 판정 [제안]
- 다른 라인번호끼리 만나면: 일직선으로 통과하는 라인 = 헤더. 분기 라인은 티 분기 끝에서 시작.
- 같은 라인 안의 티: 일직선으로 통과하는 두 갈래 = 헤더, 나머지 = 분기.
- 세 갈래 중 일직선 쌍이 없거나(Y형), 분기가 헤더보다 크면 → 빨간 표시.
- 분기 각도가 90°가 아니면(래터럴) → 빨간 표시 (이번 범위 밖).

---

## 7. 회사 공통 DB — CSV 시트별 열 구성 [제안, 확인 필요]

공통 규칙
- 파일: UTF-8 (BOM 있어도 됨), 첫 줄 = 열 이름(영문 키), 둘째 줄부터 데이터. 엑셀에서 보기 좋게 **한국어 머리글 행**을
  둘째 줄에 `#`로 시작해 넣을 수 있음(`#`로 시작하는 줄은 무시).
- 모든 시트 끝 공통 열: `source`(출처), `status`(대표값/확인됨), `note`(비고).
- 길이 mm, 중량 kg, 밀도 kg/m³. 빈 칸 = 값 없음(0으로 취급하지 않음).
- 사이즈 키 = `dn`(호칭 DN, mm 정수). 표시용 인치·A 표기는 대응 시트에서.

### 0) `sizes.csv` — 사이즈 대응표 (추가 제안)
| dn | nps | a_name | pe_od |
|---|---|---|---|
| 100 | 4" | 100A | 110 |

(PP/HDPE는 외경 호칭이라 `d110` ↔ DN100 대응을 여기서 정함. 프로젝트마다 다르면 덮어쓰기 가능)

### 1) `piping_classes.csv` — 배관 스펙 목록
| 열 | 예 | 설명 |
|---|---|---|
| class_id | CS150-SCH40 | 스펙 ID |
| name | 탄소강 150# SCH40 | |
| material_id | A106B | 2) 재질 |
| pipe_std | ASME_B36.10 | 3) 관 치수 체계 |
| fitting_std | ASME_B16.9 | 4) 피팅 치수 체계 |
| flange_std | ASME_B16.5 | 5) 플랜지 체계 |
| thk_class | SCH40 | 기본 두께 등급 |
| joint_id | BW | 기본 접합 |
| flange_rating | 150 | 등급 (150, 300, 10K, 20K, PN10…) |
| flange_type | WN | 기본 플랜지 형식 |
| elbow_default | LR | |
| reducer_default | CON | 수평관 편심 기본은 프로젝트 설정 |
| fittings_allowed | ELL90_LR;ELL45_LR;TEE_EQ;TEE_RED;RED_CON;RED_ECC | 사용 가능 피팅 |
| gasket_type | SPW | |
| dn_min, dn_max | 15, 600 | |

### 1b) `class_sizes.csv` — 사이즈 구간별 예외 (추가 제안)
실제 배관 스펙은 "DN50 이하 SCH80 소켓용접, DN65 이상 SCH40 맞대기"처럼 구간마다 다르므로.
| class_id | dn_from | dn_to | thk_class | joint_id | flange_type | elbow_default |
|---|---|---|---|---|---|---|
| CS150-SCH40 | 15 | 50 | SCH80 | SW | SW | |

### 2) `materials.csv` — 재질
| material_id | name | group | standard | density | stock_length_m | color |
|---|---|---|---|---|---|---|
| A106B | 탄소강관 A106 Gr.B | CS | ASTM A106 Gr.B | 7850 | 6 | 128,128,128 |

group: CS / SS / PVC / UPVC / PP / HDPE / FRP / … (추가 가능)

### 3) `pipe_dims.csv` — 관 치수 (사이즈×두께등급 한 줄)
| pipe_std | dn | od | thk_class | thk | unit_wt |
|---|---|---|---|---|---|
| ASME_B36.10 | 100 | 114.3 | SCH40 | 6.02 | 16.07 |
| KS_D3507 | 100 | 114.3 | SPP | 4.5 | |
| KS_M3401 | 100 | 114 | VG1 | 7.0 | |
| ISO_4427 | 100 | 110 | SDR11 | 10.0 | |

unit_wt(kg/m)가 비면 외경·두께·밀도로 계산.

### 4) `fittings.csv` — 피팅 치수
| fitting_std | type | dn1 | dn2 | thk_class | a | b | h | unit_wt |
|---|---|---|---|---|---|---|---|---|
| ASME_B16.9 | ELL90_LR | 100 | | SCH40 | 152.4 | | | 5.2 |
| ASME_B16.9 | ELL45_LR | 100 | | SCH40 | 63.5 | | | |
| ASME_B16.9 | TEE_RED | 100 | 50 | SCH40 | 104.8 | 95.3 | | |
| ASME_B16.9 | RED_CON | 100 | 50 | SCH40 | | | 101.6 | |

- type: ELL90_LR / ELL90_SR / ELL45_LR / ELL45_SR / TEE_EQ / TEE_RED / RED_CON / RED_ECC / CAP / (소켓형) ELL90_SOC …
- a = 중심~끝(엘보·티 헤더), b = 티 분기 중심~끝, h = 리듀서 길이.
- 소켓형 피팅의 a는 "중심~피팅 끝면", 관이 들어가는 깊이는 7) 접합 방식에서 더한다.
- thk_class 빈칸 = 두께와 무관한 치수. unit_wt 빈칸 = 형상 부피 × 밀도로 추정("추정" 표시).

### 5) `flanges.csv` — 플랜지 치수
| flange_std | rating | type | dn | od | thk | hub_x | len_thru_hub | rf_dia | rf_h | bcd | bolt_n | bolt_size | bolt_len | unit_wt |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| ASME_B16.5 | 150 | WN | 100 | 228.6 | 23.9 | 135 | 76.2 | 157.2 | 1.6 | 190.5 | 8 | 5/8" | 90 | 7.0 |

### 5b) `gaskets.csv` — 가스켓 (추가 제안)
| flange_std | rating | gasket_type | dn | id | od | thk | unit_wt |

### 6) `components.csv` — 부품 종류 (배치 방식·형상 연결)
| type_id | name | placement | shape | flanged_default | handle | tag | mto_group | lib_file |
|---|---|---|---|---|---|---|---|---|
| GATE | 게이트 밸브 | INLINE | gate | Y | WHEEL | 밸브부품 | 밸브 | GATE_{dn}_{rating}.skp |
| BFV | 버터플라이 밸브 | WAFER | butterfly | N | LEVER | | 밸브 | |
| ANGLE | 앵글 밸브 | ANGLE | angle | Y | WHEEL | | 밸브 | |
| DAMPER | 원형 댐퍼 | DUCT | damper | N | LEVER | | 기타 | |
| FJOINT | 플랜지 이음 | FLANGE_JOINT | — | Y | — | | 플랜지 | |

placement: INLINE / WAFER / ANGLE / DUCT / FLANGE_JOINT. 행을 추가하면 부품 목록이 늘어난다 (형상은 기존 shape 중 선택, 없으면 기본 원통).

### 6b) `component_dims.csv` — 밸브·부품 치수
| type_id | rating | end_type | dn | ftf | height | wheel_d | lever_l | weight |
|---|---|---|---|---|---|---|---|---|
| GATE | 150 | FL | 100 | 229 | 450 | 250 | | 40 |

ftf = 면간거리(배치·물량 기준). height/wheel_d/lever_l은 형상용 대략값. weight 빈칸 = "중량 미포함".

### 7) `joints.csv` — 접합 방식
| joint_id | name | dn | insert_depth | gap | note |
|---|---|---|---|---|---|
| BW | 맞대기 용접 | | 0 | | |
| SW | 소켓 용접 | 25 | 12.7 | 1.6 | 삽입 깊이 − 간격을 물량에 더함 |
| THD | 나사 | 25 | 17.0 | | |
| SOLVENT | 접착 소켓 | 100 | 60 | | |
| FUSION_BUTT | 맞대기 융착 | | 0 | | |
| SO | 슬립온 플랜지 | 100 | … | | |

dn 빈칸 = 모든 사이즈 공통.

### 8) `part_materials.csv` — 피팅 재질 대응
| material_id | fitting | flange | bolt | nut | gasket | valve_body |
|---|---|---|---|---|---|---|
| A106B | A234 WPB | A105 | A193 B7 | A194 2H | SPW 304/흑연 | A216 WCB |

### 9) 회사 기본 프로젝트 템플릿 (`templates/`)
`fluids.csv` (code, name, color, tag) · `spec_codes.csv` (code, class_id, note) · `line_format.json`.
프로젝트 설정 창에서 "회사 기본 불러오기"와 CSV 가져오기·내보내기에 쓰는 형식과 동일.

### 초기 데이터 범위 [질문 Q9]
- 사이즈 DN15 ~ DN600 (½" ~ 24")
- ASME B36.10/B36.19, B16.9, B16.5(150/300#) / KS D 3507, 3562, 3576, B 1503(10K/20K)
- PVC/UPVC: KS M 3401 VG1/VG2 / PP·HDPE: ISO 4427·DIN 8077 SDR11·SDR17 / FRP: 대표값
- 못 찾은 값은 비워 두고 `docs/DB_출처.md`에 목록으로 보고.

---

## 8. 형상(메시) 생성
- `core/mesh`가 로컬 좌표(원점 = 입구면 중심, +X = 흐름, +Z = 핸들 방향)에서 삼각형·사각형 면 목록을 만든다.
- SketchUp 쪽은 `Geom::PolygonMesh` + `entities.fill_from_mesh`로 한 번에 채운다 (면 하나씩 추가보다 수십 배 빠름).
- 분할 수: 간단 = 사이즈에 따라 12~16, 상세 = 24~32. 매끄러운 면(soft/smooth) 처리.
- 테스트: 모든 형상이 **닫힌 메시**(모든 모서리가 정확히 두 면에 공유)이고 **부호 있는 부피 > 0**(앞면이 바깥),
  부피가 해석해와 일치(원통·토러스 조각 등).
- 향후 `.skp` 대체: `library/`에 `components.csv`의 `lib_file` 이름 규칙에 맞는 파일이 있으면 그 정의를 불러와 같은 변환으로 배치.

---

## 9. 물량(MTO)과 엑셀 출력

### 9.1 계산
- 실제 직관 길이 = 중심선 길이 − 피팅 중심~끝 − 인라인 면간거리 + 접합 삽입 깊이 → 부품 생성 때 각 직관 인스턴스 `cut_length`에 기록.
- 중량: 토막·부품마다 Float로 계산해 **반올림 없이 합산**, 표시 때만 반올림. 직관 kg/m = π·(OD−t)·t·ρ·10⁻⁶.
- 경계 부품: 리듀서는 큰 쪽 라인, 티는 헤더 라인 (`owner` 속성) → 중복 집계 없음.
- 볼트·너트: 플랜지 이음 1개당 `bolt_n` 세트, 규격(`bolt_size × bolt_len`)별 집계 [질문 Q10].

### 9.2 .xlsx 작성 방법 (외부 gem 없이) [제안]
.xlsx는 "XML 파일 몇 개를 ZIP으로 묶은 것"이다. SketchUp 내장 Ruby의 **Zlib**(압축·CRC32)만으로 만든다.
- `zip_writer.rb`: ZIP 형식(로컬 헤더 + 중앙 디렉터리)을 직접 쓰고, 내용은 `Zlib::Deflate`(raw deflate)로 압축. 약 150줄.
- `xlsx_writer.rb`: `[Content_Types].xml`, `workbook.xml`, `styles.xml`(숫자 형식·굵게·테두리), 시트별 XML.
  문자열은 인라인 문자열로 넣어 sharedStrings 없이 간단히. **수식(`<f>`)도 그대로 넣을 수 있어** 여유율 칸 수식 가능.
- 검증: 여기서 Python openpyxl로 열어 읽고(테스트 전용), 엑셀에서 열리는지는 체크리스트로 확인.
- 대안(비권장): SpreadsheetML 2003 XML(.xml) — 만들기는 더 쉽지만 엑셀이 열 때 경고가 뜬다.

### 9.3 시트
1) 재질별 요약 2) 유체별 요약 3) 상세 4) 라인별. 각 요약 시트 위쪽에 **여유율(%) 입력 칸(빈칸)**,
옆 열에 `=IF($여유율="", "", 길이*(1+여유율))`, `ROUNDUP(길이/정척)` 같은 수식.
플러그인 안 미리보기는 HtmlDialog 표 (같은 데이터).

---

## 10. Undo·오류·성능·인코딩
- 모든 명령: `model.start_operation('PipeRoute: 배관 생성', true)` … `commit_operation`, 예외 시 `abort_operation` + 한국어 메시지 박스 + 콘솔에 백트레이스.
- 성능: 그래프 O(n), 정의 공유, `fill_from_mesh`, 라인 단위 처리, 진행 상황은 상태 표시줄에.
  목표: 라인 300개 / 선 3,000개 생성이 1분 안쪽 (SketchUp에서 측정 체크리스트).
- 인코딩: 모든 소스 `# frozen_string_literal: true` + UTF-8, 파일 읽기는 `File.read(path, mode: 'rb:BOM|UTF-8')`,
  경로는 `File.join` + `force_encoding('UTF-8')`. 한글 경로 테스트를 단위 테스트(이 서버의 한글 임시 폴더)와 체크리스트에 포함.

---

## 11. 개발 단계 계획

| 단계 | 내용 | 순수 Ruby 테스트 | SketchUp 체크리스트 / 스크립트 |
|---|---|---|---|
| **1. 경로 엔진** | geom, graph, 점 판정, run, 검사(inspector), 자동 피팅 계획(DB는 임시 표) | 오차 1e-6 mm 증명, 점 판정·검사 항목별 케이스 | 속성 복사(선 나누기) 검증 스크립트, 엔진 결과를 선·점으로 그려보는 확인 스크립트 |
| **2. DB + 설정** | CSV 로더·검증, 초기 데이터, 라인번호 해석, 프로젝트 설정 | 모든 CSV 로드·필수값 검사, 라인번호 형식별 해석 | 설정 창 열기·CSV 가져오기 (UI는 3단계와 함께) |
| **3. 생성·재생성** | 메시, 모델 빌더, 사양 지정·색, 검사 표시, 생성·재생성, 태그, Undo, 메뉴·툴바 | 메시 닫힘·부피 부호, Plan→배치 데이터 | 예제 모델 자동 생성 스크립트(냉각수 헤더+분기+리듀서), 생성/Undo/재생성 체크 |
| **4. 인라인 부품** | 기록·매칭, 배치 툴(미리보기·툴팁·숫자 입력), 우클릭, 위치 잃음 목록, 앵글 밸브, 끝점 플랜지 | 선 수정 시나리오별 매칭(이동·분할·삭제·꺾임 추가) | 배치·수정·재생성 체크리스트 |
| **5. 물량** | 계산·집계, xlsx, HtmlDialog 미리보기 | 손계산 대조, xlsx를 openpyxl로 읽어 값·수식 확인 | 엑셀에서 열기·여유율 입력 확인 |
| **6. 패키징** | .rbz 빌드, 아이콘, 성능 측정, 사용 설명서 | 빌드 결과 파일 목록 검사 | 설치·제거·한글 경로 체크 |

각 단계마다 이 브랜치에 커밋하고 (a) 테스트 결과 (b) 체크리스트 (c) 예제 스크립트를 함께 준다.

---

## 12. 이번 범위 밖 (구조만 열어 둠)
그리기 도구(엔진에 점 목록 입력 가능), ISO 도면 / PCF 출력(Plan과 부품 속성에 필요한 정보 이미 있음),
.skp 라이브러리 모델(`lib_file` 열 + 로더 자리), 사각 덕트(형상·DB 시트 추가로 확장).

---

## 13. 질문 (답을 주면 바로 1단계 시작)

| # | 질문 | 내 제안 |
|---|---|---|
| Q1 | 모듈 이름 | `HyeRyeonTools::PipeRoute` (기존 안전난간 플러그인과 같은 회사 네임스페이스) |
| Q2 | **원본 중심선 위치**: 사용자가 그린 선을 (가) 모델 최상위에 그대로 두고 편집 대상으로 쓰고, 라인 그룹 안에는 "마지막 생성 스냅샷" 사본만 둘지, (나) 생성할 때 원본을 라인 그룹 안으로 옮길지 | **(가)**. 편집이 쉽고(그룹에 들어갈 필요 없음), 스냅샷은 재생성 때 무엇이 바뀌었는지 비교·인라인 위치 찾기에 쓴다 |
| Q3 | 사이즈 내부 표현 | 호칭 DN(mm 정수). 4" = 100A = DN100. PP/HDPE의 d110도 DN100에 대응 (sizes.csv) |
| Q4 | 인라인 부품 거리의 기준점 | **중심선 꼭짓점(작업점)** → 부품 중심. 엘보 끝면 기준이 필요하면 표시만 추가 |
| Q5 | 0.5°~5° 미세 꺾임: 생성 시 처리 | 검사에서 빨간 표시만, 생성은 그대로 진행(잘라 쓴 엘보). 0.5° 미만은 일직선으로 보고 시작·끝점을 잇는다 |
| Q6 | 리듀서 위치 | 리듀서 **큰 쪽 끝면을 사이즈 변화점**에 두고 작은 쪽 구간으로 들어감. 변화점이 꺾임점이면 큰 사이즈 엘보 다음에 리듀서 |
| Q7 | 편심 리듀서 기본 | 수평관 FOT(펌프 흡입 기준), 수직관은 자동 동심. 우클릭으로 FOT/FOB 변경 |
| Q8 | 분기가 헤더보다 훨씬 작아 이경 티 표가 없을 때 (예: DN300에서 DN25) | 이번엔 빨간 표시. 올렛(Weldolet/Sockolet)은 피팅 종류만 열어 두고 다음 범위로 |
| Q9 | 초기 DB 범위 | 7장 끝 목록 (DN15~600, 150/300#, 10K/20K, VG1/VG2, SDR11/17). 더 필요한 등급·규격 있으면 알려줘 |
| Q10 | 볼트·너트 집계 | 플랜지 이음 1개 = 볼트 n세트(DB bolt_n). 규격·길이별 "세트 수"로 표시 |
| Q11 | 끝점 플랜지 | 생성 옵션 "끝점 플랜지: 없음/전부" + 끝점을 클릭해 개별 켜기/끄기 (기록으로 저장) |
| Q12 | 수직관 핸들 기본 방향 | 프로젝트 설정에 +X / −X / +Y / −Y 중 선택 (기본 +Y) |
| Q13 | 회사 DB 공유 | 플러그인 기본 DB + 설정에서 공유 폴더 지정 시 우선 사용 |
| Q14 | 테스트 도구 | 이 서버에서만 minitest(Ruby 표준 번들) 사용. 플러그인 코드는 표준 라이브러리만 |
