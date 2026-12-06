import io
import json
import os
import subprocess
import sys
import unittest

from helpers import PKG_DIR

from symdiff.cli import main


def run(*argv):
    out, err = io.StringIO(), io.StringIO()
    code = main(list(argv), out, err)
    return code, out.getvalue(), err.getvalue()


class TestCli(unittest.TestCase):
    def test_diff_at(self):
        code, out, _ = run("diff", "ln(x)/x", "--at", "x=1")
        self.assertEqual(code, 0)
        self.assertIn("= (1 - ln(x))/x^2", out)
        self.assertIn("x=1 에서 값: 1", out)

    def test_json_output(self):
        code, out, _ = run("diff", "x^3*y^2", "-x", "y", "-n", "2", "--json")
        self.assertEqual(code, 0)
        data = json.loads(out)
        self.assertEqual(data, {"input": "x^3*y^2", "variable": "y", "order": 2, "derivative": "2*x^3"})

    def test_simplify_command(self):
        code, out, _ = run("simplify", "x*x*2")
        self.assertEqual((code, out.strip()), (0, "2*x^2"))

    def test_eval_command(self):
        code, out, _ = run("eval", "x^2+y", "--at", "x=3,y=1")
        self.assertEqual((code, out.strip()), (0, "10"))
        code, _, err = run("eval", "x^2", "--at", "x3")
        self.assertEqual(code, 2)
        self.assertIn("--at 형식이 잘못되었습니다", err)

    def test_check_command(self):
        code, out, _ = run("check", "exp(sin(x))")
        self.assertEqual(code, 0)
        self.assertIn("통과 (7/7 점", out)
        rows = [ln for ln in out.splitlines()[2:] if not ln.startswith("통과")]
        self.assertEqual(len(rows), 7)
        self.assertTrue(all(float(ln.split()[-1]) <= 1e-5 for ln in rows))

    def test_error_exit_code(self):
        proc = subprocess.run([sys.executable, "-m", "symdiff", "diff", "2*(x+"], cwd=PKG_DIR,
                              capture_output=True, text=True, env=dict(os.environ, PYTHONIOENCODING="utf-8"))
        self.assertEqual(proc.returncode, 2)
        self.assertIn("오류: 식이 예상보다 일찍 끝났습니다 (위치 5)", proc.stderr)
        self.assertIn("  2*(x+\n       ^", proc.stderr)
        self.assertEqual(proc.stdout, "")

    def test_latex(self):
        code, out, _ = run("simplify", "x^2/sqrt(x)", "--latex")
        self.assertEqual(code, 0)
        self.assertIn(r"\frac{x^{2}}{\sqrt{x}}", out)
        code, out, _ = run("diff", "sin(x)^2", "--latex")
        self.assertIn(r"\sin\left(x\right)", out)

    def test_taylor_command(self):
        code, out, _ = run("taylor", "exp(x)", "-n", "2")
        self.assertEqual(code, 0)
        self.assertIn("1 + x + 0.5*x^2", out)


if __name__ == "__main__":
    unittest.main()
