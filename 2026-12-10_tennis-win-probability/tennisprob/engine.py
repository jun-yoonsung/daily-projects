"""정확 확률 엔진 — 포인트 → 게임 → 타이브레이크 → 세트 → 매치.

가정: 포인트는 서로 독립이고, 서버별로 같은 확률을 가진다(iid).
- pa: A 가 자기 서브에서 포인트를 딸 확률
- pb: B 가 자기 서브에서 포인트를 딸 확률
선수 번호: 0 = A, 1 = B. 반환 확률은 모두 **A 기준**이다(게임 함수 제외).

반복되는 상태(듀스, 타이브레이크 동점, 어드밴티지 세트 동점)는 기하급수 닫힌 형식으로 처리하므로
재귀가 무한히 깊어지지 않는다.
"""
from dataclasses import dataclass
from functools import lru_cache

FINAL_SET_RULES = ("tb", "super", "adv")


class ProbError(ValueError):
    """잘못된 확률/형식 입력."""


@dataclass(frozen=True)
class Format:
    best_of: int = 3
    final_set: str = "tb"   # tb: 7점 TB, super: 10점 TB, adv: 어드밴티지(타이브레이크 없음)

    def __post_init__(self):
        if self.best_of not in (1, 3, 5):
            raise ProbError(f"세트 수는 1, 3, 5 중 하나여야 합니다 (입력: {self.best_of})")
        if self.final_set not in FINAL_SET_RULES:
            raise ProbError(f"마지막 세트 규칙은 tb, super, adv 중 하나여야 합니다 (입력: {self.final_set})")

    @property
    def sets_to_win(self):
        return self.best_of // 2 + 1

    def set_kind(self, set_index):
        """세트 종류: 'tb7' / 'tb10' / 'adv'. set_index 는 0부터."""
        if set_index == self.best_of - 1:
            return {"tb": "tb7", "super": "tb10", "adv": "adv"}[self.final_set]
        return "tb7"

    def describe(self):
        rule = {"tb": "7점 타이브레이크", "super": "10점 슈퍼 타이브레이크", "adv": "어드밴티지(타이브레이크 없음)"}[self.final_set]
        return f"{self.best_of}세트제, 마지막 세트 {rule}"


def tb_target(kind):
    return 10 if kind == "tb10" else 7


def check_p(name, p):
    try:
        p = float(p)
    except (TypeError, ValueError):
        raise ProbError(f"{name} 는 숫자여야 합니다 (입력: {p})")
    if not (0.0 < p < 1.0):
        raise ProbError(f"{name} 는 0 보다 크고 1 보다 작아야 합니다 (입력: {p})")
    return p


def point_a(pa, pb, server):
    """server 가 서브할 때 A 가 포인트를 딸 확률."""
    return pa if server == 0 else 1.0 - pb


# ---------------------------------------------------------------- 게임
@lru_cache(maxsize=None)
def game(p, a=0, b=0):
    """서버가 포인트 a, 리시버가 b 일 때 서버가 게임을 이길 확률 (a, b 는 딴 포인트 수)."""
    q = 1.0 - p
    if a >= 4 and a - b >= 2:
        return 1.0
    if b >= 4 and b - a >= 2:
        return 0.0
    if a >= 3 and b >= 3:
        deuce = p * p / (p * p + q * q)
        d = a - b
        if d == 0:
            return deuce
        if d == 1:
            return p + q * deuce
        return p * deuce  # d == -1
    return p * game(p, a + 1, b) + q * game(p, a, b + 1)


def game_a(pa, pb, server, a=0, b=0):
    """A 가 이 게임을 이길 확률. a, b 는 A, B 의 포인트."""
    if server == 0:
        return game(pa, a, b)
    return 1.0 - game(pb, b, a)


# ---------------------------------------------------------------- 타이브레이크
def tb_server(k, first):
    """타이브레이크 k번째(0부터) 포인트의 서버. 첫 포인트 후 2포인트마다 교대."""
    if k == 0:
        return first
    return first if ((k - 1) // 2) % 2 == 1 else 1 - first


def tb_first_from(k, server_now):
    """k 포인트가 진행된 타이브레이크에서 다음 서버가 server_now 일 때 첫 서버."""
    return server_now if tb_server(k, 0) == 0 else 1 - server_now


@lru_cache(maxsize=None)
def tiebreak(pa, pb, a=0, b=0, first=0, target=7):
    """A 가 타이브레이크를 이길 확률. a, b: 현재 포인트, first: 첫 포인트 서버."""
    if a >= target and a - b >= 2:
        return 1.0
    if b >= target and b - a >= 2:
        return 0.0
    if a == b and a >= target - 1:
        # 동점(짝수 포인트 진행) → 다음 두 포인트는 A, B 가 한 번씩 서브
        w = pa * (1.0 - pb)
        l = (1.0 - pa) * pb
        return w / (w + l)
    x = point_a(pa, pb, tb_server(a + b, first))
    return x * tiebreak(pa, pb, a + 1, b, first, target) + (1 - x) * tiebreak(pa, pb, a, b + 1, first, target)


# ---------------------------------------------------------------- 세트
def set_finished(ga, gb, kind):
    """세트가 끝났으면 승자(0/1), 아니면 None. (타이브레이크로 끝난 7-6 포함)"""
    for w, (x, y) in ((0, (ga, gb)), (1, (gb, ga))):
        if x >= 6 and x - y >= 2:
            return w
        if kind != "adv" and x == 7 and y == 6:
            return w
    return None


@lru_cache(maxsize=None)
def set_dist(pa, pb, ga, gb, server, kind):
    """게임 스코어 (ga, gb), 다음 게임 서버 server 에서 시작할 때
    {(세트 승자, 다음 세트 첫 서버): 확률} 분포를 튜플로 반환: ((0,0,p),(0,1,p),(1,0,p),(1,1,p))."""
    out = {}

    def add(w, ns, pr):
        out[(w, ns)] = out.get((w, ns), 0.0) + pr

    done = set_finished(ga, gb, kind)
    if done is not None:
        add(done, server, 1.0)
    elif kind != "adv" and ga == 6 and gb == 6:
        t = tiebreak(pa, pb, 0, 0, server, tb_target(kind))
        add(0, 1 - server, t)
        add(1, 1 - server, 1.0 - t)
    elif kind == "adv" and ga == gb and ga >= 5:
        # 동점 → 두 게임(각자 한 번씩 서브) 뒤 다시 동점이거나 끝. 짝수 게임 뒤 끝나므로 다음 서버 = 현재 서버
        ha = game(pa)
        hb = game(pb)
        w = ha * (1.0 - hb)
        l = (1.0 - ha) * hb
        add(0, server, w / (w + l))
        add(1, server, l / (w + l))
    else:
        g = game_a(pa, pb, server)
        for (w, ns, pr) in set_dist(pa, pb, ga + 1, gb, 1 - server, kind):
            add(w, ns, g * pr)
        for (w, ns, pr) in set_dist(pa, pb, ga, gb + 1, 1 - server, kind):
            add(w, ns, (1 - g) * pr)
    return tuple((w, ns, pr) for (w, ns), pr in sorted(out.items()))


def set_win(pa, pb, server=0, kind="tb7", ga=0, gb=0):
    return sum(pr for w, _, pr in set_dist(pa, pb, ga, gb, server, kind) if w == 0)


# ---------------------------------------------------------------- 매치
@lru_cache(maxsize=None)
def match_from(pa, pb, sa, sb, server, fmt):
    """세트 스코어 (sa, sb), 새 세트 첫 서버 server 에서 A 의 매치 승리 확률."""
    need = fmt.sets_to_win
    if sa >= need:
        return 1.0
    if sb >= need:
        return 0.0
    kind = fmt.set_kind(sa + sb)
    total = 0.0
    for w, ns, pr in set_dist(pa, pb, 0, 0, server, kind):
        total += pr * match_from(pa, pb, sa + (w == 0), sb + (w == 1), ns, fmt)
    return total


def match_win(pa, pb, fmt=Format(), first=0):
    pa = check_p("pA", pa)
    pb = check_p("pB", pb)
    return match_from(pa, pb, 0, 0, first, fmt)


def summary(pa, pb, fmt=Format(), first=0):
    """prob 명령용 요약 (A 기준 + B 기준)."""
    pa = check_p("pA", pa)
    pb = check_p("pB", pb)
    tb = tiebreak(pa, pb, 0, 0, first, 7)
    st = set_win(pa, pb, first, "tb7")
    m = match_from(pa, pb, 0, 0, first, fmt)
    return {
        "pa": pa, "pb": pb, "best_of": fmt.best_of, "final_set": fmt.final_set, "first_server": "AB"[first],
        "hold_a": game(pa), "hold_b": game(pb),
        "tiebreak": tb, "set": st, "match": m,
    }
