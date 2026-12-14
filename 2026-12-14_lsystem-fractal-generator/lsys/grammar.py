"""L-시스템 규칙 파서와 확장기.

규칙 형식
  기호=치환            결정적 규칙 (기호당 하나)
  기호=(가중치)치환    확률적 규칙 (같은 기호에 여러 개, 가중치 비율로 선택)
공백은 모두 무시합니다. 기호는 한 글자입니다.
"""
from __future__ import annotations

import random
from collections import Counter
from dataclasses import dataclass, field

DEFAULT_MAX_LEN = 2_000_000


class LSystemError(Exception):
    """사용자에게 보여 줄 한국어 오류."""


Rules = dict  # str -> list[tuple[float, str]]


def _strip_ws(text: str) -> str:
    return "".join(text.split())


def parse_rule(text: str, index: int = 1) -> tuple[str, float | None, str]:
    """규칙 한 줄을 (기호, 가중치 또는 None, 치환) 으로 파싱."""
    raw = text
    text = _strip_ws(text)
    where = f"규칙 {index} '{raw.strip()}'"
    if "=" not in text:
        raise LSystemError(f"{where}: '=' 가 없습니다 (형식: 기호=치환 또는 기호=(가중치)치환)")
    left, right = text.split("=", 1)
    if not left:
        raise LSystemError(f"{where}: '=' 왼쪽에 기호가 없습니다")
    if len(left) != 1:
        raise LSystemError(f"{where}: 기호는 한 글자여야 합니다 ('{left}')")
    weight = None
    if right.startswith("("):
        close = right.find(")")
        if close < 0:
            raise LSystemError(f"{where}: 가중치의 ')' 가 없습니다")
        wtext = right[1:close]
        try:
            weight = float(wtext)
        except ValueError:
            raise LSystemError(f"{where}: 가중치 '{wtext}' 가 숫자가 아닙니다") from None
        if not (weight > 0) or weight == float("inf"):
            raise LSystemError(f"{where}: 가중치는 0보다 큰 유한한 수여야 합니다 ({wtext})")
        right = right[close + 1:]
    return left, weight, right


def parse_rules(lines) -> Rules:
    """규칙 문자열 목록 → {기호: [(가중치, 치환), ...]}"""
    rules: dict[str, list[tuple[float, str]]] = {}
    kinds: dict[str, str] = {}
    for i, line in enumerate(lines, 1):
        sym, weight, repl = parse_rule(line, i)
        kind = "det" if weight is None else "sto"
        where = f"규칙 {i} '{line.strip()}'"
        if sym in kinds:
            if kinds[sym] != kind:
                raise LSystemError(f"{where}: 기호 '{sym}' 에 가중치 있는 규칙과 없는 규칙을 섞을 수 없습니다")
            if kind == "det":
                raise LSystemError(f"{where}: 기호 '{sym}' 의 결정적 규칙이 이미 있습니다 (여러 개면 가중치를 붙이세요)")
        kinds[sym] = kind
        rules.setdefault(sym, []).append((1.0 if weight is None else weight, repl))
    return rules


def probabilities(rules: Rules, sym: str) -> list[float]:
    opts = rules[sym]
    total = sum(w for w, _ in opts)
    return [w / total for w, _ in opts]


@dataclass
class LSystem:
    axiom: str
    rules: Rules
    angle: float = 90.0
    heading: float = 0.0
    step: float = 1.0
    name: str = "custom"
    iterations: int = 3
    description: str = ""
    rule_text: list = field(default_factory=list)

    @classmethod
    def from_strings(cls, axiom: str, rule_lines, **kw) -> "LSystem":
        axiom = _strip_ws(axiom)
        if not axiom:
            raise LSystemError("공리(axiom)가 비어 있습니다")
        return cls(axiom=axiom, rules=parse_rules(rule_lines), rule_text=list(rule_lines), **kw)

    @property
    def stochastic(self) -> bool:
        return any(len(v) > 1 for v in self.rules.values())

    def expand_iter(self, n: int, seed=1, max_len: int = DEFAULT_MAX_LEN):
        """반복 0..n 의 문자열을 차례로 돌려준다. 상한을 넘으면 그 반복에서 오류."""
        if n < 0:
            raise LSystemError("반복 수는 0 이상이어야 합니다")
        s = self.axiom
        if len(s) > max_len:
            raise LSystemError(f"확장 결과가 최대 길이({max_len:,})를 넘습니다 (반복 0)")
        yield s
        rng = random.Random(seed)
        det = {k: v[0][1] for k, v in self.rules.items() if len(v) == 1}
        sto = {k: ([w for w, _ in v], [r for _, r in v]) for k, v in self.rules.items() if len(v) > 1}
        table = str.maketrans(det) if det else None
        for it in range(1, n + 1):
            if not sto:
                # 결정적: 만들기 전에 정확한 길이를 예측
                counts = Counter(s)
                predicted = len(s) + sum(c * (len(det[ch]) - 1) for ch, c in counts.items() if ch in det)
                if predicted > max_len:
                    raise LSystemError(f"확장 결과가 최대 길이({max_len:,})를 넘습니다 (반복 {it})")
                s = s.translate(table) if table else s
            else:
                out = []
                total = 0
                for ch in s:
                    if ch in sto:
                        weights, repls = sto[ch]
                        r = rng.choices(repls, weights)[0]
                    else:
                        r = det.get(ch, ch)
                    total += len(r)
                    if total > max_len:
                        raise LSystemError(f"확장 결과가 최대 길이({max_len:,})를 넘습니다 (반복 {it})")
                    out.append(r)
                s = "".join(out)
            yield s

    def expand(self, n: int, seed=1, max_len: int = DEFAULT_MAX_LEN) -> str:
        s = self.axiom
        for s in self.expand_iter(n, seed, max_len):
            pass
        return s
