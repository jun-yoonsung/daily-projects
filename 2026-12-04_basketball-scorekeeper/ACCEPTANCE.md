# 인수 기준 (Acceptance Criteria) — 농구 경기 기록기

상태 표시: `[ ]` 미충족 / `[x]` 충족. 모든 명령은 프로젝트 폴더에서 실행합니다.
- 엔진 테스트: `node --test tests/*.test.js`
- 화면 확인: `node tools/ui_check.js` (Playwright 필요, 개발용)
- HTML 검사: `python3 tools/check_html.py storyboard.html index.html`

## F1. 경기 설정 (필수)
- [x] **A1-1** Given 팀명과 선수 목록 / When `createGame` / Then 홈·원정 팀과 선수(고유 id 부여)가 만들어지고 1쿼터, 이벤트 0개로 시작한다. — 확인: `engine.test.js` › `createGame 기본 상태`
- [x] **A1-2** Given 한 팀 안에 등번호가 중복되거나 이름이 비었거나 선수가 0명 또는 16명 이상 / When `createGame` / Then 이유를 담은 한국어 오류가 발생한다. — 확인: `engine.test.js` › `createGame 검증`
- [x] **A1-3** Given 설정 화면 / When "샘플 로스터" 후 "경기 시작" / Then 기록 화면에 두 팀 이름과 선수 버튼(가상 선수 각 8명)이 보인다. — 확인: `ui_check.js` › `setup sample`
- [x] **A1-4** Given 설정 화면에서 등번호를 중복 입력 / When "경기 시작" / Then 화면에 한국어 오류가 표시되고 경기가 시작되지 않는다. — 확인: `ui_check.js` › `setup validation`

## F2. 기록 입력 (필수)
- [x] **A2-1** Given 진행 중 경기 / When `addEvent(game, {team, playerId, type})` / Then 현재 쿼터와 증가하는 seq 가 붙은 이벤트가 추가된다. 알 수 없는 type·팀·선수는 한국어 오류. — 확인: `engine.test.js` › `addEvent 기본·오류`
- [x] **A2-2** Given 1쿼터 / When `nextPeriod` 를 5번 / Then period 가 6 이 되고 라벨은 1Q,2Q,3Q,4Q,OT1,OT2 순이다. `prevPeriod` 는 1 아래로 내려가지 않는다. — 확인: `engine.test.js` › `쿼터 이동과 라벨`
- [x] **A2-3** Given 기록 화면 / When 선수 버튼 클릭 → "2점 성공" 클릭 / Then 스코어보드 점수가 2 오르고 로그 첫 줄에 그 기록이 나온다. 선수를 고르지 않고 기록 버튼을 누르면 안내 문구가 나오고 아무것도 기록되지 않는다. — 확인: `ui_check.js` › `record flow`

## F3. 박스스코어 (필수)
- [x] **A3-1** Given 정해진 이벤트 묶음(2점 3/5, 3점 2/4, 자유투 3/4, OREB 1, DREB 4, AST 5, STL 2, BLK 1, TOV 3, PF 2) / When `boxScore` / Then PTS 15, FG 5-9, 3P 2-4, FT 3-4, REB 5, EFF 20, TS% ≈ 0.6970 이다. — 확인: `engine.test.js` › `박스스코어 계산`
- [x] **A3-2** Given 여러 선수 기록 / When 팀 합계 계산 / Then 합계 행의 각 수치는 선수 행의 합이고, 팀 PTS 는 스코어보드 점수와 같다. FGA 0 인 선수의 FG%·TS% 는 null("-"). — 확인: `engine.test.js` › `팀 합계와 0 나눗셈`
- [x] **A3-3** Given 기록 화면 / When 기록을 추가 / Then 해당 선수의 박스스코어 행이 즉시 갱신된다. — 확인: `ui_check.js` › `record flow`

## F4. 스코어보드 · 파울 (필수)
- [x] **A4-1** Given 1쿼터 홈 2점·3점, 2쿼터 원정 자유투 / When `periodScores` / Then 쿼터별 점수 [5,0,…]·[0,1,…] 과 합계 5:1, 4쿼터 이전에도 4칸을 채우고 연장이 있으면 칸이 늘어난다. — 확인: `engine.test.js` › `쿼터별 점수`
- [x] **A4-2** Given 한 쿼터 팀 파울 4개 / When 5번째 파울 / Then `teamFouls` 가 5, `inPenalty` 가 true. 다음 쿼터에는 0 부터 다시 센다. — 확인: `engine.test.js` › `팀 파울과 페널티`
- [x] **A4-3** Given 4쿼터 팀 파울 3개 / When 연장(OT1)에서 파울 2개 / Then 연장 팀 파울은 5 로 이어서 세어 페널티다(FIBA). — 확인: `engine.test.js` › `연장 팀 파울은 4쿼터에 이어서`
- [x] **A4-4** Given 개인 파울 4개 선수 / When 5번째 파울 / Then `isFouledOut` true, 이후 그 선수의 `addEvent` 는 한국어 오류. — 확인: `engine.test.js` › `5반칙 퇴장`
- [x] **A4-5** Given 기록 화면 / When 한 팀이 한 쿼터에 5번째 파울, 한 선수가 5번째 개인 파울 / Then 팀 파울 칸에 "페널티", 선수 버튼에 "퇴장" 표시와 비활성화. — 확인: `ui_check.js` › `fouls & penalty`

## F5. 로그 · 수정 (필수)
- [x] **A5-1** Given 기록 여러 개 / When `playByPlay` / Then 최신순으로 쿼터 라벨·팀명·#번호 이름·한국어 내용·그 시점 점수("홈-원정")가 나온다. — 확인: `engine.test.js` › `플레이 로그`
- [x] **A5-2** Given 기록 3개 / When `undo` / Then 마지막 기록이 빠지고, `removeEvent(seq)` 는 해당 기록만 지운다. 기록이 없을 때 undo 는 아무 일도 하지 않는다. 퇴장 선수의 파울을 지우면 다시 기록 가능해진다. — 확인: `engine.test.js` › `되돌리기와 삭제`
- [x] **A5-3** Given 기록 화면 / When "되돌리기" 또는 로그의 "삭제" / Then 점수·박스스코어·로그가 다시 계산된다. — 확인: `ui_check.js` › `undo & delete`

## F6. 저장 · 내보내기 (필수)
- [x] **A6-1** Given 경기 / When `exportJSON` → `importJSON` / Then 같은 경기(팀·선수·이벤트·쿼터)가 복원된다. — 확인: `engine.test.js` › `JSON 왕복`
- [x] **A6-2** Given 형식이 틀린 JSON(문법 오류, format 불일치, 없는 선수를 가리키는 이벤트, 알 수 없는 type) / When `importJSON` / Then 각각 한국어 오류. — 확인: `engine.test.js` › `JSON 검증`
- [x] **A6-3** Given 경기 / When `toCSV` / Then 헤더 + 선수 행 + 팀 합계 행, 이름에 쉼표·따옴표가 있으면 올바르게 인용된다. — 확인: `engine.test.js` › `CSV 출력`
- [x] **A6-4** Given 기록 중인 경기 / When 페이지 새로 고침 / Then 경기(점수·로그·쿼터)가 그대로 복원된다. "새 경기" 는 확인 후 설정 화면으로 돌아간다. — 확인: `ui_check.js` › `persist reload`
- [x] **A6-5** Given 기록 화면 / When "JSON 내보내기" / "CSV 내보내기" / Then 파일이 다운로드되고(파일명 `game_YYYYMMDD.json`/`.csv` — 일부 브라우저가 한글 다운로드 파일명을 무시해 ASCII 로 정함), 내보낸 JSON 을 "JSON 불러오기" 로 열면 같은 점수가 나온다. 잘못된 파일은 화면에 오류 표시. — 확인: `ui_check.js` › `export/import`

## F7. 경기 리더 (선택)
- [x] **A7-1** Given 기록 / When `leaders(game, team)` / Then 팀별 득점·리바운드·어시스트 1위(동률이면 등번호 작은 선수, 모두 0 이면 null). 화면에 표시된다. — 확인: `engine.test.js` › `경기 리더`, `ui_check.js` › `leaders`

## F8. 키보드 단축키 (선택)
- [x] **A8-1** Given 선수가 선택된 상태 / When 키 `2`, `3`, `1`(자유투 성공), `F`(파울), `Z`(되돌리기) / Then 해당 기록이 추가/취소된다. 입력창에 포커스가 있을 때는 동작하지 않는다. — 확인: `ui_check.js` › `shortcuts`

## 문서
- [x] **D-1** storyboard.html 이 태그가 모두 닫힌 단일 파일이고 외부 참조가 없다. — 확인: `python3 tools/check_html.py storyboard.html index.html`

## 검증 요약 (2026-12-04)
- 필수 23/23 · 선택 2/2 · 문서 1/1 = **26/26 충족**
- `node --test tests/*.test.js` → 17개 통과
- `node tools/ui_check.js` → 화면 확인 12/12 통과 (가로 390px 모바일 가로 스크롤 없음, 페이지 오류 0건 포함)
- `python3 tools/check_html.py storyboard.html index.html` → 둘 다 OK
