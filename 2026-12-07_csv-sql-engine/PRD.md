# PRD — CSV 미니 SQL 질의 엔진 (csvsql)

- 작성일: 2026-12-07
- 분류: 일반 (데이터 도구 · 파서/인터프리터 · Python CLI)

## 1. 배경 / 문제 정의
CSV 파일을 잠깐 들여다보며 "부서별 평균 연봉", "서울 근무자 중 나이 30 이상" 같은 질문에 답하고 싶을 때,
스프레드시트를 열거나 DB 에 적재하는 과정은 번거롭다. 반대로 `grep`/`awk` 는 집계·정렬·NULL 처리가 불편하다.
익숙한 SQL `SELECT` 문법으로 CSV 파일을 **바로** 질의하되, 외부 라이브러리 없이 동작하는 작은 엔진이 있으면 좋겠다.
또한 SQL 엔진이 토크나이저 → 파서(AST) → 실행기(필터·그룹·집계·정렬)로 어떻게 동작하는지 학습용으로도 보여주고 싶다.

## 2. 목표
- CSV 파일 하나를 테이블로 보고 `SELECT ... FROM ... WHERE ... GROUP BY ... HAVING ... ORDER BY ... LIMIT ... OFFSET` 를 실행한다.
- 결과 의미(NULL 3값 논리, 정수 나눗셈, 집계, 정렬 순서)를 **SQLite 와 동일하게** 맞추고, 표준 라이브러리 `sqlite3` 와 자동 대조 테스트로 증명한다.
- 잘못된 질의에는 위치를 짚는 한국어 오류 메시지를 준다.

## 3. 비목표 (이번 범위에서 하지 않음)
- JOIN, 서브쿼리, UNION, 윈도 함수, CTE(`WITH`)
- INSERT/UPDATE/DELETE 등 데이터 변경
- 인덱스·질의 최적화, 대용량(메모리를 넘는) 파일 스트리밍
- 날짜 타입 (날짜는 문자열로 취급 — `YYYY-MM-DD` 는 문자열 비교로도 정렬이 맞음)
- 숫자 컬럼과 문자열 리터럴 간 SQLite 타입 친화도(affinity) 변환 규칙의 완전 재현

## 4. 대상 사용자
- 터미널에서 CSV 를 빠르게 질의하려는 개발자·데이터 실무자
- SQL 엔진 내부 구조를 공부하는 학생

## 5. 핵심 기능 (우선순위)
| ID | 기능 | 우선순위 |
|----|------|----------|
| F1 | CSV 로드와 컬럼 타입 추론 (INTEGER/REAL/TEXT, 빈 칸 → NULL), `schema` 명령 | 필수 |
| F2 | 토크나이저·재귀 하강 파서 → AST (키워드 대소문자 무시, 따옴표 식별자, 주석 `--`) | 필수 |
| F3 | 식: 산술 `+ - * / %`, 비교 `= == != <> < <= > >=`, `AND OR NOT`, `IS [NOT] NULL`, `[NOT] IN (...)`, `[NOT] BETWEEN`, `[NOT] LIKE`, `||` 문자열 연결, 함수 `UPPER LOWER LENGTH ABS ROUND COALESCE`, `CASE WHEN ... END` | 필수 |
| F4 | `WHERE` 필터 (NULL 은 거짓으로 취급) | 필수 |
| F5 | 집계 `COUNT(*) COUNT(x) COUNT(DISTINCT x) SUM AVG MIN MAX`, `GROUP BY`, `HAVING`, 그룹 없는 전체 집계 | 필수 |
| F6 | `SELECT *`, `AS` 별칭, `DISTINCT`, `ORDER BY` (식·별칭·위치 번호, ASC/DESC, NULL 먼저), `LIMIT`/`OFFSET` | 필수 |
| F7 | 출력 형식: 정렬된 표(기본, NULL 은 `NULL`), `--format csv`, `--format json` | 필수 |
| F8 | 한국어 오류 (구문 오류 위치 `^` 표시, 알 수 없는 컬럼/함수, 집계 오용, 파일 없음) + 종료 코드 2 | 필수 |
| F9 | SQLite 대조 테스트 (고정 질의 + 무작위 생성 질의) | 필수 |
| F10 | 대화형 REPL (`repl` 명령, 여러 줄 입력은 `;` 로 끝) | 선택 |
| F11 | `explain` 명령: AST/실행 계획을 트리로 출력 | 선택 |

## 6. 사용자 시나리오
1. **스키마 확인**: `python3 -m csvsql schema data/employees.csv` → 컬럼명·추론 타입·NULL 개수·예시값 표.
2. **필터·정렬 질의**: `python3 -m csvsql query "SELECT name, salary FROM 'data/employees.csv' WHERE city = '서울' AND age >= 30 ORDER BY salary DESC LIMIT 5"` → 표 출력 + `(5행)`.
3. **그룹 집계**: `SELECT dept, COUNT(*) AS n, ROUND(AVG(salary), 1) AS avg_sal FROM employees GROUP BY dept HAVING n >= 3 ORDER BY avg_sal DESC` → 부서별 표. (`employees` 처럼 확장자 없는 이름은 `--data-dir`(기본 `data`)의 `employees.csv` 로 해석)
4. **다른 형식으로 내보내기**: `--format csv` 또는 `--format json` 으로 다른 도구에 파이프.
5. **오류 수정**: `SELECT nam FROM employees` → `오류: 알 수 없는 컬럼 'nam' (사용 가능: id, name, ...)`, 종료 코드 2. `SELECT name FROM employees WHERE` → 질의 아래 `^` 로 위치 표시.
6. **(선택) REPL·explain**: `repl data/employees.csv` 로 여러 질의를 연속 실행, `explain` 으로 실행 단계 트리를 본다.

## 7. 입력 · 출력 · 데이터 구조
- **입력**: 헤더가 있는 UTF-8 CSV (BOM 허용). 각 컬럼 타입은 모든 비어있지 않은 값이 정수면 INTEGER, 수면 REAL, 아니면 TEXT.
- **값 표현**: Python `None`(NULL) / `int` / `float` / `str`.
- **AST**: `Select(columns, distinct, table, where, group_by, having, order_by, limit, offset)`, 식 노드 `Literal, Column, Star, Unary, Binary, Func, Agg, InList, Between, Like, IsNull, Case`.
- **실행 순서**: FROM → WHERE → GROUP BY/집계 → HAVING → SELECT 식 계산 → DISTINCT → ORDER BY → OFFSET/LIMIT.
- **의미 규칙 (SQLite 기준)**:
  - NULL 이 섞인 산술·비교는 NULL, `AND/OR` 는 3값 논리, `WHERE`/`HAVING` 에서 NULL 은 거짓.
  - 정수/정수 나눗셈은 0 쪽으로 버림 (`-7/2 = -3`), `%` 는 피제수 부호, 0 으로 나누면 NULL.
  - 값 순서: NULL < 수(정수·실수 통합) < 문자열. ASC 에서 NULL 이 먼저.
  - `LIKE` 는 ASCII 대소문자 무시, `%`·`_` 와일드카드.
  - `SUM` 은 모두 정수면 정수, 하나라도 실수면 실수, 값이 없으면 NULL. `AVG` 는 항상 실수(없으면 NULL). `COUNT` 는 NULL 제외.
  - `ROUND(x[, n])` 은 실수를 반환하며 0.5 는 0 에서 먼 쪽으로 반올림.
- **출력**: 표 / CSV / JSON(객체 배열). 표 아래에 `(n행)`.

## 8. 기술 스택과 선택 이유
- **Python 3 표준 라이브러리만** (`csv`, `argparse`, `json`, `sqlite3`(테스트용)) — 설치 없이 실행, 내부 동작이 전부 코드에 드러남.
- **unittest** — 추가 의존성 없이 테스트, `sqlite3` 로 기대값을 계산해 대조.

## 9. 일정
- 1일차(2026-12-07): 문서 → 토크나이저/파서 → 식 평가 → 실행기(필터·집계·정렬) → CLI·출력 → SQLite 대조 테스트. 필수 기능 완료 목표.
- 2일차(필요 시): REPL·explain 등 선택 기능, 성능 측정.

## 10. 리스크 / 제약
- SQLite 의 세부 의미(타입 친화도, 실수 출력 형식)를 전부 따라 하긴 어렵다 → 대조 테스트는 타입이 일치하는 비교만 생성하고, 실수는 허용 오차로 비교한다.
- GROUP BY 없이 정렬하지 않은 결과의 행 순서는 SQLite 에서도 정해져 있지 않다 → 테스트는 정렬 없는 질의를 다중집합으로 비교한다.
- 집계 질의에서 그룹 키가 아닌 컬럼을 직접 선택하는 것(SQLite 는 허용)은 혼란을 막기 위해 **오류로 처리**한다(의도된 차이, README 에 명시).
