"""타순 기대 득점 (F9, 선택) — (주자, 아웃, 타순 위치) 216상태 체인

1) E(s): 상태 s 에서 이닝 종료까지 기대 득점
2) A(s, b'): 상태 s 에서 이닝이 끝났을 때 다음 이닝 선두 타자가 b' 일 확률
두 값을 한 번의 가우스 소거(우변 1 + 9 열)로 함께 푼 뒤, 선두 타자 분포를 9이닝 동안 전파한다.
"""
from .linalg import solve
from .model import EVENTS, transition


def inning_tables(probs_list):
    k = len(probs_list)
    n = 24 * k
    idx = lambda m, o, b: (o * 8 + m) * k + b  # noqa: E731
    a = [[0.0] * n for _ in range(n)]
    rhs = [[0.0] * (1 + k) for _ in range(n)]
    for o in range(3):
        for m in range(8):
            for b in range(k):
                i = idx(m, o, b)
                a[i][i] += 1.0
                p = probs_list[b]
                nb = (b + 1) % k
                for e in EVENTS:
                    pe = p[e]
                    if pe == 0:
                        continue
                    nm, no, r = transition(m, o, e)
                    rhs[i][0] += pe * r
                    if no == 3:
                        rhs[i][1 + nb] += pe
                    else:
                        a[i][idx(nm, no, nb)] -= pe
    x = solve(a, rhs)
    exp_runs = [x[idx(0, 0, b)][0] for b in range(k)]
    next_lead = [[x[idx(0, 0, b)][1 + j] for j in range(k)] for b in range(k)]
    return exp_runs, next_lead


def game_expected_runs(probs_list, innings=9):
    """→ (경기 기대 득점, 이닝별 기대 득점 리스트)"""
    exp_runs, nxt = inning_tables(probs_list)
    k = len(probs_list)
    d = [1.0] + [0.0] * (k - 1)
    per = []
    for _ in range(innings):
        per.append(sum(d[b] * exp_runs[b] for b in range(k)))
        d = [sum(d[b] * nxt[b][j] for b in range(k)) for j in range(k)]
    return sum(per), per
