# 인수 기준 — 미니 스프레드시트 (minisheet)

상태 표시: [ ] 미충족 / [x] 충족. **현황(2026-12-13): 필수 24/24 + 선택 1/1 + 문서 1/1 = 26/26 충족** (엔진 테스트 18개 통과 + `tools/ui_check.js` 화면 확인 9/9 통과)
확인 명령은 프로젝트 폴더(`2026-12-13_mini-spreadsheet`)에서 실행합니다.
- 엔진 테스트: `node --test tests/*.test.js` (또는 `npm test`)
- 화면 확인: `node tools/ui_check.js` (헤드리스 Chromium, 개발용)
- HTML 검사: `python3 tools/check_html.py storyboard.html index.html`

## F1. 셀 주소 (필수)
- [x] A1. Given `A1`, `z50`, `$B$3`, `C$4`, `AA1`, `A0`, `A51` / When 주소 파싱 / Then 앞의 4개는 (열,행,절대 여부)로 해석되고 `AA1`·`A0`·`A51` 은 범위 밖으로 거부된다. 범위 `B3:A1` 은 `A1:B3` 으로 정규화되어 6칸으로 펼쳐진다. (테스트 `address.test.js`)

## F2. 수식 파서 (필수)
- [x] A2. Given `=1+2*3^2`, `=-2^2`, `=(1+2)*3`, `=2^3^2`, `=50%`, `=1+2&"x"`, `=1<2=TRUE` / When 평가 / Then 19, 4(단항 마이너스가 거듭제곱보다 먼저, 엑셀 규칙), 9, 64(거듭제곱 왼쪽 결합, 엑셀 규칙), 0.5, `"3x"`, TRUE. (테스트 `formula.test.js` › 우선순위)
- [x] A3. Given `="say ""hi"""`, `=TRUE`, `=sum(1,2)`(소문자 함수) / When 평가 / Then `say "hi"`, TRUE, 3. (테스트 `formula.test.js` › 리터럴)
- [x] A4. Given `=1+`, `=(1`, `=SUM(1,`, `=1 2`, `="abc`, `=A1:` / When 입력 / Then 값은 `#ERROR!` 이고 메시지는 한국어이며 오류 위치(글자 번호)를 포함한다. (테스트 `formula.test.js` › 문법 오류)

## F3. 평가와 오류 값 (필수)
- [x] A5. Given 빈 셀 A1, 숫자형 문자열 셀 B1=`="5"`, 문자열 셀 C1=`abc` / When `=A1+1`, `=A1&"x"`, `=B1*2`, `=C1+1` / Then 1, `"x"`, 10, `#VALUE!`. (테스트 `eval.test.js` › 형 변환)
- [x] A6. Given `=1/0`, `=FOO(1)`, `=SQRT(-1)`, 그리고 A1=`=1/0` 일 때 `=A1+1`, `=SUM(A1,2)`, `=IFERROR(A1,"대체")` / When 평가 / Then `#DIV/0!`, `#NAME?`, `#VALUE!`, `#DIV/0!`, `#DIV/0!`, `대체`(오류 전파 + IFERROR 처리). (테스트 `eval.test.js` › 오류 전파)
- [x] A7. Given 숫자·문자열·빈 칸·불리언이 섞인 범위 / When SUM AVERAGE MIN MAX COUNT COUNTA / Then 범위 안 문자열·빈 칸은 숫자 집계에서 제외되고 COUNTA 는 비어 있지 않은 칸 수, 빈 범위 AVERAGE 는 `#DIV/0!`. (테스트 `eval.test.js` › 집계 함수)
- [x] A8. Given IF(조건 결과에 따라 한쪽만 평가: `=IF(TRUE,1,1/0)` → 1), AND OR NOT ROUND(2.5→3, -2.5→-3, 1234.5,-2 → 1200) ABS POWER MOD(-7,2→1) CONCAT LEN UPPER LOWER / When 평가 / Then 기대 값, 인자 개수가 틀리면 `#VALUE!`. (테스트 `eval.test.js` › 기타 함수)

## F4. 의존성 그래프·증분 재계산 (필수)
- [x] A9. Given A1=1, B1=`=A1*2`, C1=`=B1+1`, D1=`=5`(무관), E1=`=SUM(A1:A3)` / When A1 을 10 으로 변경 / Then 재계산 목록은 정확히 {B1, C1, E1} 이고 B1 이 C1 보다 먼저 계산되며 D1 은 다시 계산되지 않는다. (테스트 `graph.test.js` › 증분)
- [x] A10. Given C1=`=A1` 을 `=B1` 로 수정 / When 이후 A1 변경 / Then C1 은 재계산되지 않고 B1 변경 시에만 재계산된다(낡은 간선 제거). (테스트 `graph.test.js` › 간선 갱신)
- [x] A11. Given 1,000단 체인(A1 ← B1… 형태로 이어지는 1,000개 수식, 열/행을 돌며 배치) / When 첫 셀 변경 / Then 스택 넘침 없이 마지막 셀까지 올바르게 갱신된다. (테스트 `graph.test.js` › 긴 체인)
- [x] A12. Given 무작위 시트 200개(수식이 앞쪽 셀만 참조) / When 무작위 셀 변경 후 증분 재계산 / Then 모든 셀 값이 "처음부터 전부 다시 계산"한 결과와 같다. (테스트 `graph.test.js` › 무작위 대조)

## F5. 순환 참조 (필수)
- [x] A13. Given `A1==A1`, A1=`=B1`/B1=`=A1`, A1=`=SUM(A1:A3)`(범위 자기 포함), 3단 순환 / When 평가 / Then 순환에 참여한 모든 셀이 `#CYCLE!`, 순환 셀을 참조하는 바깥 셀도 `#CYCLE!`. (테스트 `cycle.test.js` › 감지)
- [x] A14. Given 순환 상태에서 한 셀을 숫자로 바꿈 / When 재계산 / Then 순환이 풀린 셀들과 그 의존 셀이 정상 값으로 복구된다. (테스트 `cycle.test.js` › 복구)

## F6. 복사/붙여넣기 참조 이동 (필수)
- [x] A15. Given `=B2*$E$1+C$1+$D3+SUM(A1:B2)` 를 B5 에서 C7 로 복사 / When 이동 / Then `=C4*$E$1+D$1+$D5+SUM(B3:C4)`. 문자열 리터럴 안의 `"A1"` 은 바뀌지 않는다. (테스트 `copy.test.js` › 이동)
- [x] A16. Given `=A1` 을 B2 에서 A1 로 복사(왼쪽/위로 밀려 시트 밖) / When 이동 / Then `=#REF!` 가 되고 값은 `#REF!`. (테스트 `copy.test.js` › 범위 밖)

## F7. 직렬화 (필수)
- [x] A17. Given 값·수식이 있는 시트 / When `toJSON` → 새 시트 `fromJSON` / Then 모든 원본 입력과 값이 같다. 형식이 틀린 JSON(`format` 누락, 잘못된 주소 키, 문자열이 아닌 값)은 한국어 오류로 거부되고 기존 시트는 바뀌지 않는다. (테스트 `serialize.test.js` › JSON)
- [x] A18. Given 쉼표·따옴표·줄바꿈이 든 문자열, 오류 값, 빈 칸 / When `toCSV` / Then 사용 영역만 표시 값으로 출력되고 RFC 4180 방식으로 이스케이프된다. (테스트 `serialize.test.js` › CSV)

## F8. 그리드 UI (필수)
- [x] A19. Given 페이지 열기 / When 첫 화면 / Then 26열×50행 그리드·열/행 머리글·예제 가계부가 보이고 A1 이 선택되며 콘솔 오류가 없다. (`ui_check.js` › 첫 화면)
- [x] A20. Given B2 선택 / When `1200` 타이핑 후 Enter / Then B2 에 1,200 표시(오른쪽 정렬), 선택은 B3. Tab 은 오른쪽, Esc 는 편집 취소, 방향키 이동, Delete 지우기, F2/더블클릭 편집이 동작한다. (`ui_check.js` › 입력·이동)
- [x] A21. Given 수식 셀 선택 / When 수식 입력줄 확인 / Then 원본 수식이 보이고, 문법 오류 셀은 빨간 `#ERROR!` 와 입력줄 아래 한국어 메시지가 보인다. 수식 입력줄에서 직접 수정해 Enter 해도 반영된다. (`ui_check.js` › 수식 입력줄)

## F9. 되돌리기/다시 실행 (필수)
- [x] A22. Given 편집 3번 / When Ctrl+Z 3번, Ctrl+Y 2번 / Then 화면 값이 각각 원래 상태와 두 번째 편집 후 상태와 같다. 새 편집을 하면 다시 실행 목록은 비워진다. (`ui_check.js` › 되돌리기)

## F10. 복사/붙여넣기 UI (필수)
- [x] A23. Given `=B2*$E$1` 셀 / When Ctrl+C 후 한 칸 아래에서 Ctrl+V / Then 붙인 셀의 원본은 `=B3*$E$1` 이고 값이 올바르며, 붙여넣기도 Ctrl+Z 로 되돌릴 수 있다. (`ui_check.js` › 복사 붙여넣기)

## F11. 저장 (필수)
- [x] A24. Given 편집 후 새로고침 / When 페이지 다시 열기 / Then 내용이 복원된다(localStorage). JSON 저장 다운로드 → 새 시트 → JSON 열기로 동일 내용 복원, CSV 다운로드 내용이 엔진 `toCSV` 와 같다, "예제" 버튼으로 예제 시트를 다시 불러온다. (`ui_check.js` › 저장)

## F12. 의존 관계 강조 (선택)
- [x] A25. Given 합계 셀 선택 / When 화면 확인 / Then 참조 셀에 `prec` 강조(파랑), 의존 셀에 `dep` 강조(주황)가 붙고, 값 변경 후 재계산된 셀에 깜빡임 클래스가 붙으며 상태줄에 "재계산 n개" 가 표시된다. (`ui_check.js` › 강조)

## 문서
- [x] A26. storyboard.html·index.html 이 외부 의존성 없이 열리고 태그 짝이 맞으며, storyboard 장면이 PRD 시나리오 1~7 과 일치한다. (`tools/check_html.py` + 헤드리스 Chromium 화면 확인)
