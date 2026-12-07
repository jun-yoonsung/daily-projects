# 인수 기준 (Acceptance Criteria) — CSV 미니 SQL 질의 엔진

상태 표시: `[ ]` 미충족 / `[x]` 충족. 모든 명령은 프로젝트 폴더에서 실행합니다.
자동 테스트: `python3 -m unittest discover -s tests -v`

**현황 (2026-12-07 검증, 테스트 34개 통과): 필수 25/25 + 선택 2/2 + 문서 2/2 = 29/29 충족**

## F1. CSV 로드·타입 추론 (필수)
- [x] **A1-1** Given 정수만 있는 컬럼, 소수가 섞인 컬럼, 문자열 컬럼, 빈 칸이 있는 컬럼 / When 로드 / Then 타입이 INTEGER, REAL, TEXT 로 추론되고 빈 칸은 NULL(`None`) 이다. — 확인: `test_table.TestTable.test_type_inference`
- [x] **A1-2** Given UTF-8 BOM 이 붙은 CSV, 따옴표 안에 쉼표가 있는 값 / When 로드 / Then 첫 컬럼명에 BOM 이 없고 값이 올바르게 나뉜다. — 확인: `test_table.TestTable.test_bom_and_quotes`
- [x] **A1-3** Given `data/employees.csv` / When `python3 -m csvsql schema data/employees.csv` / Then 컬럼명·타입·NULL 개수·예시값 표와 행 수가 출력되고 종료 코드 0. — 확인: `test_cli.TestCli.test_schema_command`

## F2. 파서 (필수)
- [x] **A2-1** Given `select Name, salary*2 AS s from t where a>1 order by 2 desc limit 3 offset 1` (소문자 키워드) / When 파싱 / Then 각 절이 AST 필드에 들어간다. — 확인: `test_parser.TestParser.test_clauses`
- [x] **A2-2** Given `1 + 2 * 3 - 4 / 2`, `NOT a = 1 AND b = 2 OR c = 3`, `-2 * 3` / When 파싱·평가 / Then 우선순위가 SQLite 와 같다(`||` > `*,/,%` > `+,-` > `< <= > >=` > `= != IN LIKE BETWEEN IS` > `NOT` > `AND` > `OR`) — `7`, `((NOT a=1) AND b=2) OR c=3`, `-6`. — 확인: `test_parser.TestParser.test_precedence`
- [x] **A2-3** Given `"first name"` 따옴표 식별자, `'it''s'` 이스케이프 문자열, `-- 주석` / When 파싱 / Then 올바르게 인식된다. — 확인: `test_parser.TestParser.test_quoting_and_comments`

## F3. 식 평가 (필수)
- [x] **A3-1** Given `7/2`, `-7/2`, `7%3`, `-7%3`, `7.0/2`, `1/0` / When 평가 / Then `3`, `-3`, `1`, `-1`, `3.5`, `NULL`. — 확인: `test_eval.TestEval.test_arithmetic`
- [x] **A3-2** Given NULL 이 포함된 `NULL = NULL`, `NULL AND 0`, `NULL OR 1`, `NOT NULL`, `1 + NULL` / When 평가 / Then `NULL`, `0`, `1`, `NULL`, `NULL` (3값 논리). — 확인: `test_eval.TestEval.test_three_valued_logic`
- [x] **A3-3** Given `'abc' LIKE 'A%'`, `'abc' LIKE '_b_'`, `3 BETWEEN 1 AND 5`, `2 IN (1,2,NULL)`, `5 IN (1,2,NULL)`, `x IS NULL` / When 평가 / Then `1`, `1`, `1`, `1`, `NULL`, NULL 여부. — 확인: `test_eval.TestEval.test_predicates`
- [x] **A3-4** Given `UPPER`, `LOWER`, `LENGTH`, `ABS`, `ROUND(2.5)`, `ROUND(-2.5)`, `ROUND(3.14159, 2)`, `COALESCE(NULL, 2)`, `'a' || 1`, `CASE WHEN ... ELSE ... END` / When 평가 / Then SQLite 와 같은 값. — 확인: `test_eval.TestEval.test_functions_and_case`

## F4. WHERE (필수)
- [x] **A4-1** Given `employees.csv` / When `WHERE city = '서울' AND age >= 30` / Then 조건을 만족하는 행만 남고, `bonus > 0` 처럼 NULL 이 섞인 조건에서 NULL 행은 제외된다. — 확인: `test_engine.TestEngine.test_where_filter`

## F5. 집계 (필수)
- [x] **A5-1** Given `SELECT COUNT(*), COUNT(bonus), SUM(salary), AVG(age), MIN(name), MAX(salary) FROM employees` / When 실행 / Then 한 행에 SQLite 와 같은 값(COUNT 는 NULL 제외). — 확인: `test_engine.TestEngine.test_whole_table_aggregates`
- [x] **A5-2** Given `GROUP BY dept HAVING COUNT(*) >= 3` 와 `COUNT(DISTINCT city)` / When 실행 / Then 그룹별 값이 SQLite 와 같고 HAVING 이 그룹을 거른다. — 확인: `test_engine.TestEngine.test_group_by_having`
- [x] **A5-3** Given 빈 결과에 대한 `SELECT COUNT(*), SUM(x) ... WHERE 0` / When 실행 / Then `0`, `NULL` 한 행. — 확인: `test_engine.TestEngine.test_aggregate_on_empty`
- [x] **A5-4** Given 집계 질의에서 그룹 키가 아닌 컬럼 선택, `WHERE` 안의 집계 / When 실행 / Then 한국어 오류. — 확인: `test_engine.TestEngine.test_aggregate_misuse_errors`

## F6. SELECT·정렬·LIMIT (필수)
- [x] **A6-1** Given `SELECT *` 와 `SELECT DISTINCT dept` / When 실행 / Then 모든 컬럼이 원래 순서로, DISTINCT 는 중복 없이 나온다. — 확인: `test_engine.TestEngine.test_star_and_distinct`
- [x] **A6-2** Given `ORDER BY` 별칭, 위치 번호(`ORDER BY 2`), 여러 키 ASC/DESC, NULL 이 있는 컬럼 / When 실행 / Then SQLite 와 같은 순서(ASC 에서 NULL 먼저). — 확인: `test_engine.TestEngine.test_order_by`
- [x] **A6-3** Given `LIMIT 3 OFFSET 2` / When 실행 / Then 정렬된 결과의 3~5번째 행. — 확인: `test_engine.TestEngine.test_limit_offset`

## F7. 출력 형식 (필수)
- [x] **A7-1** Given 결과 / When 기본 표 출력 / Then 컬럼 폭이 맞춰지고(한글은 2칸) NULL 은 `NULL`, 마지막 줄 `(n행)`. — 확인: `test_output.TestOutput.test_table_format`
- [x] **A7-2** Given `--format csv` / `--format json` / When 실행 / Then `csv` 모듈로 다시 읽을 수 있는 CSV, `json.loads` 가능한 객체 배열(NULL→null). — 확인: `test_cli.TestCli.test_csv_and_json_formats`

## F8. 오류 처리 (필수)
- [x] **A8-1** Given `SELECT name FROM employees WHERE`, `SELECT FROM t`, `SELECT a FROM t LIMIT x`, 닫히지 않은 문자열 / When 파싱 / Then 한국어 메시지와 위치를 가진 `SqlError`. — 확인: `test_parser.TestParser.test_syntax_errors`
- [x] **A8-2** Given 알 수 없는 컬럼 `nam`, 알 수 없는 함수 `FOO(1)`, 없는 파일 / When 실행 / Then 한국어 오류(컬럼 오류는 사용 가능한 컬럼 목록 포함). — 확인: `test_engine.TestEngine.test_semantic_errors`
- [x] **A8-3** Given 잘못된 질의 / When CLI `query` 실행 / Then 표준 오류에 메시지와 `^` 위치 표시, 종료 코드 2. — 확인: `test_cli.TestCli.test_error_exit_code`

## F9. SQLite 대조 (필수)
- [x] **A9-1** Given 고정 질의 20개 이상 / When csvsql 과 sqlite3 로 같은 데이터에 실행 / Then 결과가 같다(ORDER BY 없는 질의는 다중집합 비교, 실수는 1e-9 허용). — 확인: `test_sqlite_compare.TestSqliteCompare.test_fixed_queries`
- [x] **A9-2** Given 시드 고정 무작위 질의 300개(WHERE·GROUP BY·집계·ORDER BY·LIMIT 조합) / When 대조 / Then 모두 일치. — 확인: `test_sqlite_compare.TestSqliteCompare.test_random_queries`

## F10. REPL (선택)
- [x] **A10-1** Given 표준 입력으로 `SELECT COUNT(*) FROM t;` 와 `.schema`, `.quit` / When `repl data/employees.csv` / Then 질의 결과와 스키마가 출력되고 오류가 나도 계속 진행된다. — 확인: `test_cli.TestCli.test_repl`

## F11. explain (선택)
- [x] **A11-1** Given 집계·정렬이 있는 질의 / When `explain` / Then `스캔 → 필터 → 그룹 → HAVING → 투영 → 정렬 → LIMIT` 단계가 들여쓰기 트리로 출력된다. — 확인: `test_cli.TestCli.test_explain`

## 문서
- [x] **D-1** storyboard.html 이 외부 의존성 없이 열리고 태그가 모두 닫혀 있다. — 확인: `test_storyboard.TestStoryboard.test_valid_html`
- [x] **D-2** README 의 실행 예시 명령이 실제로 동작하고 표시된 출력과 일치한다. — 확인: 수동 실행 대조
