# 미니 Scheme 인터프리터 (minischeme)

- **상태: 완료**
- 분류: 일반 (언어 구현 · 인터프리터 · Python CLI)
- 시작일: 2026-12-12
- 마지막 업데이트: 2026-12-12
- 문서: [PRD.md](PRD.md) · [ACCEPTANCE.md](ACCEPTANCE.md) (필수 24/24 + 선택 2/2 + 문서 1/1 = 27/27 충족) · [storyboard.html](storyboard.html)

## 프로젝트 설명
외부 의존성 없는 Python 으로 만든 **Scheme(R7RS 부분집합) 인터프리터**입니다. 리더 → 평가기 → 내장 함수 → REPL/CLI 를 모두 직접 구현했습니다.

- **리더**: 정수·실수·유리수(`1/3`)·문자열(이스케이프)·`#t/#f`·심볼·리스트·점 쌍·`'` `` ` `` `,` `,@` 축약·`;` 주석. 닫히지 않은 괄호(여는 위치 함께 표시)·짝 없는 `)`·잘못된 점 표기·끝나지 않은 문자열을 **줄:열** 과 함께 한국어로 보고
- **특수 형식**: `quote` `quasiquote`(한 단계) `if` `define`(함수·나머지 인자) `set!` `lambda`(가변 인자) `begin` `let` `let*` `letrec(*)` 이름 있는 `let` `cond`(`else`, `=>`) `and` `or` `when` `unless`
- **꼬리 호출 최적화**: 꼬리 위치 호출은 평가 루프 안에서 `expr, env` 만 바꿔 계속 → `(loop 1000000 0)`·상호 재귀·`apply`·`cond =>` 도 스택이 자라지 않음. 비꼬리 재귀는 깊이 상한(기본 10,000)에서 "재귀가 너무 깊습니다" 오류로 멈추고 인터프리터는 계속 사용 가능
- **수 체계**: 정확수(정수·유리수)와 부정확수(실수) 구분, `(/ 1 3)` → `1/3`, `(sqrt 1/4)` → `1/2`, 은행가 반올림
- **내장 함수 100개**: 산술·비교·술어·리스트(`map` 여러 리스트, `filter` `reduce` `fold-left/right` `apply` …)·`c[ad]{2,4}r`·문자열·`display/write/newline`·`error`
- **오류 보고**: 한국어 메시지 + 오류가 난 가장 안쪽 식의 줄:열 + 최근 호출 스택 3개 (`호출 스택(최근): c ← b ← a`)
- **CLI**: REPL(여러 줄 이어받기, `=> 값`, 오류 후 계속, `,quit`), 파일 실행, `-e`, `--max-steps`(무한 루프 차단), `--max-depth`, `--trace`(호출/반환 들여쓰기), `--stats`

## 실행 방법
Python 3.10 이상(3.13 에서 테스트), 설치할 패키지 없음.

```bash
cd 2026-12-12_mini-scheme-interpreter

python3 -m scheme -e "(+ 1 2 (* 3 4))"            # 15
python3 -m scheme                                 # REPL (,quit 으로 종료)
python3 -m scheme examples/queens.scm             # 8-퀸 해의 개수: 92
python3 -m scheme --max-steps 100000 prog.scm     # 평가 단계 상한
python3 -m scheme --trace -e "(define (fact n) (if (= n 0) 1 (* n (fact (- n 1)))))" -e "(fact 3)"
python3 -m scheme --stats examples/basics.scm     # stderr 로 통계

python3 -m unittest discover -s tests -v          # 테스트 26개 (약 20초)
```

종료 코드: 0 정상, 1 읽기/실행 오류, 2 사용법 오류(없는 파일·잘못된 옵션).

### 예제 (`examples/`, 각 `.out` 은 기대 출력)
| 파일 | 내용 |
|------|------|
| basics.scm | 팩토리얼·꼬리 재귀 피보나치·유리수·가변 인자 |
| higher-order.scm | compose·map/filter/reduce·카운터 클로저·SICP 은행 계좌·메모 피보나치·quasiquote |
| queens.scm | SICP 2.42 N-퀸 (8-퀸 92개) |
| deriv.scm | SICP 2.3.2 기호 미분(간소화) |
| queue-sim.scm | LCG 난수 기반 은행 창구 대기열 시뮬레이션 (두 리스트 큐, `set-car!`/`set-cdr!`) |

## 구조
```
scheme/
  datatypes.py   Symbol(인터닝)·Pair(위치 정보)·NIL·Procedure·Builtin·SchemeError/ReadError
  reader.py      토크나이저 + 재귀 하강 S-식 파서, REPL 완성 여부 판정
  printer.py     write/display 표기(순환 리스트 보호)
  evaluator.py   Environment, 평가 루프(TCO), 특수 형식, quasiquote, 추적
  primitives.py  내장 함수
  cli.py         argparse CLI, REPL, 큰 스택 스레드에서 실행
tests/           unittest 26개 (reader / eval / builtins / cli)
```

## 사용 기술
Python 3 표준 라이브러리(`fractions`, `math`, `argparse`, `threading`, `unittest`), 스토리보드는 단일 HTML/CSS.

## 알려진 제한
- 속도: 단순 트리 워킹 평가기라 꼬리 재귀 루프 기준 초당 약 20만 회 반복(`(loop 1000000 0)` 약 5초)
- `call/cc`, `syntax-rules` 매크로, 벡터·문자·포트, 중첩 quasiquote 레벨은 지원하지 않음(PRD 비목표)
- 특수 형식 이름(`if`, `define` …)은 예약어로 취급되어 변수로 가릴 수 없음
- `--trace` 를 켜면 반환 값을 보여주기 위해 사용자 프로시저 호출의 TCO 가 꺼짐

## TODO (다음에 이어서 한다면)
- [x] 필수 기능 F1~F9, 선택 기능 F10(`--trace`)·F11(`--stats`)
- [ ] (아이디어) 식을 클로저로 미리 컴파일해 속도 개선
- [ ] (아이디어) `define-syntax`/`syntax-rules`, `call/cc`(탈출용)

## 작업 기록
- 2026-12-12: PRD/인수 기준/스토리보드 작성 → 리더·평가기(TCO)·내장 함수·오류 위치/호출 스택·CLI(REPL/파일/-e/--max-steps/--trace/--stats)·예제 5개 구현, 테스트 26개 통과, 완료 처리 (27/27)
