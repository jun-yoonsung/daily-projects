import unittest

import helpers  # noqa: F401

from symdiff import SymError, evaluate, parse
from symdiff.cli import parse_assignments


class TestEval(unittest.TestCase):
    def test_assignments(self):
        env = parse_assignments("x=3,y=1")
        self.assertEqual(env, {"x": 3.0, "y": 1.0})
        self.assertEqual(evaluate(parse("x^2+y"), env), 10)
        self.assertAlmostEqual(parse_assignments("x=pi/2")["x"], 1.5707963267948966)
        self.assertEqual(parse_assignments("x=-1.5")["x"], -1.5)
        for bad in ("x3", "1x=2", "x=abc+"):
            with self.subTest(bad=bad), self.assertRaises(SymError):
                parse_assignments(bad)

    def test_domain_errors(self):
        cases = [("1/x", {"x": 0}, "0으로 나눌 수 없습니다"),
                 ("ln(x)", {"x": -1}, "양수"),
                 ("sqrt(x)", {"x": -4}, "0 이상"),
                 ("x^0.5", {"x": -4}, "실수가 아닙니다"),
                 ("x+y", {"x": 1}, "'y'"),
                 ("exp(x)", {"x": 1e6}, "오버플로")]
        for src, env, fragment in cases:
            with self.subTest(src=src), self.assertRaises(SymError) as cm:
                evaluate(parse(src), env)
            self.assertIn(fragment, cm.exception.message)


if __name__ == "__main__":
    unittest.main()
