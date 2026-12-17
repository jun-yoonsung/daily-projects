"""몬테카를로 시뮬레이션 (F7) — 마르코프 계산과 같은 진루 규칙 사용"""
import math
import random

from .model import EVENTS, transition


def _cum(p):
    acc, out = 0.0, []
    for e in EVENTS:
        if p[e] > 0:
            acc += p[e]
            out.append((e, acc))
    return out


def _draw(rng, cum):
    u = rng.random() * cum[-1][1]
    for e, c in cum:
        if u < c:
            return e
    return cum[-1][0]


def play_inning(rng, cum, mask, outs):
    runs = 0
    while outs < 3:
        mask, outs, r = transition(mask, outs, _draw(rng, cum))
        runs += r
    return runs


def stats(samples):
    n = len(samples)
    mean = sum(samples) / n
    var = sum((x - mean) ** 2 for x in samples) / (n - 1) if n > 1 else 0.0
    se = math.sqrt(var / n)
    return mean, se


def simulate(p, mask, outs, n, seed):
    rng = random.Random(seed)
    cum = _cum(p)
    runs = [play_inning(rng, cum, mask, outs) for _ in range(n)]
    mean, se = stats(runs)
    scored = sum(1 for r in runs if r > 0) / n
    dist = {}
    for r in runs:
        dist[r] = dist.get(r, 0) + 1
    return {
        "n": n, "seed": seed, "mean": mean, "se": se,
        "ci": (mean - 1.96 * se, mean + 1.96 * se),
        "p_score": scored, "p_score_se": math.sqrt(scored * (1 - scored) / n),
        "dist": [dist.get(k, 0) / n for k in range(max(dist) + 1)],
    }


def simulate_game(probs_list, n, seed, innings=9):
    """타순(확률 dict 9개)으로 n경기 시뮬레이션 → 경기당 득점 표본."""
    rng = random.Random(seed)
    cums = [_cum(p) for p in probs_list]
    out = []
    for _ in range(n):
        b, total = 0, 0
        for _inning in range(innings):
            mask, outs = 0, 0
            while outs < 3:
                mask, outs, r = transition(mask, outs, _draw(rng, cums[b]))
                total += r
                b = (b + 1) % len(cums)
        out.append(total)
    return out
