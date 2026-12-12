# PRD — 미니 Scheme 인터프리터 (minischeme)

## 1. 배경 / 문제 정의
Lisp 계열 언어는 "코드가 곧 데이터"라는 단순한 구조 덕분에 인터프리터의 핵심(읽기 → 평가 → 환경 → 클로저 → 꼬리 호출)을 짧은 코드로 모두 보여줄 수 있습니다.
하지만 흔한 예제 구현(수십 줄짜리 "lispy")은 오류 위치를 알려 주지 않고, 꼬리 재귀에서 파이썬 재귀 한도에 걸려 죽으며, 무한 루프를 멈출 방법이 없어 학습·실험용으로 쓰기 불편합니다.
이번 프로젝트는 **외부 의존성 없는 Python Scheme 부분집합 인터프리터**를 만들어, 오류 위치를 줄·열로 보여 주고, 진짜 꼬리 호출 최적화(TCO)로 백만 번 도는 루프도 스택 없이 실행하며, 단계 상한으로 폭주를 막습니다.

## 2. 목표
- R7RS 의 작은 부분집합(아래 기능 목록)을 정확히 실행하는 리더 + 평가기 + 내장 함수
- 꼬리 위치 호출(`if`/`cond`/`begin`/`let` 류/`and`/`or`/`when`/`unless` 의 마지막 식)이 파이썬 스택을 쓰지 않는 TCO
- 읽기 오류·실행 오류를 한국어로, 위치(줄:열)와 함께 보고
- REPL(여러 줄 입력·결과 출력·오류 후 계속), 파일 실행, `-e` 한 줄 실행
- 단계 상한(`--max-steps`)으로 무한 루프 중단, 깊은 비꼬리 재귀는 파이썬 크래시 대신 한국어 오류

## 3. 비목표 (이번 범위에서 하지 않음)
- `call/cc`·`dynamic-wind`·연속(continuation) 일반, 위생적 매크로(`syntax-rules`), `define-record-type`
- 문자열 포트·파일 입출력, 벡터·해시 테이블·문자(char) 타입, 복소수
- 바이트코드 컴파일·JIT 등 성능 최적화, 표준 완전 준수

## 4. 대상 사용자
- 인터프리터 구조(환경 모델, 클로저, TCO)를 공부하는 개발자·학생
- SICP 앞부분 예제를 가볍게 돌려 보고 싶은 사람

## 5. 핵심 기능 (우선순위)
| ID | 기능 | 우선순위 |
|----|------|----------|
| F1 | 리더: 토크나이저 + S-식 파서. 정수·실수·유리수(`1/3`)·문자열(이스케이프 `\" \\ \n \t`)·`#t/#f`·심볼·리스트·점 쌍 `(a . b)`·`'x` 인용·`;` 줄 주석. 오류(닫히지 않은 괄호, 짝 없는 `)`, 잘못된 점 표기, 끝나지 않은 문자열)를 줄:열과 함께 보고 | 필수 |
| F2 | 데이터 모델: 빈 리스트 `()`, 쌍(Pair) 기반 리스트, 심볼 인터닝, 정확수(int·Fraction)/부정확수(float), 출력 표기(`write`/`display`) | 필수 |
| F3 | 특수 형식: `quote` `if` `define`(변수·`(define (f . args) …)`) `set!` `lambda`(고정·가변·나머지 인자) `begin` `let` `let*` `letrec` 이름 있는 `let` `cond`(`else`, `=>`) `and` `or` `when` `unless` `quasiquote`/`unquote`/`unquote-splicing`(리스트 한 단계) | 필수 |
| F4 | 렉시컬 환경·클로저: 프레임 체인, 미정의 변수 오류, `set!` 은 기존 바인딩만 | 필수 |
| F5 | 꼬리 호출 최적화: 꼬리 위치 호출은 평가 루프 안에서 처리 → `(loop 1000000)` 이 재귀 한도 없이 끝남. 비꼬리 깊은 재귀는 "재귀가 너무 깊습니다" 한국어 오류 | 필수 |
| F6 | 내장 함수: 산술 `+ - * / quotient remainder modulo abs min max expt sqrt exact->inexact exact inexact floor ceiling round truncate number->string string->number`, 비교 `= < > <= >=`, 술어 `number? integer? zero? positive? negative? even? odd? null? pair? list? symbol? string? boolean? procedure? eq? eqv? equal? not`, 리스트 `cons car cdr cadr cddr caar set-car! set-cdr! list length append reverse list-ref list-tail memq member assq assoc map for-each filter reduce apply`, 문자열 `string-length string-append substring string=? string<? symbol->string string->symbol string-upcase`, 출력 `display write newline`, `error` | 필수 |
| F7 | 실행 오류: 타입 오류(예: `(car 5)`), 인자 수 오류, 0으로 나누기, 미정의 변수, `error` 호출 → 한국어 메시지 + 오류가 난 식의 줄:열 + 호출 스택 요약(최근 3개) | 필수 |
| F8 | CLI: `python3 -m scheme` REPL(여러 줄 입력 자동 이어받기, 결과 `=> 값` 출력, 오류 후 계속, `,quit`), `파일.scm` 실행(종료 코드 0/1), `-e "식"`, `--max-steps N` | 필수 |
| F9 | 프렐류드: `examples/` 에 SICP 풍 예제(팩토리얼·피보나치·고차 함수·연관 리스트·N-퀸·큐 시뮬레이션) 와 기대 출력 | 필수 |
| F10 | `--trace`: 사용자 정의 프로시저 호출/반환을 들여쓰기로 출력(깊이 표시) | 선택 |
| F11 | `--stats`: 평가 단계 수, 최대 파이썬 재귀 깊이, 생성된 쌍 개수, 실행 시간 출력 | 선택 |

## 6. 사용자 시나리오
1. **한 줄 계산**: `python3 -m scheme -e "(+ 1 2 (* 3 4))"` → `15`
2. **REPL 탐험**: REPL 에서 `(define (sq x)` 엔터 → `...` 프롬프트로 이어 입력 → `(* x x))` → `=> sq`; `(map sq '(1 2 3))` → `=> (1 4 9)`
3. **오류 확인**: `(car 5)` → `오류 [1:1] car: 쌍(pair)이 필요하지만 5 를 받았습니다` 후 REPL 은 계속. `(define x (+ 1 2)` 같이 괄호가 닫히지 않은 파일은 `읽기 오류 [3:1] 닫히지 않은 괄호 '(' (1:1 에서 시작)`
4. **꼬리 재귀 확인**: `(define (loop n acc) (if (= n 0) acc (loop (- n 1) (+ acc 1))))` `(loop 1000000 0)` → `1000000`. 비꼬리 `(define (f n) (if (= n 0) 0 (+ 1 (f (- n 1)))))` `(f 100000)` → `오류: 재귀가 너무 깊습니다`
5. **폭주 방지**: `--max-steps 100000` 으로 `(define (inf) (inf)) (inf)` 실행 → `오류: 평가 단계 상한(100000)을 넘었습니다`, 종료 코드 1
6. **예제 파일 실행**: `python3 -m scheme examples/queens.scm` → 8-퀸 해 개수 `92` 출력
7. (선택) **추적**: `--trace` 로 `(fact 3)` → 호출/반환이 들여쓰기로 보임

## 7. 입력 · 출력 · 데이터 구조
- 입력: Scheme 소스 텍스트(UTF-8). 위치는 1부터 시작하는 줄:열
- 내부 표현:
  - `Symbol`(인터닝, `name`), `Pair(car, cdr)` + 싱글턴 `NIL`, 파이썬 `bool`/`int`/`Fraction`/`float`/`MString`(가변 아님, `str` 래퍼로 심볼과 구분)
  - 리더는 리스트 쌍에 위치 정보(`Pair.pos = (line, col)`)를 붙여 실행 오류 위치에 사용
  - `Environment(vars: dict, parent)`, `Procedure(params, rest, body, env, name)`, `Builtin(name, fn, min_args, max_args)`
- 평가기: `eval(expr, env)` 는 `while True` 루프 — 꼬리 위치의 식은 `expr, env` 를 바꿔 루프를 계속, 비꼬리 하위 식만 파이썬 재귀
- 출력: `write` 표기(문자열은 따옴표·이스케이프), `display` 표기(따옴표 없음). 부정확수는 `3.0`, 유리수는 `1/3`, 불리언 `#t/#f`, 프로시저 `#<procedure 이름>`
- 종료 코드: 0 정상, 1 실행/읽기 오류, 2 CLI 사용 오류

## 8. 기술 스택과 선택 이유
- **Python 3.10+ 표준 라이브러리만**(`fractions`, `math`, `argparse`, `unittest`): 설치 없이 실행, 정확수(유리수) 지원이 표준에 있음
- 테스트: `unittest`(`python3 -m unittest`) — 의존성 없음
- 스토리보드: 단일 HTML(인라인 CSS)

## 9. 일정
- 1일차(2026-12-12): 문서 → 리더·데이터 모델·평가기(특수 형식 전부, TCO)·내장 함수·오류·CLI·예제·테스트 (필수 F1~F9)
- 2일차(필요 시): 선택 기능 F10~F11, 문서 보강
- 3일차(필요 시): 마무리

## 10. 리스크 / 제약
- 파이썬 재귀 한도: 비꼬리 재귀는 결국 파이썬 스택을 씀 → `sys.setrecursionlimit` 을 적당히 올리고(스레드 스택 크기 확대) `RecursionError` 를 한국어 오류로 변환
- 정확수/부정확수 규칙 단순화: 정수 나눗셈 결과는 `Fraction`(정수로 떨어지면 `int`), 하나라도 float 이면 float
- `eq?` 는 파이썬 `is` 기반 + 작은 정수·심볼·불리언은 값 비교(구현 정의 영역)
- quasiquote 는 중첩 레벨을 지원하지 않음(한 단계만)
