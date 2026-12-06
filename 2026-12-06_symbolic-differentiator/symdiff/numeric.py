"""중앙 차분 수치 미분과 기호 도함수 검증."""
from __future__ import annotations

import random
from dataclasses import dataclass, field

from .expr import Expr, SymError, evaluate, free_vars


def central_diff(e: Expr, var: str, env: dict[str, float], h: float | None = None) -> float:
    x = env[var]
    h = h if h is not None else 1e-5 * max(1.0, abs(x))
    plus = dict(env, **{var: x + h})
    minus = dict(env, **{var: x - h})
    return (evaluate(e, plus) - evaluate(e, minus)) / (2 * h)


def rel_error(a: float, b: float) -> float:
    return abs(a - b) / max(1.0, abs(a), abs(b))


@dataclass
class CheckRow:
    point: dict[str, float]
    symbolic: float
    numeric: float
    error: float


@dataclass
class CheckResult:
    rows: list[CheckRow] = field(default_factory=list)
    skipped: int = 0
    tol: float = 1e-5

    @property
    def passed(self) -> bool:
        return bool(self.rows) and all(r.error <= self.tol for r in self.rows)


def check(e: Expr, de: Expr, var: str = "x", points: int = 7, seed: int = 0,
          lo: float = -2.5, hi: float = 2.5, fixed: dict[str, float] | None = None,
          tol: float = 1e-5) -> CheckResult:
    """고정 시드 점들에서 기호 도함수 de 와 e 의 중앙 차분을 비교한다.

    정의역 밖(평가 오류)인 점은 건너뛰고 skipped 에 센다. 다른 변수는 fixed 값 또는 무작위 값을 쓴다.
    """
    rng = random.Random(seed)
    fixed = dict(fixed or {})
    others = sorted((free_vars(e) | free_vars(de)) - {var} - set(fixed))
    res = CheckResult(tol=tol)
    for i in range(points):
        env = dict(fixed)
        for name in others:
            env[name] = round(rng.uniform(0.5, 2.0), 3)
        # 구간을 고르게 나누고 약간 흔들어 특이점(0 등)을 피한다
        base = lo + (hi - lo) * (i + 0.5) / points
        env[var] = round(base + rng.uniform(-0.1, 0.1) * (hi - lo) / points, 6)
        try:
            s = evaluate(de, env)
            n = central_diff(e, var, env)
        except SymError:
            res.skipped += 1
            continue
        res.rows.append(CheckRow(env, s, n, rel_error(s, n)))
    return res
