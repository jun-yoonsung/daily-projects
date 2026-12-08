# 인수 기준 (Acceptance Criteria) — 2048 게임 + Expectimax AI

상태 표시: `[ ]` 미충족 / `[x]` 충족. 모든 명령은 프로젝트 폴더에서 실행합니다.
- 엔진·AI·벤치마크 테스트: `node --test tests/*.test.js` (16개)
- 화면 확인: `node tools/ui_check.js` (Playwright 필요, 개발용)
- 벤치마크: `node tools/bench.js --games 20 --depth 2 --seed 1`
- HTML 검사: `python3 tools/check_html.py storyboard.html index.html`

## F1. 보드 엔진 (필수)
- [x] **A1-1** Given 한 줄 `[2,2,2,2]`, `[2,2,4,4]`, `[4,0,4,4]`, `[2,0,0,2]`, `[8,4,2,2]`, `[2,4,8,16]` / When `slideRow` / Then 각각 `[4,4,0,0]`(+8), `[4,8,0,0]`(+12), `[8,4,0,0]`(+8), `[4,0,0,0]`(+4), `[8,4,4,0]`(+4), 변화 없음(+0). 합쳐진 타일은 같은 이동에서 다시 합쳐지지 않는다. — 확인: `game.test.js` › `slideRow 규칙`
- [x] **A1-2** Given 손으로 만든 보드 / When `move` 4방향 / Then 기대 보드·점수와 같고, 변화가 없는 방향은 `moved:false` 이며 원본 보드는 변경되지 않는다. — 확인: `game.test.js` › `4방향 이동`
- [x] **A1-3** Given 무작위 보드 300개 / When 각 방향 `move` / Then 보드를 회전·반전해 left 로 계산한 결과와 같고(대칭 일관성), 타일 값의 합이 보존된다. — 확인: `game.test.js` › `대칭 속성 검사`

## F2. 난수 · 생성 · 판정 (필수)
- [x] **A2-1** Given 같은 시드 / When `newGame(seed)` 후 같은 이동 순서 20수 / Then 두 게임의 보드·점수가 매 수 같고, 다른 시드는 시작 보드가 (대부분) 다르다. 새 게임은 타일이 정확히 2개다. — 확인: `game.test.js` › `시드 재현성`
- [x] **A2-2** Given 빈 보드에 타일 10,000번 생성 / When 값 집계 / Then 4 의 비율이 0.08~0.12 이고 생성 위치는 항상 빈 칸이다. — 확인: `game.test.js` › `타일 생성 분포`
- [x] **A2-3** Given 꽉 차고 인접한 같은 값이 없는 보드 / When `canMove` / Then false(게임 오버), 꽉 찼지만 합칠 수 있으면 true. 2048 타일이 처음 생기면 `won:true`. — 확인: `game.test.js` › `게임 오버·승리 판정`
- [x] **A2-4** Given 진행 중인 게임 / When `serialize` → `deserialize` 후 같은 이동 10수 / Then 원래 게임을 이어간 것과 결과가 같다(난수 상태 포함). — 확인: `game.test.js` › `직렬화`

## F3. Expectimax AI (필수)
- [x] **A3-1** Given 한 방향만 이동 가능한 보드 / When `bestMove` / Then 그 방향을 고르고 나머지 방향 점수는 `null`. 이동 불가 보드면 `dir:null`. — 확인: `ai.test.js` › `가능한 방향만 선택`
- [x] **A3-2** Given 작은 보드(빈 칸 1~2개) / When `bestMove(depth 1)` / Then 각 방향 점수가 "이동 후 모든 빈 칸 × {2:0.9,4:0.1} 생성 결과의 평가값 기대값"을 직접 계산한 값과 1e-9 이내로 같다. — 확인: `ai.test.js` › `우연 노드 기대값`
- [x] **A3-3** Given 같은 보드 / When `bestMove` 두 번 / Then 결과가 같다(결정적). 깊이 2 에서 시작 보드 1수 계산이 200ms 미만. — 확인: `ai.test.js` › `결정성·속도`
- [x] **A3-4** Given 시드 1~5 게임 / When AI(깊이 2)로 끝까지 플레이 vs 같은 시드 무작위 플레이 / Then AI 평균 점수가 무작위의 5배 이상이고 AI 최대 타일이 모두 512 이상. — 확인: `ai.test.js` › `무작위 대비 우위`

## F4. 웹 화면 (필수)
- [x] **A4-1** Given `index.html` 을 열면 / When 첫 화면 / Then 4×4 칸 16개, 타일 2개, 점수 0 이 보이고 콘솔 오류가 없다. — 확인: `ui_check.js` › `initial render`
- [x] **A4-2** Given 시드 고정 게임 / When 방향키(→)와 WASD(a) 입력 / Then 화면 보드가 엔진으로 같은 이동을 계산한 결과와 같고 점수 표시가 갱신된다. 무효 이동은 보드를 바꾸지 않는다. — 확인: `ui_check.js` › `keyboard moves`
- [x] **A4-3** Given 보드 위 / When 터치/포인터 스와이프(왼쪽으로 60px 이상) / Then left 이동이 적용된다. — 확인: `ui_check.js` › `swipe`
- [x] **A4-4** Given 3수 진행 / When "되돌리기" 3번 / Then 시작 보드·점수 0 으로 돌아가고, 다시 같은 방향으로 이동하면 처음과 같은 타일이 생성된다. — 확인: `ui_check.js` › `undo`

## F5. 힌트 · 자동 플레이 · 오버레이 (필수)
- [x] **A5-1** Given 진행 중 / When "힌트" / Then 추천 방향(화살표 텍스트)과 4방향 평가 막대가 표시되고, 추천 방향이 엔진 `bestMove` 와 같다. 불가능 방향은 "불가" 로 표시. — 확인: `ui_check.js` › `hint`
- [x] **A5-2** Given "AI 자동" 시작 / When 1초 대기 / Then 이동 수가 증가하고 버튼이 "정지" 로 바뀌며, "정지" 후에는 이동 수가 더 늘지 않는다. — 확인: `ui_check.js` › `autoplay`
- [x] **A5-3** Given 이동 불가 보드를 불러온 상태 / When 화면 갱신 / Then "게임 오버" 오버레이와 최종 점수, "새 게임" 버튼이 보인다. 2048 타일 생성 직후에는 "2048 달성!" 과 "계속하기" 가 보이고, 계속하기 후 플레이가 이어진다. — 확인: `ui_check.js` › `overlays`

## F6. 벤치마크 CLI (필수)
- [x] **A6-1** Given `node tools/bench.js --games 5 --depth 2 --seed 1` / When 실행 / Then AI·무작위 두 줄 표(평균·중앙 점수, 최대 타일 분포, 2048 도달률, 평균 수 수, 수당 ms)가 출력되고 종료 코드 0. 같은 명령 두 번의 점수 결과가 같다. `--json` 은 파싱 가능한 JSON. 잘못된 인자는 한국어 오류와 종료 코드 2. — 확인: `bench.test.js`

## F7·F8. 선택 기능
- [x] **A7-1** (선택) Given 시드 입력란에 `123` 입력 후 새 게임 / When 시작 / Then 보드가 `newGame(123)` 과 같고, 최고 점수가 새로고침 후에도 유지된다(localStorage 사용 가능 환경). — 확인: `ui_check.js` › `seed and best`
- [x] **A8-1** (선택) Given 깊이 선택 1/2/3 / When 힌트 / Then 표시된 탐색 노드 수가 깊이에 따라 증가한다. — 확인: `ui_check.js` › `depth select`

## 문서
- [x] **D-1** storyboard.html 이 태그 균형이 맞고 외부 의존성이 없다. — 확인: `python3 tools/check_html.py storyboard.html index.html`

## 검증 결과 (2026-12-08)
- 충족: **필수 19/19 + 선택 2/2 + 문서 1/1 = 22/22**
- `node --test tests/*.test.js` → 16개 통과 (A3-4: 시드 1~5 AI 평균 30,550점 · 무작위 1,278점, AI 최대 타일 모두 2048)
- `node tools/ui_check.js` → 12/12 통과 (A4-1~A5-3, A7-1, A8-1 + 모바일 375px 가로 스크롤 없음 + 콘솔 오류 없음)
- `node tools/bench.js --games 20 --depth 2 --seed 1` → AI 평균 31,687점 · 2048 도달 85% · 0.13ms/수, 무작위 평균 1,007점
- `python3 tools/check_html.py storyboard.html index.html` → 둘 다 OK
