import random
import unittest

from helpers import SAMPLE_POINTS, close, random_expr

from symdiff import SymError, evaluate, parse, simplify, to_str


def s(src):
    return to_str(simplify(parse(src)))


class TestSimplify(unittest.TestCase):
    def test_identities(self):
        cases = {"0+x": "x", "x*1": "x", "x*0": "0", "x^1": "x", "x^0": "1", "--x": "x",
                 "x-x": "0", "x/1": "x", "2*3+x*0": "6", "0/x": "0", "1^x": "1", "x/x": "1"}
        for src, want in cases.items():
            with self.subTest(src=src):
                self.assertEqual(s(src), want)

    def test_coefficients_and_powers(self):
        cases = {"2*x*3": "6*x", "x*x": "x^2", "x^2*x^3": "x^5", "x*2": "2*x",
                 "2*x + 3*x": "5*x", "x^3/x": "x^2", "6*x/(4*x^2)": "3/(2*x)",
                 "ln(exp(x))": "x", "sqrt(x)^2": "x", "(x^2)^3": "x^6"}
        for src, want in cases.items():
            with self.subTest(src=src):
                self.assertEqual(s(src), want)

    def test_preserves_value(self):
        rng = random.Random(7)
        checked = 0
        for _ in range(40):
            e = random_expr(rng)
            se = simplify(e)
            for env in SAMPLE_POINTS:
                try:
                    v1 = evaluate(e, env)
                except SymError:
                    continue
                self.assertTrue(close(v1, evaluate(se, env)), f"{to_str(e)} -> {to_str(se)}")
                checked += 1
        self.assertGreater(checked, 30)


if __name__ == "__main__":
    unittest.main()
