# CSV 미니 SQL 질의 엔진 (csvsql)

- **상태: 완료**
- 분류: 일반 (데이터 도구 · 파서/인터프리터 · Python CLI)
- 시작일: 2026-12-07
- 마지막 업데이트: 2026-12-07
- 문서: [PRD.md](PRD.md) · [ACCEPTANCE.md](ACCEPTANCE.md) (필수 25/25 + 선택 2/2 + 문서 2/2 = 29/29 충족) · [storyboard.html](storyboard.html)

## 프로젝트 설명
외부 라이브러리 없이 **순수 Python** 으로 만든 작은 SQL 엔진입니다. CSV 파일 하나를 테이블로 보고
`SELECT ... FROM ... WHERE ... GROUP BY ... HAVING ... ORDER BY ... LIMIT ... OFFSET` 를 실행합니다.
결과 의미는 **SQLite 와 같게** 맞추었고, 표준 라이브러리 `sqlite3` 와 고정 질의 27개 + 무작위 질의 300개를 자동 대조해 검증합니다.

- **처리 흐름**: 토크나이저 → 재귀 하강 파서(AST) → 바인딩(컬럼→인덱스, 별칭, 집계 검사) → 스캔 → WHERE → GROUP BY/집계 → HAVING → 투영 → DISTINCT → ORDER BY → OFFSET/LIMIT → 표/CSV/JSON
- **CSV 로드**: 컬럼 타입 자동 추론(INTEGER / REAL / TEXT), 빈 칸 = NULL, UTF-8 BOM·따옴표 처리, 칸 수 불일치·중복 컬럼 오류
- **식**: `+ - * / %`, `||`, `= == != <> < <= > >=`, `AND OR NOT`, `IS [NOT] NULL`, `IS [NOT]`, `[NOT] IN (...)`, `[NOT] BETWEEN`, `[NOT] LIKE`,
  `CASE [식] WHEN ... THEN ... [ELSE ...] END`, `TRUE/FALSE`, 함수 `UPPER LOWER LENGTH ABS ROUND COALESCE IFNULL NULLIF TYPEOF MIN(a,b,..) MAX(a,b,..)`
- **집계**: `COUNT(*) COUNT(x) COUNT(DISTINCT x) SUM AVG MIN MAX` (+ `SUM(DISTINCT ...)` 등), `GROUP BY` 여러 키, `HAVING`, 그룹 없는 전체 집계
- **SELECT**: `*`, `AS` 별칭, `DISTINCT`, `ORDER BY` 식/별칭/위치 번호·여러 키·ASC/DESC, `LIMIT n OFFSET m` / `LIMIT m, n`, 테이블 별칭·`e.name` 접두어, `FROM` 없는 `SELECT 1+1`
- **SQLite 와 같은 의미 규칙**: NULL 3값 논리(WHERE/HAVING 에서 NULL 은 거짓), 정수 나눗셈 0 쪽 버림(`-7/2 = -3`), 0 으로 나누면 NULL,
  값 순서 NULL < 수 < 문자열(ASC 에서 NULL 먼저), LIKE 는 ASCII 대소문자 무시, `SUM` 은 정수면 정수·`AVG` 는 실수, `ROUND` 는 0.5 를 0 에서 먼 쪽으로
- **오류**: 질의 아래 `^` 로 위치를 짚는 한국어 메시지(구문 오류, 알 수 없는 컬럼·함수·테이블 접두어, 집계 오용, 파일 없음), 종료 코드 2
- **선택 기능**: `repl` 대화형 모드(여러 줄, `.schema` `.format` `.quit`), `explain` 실행 단계 트리

## 실행 방법
Python 3.8 이상(3.13 에서 테스트), 설치할 패키지 없음 (`requirements.txt` 는 비어 있음).

```bash
cd 2026-12-07_csv-sql-engine
python3 -m csvsql schema data/employees.csv

python3 -m csvsql query "SELECT name, age, salary FROM employees WHERE city = '서울' AND age >= 30 ORDER BY salary DESC LIMIT 3"
# name    age  salary
# ------  ---  ------
# 정하은   47    6690
# 송유진   49    6560
# 황현우   48    6460
# (3행)

python3 -m csvsql query "SELECT dept, COUNT(*) AS n, ROUND(AVG(salary), 1) AS avg_sal, COUNT(bonus) AS has_bonus
  FROM employees GROUP BY dept HAVING n >= 3 ORDER BY avg_sal DESC"
# dept    n  avg_sal  has_bonus
# ------  -  -------  ---------
# 개발    9   6310.0          7
# 재무    5   6104.0          4
# 디자인  8   5713.8          8
# 영업    4   5245.0          3
# 인사    6   4496.7          1
# (5행)

python3 -m csvsql query "SELECT dept, MAX(salary) FROM employees GROUP BY dept" --format csv
python3 -m csvsql query "SELECT id, name, bonus FROM employees LIMIT 2" --format json
python3 -m csvsql explain "SELECT dept, AVG(age) FROM employees WHERE age > 30 GROUP BY dept ORDER BY 2 LIMIT 2"
python3 -m csvsql repl data/employees.csv          # 질의는 ';' 로 끝, 테이블 이름 't' 사용 가능

# 테스트 (표준 라이브러리 unittest, 34개)
python3 -m unittest discover -s tests -v
```

- 테이블 이름: `FROM 'data/employees.csv'`(따옴표 경로), `FROM data/employees.csv`(공백 없는 경로), `FROM employees`(→ `--data-dir`(기본 `data`)/`employees.csv`)
- 종료 코드: 0 성공 · 2 질의/파일 오류

### 라이브러리로 쓰기
```python
from csvsql import run, SqlError
res = run("SELECT city, COUNT(*) FROM employees GROUP BY city", data_dir="data")
print(res.columns, res.rows)
```

## 사용 기술
- Python 3 표준 라이브러리: `csv`, `argparse`, `json`, `unicodedata`(한글 폭 계산), `decimal`(ROUND), `dataclasses`(AST)
- 테스트: `unittest` + `sqlite3`(기대값 계산), 시드 고정 무작위 질의 생성기
- 데이터: `data/employees.csv` — **가상 데이터**(가상의 직원 32명, 실제 인물·회사와 무관), 테스트용 `mix` 표는 테스트 중 무작위 생성

## 폴더 구조
```
csvsql/
  lexer.py    토크나이저 (키워드·연산자·문자열·따옴표 식별자·주석)
  parser.py   재귀 하강 파서 → AST (우선순위, 오류 위치)
  ast.py      AST 노드 정의
  table.py    CSV 로드·타입 추론·테이블 이름 해석
  values.py   SQLite 값 규칙 (비교 순서, 텍스트/수 변환, ROUND, LIKE)
  engine.py   바인딩·집계 검사·실행·explain
  output.py   표/CSV/JSON 출력 (한글 2칸 폭)
  cli.py      query / schema / explain / repl
tests/        34개 테스트 (sqlite3 대조 포함)
data/         가상 데이터
```

## SQLite 와 의도적으로 다른 점 / 한계
- 집계 질의에서 그룹 키가 아닌 컬럼을 바로 선택하면(SQLite 는 임의 행 값을 허용) **오류**로 처리합니다.
- 숫자 컬럼과 문자열 리터럴 비교(`age > '30'`) 시 SQLite 의 타입 친화도 변환은 따라 하지 않습니다(수 < 문자열 규칙으로 비교).
- 매우 크거나 작은 실수의 텍스트 표현(`1e16 || ''` 등)은 SQLite 와 다를 수 있습니다.
- JOIN, 서브쿼리, UNION, 윈도 함수, `LIKE ... ESCAPE`, 날짜 함수는 지원하지 않습니다(PRD 비목표).

## 알려진 문제
- 없음 (34개 테스트 모두 통과).

## TODO
- [x] PRD / 인수 기준 / 스토리보드 작성
- [x] 토크나이저·파서·식 평가
- [x] WHERE·GROUP BY·HAVING·집계·ORDER BY·LIMIT 실행기
- [x] 표/CSV/JSON 출력, 한국어 오류와 위치 표시
- [x] sqlite3 대조 테스트(고정 27개 + 무작위 300개)
- [x] 선택: REPL, explain
- [ ] (향후 아이디어) 두 CSV 의 INNER JOIN, 숫자 컬럼 타입 친화도 비교

## 작업 기록
- 2026-12-07: PRD·인수 기준·스토리보드 작성 → 엔진 전체 구현, 테스트 34개 통과(무작위 300개 sqlite3 대조 포함), 스토리보드를 실제 출력으로 갱신, 상태 완료
