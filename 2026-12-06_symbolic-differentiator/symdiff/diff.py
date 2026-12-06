"""기호 미분과 테일러 전개."""
from __future__ import annotations

import math

from .expr import (Add, Const, Div, Expr, Func, Mul, Neg, Num, Pow, Sub, SymError, Var, evaluate,
                   free_vars, num)
from .simplify import simplify

ONE, ZERO, TWO = Num(1), Num(0), Num(2)


def _d(e: Expr, v: str) -> Expr:
    if v not in free_vars(e):
        return ZERO
    if isinstance(e, Var):
        return ONE if e.name == v else ZERO
    if isinstance(e, (Num, Const)):
        return ZERO
    if isinstance(e, Add):
        return Add(_d(e.a, v), _d(e.b, v))
    if isinstance(e, Sub):
        return Sub(_d(e.a, v), _d(e.b, v))
    if isinstance(e, Neg):
        return Neg(_d(e.a, v))
    if isinstance(e, Mul):  # 곱 규칙
        return Add(Mul(_d(e.a, v), e.b), Mul(e.a, _d(e.b, v)))
    if isinstance(e, Div):
        if v not in free_vars(e.b):  # 분모가 상수: (f/c)' = f'/c
            return Div(_d(e.a, v), e.b)
        # 몫 규칙: (f/g)' = (f'g - fg') / g^2
        return Div(Sub(Mul(_d(e.a, v), e.b), Mul(e.a, _d(e.b, v))), Pow(e.b, TWO))
    if isinstance(e, Pow):
        f, g = e.a, e.b
        if v not in free_vars(g):  # 거듭제곱 규칙: (f^n)' = n f^(n-1) f'
            return Mul(Mul(g, Pow(f, Sub(g, ONE))), _d(f, v))
        if v not in free_vars(f):  # 지수 함수: (c^g)' = c^g ln(c) g'
            return Mul(Mul(e, Func("ln", f)), _d(g, v))
        # 일반: (f^g)' = f^g (g' ln f + g f'/f)
        return Mul(e, Add(Mul(_d(g, v), Func("ln", f)), Div(Mul(g, _d(f, v)), f)))
    if isinstance(e, Func):  # 연쇄 법칙
        u = e.arg
        du = _d(u, v)
        if e.name == "sin":
            outer: Expr = Func("cos", u)
        elif e.name == "cos":
            outer = Neg(Func("sin", u))
        elif e.name == "tan":
            return Div(du, Pow(Func("cos", u), TWO))
        elif e.name == "exp":
            outer = e
        elif e.name == "ln":
            return Div(du, u)
        elif e.name == "sqrt":
            return Div(du, Mul(TWO, e))
        else:  # pragma: no cover
            raise SymError(f"미분 규칙이 없는 함수: {e.name}")
        return Mul(outer, du)
    raise TypeError(e)


def derivative(e: Expr, var: str = "x", order: int = 1) -> Expr:
    """var 에 대한 order 계 도함수 (간소화된 결과)."""
    if order < 0:
        raise SymError("미분 차수는 0 이상이어야 합니다")
    result = simplify(e)
    for _ in range(order):
        result = simplify(_d(result, var))
    return result


def taylor(e: Expr, var: str = "x", order: int = 4, at: float = 0.0,
           env: dict[str, float] | None = None) -> tuple[list[float], Expr]:
    """점 at 주변 order 차 테일러 다항식. (계수 목록, 다항식 식) 을 돌려준다."""
    if order < 0:
        raise SymError("전개 차수는 0 이상이어야 합니다")
    env = dict(env or {})
    env[var] = at
    coeffs: list[float] = []
    cur = simplify(e)
    for k in range(order + 1):
        coeffs.append(evaluate(cur, env) / math.factorial(k))
        cur = simplify(_d(cur, var))
    x: Expr = Var(var)
    shift: Expr = x if at == 0 else Sub(x, num(at))
    poly: Expr | None = None
    for k, c in enumerate(coeffs):
        if abs(c) < 1e-15:
            continue
        cnum = num(round(c, 15)) if abs(c - round(c)) < 1e-12 else num(c)
        term: Expr = cnum if k == 0 else Mul(cnum, Pow(shift, Num(k)) if k > 1 else shift)
        poly = term if poly is None else Add(poly, term)
    return coeffs, simplify(poly if poly is not None else ZERO)
