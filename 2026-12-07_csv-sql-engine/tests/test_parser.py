import unittest

from tests.helpers import ROOT  # noqa: F401
from csvsql import ast as A
from csvsql.engine import run
from csvsql.errors import SqlError
from csvsql.parser import parse


def val(expr):
    return run("SELECT " + expr).rows[0][0]


class TestParser(unittest.TestCase):
    def test_clauses(self):
        q = parse("select Name, salary*2 AS s from t where a>1 group by Name having count(*) > 1 "
                  "order by 2 desc, Name limit 3 offset 1")
        self.assertEqual([c.text for c in q.columns], ["Name", "salary*2"])
        self.assertEqual(q.columns[1].alias, "s")
        self.assertEqual(q.table.name, "t")
        self.assertIsInstance(q.where, A.Binary)
        self.assertEqual(q.group_by, [A.Column("Name")])
        self.assertIsInstance(q.having, A.Binary)
        self.assertEqual(len(q.order_by), 2)
        self.assertTrue(q.order_by[0].desc)
        self.assertFalse(q.order_by[1].desc)
        self.assertEqual((q.limit, q.offset), (3, 1))
        q2 = parse("SELECT DISTINCT a FROM data/employees.csv e LIMIT 2, 5;")
        self.assertTrue(q2.distinct)
        self.assertEqual((q2.table.name, q2.table.alias), ("data/employees.csv", "e"))
        self.assertEqual((q2.offset, q2.limit), (2, 5))

    def test_precedence(self):
        self.assertEqual(val("1 + 2 * 3 - 4 / 2"), 5)
        self.assertEqual(val("-2 * 3"), -6)
        self.assertEqual(val("2 + 3 || 4"), 36)         # || 가 가장 강하게 결합: 2 + '34'
        self.assertEqual(val("1 = 2 < 3"), 1)           # 1 = (2 < 3)
        # NOT a = 1 AND b = 2 OR c = 3  →  ((NOT (a=1)) AND (b=2)) OR (c=3)
        q = parse("SELECT NOT a = 1 AND b = 2 OR c = 3")
        e = q.columns[0].expr
        self.assertEqual(e.op, "OR")
        self.assertEqual(e.left.op, "AND")
        self.assertIsInstance(e.left.left, A.Unary)
        self.assertEqual(e.left.left.op, "NOT")
        self.assertEqual(val("NOT 0 AND 0 OR 1"), 1)
        self.assertEqual(val("1 OR 0 AND 0"), 1)

    def test_quoting_and_comments(self):
        q = parse('SELECT "first name", \'it\'\'s\' -- 주석입니다\nFROM t /* 블록 주석 */')
        self.assertEqual(q.columns[0].expr, A.Column("first name"))
        self.assertEqual(q.columns[1].expr, A.Literal("it's"))
        self.assertEqual(q.table.name, "t")
        self.assertEqual(val("'a''b'"), "a'b")

    def test_syntax_errors(self):
        cases = {
            "SELECT name FROM employees WHERE": ("WHERE 뒤", 32),
            "SELECT FROM t": ("SELECT 뒤", 7),
            "SELECT a FROM t LIMIT x": ("LIMIT", 22),
            "SELECT 'abc": ("닫히지 않은 문자열", 7),
            "SELECT (1 + 2": ("')'", 13),
            "SELECT 1 FROM t WHERE a = = 1": ("'=' 뒤", 26),
            "UPDATE t": ("SELECT 로 시작", 0),
            "SELECT 1 2": ("끝나야", 9),
            "SELECT a # b": ("알 수 없는 문자", 9),
        }
        for sql, (msg, pos) in cases.items():
            with self.subTest(sql=sql):
                with self.assertRaises(SqlError) as cm:
                    parse(sql)
                self.assertIn(msg, cm.exception.message)
                self.assertEqual(cm.exception.pos, pos)

    def test_function_errors(self):
        with self.assertRaises(SqlError) as cm:
            parse("SELECT FOO(1)")
        self.assertIn("알 수 없는 함수", cm.exception.message)
        with self.assertRaises(SqlError) as cm:
            parse("SELECT ROUND(1, 2, 3)")
        self.assertIn("인자 수", cm.exception.message)


if __name__ == "__main__":
    unittest.main()
