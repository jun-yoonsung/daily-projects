# 인수 기준 (Acceptance Criteria) — 기호 미분기

상태 표시: `[ ]` 미충족 / `[x]` 충족. 모든 명령은 프로젝트 폴더에서 실행합니다.
자동 테스트: `python3 -m unittest discover -s tests -v` (테스트 30개)

**현황 (2026-12-06 검증): 필수 22/22 + 선택 2/2 + 문서 1/1 = 25/25 충족**

## F1. 파서 (필수)
- [x] **A1-1** Given `2+3*4^2^1/2` / When 파싱 후 평가 / Then 우선순위(`^` > `*,/` > `+,-`)와 `^` 오른쪽 결합에 따라 26 이다. — 확인: `test_parser.TestParser.test_precedence_and_right_assoc`
- [x] **A1-2** Given `-x^2` 과 x=3 / When 평가 / Then -9 (단항 음수는 거듭제곱보다 약하게 결합). — 확인: `test_parser.TestParser.test_unary_minus_binding`
- [x] **A1-3** Given `2x`, `3(x+1)`, `2sin(x)`, `(x+1)(x-1)` / When 파싱 / Then 암묵적 곱셈으로 해석된다(x=2에서 4, 9, 2sin(2), 3). — 확인: `test_parser.TestParser.test_implicit_multiplication`
- [x] **A1-4** Given `1.5e2`, `.5`, `pi`, `e` / When 평가 / Then 150, 0.5, π, e. — 확인: `test_parser.TestParser.test_numbers_and_constants`

## F2. 오류 처리 (필수)
- [x] **A2-1** Given `2*(x+`, `x $ 1`, `(x))`, `foo(x)`, 빈 문자열 / When 파싱 / Then 각각 한국어 메시지와 0부터 시작하는 위치를 가진 `SymError` 가 발생한다. — 확인: `test_parser.TestParser.test_errors_with_position`
- [x] **A2-2** Given `1/x` 를 x=0 에서, `ln(x)` 를 x=-1 에서, 변수 값 누락 / When 평가 / Then 각각 한국어 `SymError`. — 확인: `test_eval.TestEval.test_domain_errors`
- [x] **A2-3** Given 잘못된 식 / When `python3 -m symdiff diff "2*(x+"` / Then 표준 오류에 메시지와 `^` 위치 표시, 종료 코드 2. — 확인: `test_cli.TestCli.test_error_exit_code`

## F3. 간소화 (필수)
- [x] **A3-1** Given `0+x`, `x*1`, `x*0`, `x^1`, `x^0`, `--x`, `x-x`, `x/1`, `2*3+x*0` / When 간소화 / Then `x`, `x`, `0`, `x`, `1`, `x`, `0`, `x`, `6`. — 확인: `test_simplify.TestSimplify.test_identities`
- [x] **A3-2** Given `2*x*3`, `x*x`, `x^2*x^3`, `x*2` / When 간소화 / Then `6*x`, `x^2`, `x^5`, `2*x`. — 확인: `test_simplify.TestSimplify.test_coefficients_and_powers`
- [x] **A3-3** Given 임의 식 30개 / When 간소화 전후를 여러 점에서 평가 / Then 값이 같다(상대 오차 1e-9 이하). — 확인: `test_simplify.TestSimplify.test_preserves_value`

## F4. 기호 미분 (필수)
- [x] **A4-1** Given `x^3`, `5`, `sin(x)`, `exp(2x)`, `ln(x)` / When x로 미분 / Then `3*x^2`, `0`, `cos(x)`, `2*exp(2*x)`, `1/x`. — 확인: `test_diff.TestDiff.test_basic_rules`
- [x] **A4-2** Given `x^2*sin(x)` / When 미분 / Then `2*x*sin(x) + x^2*cos(x)`. — 확인: `test_diff.TestDiff.test_product_rule_form`
- [x] **A4-3** Given 몫·일반 거듭제곱(`x^x`, `2^x`)·sqrt·tan 포함 식 / When 미분 / Then 여러 점에서 중앙 차분과 상대 오차 1e-5 이하로 일치. — 확인: `test_diff.TestDiff.test_matches_numeric`
- [x] **A4-4** Given `x^3*y^2` / When y로 2계 미분 / Then `2*x^3`. `sin(x)` 4계 미분은 `sin(x)`. — 확인: `test_diff.TestDiff.test_partial_and_higher_order`

## F5. 평가 (필수)
- [x] **A5-1** Given `x^2+y` 와 `--at x=3,y=1` / When 평가 / Then 10. 잘못된 `--at` 형식(`x3`)은 한국어 오류. — 확인: `test_eval.TestEval.test_assignments`, `test_cli.TestCli.test_eval_command`

## F6. 수치 검증 (필수)
- [x] **A6-1** Given `exp(sin(x))` / When `check` / Then 최소 5개 점의 기호값·수치값·오차 표와 "통과" 판정, 종료 코드 0. — 확인: `test_cli.TestCli.test_check_command`
- [x] **A6-2** Given `ln(x)` / When `check` (점 일부가 정의역 밖) / Then 정의역 밖 점은 건너뛰고 나머지로 판정한다. — 확인: `test_numeric.TestNumeric.test_skips_domain_errors`

## F7. CLI (필수)
- [x] **A7-1** Given `diff "ln(x)/x" --at x=1` / When 실행 / Then 도함수 식과 값 `1` 출력, 종료 코드 0. — 확인: `test_cli.TestCli.test_diff_at`
- [x] **A7-2** Given `--json` / When `diff` 실행 / Then `input`, `variable`, `order`, `derivative` 키를 가진 JSON. — 확인: `test_cli.TestCli.test_json_output`
- [x] **A7-3** Given `simplify "x*x*2"` / When 실행 / Then `2*x^2`. — 확인: `test_cli.TestCli.test_simplify_command`

## F8. 출력 형식 (필수)
- [x] **A8-1** Given 임의 식 30개 / When 문자열로 출력 후 다시 파싱 / Then 원래 식과 같은 값(라운드트립). `a-(b-c)`, `a/(b*c)`, `(a^b)^c`, `-(x^2)`, `(-2)^x` 의 괄호가 보존된다. — 확인: `test_parser.TestParser.test_print_roundtrip`

## F9. 테일러 전개 (선택)
- [x] **A9-1** Given `exp(x)` / When `taylor -n 4` / Then 계수 1, 1, 0.5, 1/6, 1/24 를 가진 다항식. `sin(x)` 를 a=0, n=5 로 전개하면 x=0.3 에서 sin(0.3) 과 1e-6 이내. — 확인: `test_taylor.TestTaylor.test_exp_and_sin`

## F10. LaTeX 출력 (선택)
- [x] **A10-1** Given `x^2/sqrt(x)` / When `--latex` / Then `\frac{x^{2}}{\sqrt{x}}` 형태 출력. — 확인: `test_cli.TestCli.test_latex`

## 문서
- [x] **D-1** storyboard.html 이 외부 의존성 없이 열리고 태그가 모두 닫혀 있다. — 확인: `test_storyboard.TestStoryboard.test_valid_html`
