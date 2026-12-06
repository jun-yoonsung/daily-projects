import unittest

import helpers  # noqa: F401

from symdiff import derivative, parse
from symdiff.numeric import check
from symdiff.parser import parse as p


class TestNumeric(unittest.TestCase):
    def test_passes_on_correct_derivative(self):
        e = parse("exp(sin(x))")
        res = check(e, derivative(e))
        self.assertTrue(res.passed)
        self.assertGreaterEqual(len(res.rows), 5)

    def test_fails_on_wrong_derivative(self):
        res = check(parse("x^3"), p("3*x"))
        self.assertFalse(res.passed)

    def test_skips_domain_errors(self):
        e = parse("ln(x)")
        res = check(e, derivative(e))
        self.assertGreater(res.skipped, 0)
        self.assertGreater(len(res.rows), 0)
        self.assertTrue(all(r.point["x"] > 0 for r in res.rows))
        self.assertTrue(res.passed)


if __name__ == "__main__":
    unittest.main()
