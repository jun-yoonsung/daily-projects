# 인수 기준 — 정규식 오토마타 엔진 (regexa)

상태 표시: [ ] 미충족 / [x] 충족. **현황(2026-12-11): 필수 20/20 + 선택 2/2 + 문서 2/2 = 24/24 충족** (node:test 25개 통과 + 헤드리스 Chromium 으로 storyboard 화면·오류 없음 확인)
확인 명령은 프로젝트 폴더(`2026-12-11_regex-automata-engine`)에서 실행합니다.
테스트 전체 실행: `npm test` (= `node --test tests/*.test.js`)

## F1. 파서 (필수)
- [x] A1. Given `a(b|c)*d+e?f{2,3}[^x-z]\.` / When 파싱 / Then 오류 없이 AST 가 만들어지고 `show` 의 AST 트리에 각 연산자가 나타난다. (테스트 `parse: 지원 문법 전체`)
- [x] A2. Given 잘못된 패턴 `a(b|c`, `*a`, `a{3,1}`, `[z-a]`, `a\`, `[abc`, `a{1001}` / When 파싱 / Then 각각 한국어 `RegexSyntaxError` 와 오류 위치(index)가 나오고, CLI 는 캐럿(^) 표시와 함께 종료 코드 2 를 낸다. (테스트 `parse: 오류 위치`, `cli: 패턴 오류 종료 코드 2`)
- [x] A3. Given `^abc$` 와 `abc` / When 전체 매칭 / Then 같은 결과이고, 패턴 중간의 `^`/`$` 는 지원하지 않는다는 오류가 난다. (테스트 `parse: 앵커`)

## F2. 문자 집합 (필수)
- [x] A4. Given 겹치거나 붙은 구간 `[[5,9],[1,3],[4,4]]` / When 정규화 / Then `[[1,9]]` 이고, 여집합의 여집합은 원래 집합이다. (테스트 `charset: 정규화·여집합`)
- [x] A5. Given 패턴 `[a-m]x|[h-z]` / When 알파벳 분할 / Then 같은 클래스의 모든 문자는 패턴의 모든 집합에 대해 포함 여부가 같고, 클래스 수는 경계 수 + 1 이하이다. (테스트 `charset: 알파벳 분할`)

## F3. NFA (필수)
- [x] A6. Given Thompson 구성 / When 패턴 `(a|b)*abb` / Then NFA 상태 수가 패턴 크기에 선형(연산자당 상수 개)이고, NFA 시뮬레이션이 `abb`, `aabb`, `babb` 는 받아들이고 `ab`, `abba` 는 거부한다. (테스트 `nfa: 기본 매칭`)

## F4. DFA · 최소화 (필수)
- [x] A7. Given `(a|b)*abb` / When 부분집합 구성 후 최소화 / Then 최소 DFA 상태 수가 4(데드 상태 제외)이다. (테스트 `dfa: 교과서 예제`)
- [x] A8. Given 무작위 패턴 300개 × 무작위 문자열 각 30개 / When NFA·DFA·최소 DFA·JS `new RegExp('^(?:'+p+')$')` 로 전체 매칭 / Then 네 결과가 모두 같다. (테스트 `random: RegExp 대조`)
- [x] A9. Given 같은 언어의 서로 다른 패턴(`(a|b)*` 와 `(a*b*)*`) / When 최소화 / Then 상태 수가 같다(최소 DFA 유일성). (테스트 `dfa: 최소성`)
- [x] A10. Given DFA 상태 수가 상한을 넘는 패턴(`(a|b)*a(a|b){14}`, 상한 1,000) / When DFA 구성 / Then 한국어 오류("DFA 상태가 너무 많습니다")가 나고, CLI `match --engine nfa` 로는 계속 매칭된다. (테스트 `dfa: 상태 상한`)

## F5. match (필수)
- [x] A11. Given `match "[a-c]+@(x|y)\.com" abc@x.com a@z.com` / When 실행 / Then 문자열별 ✔/✘ 가 출력되고 종료 코드 1, 모두 일치하면 0 이다. (테스트 `cli: match 종료 코드`)
- [x] A12. Given `--engine nfa|dfa|min` / When 같은 입력 / Then 결과가 같다. (테스트 `cli: match 엔진 선택`)

## F6. search (필수)
- [x] A13. Given 무작위 패턴·텍스트 / When `search` / Then 결과가 "각 위치에서 가장 긴 전체 일치 부분 문자열을 찾고, 일치 끝으로 건너뛰기(빈 일치면 한 칸 전진)" 무차별 구현과 같다. (테스트 `random: search 무차별 대조`)
- [x] A14. Given `search "\d{3}-\d{4}" --file samples/memo.txt` / When 실행 / Then 줄 번호·열·일치 문자열이 출력되고, 일치가 없으면 "일치 없음" 과 종료 코드 1 이다. (테스트 `cli: search 파일`)

## F7. show (필수)
- [x] A15. Given `show "(a|b)*abb"` / When 실행 / Then AST 트리, NFA/DFA/최소 DFA 상태 수, 최소 DFA 전이 표(시작 `→`, 수락 `*` 표시)가 출력된다. (테스트 `cli: show`)
- [x] A16. Given `show ... --dot --kind nfa|dfa|min` / When 실행 / Then `digraph` 로 시작하고 중괄호가 맞으며, 수락 상태가 `doublecircle` 인 DOT 텍스트가 나온다. (테스트 `cli: show --dot`)

## F8. equiv (필수)
- [x] A17. Given `equiv "(a|b)*" "(a*b*)*"` / When 실행 / Then "같은 언어" 와 종료 코드 0. (테스트 `cli: equiv 같음`)
- [x] A18. Given `equiv "a*b*" "(ab)*"` / When 실행 / Then 최단 반례 `"a"` 와 "왼쪽만 받아들임" 이 출력되고 종료 코드 1. (테스트 `cli: equiv 다름`)
- [x] A19. Given 무작위 패턴 쌍 200개 / When `equiv` / Then 반례가 있으면 실제로 두 RegExp 결과가 다르고, 길이 0..L 의 모든 문자열 무차별 비교로 그보다 짧은 반례가 없으며, "같음" 이면 무차별 비교에서도 차이가 없다. (테스트 `random: equiv 무차별 대조`)

## F9. JSON (필수)
- [x] A20. Given `--json` / When match/search/show/equiv / Then `JSON.parse` 가능한 결과에 핵심 필드(`results`, `matches`, `counts`, `equivalent`/`counterexample`)가 있다. (테스트 `cli: json`)

## F10. bench (선택)
- [x] A21. Given `bench --max 22 --timeout 500` / When 실행 / Then n 별 JS RegExp 시간(초과 시 "시간 초과")과 DFA 시간 표가 출력되고, DFA 결과가 RegExp 결과(종료된 경우)와 같다. (테스트 `cli: bench`)

## F11. sample (선택)
- [x] A22. Given `sample "(ab|c)*" -n 6` / When 실행 / Then 길이순·사전순으로 `""`, `c`, `ab`, `cc`, `abc`, `cab` 이 출력되고 각 문자열이 RegExp 로도 일치한다. (테스트 `cli: sample`)

## 문서
- [x] D1. storyboard.html 이 외부 의존성(script src, link href, http URL) 없이 열리고 태그가 짝이 맞는다. (테스트 `docs: storyboard`)
- [x] D2. README 에 상태·분류·실행 방법·의미 차이(가장 왼쪽-가장 긴 일치 등)·TODO·작업 기록이 있다. (화면 확인)
