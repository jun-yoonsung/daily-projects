import unittest

from tests.helpers import ROOT  # noqa: F401
from csvsql.engine import run


def val(expr):
    return run("SELECT " + expr).rows[0][0]


class TestEval(unittest.TestCase):
    def check(self, cases):
        for expr, want in cases:
            with self.subTest(expr=expr):
                got = val(expr)
                self.assertEqual(got, want)
                self.assertIs(type(got), type(want))

    def test_arithmetic(self):
        self.check([("7/2", 3), ("-7/2", -3), ("7%3", 1), ("-7%3", -1), ("7.0/2", 3.5),
                    ("1/0", None), ("1.5/0", None), ("7.5 % 2", 1.0), ("2*1.5", 3.0),
                    ("'3' + 1", 4), ("'12ab' + 1", 13), ("1 + NULL", None), ("-(3)", -3)])

    def test_three_valued_logic(self):
        self.check([("NULL = NULL", None), ("NULL AND 0", 0), ("NULL AND 1", None),
                    ("NULL OR 1", 1), ("NULL OR 0", None), ("NOT NULL", None), ("1 + NULL", None),
                    ("NULL IS NULL", 1), ("1 IS NOT NULL", 1), ("NULL IS 1", 0),
                    ("'x' AND 1", 0), ("NOT 0.5", 0), ("1 < 'a'", 1)])

    def test_predicates(self):
        self.check([("'abc' LIKE 'A%'", 1), ("'abc' LIKE '_b_'", 1), ("'abc' LIKE 'b%'", 0),
                    ("'ä' LIKE 'Ä'", 0), ("'a%c' LIKE 'a%'", 1), ("'abc' NOT LIKE '%c'", 0),
                    ("3 BETWEEN 1 AND 5", 1), ("3 NOT BETWEEN 1 AND 5", 0),
                    ("5 BETWEEN NULL AND 3", 0), ("2 BETWEEN NULL AND 3", None),
                    ("2 IN (1,2,NULL)", 1), ("5 IN (1,2,NULL)", None), ("5 NOT IN (1,2)", 1),
                    ("NULL IN (1)", None), ("1 IN ()", 0), ("NULL IS NULL", 1)])

    def test_functions_and_case(self):
        self.check([("UPPER('abc가')", "ABC가"), ("LOWER('ABC')", "abc"), ("LENGTH('한글ab')", 4),
                    ("LENGTH(3.0)", 3), ("ABS(-3)", 3), ("ABS(-2.5)", 2.5),
                    ("ROUND(2.5)", 3.0), ("ROUND(-2.5)", -3.0), ("ROUND(3.14159, 2)", 3.14),
                    ("ROUND(2.675, 2)", 2.67), ("ROUND(5)", 5.0), ("ROUND(NULL)", None),
                    ("COALESCE(NULL, 2)", 2), ("COALESCE(NULL, NULL)", None), ("IFNULL(NULL, 'x')", "x"),
                    ("NULLIF(3, 3)", None), ("NULLIF(3, 4)", 3), ("TYPEOF(1.0)", "real"),
                    ("'a' || 1", "a1"), ("'a' || NULL", None), ("1.0 || ''", "1.0"),
                    ("MAX(3, '2')", "2"), ("MIN(1, NULL)", None),
                    ("CASE WHEN 1 > 2 THEN 'a' WHEN 2 > 1 THEN 'b' ELSE 'c' END", "b"),
                    ("CASE 2 WHEN 1 THEN 'one' WHEN 2 THEN 'two' END", "two"),
                    ("CASE NULL WHEN NULL THEN 1 ELSE 0 END", 0),
                    ("CASE WHEN 0 THEN 1 END", None), ("TRUE + FALSE", 1)])

    def test_matches_sqlite_scalars(self):
        import sqlite3
        conn = sqlite3.connect(":memory:")
        self.addCleanup(conn.close)
        exprs = ["7/2", "-7%3", "7 % 2.5", "ROUND(0.285, 2)", "ROUND(1.005, 2)", "ROUND(-0.4)",
                 "'abc' < 1", "'12ab' + 1", "ABS('x')", "UPPER(1)", "0.1 + 0.2", "1e3 || ''",
                 "(0.1 + 0.2) || ''", "1 = 1.0", "LENGTH(-12)", "-7 / 2.0", "NOT 'abc'",
                 "COALESCE(NULL, 1.5, 2)", "'b' BETWEEN 'a' AND 'c'", "'B' LIKE 'b'"]
        for e in exprs:
            with self.subTest(expr=e):
                want = conn.execute("SELECT " + e).fetchone()[0]
                got = val(e)
                self.assertEqual(got, want)
                self.assertIs(type(got), type(want))


if __name__ == "__main__":
    unittest.main()
