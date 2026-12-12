# 인수 기준 — 미니 Scheme 인터프리터 (minischeme)

상태 표시: [ ] 미충족 / [x] 충족. **현황(2026-12-12): 필수 24/24 + 선택 2/2 + 문서 1/1 = 27/27 충족** (unittest 26개 통과 + 헤드리스 Chromium 으로 storyboard 화면·콘솔 오류 없음 확인)
확인 명령은 프로젝트 폴더(`2026-12-12_mini-scheme-interpreter`)에서 실행합니다.
테스트 전체 실행: `python3 -m unittest discover -s tests -v`

## F1. 리더 (필수)
- [x] A1. Given `(define x '(1 2.5 -3 1/3 "a\"b\n" #t #f sym (a . b)))` / When 읽기 / Then 정수 1, 실수 2.5, 정수 -3, 유리수 1/3, 문자열 `a"b⏎`, 불리언, 심볼, 점 쌍이 올바른 타입으로 만들어지고 `write` 로 다시 쓰면 같은 표기가 나온다. (테스트 `test_reader.ReaderTest.test_atoms_roundtrip`)
- [x] A2. Given `; 주석` 과 `'x`, `` `(a ,b ,@c) `` / When 읽기 / Then 주석은 무시되고 `(quote x)`, `(quasiquote (a (unquote b) (unquote-splicing c)))` 로 읽힌다. (테스트 `test_reader.ReaderTest.test_quote_comment`)
- [x] A3. Given 닫히지 않은 괄호, 짝 없는 `)`, `(a . )`/`(. a)`/`(a . b c)`, 끝나지 않은 문자열 / When 읽기 / Then 각각 한국어 `ReadError` 와 정확한 줄:열이 나온다(닫히지 않은 괄호는 여는 위치도 표시). (테스트 `test_reader.ReaderTest.test_errors_with_position`)

## F2. 데이터 모델·출력 (필수)
- [x] A4. Given `(list 1 (/ 1 3) (/ 6 3) (exact->inexact 1/4) "s" #t '() (cons 1 2) car)` / When `write` / Then `(1 1/3 2 0.25 "s" #t () (1 . 2) #<procedure car>)` 이고 `display` 는 문자열 따옴표가 없다. (테스트 `test_eval.DataTest.test_printing`)
- [x] A5. Given 같은 이름의 심볼 두 개 / When `eq?` / Then `#t`, 같은 내용의 리스트 두 개는 `eq?` `#f`·`equal?` `#t`. (테스트 `test_eval.DataTest.test_equality`)

## F3. 특수 형식 (필수)
- [x] A6. Given `define`(변수·함수·나머지 인자 `(define (f a . rest) …)`), `lambda`(가변 인자 `(lambda args …)`), `set!`, `begin` / When 평가 / Then 기대 값이 나온다. (테스트 `test_eval.FormsTest.test_define_lambda_set`)
- [x] A7. Given `let`, `let*`, `letrec`(상호 재귀 even?/odd?), 이름 있는 `let` / When 평가 / Then 기대 값이 나온다. (테스트 `test_eval.FormsTest.test_let_family`)
- [x] A8. Given `cond`(`else`, `=>`, 본문 없는 절), `and`/`or`(단락 평가·마지막 값 반환), `when`/`unless`, `if`(else 없음) / When 평가 / Then 기대 값이 나오고 단락 평가로 뒤 식(오류 유발)이 평가되지 않는다. (테스트 `test_eval.FormsTest.test_conditionals`)
- [x] A9. Given `` `(1 ,(+ 1 1) ,@(list 3 4) 5) `` / When 평가 / Then `(1 2 3 4 5)`. (테스트 `test_eval.FormsTest.test_quasiquote`)
- [x] A10. Given 잘못된 특수 형식(`(if)`, `(lambda (1) 1)`, `(let ((x)) x)`, `(define)`) / When 평가 / Then 한국어 문법 오류("잘못된 if 형식" 등)와 위치. (테스트 `test_eval.FormsTest.test_bad_syntax`)

## F4. 환경·클로저 (필수)
- [x] A11. Given 카운터 생성기(`make-counter` 가 `set!` 으로 갇힌 변수 증가) 두 개 / When 번갈아 호출 / Then 서로 독립된 상태를 유지한다. 미정의 변수는 "정의되지 않은 변수: y", 미정의 변수 `set!` 도 오류. (테스트 `test_eval.EnvTest.test_closures`)

## F5. 꼬리 호출 최적화 (필수)
- [x] A12. Given 꼬리 재귀 `(loop 1000000 0)`, 상호 꼬리 재귀 even?/odd? 100000, `cond`/`and`/`or`/`when`/이름 있는 `let` 꼬리 위치 루프 각 100000 회 / When 평가 / Then 모두 정상 값이 나온다(RecursionError 없음). (테스트 `test_eval.TailTest.test_tail_calls`)
- [x] A13. Given 비꼬리 재귀 `(f 1000000)` / When 평가 / Then 파이썬 크래시가 아니라 `SchemeError` "재귀가 너무 깊습니다" 이며, 이후 인터프리터는 계속 사용 가능하다. 또 `(f 2000)` 정도의 비꼬리 재귀는 정상 동작한다. (테스트 `test_eval.TailTest.test_deep_recursion`)

## F6. 내장 함수 (필수)
- [x] A14. Given 산술: `(/ 1 3)`=1/3, `(/ 6 3)`=2, `(+ 1/2 0.5)`=1.0, `(quotient -7 2)`=-3, `(remainder -7 2)`=-1, `(modulo -7 2)`=1, `(expt 2 100)` 정확한 정수, `(sqrt 16)`=4, `(sqrt 2)` 실수, `(round 2.5)`=2.0, `(round 7/2)`=4, `(string->number "1/2")`=1/2 / When 평가 / Then 모두 기대 값. (테스트 `test_builtins.BuiltinTest.test_arithmetic`)
- [x] A15. Given 리스트 함수(`append` 여러 개·빈 리스트, `reverse`, `list-ref`, `list-tail`, `memq`, `member`, `assq`, `assoc`, `map` 여러 리스트, `for-each`, `filter`, `reduce`, `apply` 중간 인자, `length`, `list?` 가 점 쌍에 `#f`) / When 평가 / Then 기대 값. (테스트 `test_builtins.BuiltinTest.test_lists`)
- [x] A16. Given 문자열·심볼·술어 함수(`string-append`, `substring`, `string-length`, `string=?`, `string<?`, `symbol->string`, `string->symbol`, `string-upcase`, `number->string`, 각종 `?` 술어) / When 평가 / Then 기대 값. (테스트 `test_builtins.BuiltinTest.test_strings_predicates`)
- [x] A17. Given `(display "a") (write "a") (newline) (display '(1 "b"))` / When 실행 / Then 출력이 `a"a"⏎(1 b)` 이다. (테스트 `test_builtins.BuiltinTest.test_output`)

## F7. 실행 오류 (필수)
- [x] A18. Given `(car 5)`, `((lambda (x) x))`, `(/ 1 0)`, `(+ 1 "a")`, `(undefined-fn 1)`, `(error "나쁜 값:" 42)`, `(5 3)` / When 평가 / Then 각각 한국어 메시지(타입·인자 수·0으로 나누기·미정의·사용자 오류·호출 불가)와 오류 식의 줄:열이 나온다. (테스트 `test_eval.ErrorTest.test_runtime_errors`)
- [x] A19. Given 3단 중첩 사용자 함수 안에서 `(car '())` / When 실행 / Then 오류 보고에 호출 스택 요약(최근 3개 프로시저 이름)이 포함된다. (테스트 `test_eval.ErrorTest.test_call_stack`)

## F8. CLI (필수)
- [x] A20. Given `python3 -m scheme -e "(+ 1 2 (* 3 4))"` / When 실행 / Then 출력 `15`, 종료 코드 0. 오류 식이면 stderr 에 오류·종료 코드 1. (테스트 `test_cli.CliTest.test_eval_flag`)
- [x] A21. Given 파일 실행 `python3 -m scheme examples/basics.scm` / When 실행 / Then 기대 출력과 일치하고 종료 코드 0, 읽기 오류 파일은 `읽기 오류 [줄:열]` 과 종료 코드 1. (테스트 `test_cli.CliTest.test_run_file`)
- [x] A22. Given REPL 표준 입력으로 여러 줄에 걸친 `(define (sq x)` ⏎ `(* x x))` ⏎ `(map sq '(1 2 3))` ⏎ `(car 5)` ⏎ `(sq 9)` ⏎ `,quit` / When 실행 / Then `=> sq`, `=> (1 4 9)`, 오류 메시지, `=> 81` 이 순서대로 나오고 오류 뒤에도 계속된다. (테스트 `test_cli.CliTest.test_repl`)
- [x] A23. Given `--max-steps 100000` 과 무한 루프 `(define (inf) (inf)) (inf)` / When 실행 / Then "평가 단계 상한(100000)을 넘었습니다" 오류와 종료 코드 1, 상한 없이 정상 프로그램은 영향 없음. 존재하지 않는 파일·잘못된 옵션은 종료 코드 2. (테스트 `test_cli.CliTest.test_max_steps_and_usage`)

## F9. 예제 (필수)
- [x] A24. Given `examples/*.scm` 각각과 같은 이름의 `.out` 기대 출력 / When 실행 / Then 출력이 정확히 같다(팩토리얼 `(fact 30)` 정확한 큰 정수, 8-퀸 92, 피보나치 메모 등). (테스트 `test_cli.CliTest.test_examples`)

## F10. --trace (선택)
- [x] A25. Given `--trace -e "(define (fact n) (if (= n 0) 1 (* n (fact (- n 1))))) (fact 2)"` / When 실행 / Then `(fact 2)` → `| (fact 1)` → `| | (fact 0)` → `| | 1` → `| 1` → `2` 처럼 깊이별 들여쓰기 호출/반환 줄이 출력된다. (테스트 `test_cli.CliTest.test_trace`)

## F11. --stats (선택)
- [x] A26. Given `--stats examples/queens.scm` / When 실행 / Then 프로그램 출력 뒤에 stderr 로 평가 단계 수·최대 재귀 깊이·생성한 쌍 수·실행 시간이 나온다. (테스트 `test_cli.CliTest.test_stats`)

## 문서
- [x] A27. storyboard.html 이 외부 의존성 없이 열리고 태그가 짝이 맞으며, 장면이 PRD 시나리오 1~7 과 일치한다. (HTML 파서 검사 + 헤드리스 Chromium 화면 확인)
