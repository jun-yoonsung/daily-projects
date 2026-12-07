import csv
import io
import json
import os
import subprocess
import sys
import unittest

from tests.helpers import ROOT


def cli(*args, stdin=None):
    return subprocess.run([sys.executable, "-m", "csvsql", *args], cwd=ROOT, input=stdin,
                          capture_output=True, text=True, encoding="utf-8")


class TestCli(unittest.TestCase):
    def test_schema_command(self):
        p = cli("schema", "data/employees.csv")
        self.assertEqual(p.returncode, 0, p.stderr)
        self.assertIn("테이블: employees (32행", p.stdout)
        self.assertRegex(p.stdout, r"bonus\s+INTEGER\s+\d+")
        self.assertRegex(p.stdout, r"rating\s+REAL")
        self.assertRegex(p.stdout, r"name\s+TEXT\s+0\s+이민준")

    def test_query_table(self):
        p = cli("query", "SELECT dept, COUNT(*) AS n FROM employees GROUP BY dept ORDER BY n DESC, dept")
        self.assertEqual(p.returncode, 0, p.stderr)
        lines = p.stdout.strip().split("\n")
        self.assertEqual(lines[0].split(), ["dept", "n"])
        self.assertEqual(lines[-1], "(5행)")

    def test_csv_and_json_formats(self):
        sql = "SELECT id, name, bonus, rating FROM employees ORDER BY id"
        p = cli("query", sql, "--format", "csv")
        self.assertEqual(p.returncode, 0, p.stderr)
        rows = list(csv.reader(io.StringIO(p.stdout)))
        self.assertEqual(rows[0], ["id", "name", "bonus", "rating"])
        self.assertEqual(len(rows), 33)
        self.assertIn("", [r[2] for r in rows[1:]])  # NULL → 빈 칸
        p = cli("query", sql, "-f", "json")
        data = json.loads(p.stdout)
        self.assertEqual(len(data), 32)
        self.assertEqual(data[0]["id"], 1)
        self.assertIn(None, [d["bonus"] for d in data])

    def test_error_exit_code(self):
        p = cli("query", "SELECT name FROM employees WHERE")
        self.assertEqual(p.returncode, 2)
        self.assertEqual(p.stdout, "")
        err = p.stderr.split("\n")
        self.assertTrue(err[0].startswith("오류: WHERE 뒤에 식이 필요합니다"))
        self.assertEqual(err[1], "  SELECT name FROM employees WHERE")
        self.assertEqual(err[2].index("^"), 2 + len("SELECT name FROM employees WHERE"))
        p = cli("query", "SELECT nam FROM employees")
        self.assertEqual(p.returncode, 2)
        self.assertIn("알 수 없는 컬럼 'nam'", p.stderr)
        p = cli("schema", "없는파일.csv")
        self.assertEqual(p.returncode, 2)

    def test_repl(self):
        script = "SELECT COUNT(*) FROM t\nWHERE rating >= 4;\n.schema\nSELECT x FROM t;\nSELECT 40 + 2 AS v;\n.quit\nSELECT 'never';\n"
        p = cli("repl", "data/employees.csv", stdin=script)
        self.assertEqual(p.returncode, 0, p.stderr)
        out = p.stdout
        self.assertIn("COUNT(*)", out)
        self.assertIn("rating  REAL", out)
        self.assertIn("알 수 없는 컬럼 'x'", out)   # 오류 후에도 계속
        self.assertIn("42", out)
        self.assertNotIn("never", out)                # .quit 이후는 실행 안 됨

    def test_explain(self):
        p = cli("explain", "SELECT dept, AVG(age) FROM employees WHERE age > 30 GROUP BY dept "
                           "HAVING COUNT(*) > 2 ORDER BY 2 DESC LIMIT 2")
        self.assertEqual(p.returncode, 0, p.stderr)
        lines = p.stdout.strip().split("\n")
        expected_order = ["LIMIT 2", "정렬:", "투영:", "HAVING:", "그룹:", "필터:", "스캔:"]
        self.assertEqual(len(lines), len(expected_order))
        for depth, (line, head) in enumerate(zip(lines, expected_order)):
            self.assertIn(head, line)
            if depth > 0:
                self.assertTrue(line.startswith("   " * (depth - 1) + "└─ "), line)
        self.assertIn("COUNT(*)", lines[4])
        self.assertIn("(age > 30)", lines[5])


if __name__ == "__main__":
    unittest.main()
