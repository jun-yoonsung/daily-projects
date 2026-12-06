import random
import unittest

from helpers import close, random_expr

from symdiff import SymError, derivative, evaluate, parse, to_str
from symdiff.numeric import central_diff, rel_error


def d(src, var="x", n=1):
    return to_str(derivative(parse(src), var, n))


class TestDiff(unittest.TestCase):
    def test_basic_rules(self):
        cases = {"x^3": "3*x^2", "5": "0", "sin(x)": "cos(x)", "exp(2x)": "2*exp(2*x)",
                 "ln(x)": "1/x", "cos(x)": "-sin(x)", "y": "0", "e^x": "e^x", "3x - 7": "3"}
        for src, want in cases.items():
            with self.subTest(src=src):
                self.assertEqual(d(src), want)

    def test_product_rule_form(self):
        self.assertEqual(d("x^2*sin(x)"), "2*x*sin(x) + x^2*cos(x)")
        self.assertEqual(d("ln(x)/x"), "(1 - ln(x))/x^2")
        self.assertEqual(d("x^x"), "x^x*(ln(x) + 1)")

    def test_matches_numeric(self):
        exprs = ["(x^2+1)/(x-3)", "x^x", "2^x", "sqrt(x^2+1)", "tan(x)*x", "exp(sin(x))/ln(x+2)",
                 "sqrt(x)*cos(3x)", "x^(sin(x))", "1/(1+exp(-x))", "ln(sqrt(x)+x^2)"]
        for src in exprs:
            e = parse(src)
            de = derivative(e)
            for x in (0.3, 0.8, 1.3, 1.9, 2.5):
                with self.subTest(src=src, x=x):
                    self.assertLess(rel_error(evaluate(de, {"x": x}), central_diff(e, "x", {"x": x})), 1e-5)

    def test_random_expressions_match_numeric(self):
        rng = random.Random(3)
        checked = 0
        for _ in range(60):
            e = random_expr(rng)
            de = derivative(e)
            for x in (0.6, 1.4):
                env = {"x": x, "y": 1.1}
                try:
                    num = central_diff(e, "x", env)
                    sym = evaluate(de, env)
                except SymError:
                    continue
                if abs(num) > 1e6:
                    continue
                self.assertLess(rel_error(sym, num), 1e-4, f"{to_str(e)} -> {to_str(de)}")
                checked += 1
        self.assertGreater(checked, 40)

    def test_partial_and_higher_order(self):
        self.assertEqual(d("x^3*y^2", "y", 2), "2*x^3")
        self.assertEqual(d("sin(x)", n=4), "sin(x)")
        self.assertEqual(d("x^3*y^2", "x"), "3*x^2*y^2")
        self.assertEqual(d("x^5", n=0), "x^5")
        self.assertTrue(close(evaluate(derivative(parse("exp(x^2)"), "x", 2), {"x": 1.0}),
                              6 * 2.718281828459045))


if __name__ == "__main__":
    unittest.main()
