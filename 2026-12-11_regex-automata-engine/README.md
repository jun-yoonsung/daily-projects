# 정규식 오토마타 엔진 (regexa)

- **상태: 완료**
- 분류: 일반 (오토마타 이론 · 알고리즘 · Node.js CLI)
- 시작일: 2026-12-11
- 마지막 업데이트: 2026-12-11
- 문서: [PRD.md](PRD.md) · [ACCEPTANCE.md](ACCEPTANCE.md) (필수 20/20 + 선택 2/2 + 문서 2/2 = 24/24 충족) · [storyboard.html](storyboard.html)

## 프로젝트 설명
정규식을 **AST → Thompson NFA → 부분집합 구성 DFA → Hopcroft 최소 DFA** 로 직접 변환하는, 외부 의존성 없는 Node.js CLI·라이브러리입니다.
백트래킹 없이 입력 길이에 선형 시간으로 매칭하고, 오토마타를 표·DOT 로 보여주며, 두 정규식이 같은 언어인지 판정해 최단 반례를 찾습니다.

- **파서**: 리터럴, `.`, 연결, `|`, `* + ?`, `{m}` `{m,}` `{m,n}`(≤1000), `( )` `(?: )`, `[a-z]` `[^…]` `[]` `[^]`, `\d \w \s \D \W \S \n \t \r \f \v \0 \xHH \uHHHH`, 맨 앞 `^`·맨 뒤 `$`.
  잘못된 패턴은 위치를 캐럿(^)으로 짚는 한국어 오류(종료 코드 2)
- **문자 집합**: UTF-16 코드 유닛 구간 리스트(정규화·합집합·여집합). 패턴의 모든 집합 경계로 **알파벳을 분할**해 DFA 전이를 "클래스" 단위로 저장(`\w` 가 있어도 전이 열이 수만 개가 되지 않음)
- **NFA**: Thompson 구성(연산자당 상태 2개), ε-폐포, 상태 집합 시뮬레이션. NFA 상태 상한 20,000
- **DFA**: 부분집합 구성(데드 상태 생략), 상태 상한(기본 10,000, `--max-states`) 초과 시 한국어 오류 → `--engine nfa` 로는 계속 매칭 가능
- **최소화**: Hopcroft 분할 정제 + 도달 불가/데드 블록 제거 + 시작 상태 BFS 번호 매기기(정규형)
- **검색**: 겹치지 않는 **가장 왼쪽-가장 긴** 일치(빈 일치 뒤에는 한 칸 전진), 줄·열 표시
- **동치 판정**: 두 패턴을 같은 알파벳 분할 위의 최소 DFA 로 만든 뒤 곱 오토마타 BFS → 최단·사전순 최소 반례
- **열거(`sample`)**, **성능 비교(`bench`)**: `(a+)+b` 에서 JS RegExp(백트래킹, 자식 프로세스 + 시간 제한) vs DFA

## 실행 방법
Node.js 18 이상(22 에서 테스트), 설치할 패키지 없음.

```bash
cd 2026-12-11_regex-automata-engine

node bin/regexa.js match "[a-c]+@(x|y)\.com" abc@x.com a@z.com      # 종료 코드 1
# 패턴: [a-c]+@(x|y)\.com   (엔진: 최소 DFA, 상태 8)
# ✔ 일치    "abc@x.com"
# ✘ 불일치  "a@z.com"
# 1/2 일치

node bin/regexa.js match "a(b|c" x                                   # 종료 코드 2
# 오류: 닫는 괄호 ')' 가 없습니다 (위치 5)
#   a(b|c
#        ^

node bin/regexa.js search "\d{3}-\d{4}" --file samples/memo.txt
#  줄   열  일치
#   2    8  555-1234
#   5   14  010-9876
#   5   25  777-0000
# 3개 일치

node bin/regexa.js show "(a|b)*abb"                # AST, 상태 수(NFA 14 · DFA 5 · 최소 DFA 4), 전이 표
node bin/regexa.js show "(a|b)*abb" --dot --kind min | dot -Tsvg > min.svg   # Graphviz 가 있으면 그림으로

node bin/regexa.js equiv "(a|b)*" "(a*b*)*"        # 같은 언어입니다 (종료 코드 0)
node bin/regexa.js equiv "a*b*" "(ab)*"            # 최단 반례: "a" (왼쪽만 받아들임, 종료 코드 1)

node bin/regexa.js sample "(ab|c)*" -n 6           # "", "c", "ab", "cc", "abc", "cab"
node bin/regexa.js bench --max 28 --timeout 1500
#    n    RegExp(ms)     DFA(ms)  결과
#   22         94.47      0.0002  불일치
#   24        366.43      0.0002  불일치
#   26       1406.89      0.0002  불일치
#   28     시간 초과      0.0002  불일치

npm test        # node --test tests/*.test.js — 25개
```

공통 옵션: `--engine nfa|dfa|min`(match/search, 기본 min), `--json`, `--max-states <n>`.
종료 코드: 0 = 성공·모두 일치·같은 언어 / 1 = 불일치·일치 없음·다른 언어·빈 언어 / 2 = 패턴·사용법 오류.

## JavaScript RegExp 와의 의미 차이
- 전체 매칭(`match`)과 동치 판정은 `new RegExp('^(?:패턴)$')` 와 같은 결과입니다(무작위 패턴 300개 × 문자열 30개 대조 테스트).
- `search` 는 **가장 왼쪽-가장 긴(POSIX)** 일치입니다. JS 는 가장 왼쪽-첫 대안이라 `a|ab` 로 `ab` 를 찾으면 JS 는 `a`, regexa 는 `ab` 입니다.
- 문자는 UTF-16 코드 유닛 단위(이모지는 2글자). `.` 는 JS 기본과 같이 `\n \r    ` 를 제외합니다.
- 반례와 `sample` 은 알파벳 클래스마다 **가장 작은 코드 유닛**을 대표로 씁니다. 그래서 `equiv "." "[ab]"` 의 반례는 `"\u0000"` 입니다(사전순 최소).
- 지원하지 않음(한국어 오류): 역참조, 전후방 탐색, 게으른 수량자, `\b`, 패턴 중간의 `^ $`, 플래그. `{` 문자는 `\{` 로 써야 합니다(JS 는 리터럴로 허용).

## 사용 기술
- Node.js ESM, 표준 라이브러리만 사용(`node:test`, `node:child_process`)
- 구조: `src/charset.js`(구간 집합·알파벳 분할) · `src/parser.js`(재귀 하강 파서) · `src/nfa.js`(Thompson) · `src/dfa.js`(부분집합 구성·Hopcroft·동치·열거) · `src/index.js`(파이프라인·검색·출력) · `bin/regexa.js`(CLI)
- 테스트: `tests/engine.test.js`(파서·집합·NFA·DFA·RegExp 무작위 대조·검색/동치 무차별 대조) · `tests/cli.test.js`(CLI·JSON·bench·sample·스토리보드 검사)
- `samples/memo.txt` 는 검색 예시용 **가상 데이터**입니다.

## TODO
- [x] PRD / 인수 기준 / 스토리보드 작성
- [x] 파서·문자 집합·알파벳 분할
- [x] Thompson NFA, 부분집합 구성 DFA, Hopcroft 최소화
- [x] match / search / show(--dot) / equiv / --json CLI
- [x] RegExp 무작위 대조, 검색·동치 무차별 대조 테스트
- [x] (선택) bench, sample
- [ ] (아이디어) 지연(lazy) DFA 구성으로 상태 폭증 패턴도 DFA 속도로 매칭
- [ ] (아이디어) 최소 DFA 를 SVG 로 직접 그리는 HTML 뷰어

## 알려진 문제
- 없음(인수 기준 24/24 충족). `bench` 의 시간은 기계마다 다르며, RegExp 측정값에는 자식 프로세스 기동 시간이 포함되지 않습니다(`test` 호출 구간만 측정).

## 작업 기록
- 2026-12-11: PRD/인수 기준/스토리보드 작성 → 파서·구간 집합·Thompson NFA·부분집합 DFA·Hopcroft 최소화·검색·동치 판정·sample·bench CLI 구현, 테스트 25개 통과, 상태 완료
