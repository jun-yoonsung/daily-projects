"""흡수 마르코프 체인 정확 계산 (F6)"""
from .linalg import solve
from .model import EVENTS, OUT_EVENTS, STATES, index, transition

MIN_OUT_PROB = 0.05


class ProbError(ValueError):
    """잘못된 이벤트 확률."""


def check_probs(probs, label="이벤트 확률"):
    """누락 키는 0, 합 1±1e-6 검사 후 정규화한 dict 를 돌려준다."""
    for k in probs:
        if k not in EVENTS:
            raise ProbError(f"{label}: 알 수 없는 이벤트 '{k}' (가능: {','.join(EVENTS)})")
    p = {e: float(probs.get(e, 0.0)) for e in EVENTS}
    for e, v in p.items():
        if v < 0 or v != v:
            raise ProbError(f"{label}: '{e}' 확률 {v} 은 0 이상이어야 합니다")
    total = sum(p.values())
    if abs(total - 1.0) > 1e-6:
        raise ProbError(f"{label}: 확률 합이 {total:.6g} 입니다. 합은 1 이어야 합니다")
    p = {e: v / total for e, v in p.items()}
    outp = sum(p[e] for e in OUT_EVENTS)
    if outp < MIN_OUT_PROB:
        raise ProbError(f"{label}: 아웃 확률(K+GO+FO) {outp:.4f} 이 너무 작습니다 (최소 {MIN_OUT_PROB})")
    return p


def parse_probs(text):
    out = {}
    for part in text.split(","):
        part = part.strip()
        if not part:
            continue
        if "=" not in part:
            raise ProbError(f"확률 '{part}' 은 '이벤트=값' 형식이어야 합니다 (예: 1B=.15)")
        k, v = part.split("=", 1)
        k = k.strip().upper()
        try:
            out[k] = float(v)
        except ValueError:
            raise ProbError(f"확률 '{part}' 의 값이 숫자가 아닙니다") from None
    return check_probs(out)


def _system(p, reward):
    """(I − Q) x = r 형태의 계수 행렬과 우변. reward(runs, absorbed) → 값."""
    n = len(STATES)
    a = [[0.0] * n for _ in range(n)]
    b = [[0.0] for _ in range(n)]
    for (m, o) in STATES:
        i = index(m, o)
        a[i][i] += 1.0
        for e in EVENTS:
            pe = p[e]
            if pe == 0:
                continue
            nm, no, r = transition(m, o, e)
            b[i][0] += pe * reward(r, no == 3)
            if no < 3:
                a[i][index(nm, no)] -= pe
    return a, b


def expected_runs(p):
    """24개 상태(index 순)의 정확 기대 득점."""
    a, b = _system(p, lambda r, absorbed: r)
    return [row[0] for row in solve(a, b)]


def prob_scoreless(p):
    """각 상태에서 이닝이 끝날 때까지 무득점일 확률."""
    # Z(s) = Σ_e p_e [r=0] (1 if absorbed else Z(s'))
    n = len(STATES)
    a = [[0.0] * n for _ in range(n)]
    b = [[0.0] for _ in range(n)]
    for (m, o) in STATES:
        i = index(m, o)
        a[i][i] += 1.0
        for e in EVENTS:
            pe = p[e]
            nm, no, r = transition(m, o, e)
            if pe == 0 or r > 0:
                continue
            if no == 3:
                b[i][0] += pe
            else:
                a[i][index(nm, no)] -= pe
    return [row[0] for row in solve(a, b)]


def run_distribution(p, mask, outs, tol=1e-14, max_steps=100000):
    """시작 상태에서 이닝 득점 분포 [P(0), P(1), …] — (상태, 누적 득점) 전방 DP."""
    alive = {(mask, outs, 0): 1.0}
    dist = []
    steps = 0
    while alive:
        steps += 1
        if steps > max_steps:
            raise ArithmeticError("득점 분포 계산이 수렴하지 않았습니다")
        nxt = {}
        for (m, o, k), w in alive.items():
            for e in EVENTS:
                pe = p[e]
                if pe == 0:
                    continue
                nm, no, r = transition(m, o, e)
                kk = k + r
                if no == 3:
                    while len(dist) <= kk:
                        dist.append(0.0)
                    dist[kk] += w * pe
                else:
                    key = (nm, no, kk)
                    nxt[key] = nxt.get(key, 0.0) + w * pe
        mass = sum(nxt.values())
        alive = nxt if mass > tol else {}
    return dist
