import unittest

from tests.helpers import DATA, EMP, rows_equal, sqlite_conn
from csvsql.engine import run
from csvsql.errors import SqlError


def q(sql):
    return run(sql, DATA)


class TestEngine(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.conn = sqlite_conn(EMP)

    @classmethod
    def tearDownClass(cls):
        cls.conn.close()

    def same(self, sql, ordered=True):
        got = q(sql).rows
        want = [list(r) for r in self.conn.execute(sql).fetchall()]
        self.assertTrue(rows_equal(got, want, ordered), f"\n질의: {sql}\n얻음: {got}\n기대: {want}")
        return got

    def test_where_filter(self):
        rows = self.same("SELECT name, city, age FROM employees WHERE city = '서울' AND age >= 30 ORDER BY id")
        self.assertTrue(rows)
        self.assertTrue(all(r[1] == "서울" and r[2] >= 30 for r in rows))
        rows = q("SELECT bonus FROM employees WHERE bonus > 0").rows
        self.assertTrue(all(r[0] is not None and r[0] > 0 for r in rows))
        # NOT (bonus > 0) 도 NULL 행은 제외 (3값 논리)
        n_all = q("SELECT COUNT(*) FROM employees").rows[0][0]
        n_pos = len(rows)
        n_not = len(q("SELECT id FROM employees WHERE NOT bonus > 0").rows)
        n_null = q("SELECT COUNT(*) FROM employees WHERE bonus IS NULL").rows[0][0]
        self.assertEqual(n_pos + n_not + n_null, n_all)
        self.assertGreater(n_null, 0)

    def test_whole_table_aggregates(self):
        rows = self.same("SELECT COUNT(*), COUNT(bonus), SUM(salary), AVG(age), MIN(name), MAX(salary), "
                         "SUM(rating), MIN(rating), AVG(bonus) FROM employees")
        self.assertEqual(len(rows), 1)
        self.assertLess(rows[0][1], rows[0][0])  # COUNT(bonus) 는 NULL 제외

    def test_group_by_having(self):
        self.same("SELECT dept, COUNT(*), COUNT(DISTINCT city), SUM(bonus), MAX(rating) FROM employees "
                  "GROUP BY dept HAVING COUNT(*) >= 5 ORDER BY dept")
        self.same("SELECT city, dept, COUNT(*) AS n FROM employees GROUP BY city, dept ORDER BY n DESC, city, dept")
        self.same("SELECT age / 10 * 10 AS decade, ROUND(AVG(salary), 1) FROM employees "
                  "GROUP BY age / 10 ORDER BY decade")
        all_groups = q("SELECT dept FROM employees GROUP BY dept").rows
        kept = q("SELECT dept FROM employees GROUP BY dept HAVING COUNT(*) >= 6").rows
        self.assertLess(len(kept), len(all_groups))

    def test_aggregate_on_empty(self):
        rows = self.same("SELECT COUNT(*), SUM(salary), AVG(age), MAX(name) FROM employees WHERE 0")
        self.assertEqual(rows, [[0, None, None, None]])
        self.assertEqual(q("SELECT dept, COUNT(*) FROM employees WHERE 0 GROUP BY dept").rows, [])

    def test_aggregate_misuse_errors(self):
        cases = {
            "SELECT dept, name FROM employees GROUP BY dept": "집계 질의에서 바로",
            "SELECT name, COUNT(*) FROM employees": "집계 질의에서 바로",
            "SELECT name FROM employees WHERE COUNT(*) > 1": "WHERE 절에는 집계",
            "SELECT SUM(COUNT(*)) FROM employees": "집계 함수 안에",
            "SELECT COUNT(*) FROM employees GROUP BY COUNT(*)": "GROUP BY 에는 집계",
        }
        for sql, msg in cases.items():
            with self.subTest(sql=sql):
                with self.assertRaises(SqlError) as cm:
                    q(sql)
                self.assertIn(msg, cm.exception.message)
        # 그룹 키를 포함하는 식은 허용
        self.assertTrue(q("SELECT UPPER(dept) || '!', COUNT(*) FROM employees GROUP BY dept").rows)

    def test_star_and_distinct(self):
        res = q("SELECT * FROM employees LIMIT 1")
        self.assertEqual(res.columns, ["id", "name", "dept", "city", "age", "salary", "bonus", "rating", "hired"])
        self.same("SELECT * FROM employees", ordered=False)
        rows = self.same("SELECT DISTINCT dept FROM employees", ordered=False)
        self.assertEqual(len(rows), len({r[0] for r in rows}))
        self.same("SELECT DISTINCT city, dept FROM employees ORDER BY 1, 2")

    def test_order_by(self):
        self.same("SELECT name, salary AS s FROM employees ORDER BY s DESC, name")
        self.same("SELECT name, age FROM employees ORDER BY 2, 1 DESC")
        self.same("SELECT id, bonus FROM employees ORDER BY bonus, id")          # NULL 먼저
        self.same("SELECT id, bonus FROM employees ORDER BY bonus DESC, id")     # NULL 마지막
        self.same("SELECT id, rating FROM employees ORDER BY rating * -1, id")
        self.same("SELECT name FROM employees ORDER BY age % 7, salary, id")      # 출력에 없는 식
        rows = q("SELECT id, bonus FROM employees ORDER BY bonus, id").rows
        self.assertIsNone(rows[0][1])
        with self.assertRaises(SqlError):
            q("SELECT id FROM employees ORDER BY 3")

    def test_limit_offset(self):
        full = q("SELECT id FROM employees ORDER BY salary DESC, id").rows
        self.assertEqual(q("SELECT id FROM employees ORDER BY salary DESC, id LIMIT 3 OFFSET 2").rows, full[2:5])
        self.assertEqual(q("SELECT id FROM employees ORDER BY salary DESC, id LIMIT 2, 3").rows, full[2:5])
        self.assertEqual(q("SELECT id FROM employees LIMIT 0").rows, [])
        self.same("SELECT id, name FROM employees ORDER BY name LIMIT 4 OFFSET 30")

    def test_semantic_errors(self):
        with self.assertRaises(SqlError) as cm:
            q("SELECT nam FROM employees")
        self.assertIn("알 수 없는 컬럼 'nam'", cm.exception.message)
        self.assertIn("id, name, dept", cm.exception.message)
        self.assertEqual(cm.exception.pos, 7)
        with self.assertRaises(SqlError) as cm:
            q("SELECT FOO(1) FROM employees")
        self.assertIn("알 수 없는 함수", cm.exception.message)
        with self.assertRaises(SqlError) as cm:
            q("SELECT * FROM no_such_file")
        self.assertIn("찾을 수 없습니다", cm.exception.message)
        with self.assertRaises(SqlError) as cm:
            q("SELECT x.name FROM employees e")
        self.assertIn("테이블 접두어", cm.exception.message)

    def test_aliases_and_qualified(self):
        self.assertEqual(q("SELECT e.name FROM employees AS e WHERE e.id = 1").rows, [["이민준"]])
        self.assertEqual(q("SELECT employees.id FROM employees WHERE id = 2").rows, [[2]])
        # WHERE 에서 SELECT 별칭 사용 (SQLite 와 같음)
        self.same("SELECT salary * 2 AS dbl FROM employees WHERE dbl > 12000 ORDER BY dbl")
        self.same("SELECT dept AS d, COUNT(*) AS n FROM employees GROUP BY d HAVING n > 5 ORDER BY d")
        self.assertEqual(q("SELECT 1 + 1 AS two").rows, [[2]])
        self.assertEqual(q("SELECT 1 + 1 AS two").columns, ["two"])
        self.assertEqual(q("SELECT salary*2 FROM employees LIMIT 1").columns, ["salary*2"])


if __name__ == "__main__":
    unittest.main()
