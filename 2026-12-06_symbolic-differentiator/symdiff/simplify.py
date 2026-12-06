"""식 간소화.

완전한 정규형을 목표로 하지 않고, 미분 결과를 읽기 좋게 만드는 규칙만 적용한다.
- 상수 폴딩(정확한 경우만), 0·1 항등 규칙, 이중 부정 제거
- 합: 평탄화 후 같은 항의 계수 합치기 (x - x → 0, 2*x + 3*x → 5*x)
- 곱: 평탄화 후 숫자 계수 모으기, 같은 밑 거듭제곱 지수 합치기 (x*x → x^2)
- 몫: 분자·분모의 숫자 계수와 같은 밑 거듭제곱 약분 (x/x → 1, x^3/x → x^2)
결과가 더 이상 바뀌지 않을 때까지(고정점) 반복한다.
"""
from __future__ import annotations

import math
from fractions import Fraction

from .expr import Add, Const, Div, Expr, Func, Mul, Neg, Num, Number, Pow, Sub, Var, num

ONE, ZERO = Num(1), Num(0)


def simplify(e: Expr, max_iter: int = 30) -> Expr:
    for _ in range(max_iter):
        s = _simp(e)
        if s == e:
            return s
        e = s
    return e


def _is_num(e: Expr, v: Number | None = None) -> bool:
    return isinstance(e, Num) and (v is None or e.value == v)


def _clean(v: Number) -> Number:
    if isinstance(v, float) and v.is_integer() and abs(v) < 1e15:
        return int(v)
    return v


# ---------------------------------------------------------------- 곱 분해/조립

def mul_parts(e: Expr) -> tuple[Number, list[Expr]]:
    """곱을 (숫자 계수, 숫자가 아닌 인수 목록)으로 평탄화한다."""
    if isinstance(e, Num):
        return e.value, []
    if isinstance(e, Neg):
        c, f = mul_parts(e.a)
        return -c, f
    if isinstance(e, Mul):
        c1, f1 = mul_parts(e.a)
        c2, f2 = mul_parts(e.b)
        return _clean(c1 * c2), f1 + f2
    return 1, [e]


def _base_exp(f: Expr) -> tuple[Expr, Expr]:
    if isinstance(f, Pow):
        return f.a, f.b
    return f, ONE


def _combine_powers(factors: list[Expr]) -> list[Expr]:
    """같은 밑의 인수를 지수 합으로 합친다(등장 순서 유지)."""
    bases: list[Expr] = []
    exps: list[Expr] = []
    for f in factors:
        b, x = _base_exp(f)
        for i, existing in enumerate(bases):
            if existing == b:
                exps[i] = simplify(Add(exps[i], x))
                break
        else:
            bases.append(b)
            exps.append(x)
    out = []
    for b, x in zip(bases, exps):
        if _is_num(x, 0):
            continue
        out.append(b if _is_num(x, 1) else Pow(b, x))
    return out


def build_mul(c: Number, factors: list[Expr]) -> Expr:
    c = _clean(c)
    if c == 0:
        return ZERO
    if not factors:
        return num(c)
    prod = factors[0]
    for f in factors[1:]:
        prod = Mul(prod, f)
    if c == 1:
        return prod
    if c == -1:
        return Neg(prod)
    if c < 0:
        return Neg(Mul(num(-c), prod))
    return Mul(num(c), prod)


# ---------------------------------------------------------------- 본체

def _simp(e: Expr) -> Expr:
    if isinstance(e, (Num, Var, Const)):
        return e
    if isinstance(e, (Add, Sub)):
        return _simp_sum(e)
    if isinstance(e, Neg):
        a = _simp(e.a)
        c, f = mul_parts(Neg(a))
        return _simp_product(c, f)
    if isinstance(e, Mul):
        c, f = mul_parts(Mul(_simp(e.a), _simp(e.b)))
        return _simp_product(c, f)
    if isinstance(e, Div):
        return _simp_div(_simp(e.a), _simp(e.b))
    if isinstance(e, Pow):
        return _simp_pow(_simp(e.a), _simp(e.b))
    if isinstance(e, Func):
        return _simp_func(e.name, _simp(e.arg))
    raise TypeError(e)


def _sum_terms(e: Expr, sign: int, out: list[tuple[Number, list[Expr]]]) -> None:
    if isinstance(e, Add):
        _sum_terms(e.a, sign, out)
        _sum_terms(e.b, sign, out)
    elif isinstance(e, Sub):
        _sum_terms(e.a, sign, out)
        _sum_terms(e.b, -sign, out)
    elif isinstance(e, Neg):
        _sum_terms(e.a, -sign, out)
    else:
        c, f = mul_parts(e)
        out.append((sign * c, f))


def _simp_sum(e: Expr) -> Expr:
    raw: list[tuple[Number, list[Expr]]] = []
    _sum_terms(e, 1, raw)
    terms: list[list] = []  # [계수, 인수목록]
    for c, f in raw:
        # 각 항 자체를 먼저 간소화 (하위 식이 덧셈이면 다시 평탄화)
        s = _simp(build_mul(c, f))
        if isinstance(s, (Add, Sub)):
            sub: list[tuple[Number, list[Expr]]] = []
            _sum_terms(s, 1, sub)
        else:
            sub = [mul_parts(s)]
        for c2, f2 in sub:
            for t in terms:
                if t[1] == f2:
                    t[0] = _clean(t[0] + c2)
                    break
            else:
                terms.append([c2, f2])
    terms = [t for t in terms if t[0] != 0]
    if not terms:
        return ZERO
    acc = build_mul(terms[0][0], terms[0][1])
    for c, f in terms[1:]:
        acc = Sub(acc, build_mul(-c, f)) if c < 0 else Add(acc, build_mul(c, f))
    return acc


def _simp_product(c: Number, factors: list[Expr]) -> Expr:
    if c == 0:
        return ZERO
    nums: list[Expr] = []
    dens: list[Expr] = []
    for f in factors:
        if isinstance(f, Div):
            nc, nf = mul_parts(f.a)
            dc, df = mul_parts(f.b)
            c = _clean(c * nc)
            nums.extend(nf)
            if dc != 1 or df:
                dens.append(build_mul(dc, df))
        else:
            nums.append(f)
    if c == 0:
        return ZERO
    if dens:
        return _simp_div(build_mul(c, nums), build_mul(1, [d for d in dens]) if len(dens) > 1 else dens[0])
    return build_mul(c, _combine_powers(nums))


def _ratio(nc: Number, dc: Number) -> tuple[Number, Number]:
    """숫자 계수 nc/dc 를 정확히 약분한다. 정수가 아니면 분수 형태로 남긴다."""
    if isinstance(nc, int) and isinstance(dc, int):
        fr = Fraction(nc, dc)
        return fr.numerator, fr.denominator
    q = nc / dc
    return _clean(q), 1


def _simp_div(a: Expr, b: Expr) -> Expr:
    if _is_num(b, 1):
        return a
    if _is_num(a, 0) and not _is_num(b, 0):
        return ZERO
    if _is_num(b, 0):
        return Div(a, b)  # 평가 시점에 오류
    nc, nf = mul_parts(a)
    dc, df = mul_parts(b)
    nc, dc = _ratio(nc, dc)
    if dc < 0:
        nc, dc = -nc, -dc
    # 같은 밑 약분 (지수가 숫자인 경우)
    nf = _combine_powers(nf)
    df = _combine_powers(df)
    new_nf: list[Expr] = []
    for f in nf:
        fb, fx = _base_exp(f)
        for j, g in enumerate(df):
            gb, gx = _base_exp(g)
            if gb == fb and isinstance(fx, Num) and isinstance(gx, Num):
                d = _clean(fx.value - gx.value)
                df.pop(j)
                if d > 0:
                    new_nf.append(fb if d == 1 else Pow(fb, num(d)))
                elif d < 0:
                    df.insert(j, fb if d == -1 else Pow(fb, num(-d)))
                break
            if gb == fb and fx == gx:
                df.pop(j)
                break
        else:
            new_nf.append(f)
    numer = build_mul(abs(nc), new_nf)
    if not df and dc == 1:
        return Neg(numer) if nc < 0 else numer
    denom = build_mul(dc, df)
    if _is_num(numer, 0):
        return ZERO
    res = Div(numer, denom)
    return Neg(res) if nc < 0 else res


def _simp_pow(a: Expr, b: Expr) -> Expr:
    if _is_num(b, 0):
        return ONE
    if _is_num(b, 1):
        return a
    if _is_num(a, 1):
        return ONE
    if _is_num(a, 0) and isinstance(b, Num) and b.value > 0:
        return ZERO
    if isinstance(a, Num) and isinstance(b, Num):
        av, bv = a.value, b.value
        if isinstance(av, int) and isinstance(bv, int) and bv >= 0 and abs(bv) <= 64:
            return num(av ** bv)
        if isinstance(av, int) and isinstance(bv, int) and bv < 0 and av != 0 and abs(bv) <= 64:
            return _simp_div(ONE, num(av ** (-bv)))
    # (a^m)^n → a^(m*n) : n 이 정수일 때만 (정의역 보존)
    if isinstance(a, Pow) and isinstance(b, Num) and float(b.value).is_integer():
        if isinstance(a.b, Num):
            return _simp_pow(a.a, num(a.b.value * b.value))
    # sqrt(u)^(2k) → u^k
    if (isinstance(a, Func) and a.name == "sqrt" and isinstance(b, Num) and isinstance(b.value, int)
            and b.value > 0 and b.value % 2 == 0):
        return _simp_pow(a.arg, num(b.value // 2))
    # (-u)^n, n 짝수 → u^n
    if isinstance(a, Neg) and isinstance(b, Num) and isinstance(b.value, int) and b.value % 2 == 0:
        return Pow(a.a, b)
    return Pow(a, b)


def _simp_func(name: str, arg: Expr) -> Expr:
    if isinstance(arg, Num):
        v = arg.value
        if v == 0 and name in ("sin", "tan", "sqrt"):
            return ZERO
        if v == 0 and name in ("cos", "exp"):
            return ONE
        if v == 1 and name == "ln":
            return ZERO
        if v == 1 and name == "sqrt":
            return ONE
        if name == "sqrt" and isinstance(v, int) and v > 0 and math.isqrt(v) ** 2 == v:
            return Num(math.isqrt(v))
    if name == "ln" and arg == Const("e"):
        return ONE
    if name == "ln" and isinstance(arg, Func) and arg.name == "exp":
        return arg.arg
    if name == "exp" and isinstance(arg, Func) and arg.name == "ln":
        return arg.arg  # 정의역(양수)에서 성립
    if name == "cos" and isinstance(arg, Neg):
        return Func("cos", arg.a)
    if name in ("sin", "tan") and isinstance(arg, Neg):
        return Neg(Func(name, arg.a))
    return Func(name, arg)
