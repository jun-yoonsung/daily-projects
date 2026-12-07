import os
import tempfile
import unittest

from tests.helpers import EMP
from csvsql.table import load_csv, resolve_path
from csvsql.errors import SqlError


class TestTable(unittest.TestCase):
    def write(self, text, encoding="utf-8"):
        fd, path = tempfile.mkstemp(suffix=".csv")
        with os.fdopen(fd, "w", encoding=encoding, newline="") as f:
            f.write(text)
        self.addCleanup(os.remove, path)
        return path

    def test_type_inference(self):
        p = self.write("i,r,s,n,e\n1,1.5,a,,\n-2,3,b,7,\n+3,1e3,10,,\n")
        t = load_csv(p)
        self.assertEqual(t.types, ["INTEGER", "REAL", "TEXT", "INTEGER", "TEXT"])
        self.assertEqual(t.rows[0], [1, 1.5, "a", None, None])
        self.assertEqual(t.rows[1], [-2, 3.0, "b", 7, None])
        self.assertIsInstance(t.rows[1][1], float)
        self.assertEqual(t.rows[2][2], "10")  # TEXT 컬럼의 수처럼 보이는 값은 문자열 유지
        emp = load_csv(EMP)
        self.assertEqual(dict(zip(emp.columns, emp.types))["rating"], "REAL")
        self.assertEqual(dict(zip(emp.columns, emp.types))["bonus"], "INTEGER")
        self.assertIn(None, [r[emp.columns.index("bonus")] for r in emp.rows])

    def test_bom_and_quotes(self):
        p = self.write('﻿name,memo\n"Kim, Jr.","He said ""hi"""\n')
        t = load_csv(p)
        self.assertEqual(t.columns, ["name", "memo"])
        self.assertEqual(t.rows, [["Kim, Jr.", 'He said "hi"']])

    def test_bad_files(self):
        with self.assertRaises(SqlError):
            load_csv("/없는/파일.csv")
        p = self.write("a,b\n1,2,3\n")
        with self.assertRaises(SqlError) as cm:
            load_csv(p)
        self.assertIn("칸 수", cm.exception.message)
        with self.assertRaises(SqlError):
            resolve_path("no_such_table", "data")


if __name__ == "__main__":
    unittest.main()
