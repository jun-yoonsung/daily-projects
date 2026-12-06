import math
import random
import unittest

from helpers import SAMPLE_POINTS, close, random_expr

from symdiff import SymError, evaluate, parse, to_str
from symdiff.expr import Div, Mul, Neg, Num, Pow, Sub, Var


class TestParser(unittest.TestCase):
    def test_precedence_and_right_assoc(self):
        self.assertEqual(evaluate(parse("2+3*4^2^1/2"), {}), 26)
        self.assertEqual(evaluate(parse("2^3^2"), {}), 512)  # 2^(3^2)
        self.assertEqual(evaluate(parse("10-4-3"), {}), 3)
        self.assertEqual(evaluate(parse("12/3/2"), {}), 2)

    def test_unary_minus_binding(self):
        self.assertEqual(evaluate(parse("-x^2"), {"x": 3}), -9)
        self.assertEqual(evaluate(parse("(-x)^2"), {"x": 3}), 9)
        self.assertEqual(evaluate(parse("2^-1"), {}), 0.5)
        self.assertEqual(evaluate(parse("--x"), {"x": 4}), 4)

    def test_implicit_multiplication(self):
        env = {"x": 2}
        self.assertEqual(evaluate(parse("2x"), env), 4)
        self.assertEqual(evaluate(parse("3(x+1)"), env), 9)
        self.assertTrue(close(evaluate(parse("2sin(x)"), env), 2 * math.sin(2)))
        self.assertEqual(evaluate(parse("(x+1)(x-1)"), env), 3)
        self.assertEqual(evaluate(parse("2x^2"), env), 8)  # 2*(x^2)

    def test_numbers_and_constants(self):
        self.assertEqual(evaluate(parse("1.5e2"), {}), 150)
        self.assertEqual(evaluate(parse(".5"), {}), 0.5)
        self.assertEqual(evaluate(parse("pi"), {}), math.pi)
        self.assertEqual(evaluate(parse("e"), {}), math.e)
        self.assertEqual(evaluate(parse("2e"), {}), 2 * math.e)

    def test_errors_with_position(self):
        cases = {
            "2*(x+": (5, "일찍 끝났습니다"),
            "x $ 1": (2, "알 수 없는 문자"),
            "(x))": (3, "여는 괄호가 없습니다"),
            "foo(x)": (0, "알 수 없는 함수"),
            "": (0, "비어 있습니다"),
            "sin x": (4, "괄호가 필요합니다"),
            "(x+1": (4, "닫히지 않았습니다"),
            "*x": (0, "피연산자"),
            "()": (1, "비어 있거나"),
        }
        for src, (pos, fragment) in cases.items():
            with self.subTest(src=src):
                with self.assertRaises(SymError) as cm:
                    parse(src)
                self.assertEqual(cm.exception.pos, pos)
                self.assertIn(fragment, cm.exception.message)

    def test_print_roundtrip(self):
        rng = random.Random(42)
        checked = 0
        for _ in range(60):
            e = random_expr(rng)
            again = parse(to_str(e))
            for env in SAMPLE_POINTS:
                try:
                    v1 = evaluate(e, env)
                except SymError:
                    continue
                self.assertTrue(close(v1, evaluate(again, env)), f"{to_str(e)}")
                checked += 1
        self.assertGreater(checked, 30)
        a, b, c = Var("a"), Var("b"), Var("c")
        self.assertEqual(to_str(Sub(a, Sub(b, c))), "a - (b - c)")
        self.assertEqual(to_str(Div(a, Mul(b, c))), "a/(b*c)")
        self.assertEqual(to_str(Pow(Pow(a, b), c)), "(a^b)^c")
        self.assertEqual(to_str(Neg(Pow(Var("x"), Num(2)))), "-x^2")
        self.assertEqual(to_str(Pow(Num(-2), Var("x"))), "(-2)^x")
        self.assertEqual(to_str(Div(a, Neg(Mul(b, c)))), "a/(-b*c)")


if __name__ == "__main__":
    unittest.main()
