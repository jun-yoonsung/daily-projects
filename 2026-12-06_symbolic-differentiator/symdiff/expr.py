"""식 트리 노드, 문자열 출력, 평가.

모든 노드는 불변(frozen) dataclass 이므로 구조적으로 같은 두 식은 == 로 비교할 수 있다.
"""
from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Mapping, Union


class SymError(Exception):
    """사용자에게 보여줄 한국어 오류. pos 는 입력 문자열 안 0부터 시작하는 위치(없으면 None)."""

    def __init__(self, message: str, pos: int | None = None):
        super().__init__(message)
        self.message = message
        self.pos = pos

    def __str__(self) -> str:  # pragma: no cover - 표시용
        if self.pos is None:
            return self.message
        return f"{self.message} (위치 {self.pos})"


Number = Union[int, float]
FUNCTIONS = ("sin", "cos", "tan", "exp", "ln", "sqrt")
CONSTANTS = {"pi": math.pi, "e": math.e}


class Expr:
    """모든 노드의 공통 부모."""

    def __str__(self) -> str:
        return to_str(self)


@dataclass(frozen=True, eq=True)
class Num(Expr):
    value: Number

    __str__ = Expr.__str__


@dataclass(frozen=True, eq=True)
class Const(Expr):
    name: str  # "pi" 또는 "e"

    __str__ = Expr.__str__


@dataclass(frozen=True, eq=True)
class Var(Expr):
    name: str

    __str__ = Expr.__str__


@dataclass(frozen=True, eq=True)
class Add(Expr):
    a: Expr
    b: Expr

    __str__ = Expr.__str__


@dataclass(frozen=True, eq=True)
class Sub(Expr):
    a: Expr
    b: Expr

    __str__ = Expr.__str__


@dataclass(frozen=True, eq=True)
class Mul(Expr):
    a: Expr
    b: Expr

    __str__ = Expr.__str__


@dataclass(frozen=True, eq=True)
class Div(Expr):
    a: Expr
    b: Expr

    __str__ = Expr.__str__


@dataclass(frozen=True, eq=True)
class Pow(Expr):
    a: Expr
    b: Expr

    __str__ = Expr.__str__


@dataclass(frozen=True, eq=True)
class Neg(Expr):
    a: Expr

    __str__ = Expr.__str__


@dataclass(frozen=True, eq=True)
class Func(Expr):
    name: str
    arg: Expr

    __str__ = Expr.__str__


def num(v: Number) -> Num:
    """정수로 표현 가능한 실수는 int 로 정규화해 Num 을 만든다."""
    if isinstance(v, float) and v.is_integer() and abs(v) < 1e15:
        v = int(v)
    return Num(v)


# ---------------------------------------------------------------- 출력

def fmt_number(v: Number) -> str:
    if isinstance(v, int):
        return str(v)
    if v.is_integer() and abs(v) < 1e15:
        return str(int(v))
    return format(v, ".12g")


_PREC_ADD, _PREC_MUL, _PREC_NEG, _PREC_POW, _PREC_ATOM = 1, 2, 3, 4, 5


def _prec(e: Expr) -> int:
    if isinstance(e, (Add, Sub)):
        return _PREC_ADD
    if isinstance(e, (Mul, Div)):
        return _PREC_MUL
    if isinstance(e, Neg):
        # -a*b 는 (-a)*b 로 다시 파싱되어 값이 같으므로 곱 수준으로 취급한다
        return min(_PREC_NEG, _prec(e.a))
    if isinstance(e, Num) and e.value < 0:
        return _PREC_NEG
    if isinstance(e, Num) and "e" in fmt_number(e.value):
        return _PREC_MUL  # 1e-05 같은 지수 표기는 ^ 밑에 올 때 괄호가 필요
    if isinstance(e, Pow):
        return _PREC_POW
    return _PREC_ATOM


def _wrap(e: Expr, min_prec: int) -> str:
    s = to_str(e)
    return f"({s})" if _prec(e) < min_prec else s


def to_str(e: Expr) -> str:
    """최소한의 괄호로 사람이 읽기 좋은 문자열을 만든다. 다시 파싱하면 같은 값을 갖는다."""
    if isinstance(e, Num):
        return fmt_number(e.value)
    if isinstance(e, (Var, Const)):
        return e.name
    if isinstance(e, Add):
        return f"{_wrap(e.a, _PREC_ADD)} + {_wrap(e.b, _PREC_ADD)}"
    if isinstance(e, Sub):
        return f"{_wrap(e.a, _PREC_ADD)} - {_wrap(e.b, _PREC_MUL)}"
    if isinstance(e, Mul):
        return f"{_wrap(e.a, _PREC_MUL)}*{_wrap(e.b, _PREC_MUL)}"
    if isinstance(e, Div):
        return f"{_wrap(e.a, _PREC_MUL)}/{_wrap(e.b, _PREC_NEG)}"
    if isinstance(e, Neg):
        return f"-{_wrap(e.a, _PREC_MUL)}"
    if isinstance(e, Pow):
        # 밑은 원자여야 하고(-2)^x, (a^b)^c 보존), 지수는 단항/거듭제곱까지 허용(오른쪽 결합)
        return f"{_wrap(e.a, _PREC_ATOM)}^{_wrap(e.b, _PREC_NEG)}"
    if isinstance(e, Func):
        return f"{e.name}({to_str(e.arg)})"
    raise TypeError(f"알 수 없는 노드: {e!r}")


# ---------------------------------------------------------------- LaTeX (선택 기능)

_LATEX_FUNCS = {"sin": r"\sin", "cos": r"\cos", "tan": r"\tan", "exp": r"\exp", "ln": r"\ln"}


def _lwrap(e: Expr, min_prec: int) -> str:
    s = to_latex(e)
    return rf"\left({s}\right)" if _prec(e) < min_prec else s


def to_latex(e: Expr) -> str:
    if isinstance(e, Num):
        s = fmt_number(e.value)
        if "e" in s:
            m, ex = s.split("e")
            return rf"{m} \times 10^{{{int(ex)}}}"
        return s
    if isinstance(e, Const):
        return r"\pi" if e.name == "pi" else "e"
    if isinstance(e, Var):
        return e.name
    if isinstance(e, Add):
        return f"{_lwrap(e.a, _PREC_ADD)} + {_lwrap(e.b, _PREC_ADD)}"
    if isinstance(e, Sub):
        return f"{_lwrap(e.a, _PREC_ADD)} - {_lwrap(e.b, _PREC_MUL)}"
    if isinstance(e, Mul):
        left, right = _lwrap(e.a, _PREC_MUL), _lwrap(e.b, _PREC_MUL)
        if right[:1] not in "0123456789-.":
            return f"{left} {right}"  # 2 x \sqrt{x} 처럼 나란히 쓰기
        return rf"{left} \cdot {right}"
    if isinstance(e, Div):
        return rf"\frac{{{to_latex(e.a)}}}{{{to_latex(e.b)}}}"
    if isinstance(e, Neg):
        return f"-{_lwrap(e.a, _PREC_MUL)}"
    if isinstance(e, Pow):
        return f"{_lwrap(e.a, _PREC_ATOM)}^{{{to_latex(e.b)}}}"
    if isinstance(e, Func):
        if e.name == "sqrt":
            return rf"\sqrt{{{to_latex(e.arg)}}}"
        return rf"{_LATEX_FUNCS[e.name]}\left({to_latex(e.arg)}\right)"
    raise TypeError(f"알 수 없는 노드: {e!r}")


# ---------------------------------------------------------------- 평가

def free_vars(e: Expr) -> set[str]:
    if isinstance(e, Var):
        return {e.name}
    if isinstance(e, (Num, Const)):
        return set()
    if isinstance(e, (Neg,)):
        return free_vars(e.a)
    if isinstance(e, Func):
        return free_vars(e.arg)
    return free_vars(e.a) | free_vars(e.b)  # type: ignore[attr-defined]


def evaluate(e: Expr, env: Mapping[str, float]) -> float:
    """env 의 변수 값으로 식을 계산한다. 정의역 밖이면 한국어 SymError."""
    try:
        return _eval(e, env)
    except OverflowError:
        raise SymError("계산 결과가 너무 큽니다(오버플로)") from None


def _eval(e: Expr, env: Mapping[str, float]) -> float:
    if isinstance(e, Num):
        return float(e.value)
    if isinstance(e, Const):
        return CONSTANTS[e.name]
    if isinstance(e, Var):
        if e.name not in env:
            raise SymError(f"변수 '{e.name}' 의 값이 주어지지 않았습니다 (--at {e.name}=값)")
        return float(env[e.name])
    if isinstance(e, Add):
        return _eval(e.a, env) + _eval(e.b, env)
    if isinstance(e, Sub):
        return _eval(e.a, env) - _eval(e.b, env)
    if isinstance(e, Mul):
        return _eval(e.a, env) * _eval(e.b, env)
    if isinstance(e, Div):
        d = _eval(e.b, env)
        if d == 0:
            raise SymError(f"0으로 나눌 수 없습니다: {to_str(e)}")
        return _eval(e.a, env) / d
    if isinstance(e, Neg):
        return -_eval(e.a, env)
    if isinstance(e, Pow):
        a, b = _eval(e.a, env), _eval(e.b, env)
        if a == 0 and b < 0:
            raise SymError(f"0의 음수 거듭제곱은 정의되지 않습니다: {to_str(e)}")
        if a < 0 and not float(b).is_integer():
            raise SymError(f"음수의 정수가 아닌 거듭제곱은 실수가 아닙니다: {to_str(e)}")
        return math.pow(a, b)
    if isinstance(e, Func):
        x = _eval(e.arg, env)
        if e.name == "sin":
            return math.sin(x)
        if e.name == "cos":
            return math.cos(x)
        if e.name == "tan":
            if abs(math.cos(x)) < 1e-15:
                raise SymError(f"tan 이 정의되지 않는 점입니다: {to_str(e)}")
            return math.tan(x)
        if e.name == "exp":
            return math.exp(x)
        if e.name == "ln":
            if x <= 0:
                raise SymError(f"ln 의 인자는 양수여야 합니다: {to_str(e)} (인자 값 {fmt_number(x)})")
            return math.log(x)
        if e.name == "sqrt":
            if x < 0:
                raise SymError(f"sqrt 의 인자는 0 이상이어야 합니다: {to_str(e)} (인자 값 {fmt_number(x)})")
            return math.sqrt(x)
    raise TypeError(f"알 수 없는 노드: {e!r}")
