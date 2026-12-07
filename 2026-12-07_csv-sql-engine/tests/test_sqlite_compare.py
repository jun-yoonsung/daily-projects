"""csvsql 결과를 같은 데이터를 적재한 sqlite3 결과와 대조한다."""
import csv
import os
import random
import shutil
import tempfile
import unittest

from tests.helpers import EMP, rows_equal, sqlite_conn
from csvsql.engine import run

FIXED = [
    ("SELECT name, salary FROM employees WHERE city = '서울' AND age >= 30 ORDER BY salary DESC, id LIMIT 5", True),
    ("SELECT dept, COUNT(*) AS n, ROUND(AVG(salary), 1) AS a FROM employees GROUP BY dept HAVING n >= 3 ORDER BY a DESC", True),
    ("SELECT COUNT(*), COUNT(bonus), COUNT(rating), SUM(bonus), TYPEOF(SUM(bonus)), AVG(rating) FROM employees", True),
    ("SELECT city, MIN(hired), MAX(hired) FROM employees GROUP BY city ORDER BY city", True),
    ("SELECT name FROM employees WHERE name LIKE '김%' OR name LIKE '%준' ORDER BY name", True),
    ("SELECT id FROM employees WHERE city LIKE 'SEOUL' ORDER BY id", True),
    ("SELECT id, age FROM employees WHERE age BETWEEN 30 AND 40 ORDER BY age, id", True),
    ("SELECT id FROM employees WHERE age NOT BETWEEN 30 AND 40 ORDER BY id", True),
    ("SELECT id, dept FROM employees WHERE dept IN ('개발', '재무') ORDER BY id", True),
    ("SELECT id FROM employees WHERE bonus NOT IN (0, 100) ORDER BY id", True),
    ("SELECT id FROM employees WHERE bonus IN (0, NULL) ORDER BY id", True),
    ("SELECT id, COALESCE(bonus, -1) FROM employees ORDER BY 2, 1", True),
    ("SELECT id, CASE WHEN rating >= 4 THEN '우수' WHEN rating >= 3 THEN '보통' ELSE '미평가/낮음' END FROM employees ORDER BY id", True),
    ("SELECT dept, SUM(CASE WHEN bonus > 0 THEN 1 ELSE 0 END) FROM employees GROUP BY dept ORDER BY dept", True),
    ("SELECT DISTINCT bonus FROM employees ORDER BY bonus DESC", True),
    ("SELECT DISTINCT city FROM employees", False),
    ("SELECT salary / 1000, salary % 1000, salary / 1000.0 FROM employees ORDER BY id", True),
    ("SELECT name || '(' || dept || ')' FROM employees ORDER BY id LIMIT 3", True),
    ("SELECT UPPER(city), LENGTH(name) FROM employees ORDER BY id", True),
    ("SELECT dept, AVG(bonus), COUNT(DISTINCT bonus), SUM(DISTINCT bonus) FROM employees GROUP BY dept ORDER BY 1", True),
    ("SELECT COUNT(*) FROM employees WHERE rating IS NULL OR bonus IS NULL", True),
    ("SELECT id FROM employees WHERE NOT (rating > 3.5) ORDER BY id", True),
    ("SELECT age % 10 AS d, MAX(salary) - MIN(salary) FROM employees GROUP BY d ORDER BY d", True),
    ("SELECT hired FROM employees WHERE hired >= '2020-01-01' ORDER BY hired", True),
    ("SELECT ROUND(rating * 1.1, 2), ABS(age - 40) FROM employees ORDER BY id", True),
    ("SELECT dept FROM employees GROUP BY dept HAVING MAX(rating) > 4.5 ORDER BY dept", True),
    ("SELECT id, name FROM employees ORDER BY salary DESC, id LIMIT 3 OFFSET 3", True),
]


def make_mix(path, seed=7):
    rnd = random.Random(seed)
    words = ["apple", "Apple", "banana", "b_x", "100%", "cherry", "가나", "다라", "z"]
    with open(path, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["k", "x", "y", "s", "g"])
        for _ in range(60):
            w.writerow([
                "" if rnd.random() < 0.1 else rnd.randint(0, 4),
                "" if rnd.random() < 0.15 else rnd.randint(-20, 20),
                "" if rnd.random() < 0.15 else round(rnd.uniform(-10, 10), rnd.choice([1, 2, 3])),
                "" if rnd.random() < 0.15 else rnd.choice(words),
                rnd.choice(["g1", "g2", "g3"]),
            ])


class QueryGen:
    """시드 고정 무작위 질의 생성기. 타입이 같은 것끼리만 비교한다(친화도 규칙 회피)."""

    def __init__(self, rnd, table, num_cols, text_cols, group_exprs):
        self.r, self.t = rnd, table
        self.num_cols, self.text_cols, self.group_exprs = num_cols, text_cols, group_exprs

    def num(self, d=0):
        r = self.r
        k = r.random()
        if d >= 2 or k < 0.45:
            return r.choice(self.num_cols)
        if k < 0.6:
            return str(r.choice([0, 1, 2, 3, 7, -5, 10]))
        if k < 0.68:
            return r.choice(["0.5", "2.5", "-1.25"])
        if k < 0.75:
            return f"ABS({self.num(d + 1)})"
        if k < 0.8:
            return f"COALESCE({self.num(d + 1)}, {r.randint(-3, 3)})"
        if k < 0.84:
            return f"ROUND({self.num(d + 1)}, {r.randint(0, 2)})"
        op = r.choice(["+", "-", "*", "/", "%"])
        return f"({self.num(d + 1)} {op} {self.num(d + 1)})"

    def text(self, d=0):
        r = self.r
        k = r.random()
        if d >= 2 or k < 0.55:
            return r.choice(self.text_cols)
        if k < 0.7:
            return r.choice(["'apple'", "'b'", "'가나'", "'서울'", "'개발'", "'z'"])
        if k < 0.8:
            return f"{r.choice(['UPPER', 'LOWER'])}({self.text(d + 1)})"
        return f"({self.text(d + 1)} || {self.text(d + 1)})"

    def pred(self, d=0):
        r = self.r
        k = r.random()
        if d < 2 and k < 0.2:
            return f"({self.pred(d + 1)} {r.choice(['AND', 'OR'])} {self.pred(d + 1)})"
        if d < 2 and k < 0.27:
            return f"NOT {self.pred(d + 1)}"
        k = r.random()
        if k < 0.35:
            return f"{self.num()} {r.choice(['=', '!=', '<', '<=', '>', '>='])} {self.num()}"
        if k < 0.5:
            return f"{self.text()} {r.choice(['=', '<>', '<', '>='])} {self.text()}"
        if k < 0.6:
            return f"{r.choice(self.num_cols + self.text_cols)} IS {r.choice(['', 'NOT '])}NULL"
        if k < 0.7:
            return f"{self.num()} {r.choice(['', 'NOT '])}BETWEEN {r.randint(-10, 5)} AND {r.randint(0, 30)}"
        if k < 0.8:
            items = [str(r.randint(-5, 5)) for _ in range(r.randint(1, 4))]
            if r.random() < 0.3:
                items.append("NULL")
            return f"{self.num()} {r.choice(['', 'NOT '])}IN ({', '.join(items)})"
        if k < 0.9:
            pat = r.choice(["'a%'", "'%e%'", "'_'", "'%\\_%'", "'A%E'", "'%'", "'가%'", "'%0%%'", "'b_x'"])
            return f"{self.text()} {r.choice(['', 'NOT '])}LIKE {pat}"
        return f"{self.num()} IS {self.num()}"

    def select_expr(self):
        r = self.r
        k = r.random()
        if k < 0.45:
            return self.num()
        if k < 0.75:
            return self.text()
        if k < 0.85:
            return f"CASE WHEN {self.pred()} THEN {self.num()} ELSE {self.num()} END"
        return f"({self.pred()})"

    def agg(self):
        r = self.r
        f = r.choice(["COUNT(*)", "COUNT", "SUM", "AVG", "MIN", "MAX", "COUNT(DISTINCT", "SUM(DISTINCT"])
        if f == "COUNT(*)":
            return f
        if f in ("COUNT(DISTINCT", "SUM(DISTINCT"):
            return f"{f} {self.num()})"
        if f in ("MIN", "MAX", "COUNT") and r.random() < 0.4:
            return f"{f}({self.text()})"
        return f"{f}({self.num()})"

    def query(self):
        r = self.r
        if r.random() < 0.45:
            # 집계 질의
            keys = r.sample(self.group_exprs, r.randint(0, 2))
            cols = keys + [self.agg() for _ in range(r.randint(1, 3))]
            sql = f"SELECT {', '.join(cols)} FROM {self.t}"
            if r.random() < 0.5:
                sql += f" WHERE {self.pred()}"
            if keys:
                sql += f" GROUP BY {', '.join(keys)}"
                if r.random() < 0.4:
                    sql += f" HAVING {self.agg()} {r.choice(['>', '<=', '>='])} {r.randint(0, 5)}"
        else:
            cols = [self.select_expr() for _ in range(r.randint(1, 3))]
            distinct = "DISTINCT " if r.random() < 0.2 else ""
            sql = f"SELECT {distinct}{', '.join(cols)} FROM {self.t}"
            if r.random() < 0.8:
                sql += f" WHERE {self.pred()}"
        ordered = r.random() < 0.6
        if ordered:
            n = len(cols)
            sql += " ORDER BY " + ", ".join(f"{i + 1}{r.choice(['', ' DESC'])}" for i in r.sample(range(n), n))
            if r.random() < 0.5:
                sql += f" LIMIT {r.randint(0, 8)}"
                if r.random() < 0.5:
                    sql += f" OFFSET {r.randint(0, 5)}"
        return sql, ordered


class TestSqliteCompare(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.mkdtemp()
        shutil.copy(EMP, cls.tmp)
        cls.mix = os.path.join(cls.tmp, "mix.csv")
        make_mix(cls.mix)
        cls.conn = sqlite_conn(os.path.join(cls.tmp, "employees.csv"), cls.mix)

    @classmethod
    def tearDownClass(cls):
        cls.conn.close()
        shutil.rmtree(cls.tmp)

    def compare(self, sql, ordered):
        want = [list(r) for r in self.conn.execute(sql).fetchall()]
        got = run(sql, self.tmp).rows
        return rows_equal(got, want, ordered), got, want

    def test_fixed_queries(self):
        self.assertGreaterEqual(len(FIXED), 20)
        for sql, ordered in FIXED:
            with self.subTest(sql=sql):
                ok, got, want = self.compare(sql, ordered)
                self.assertTrue(ok, f"\n얻음: {got}\n기대: {want}")

    def test_random_queries(self):
        rnd = random.Random(20261207)
        gens = [
            QueryGen(rnd, "employees", ["id", "age", "salary", "bonus", "rating"],
                     ["name", "dept", "city", "hired"], ["dept", "city", "bonus", "age / 10"]),
            QueryGen(rnd, "mix", ["k", "x", "y"], ["s", "g"], ["k", "g", "s", "x % 3"]),
        ]
        failures = []
        for i in range(300):
            sql, ordered = gens[i % 2].query()
            ok, got, want = self.compare(sql, ordered)
            if not ok:
                failures.append(f"{sql}\n  얻음: {got[:5]}\n  기대: {want[:5]}")
        self.assertEqual(failures, [], "\n" + "\n".join(failures[:5]))


if __name__ == "__main__":
    unittest.main()
