# 인수 기준 (Acceptance Criteria) — 미로 생성 · 경로 탐색 시각화기

상태 표시: `[ ]` 미충족 / `[x]` 충족. 모든 명령은 프로젝트 폴더에서 실행합니다.
- 엔진 테스트: `node --test tests/*.test.js`
- 화면 확인: `node tools/ui_check.js` (Playwright 필요, 개발용)
- HTML 검사: `python3 tools/check_html.py storyboard.html index.html`

## F1. 난수 · 격자 (필수)
- [ ] **A1-1** Given 같은 시드 / When `rng(seed)` 로 난수 1,000개 생성 / Then 두 번 생성한 수열이 같고 모두 [0,1) 범위, 다른 시드는 다른 수열. — 확인: `maze.test.js` › `시드 난수 재현성`
- [ ] **A1-2** Given 짝수이거나 5 미만·101 초과 크기 / When `generate` / Then 한국어 오류(예: "가로 크기는 5~101 사이의 홀수여야 합니다"). — 확인: `maze.test.js` › `크기 검증`

## F2. 미로 생성 (필수)
- [ ] **A2-1** Given 크기 31×21, 시드 42, 알고리즘 backtracker·prim 각각 / When `generate` / Then 가장자리가 모두 벽이고, 모든 길 칸이 하나로 연결되며, 길 칸 그래프의 간선 수 = 길 칸 수 − 1(루프 없는 완전 미로). — 확인: `maze.test.js` › `완전 미로 성질`
- [ ] **A2-2** Given 같은 크기·시드·알고리즘 / When `generate` 두 번 / Then 칸 배열이 완전히 같고, 시드를 바꾸면 달라진다. — 확인: `maze.test.js` › `생성 재현성`
- [ ] **A2-3** Given 무작위 시드 50개 × 2 알고리즘 × 여러 크기 / When `generate` / Then 모두 A2-1 성질을 만족하고 출발 (1,1)·도착 (w−2,h−2) 이 길 칸이다. — 확인: `maze.test.js` › `무작위 미로 속성 검사`
- [ ] **A2-4** Given 완전 미로 / When `addLoops(grid, 1.0, seed)` / Then 막다른 길(이웃 길 1개인 방, 출발·도착 제외)이 0개가 되고 간선 수 > 길 칸 수 − 1(루프 존재). `addLoops(grid, 0)` 은 격자를 바꾸지 않는다. — 확인: `maze.test.js` › `루프 추가`

## F3. 탐색 (필수)
- [ ] **A3-1** Given 미로 / When `solve(grid, alg)` (bfs, dfs, greedy, astar) / Then `path` 가 출발로 시작해 도착으로 끝나고, 연속 칸이 상하좌우로 인접한 길 칸이며 중복이 없다. `visited` 는 중복 없고 출발로 시작해 도착 칸을 포함한다. — 확인: `maze.test.js` › `경로 유효성`
- [ ] **A3-2** Given 루프가 있는 미로 100개 / When BFS·A* 실행 / Then 두 경로 길이가 같고(최단), 독립 구현한 거리 계산(전체 BFS 거리표)과 일치하며, A* 방문 수 ≤ BFS 방문 수. DFS·Greedy 경로 길이는 최단 이상. — 확인: `maze.test.js` › `최단성과 방문 수`
- [ ] **A3-3** Given 도착이 벽으로 완전히 막힌 격자 / When 4종 탐색 / Then `found:false`, `path:null`, `visited` 는 출발에서 닿는 모든 칸(개수 일치). — 확인: `maze.test.js` › `경로 없음`
- [ ] **A3-4** Given 손으로 만든 작은 격자(5×5 등) / When BFS·DFS / Then 방문 순서가 이웃 순서(상·우·하·좌)에 따른 기대 순서와 정확히 같다. 같은 입력이면 항상 같은 결과. — 확인: `maze.test.js` › `결정적 방문 순서`

## F4. 시각화 (필수)
- [ ] **A4-1** Given `index.html` 을 열면 / When 첫 화면 / Then 기본 미로(31×21, 시드 42)가 캔버스에 그려지고, 출발·도착 표시가 보이며, 콘솔 오류가 없다. — 확인: `ui_check.js` › `initial render`
- [ ] **A4-2** Given 속도 "보통" / When "탐색 실행" / Then 애니메이션이 진행되는 동안 방문 칸 카운터가 증가하고, 끝나면 경로가 강조되며 통계가 표시된다. — 확인: `ui_check.js` › `animate run`
- [ ] **A4-3** Given 실행 중 / When "일시정지" → 잠시 후 / Then 카운터가 멈추고, "재개" 시 이어서 증가해 완료된다. — 확인: `ui_check.js` › `pause resume`
- [ ] **A4-4** Given 속도 "즉시" / When "탐색 실행" / Then 다음 프레임 안에 결과(방문 수·경로 길이)가 엔진 결과와 같게 표시된다. — 확인: `ui_check.js` › `instant run`

## F5. 통계 · 비교 (필수)
- [ ] **A5-1** Given 미로 / When "모두 비교" / Then 표에 BFS·DFS·Greedy·A* 4행과 방문 칸 수·경로 길이·최단 여부(✓/✗)가 표시되고 값은 엔진 `compareAll` 결과와 같다. — 확인: `maze.test.js` › `compareAll`, `ui_check.js` › `compare table`
- [ ] **A5-2** Given 도착이 막힌 격자 / When 탐색 / Then 통계에 "경로 없음" 이 표시된다. — 확인: `ui_check.js` › `no path`

## F6. 편집 (필수)
- [ ] **A6-1** Given 길 칸 / When 캔버스에서 클릭(벽 그리기 모드) / Then 그 칸이 벽이 되고, 벽 칸을 클릭하면 길이 된다. 가장자리·출발·도착 칸은 바뀌지 않는다. — 확인: `maze.test.js` › `toggleWall`, `ui_check.js` › `edit walls`
- [ ] **A6-2** Given 출발(S) 칸 / When 다른 길 칸으로 드래그 / Then 출발 위치가 옮겨지고 탐색이 새 위치에서 시작한다. 벽 칸으로는 옮겨지지 않는다. — 확인: `maze.test.js` › `moveEndpoint`, `ui_check.js` › `drag start`
- [ ] **A6-3** Given 탐색 결과가 그려진 상태 / When "결과 지우기" 또는 편집 / Then 방문/경로 색이 사라지고 미로만 남는다. — 확인: `ui_check.js` › `edit walls`

## F7. 텍스트 내보내기/불러오기 (선택)
- [ ] **A7-1** Given 미로 / When `toText` → `fromText` / Then 같은 격자·출발·도착이 복원된다. 잘못된 문자, 줄 길이 불일치, S/G 누락·중복은 한국어 오류. — 확인: `maze.test.js` › `텍스트 왕복과 검증`
- [ ] **A7-2** Given 화면 / When "텍스트 내보내기" 후 같은 텍스트를 "텍스트 불러오기" / Then 같은 미로가 그려진다. 잘못된 텍스트는 오류 문구. — 확인: `ui_check.js` › `text io`

## F8. 키보드 단축키 (선택)
- [ ] **A8-1** Given 화면 / When Space, N, C 키 / Then 각각 실행/일시정지, 새 미로, 결과 지우기가 동작한다(입력 칸에 포커스가 있으면 무시). — 확인: `ui_check.js` › `shortcuts`

## 문서
- [ ] **D-1** storyboard.html 이 외부 의존성 없이 열리고 태그가 모두 닫혀 있다. — 확인: `python3 tools/check_html.py storyboard.html index.html`
