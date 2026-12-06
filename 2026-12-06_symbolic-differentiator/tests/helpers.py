"""테스트 공용: 고정 시드 무작위 식 생성기."""
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from symdiff.expr import Add, Div, Func, Mul, Neg, Num, Pow, Sub, Var  # noqa: E402

PKG_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def random_expr(rng: random.Random, depth: int = 3):
    if depth == 0 or rng.random() < 0.25:
        r = rng.random()
        if r < 0.45:
            return Var("x")
        if r < 0.6:
            return Var("y")
        return Num(rng.choice([1, 2, 3, 0.5, -2, 0, 1.5]))
    kind = rng.choice(["add", "sub", "mul", "div", "pow", "neg", "func"])
    a = random_expr(rng, depth - 1)
    if kind == "neg":
        return Neg(a)
    if kind == "func":
        return Func(rng.choice(["sin", "cos", "exp", "ln", "sqrt", "tan"]), a)
    if kind == "pow":
        return Pow(a, Num(rng.choice([2, 3, -1, 0, 1])))
    b = random_expr(rng, depth - 1)
    return {"add": Add, "sub": Sub, "mul": Mul, "div": Div}[kind](a, b)


SAMPLE_POINTS = [{"x": 0.7, "y": 1.3}, {"x": 1.9, "y": 0.4}, {"x": 1.2, "y": 2.1}, {"x": 0.35, "y": 0.9}]


def close(a: float, b: float, tol: float = 1e-9) -> bool:
    return abs(a - b) <= tol * max(1.0, abs(a), abs(b))
