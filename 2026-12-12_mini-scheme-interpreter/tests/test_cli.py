import glob
import os
import subprocess
import sys
import tempfile
import unittest

from helpers import ROOT


def run(args, stdin=None):
    p = subprocess.run([sys.executable, "-m", "scheme"] + args, cwd=ROOT, input=stdin,
                       capture_output=True, text=True, timeout=120)
    return p.returncode, p.stdout, p.stderr


class CliTest(unittest.TestCase):
    def test_eval_flag(self):
        code, out, err = run(["-e", "(+ 1 2 (* 3 4))"])
        self.assertEqual((code, out, err), (0, "15\n", ""))
        code, out, err = run(["-e", "(/ 1 3)", "-e", "(exact->inexact 1/3)"])
        self.assertEqual(out, "1/3\n0.3333333333333333\n")
        code, out, err = run(["-e", "(define x 1)"])  # 미지정 값은 출력하지 않음
        self.assertEqual((code, out), (0, ""))
        code, out, err = run(["-e", "(car 5)"])
        self.assertEqual(code, 1)
        self.assertEqual(out, "")
        self.assertIn("오류 [1:1] car: 쌍(pair)이 필요하지만 5 를 받았습니다", err)

    def test_run_file(self):
        code, out, err = run(["examples/basics.scm"])
        self.assertEqual(code, 0, err)
        with open(os.path.join(ROOT, "examples/basics.out"), encoding="utf-8") as f:
            self.assertEqual(out, f.read())
        with tempfile.NamedTemporaryFile("w", suffix=".scm", delete=False, encoding="utf-8") as f:
            f.write("(define x (+ 1 2)\n(display x)\n")
            bad = f.name
        try:
            code, out, err = run([bad])
            self.assertEqual(code, 1)
            self.assertIn("읽기 오류 [3:1] 닫히지 않은 괄호 '(' (1:1 에서 시작)", err)
        finally:
            os.unlink(bad)

    def test_repl(self):
        stdin = "(define (sq x)\n  (* x x))\n(map sq '(1 2 3))\n(car 5)\n(sq 9)\n(display \"hi\")\n)\n(sq 3)\n,quit\n(sq 4)\n"
        code, out, err = run([], stdin)
        self.assertEqual(code, 0)
        lines = out.splitlines()
        self.assertEqual(lines[0], "=> sq")
        self.assertEqual(lines[1], "=> (1 4 9)")
        self.assertIn("오류 [1:1] car: 쌍(pair)이 필요하지만 5 를 받았습니다", lines[2])
        self.assertEqual(lines[3], "=> 81")
        self.assertEqual(lines[4], "hi")                      # display 뒤 줄바꿈 정리
        self.assertIn("읽기 오류 [1:1] 짝이 맞지 않는 ')'", lines[5])
        self.assertEqual(lines[6], "=> 9")
        self.assertEqual(len(lines), 7)                       # ,quit 뒤 입력은 무시
        code, out, err = run([], "(+ 1 2)")                   # EOF 로 끝
        self.assertEqual((code, out), (0, "=> 3\n"))

    def test_max_steps_and_usage(self):
        with tempfile.NamedTemporaryFile("w", suffix=".scm", delete=False, encoding="utf-8") as f:
            f.write("(define (inf) (inf))\n(inf)\n")
            inf = f.name
        try:
            code, out, err = run(["--max-steps", "100000", inf])
            self.assertEqual(code, 1)
            self.assertIn("평가 단계 상한(100000)을 넘었습니다", err)
        finally:
            os.unlink(inf)
        code, out, err = run(["--max-steps", "100000", "-e", "(let lp ((i 0)) (if (= i 1000) i (lp (+ i 1))))"])
        self.assertEqual((code, out), (0, "1000\n"))
        code, out, err = run(["no-such-file.scm"])
        self.assertEqual(code, 2)
        self.assertIn("파일을 열 수 없습니다", err)
        code, out, err = run(["--bogus"])
        self.assertEqual(code, 2)
        code, out, err = run(["--max-steps", "0", "-e", "1"])
        self.assertEqual(code, 2)

    def test_examples(self):
        files = sorted(glob.glob(os.path.join(ROOT, "examples", "*.scm")))
        self.assertGreaterEqual(len(files), 5)
        for path in files:
            with self.subTest(example=os.path.basename(path)):
                code, out, err = run([os.path.relpath(path, ROOT)])
                self.assertEqual(code, 0, err)
                with open(path[:-4] + ".out", encoding="utf-8") as f:
                    self.assertEqual(out, f.read())
        with open(os.path.join(ROOT, "examples", "basics.out"), encoding="utf-8") as f:
            self.assertIn("(fact 30) = 265252859812191058636308480000000", f.read())
        with open(os.path.join(ROOT, "examples", "queens.out"), encoding="utf-8") as f:
            self.assertIn("8-퀸 해의 개수: 92", f.read())

    def test_trace(self):
        code, out, err = run(["--trace", "-e", "(define (fact n) (if (= n 0) 1 (* n (fact (- n 1)))))",
                              "-e", "(fact 2)"])
        self.assertEqual(code, 0, err)
        self.assertEqual(out, "(fact 2)\n| (fact 1)\n| | (fact 0)\n| | 1\n| 1\n2\n2\n")

    def test_stats(self):
        code, out, err = run(["--stats", "examples/queens.scm"])
        self.assertEqual(code, 0)
        self.assertIn("8-퀸 해의 개수: 92", out)
        self.assertRegex(err, r"\[통계\] 평가 단계 [\d,]+ · 최대 재귀 깊이 [\d,]+ · 생성한 쌍 [\d,]+ · [\d.]+초")


if __name__ == "__main__":
    unittest.main()
