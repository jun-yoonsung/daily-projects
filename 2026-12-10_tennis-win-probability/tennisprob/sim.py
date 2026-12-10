"""몬테카를로 시뮬레이션 (상태 모델 MatchState.apply_point 를 그대로 사용)."""
import math
import random

from .engine import Format, check_p, match_from
from .state import MatchState

MAX_POINTS = 100_000   # 어드밴티지 세트 안전장치 (실제로는 도달하지 않음)


def play_match(pa, pb, fmt, rng, first=0, record=False):
    """한 경기 진행. record=True 면 포인트별 (상태 복사본, 승자) 목록도 반환."""
    st = MatchState(fmt, first)
    log = []
    n = 0
    while not st.finished:
        x = st.p_point_a(pa, pb)
        w = 0 if rng.random() < x else 1
        if record:
            log.append((st.copy(), w))
        st.apply_point(w)
        n += 1
        if n > MAX_POINTS:
            raise RuntimeError("포인트 수 상한 초과")
    return st, n, log


def simulate(pa, pb, fmt=Format(), n=10000, seed=0, first=0):
    pa = check_p("pA", pa)
    pb = check_p("pB", pb)
    if n < 1:
        raise ValueError(f"시뮬레이션 횟수는 1 이상이어야 합니다 (입력: {n})")
    rng = random.Random(seed)
    wins = 0
    tot_sets = tot_games = tot_points = 0
    dist = {}
    for _ in range(n):
        st, pts, _ = play_match(pa, pb, fmt, rng, first)
        wins += st.winner == 0
        tot_sets += st.sets[0] + st.sets[1]
        tot_games += sum(ga + gb for ga, gb, _ in st.set_scores)
        tot_points += pts
        key = f"{st.sets[0]}-{st.sets[1]}"
        dist[key] = dist.get(key, 0) + 1
    p = wins / n
    se = math.sqrt(max(p * (1 - p), 1e-12) / n)
    exact = match_from(pa, pb, 0, 0, first, fmt)
    lo, hi = p - 1.96 * se, p + 1.96 * se
    order = sorted(dist, key=lambda k: (-int(k.split("-")[0]) + int(k.split("-")[1]), k))
    return {
        "n": n, "seed": seed, "win_rate": p, "se": se, "ci95": [lo, hi], "exact": exact,
        "in_ci": lo <= exact <= hi, "z": (p - exact) / se,
        "avg_sets": tot_sets / n, "avg_games": tot_games / n, "avg_points": tot_points / n,
        "set_scores": {k: dist[k] / n for k in order},
    }
