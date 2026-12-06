import math
import unittest

import helpers  # noqa: F401

from symdiff import evaluate, parse, taylor, to_str


class TestTaylor(unittest.TestCase):
    def test_exp_and_sin(self):
        coeffs, poly = taylor(parse("exp(x)"), "x", 4)
        for got, want in zip(coeffs, [1, 1, 0.5, 1 / 6, 1 / 24]):
            self.assertAlmostEqual(got, want, places=12)
        self.assertTrue(to_str(poly).startswith("1 + x + 0.5*x^2"))
        _, sp = taylor(parse("sin(x)"), "x", 5)
        self.assertLess(abs(evaluate(sp, {"x": 0.3}) - math.sin(0.3)), 1e-6)

    def test_around_nonzero_point(self):
        _, poly = taylor(parse("ln(x)"), "x", 3, at=1.0)
        self.assertIn("x - 1", to_str(poly))
        self.assertLess(abs(evaluate(poly, {"x": 1.1}) - math.log(1.1)), 1e-4)


if __name__ == "__main__":
    unittest.main()
