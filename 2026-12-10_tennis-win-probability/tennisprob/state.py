"""경기 스코어 상태 모델 — 검증, 포인트 진행, 표기, 실시간 승리 확률."""
from .engine import (Format, game_a, tiebreak, set_dist, match_from, point_a, tb_server,
                     tb_first_from, tb_target, set_finished, check_p)

POINT_NAMES = ["0", "15", "30", "40"]


class ScoreError(ValueError):
    """잘못된 스코어 입력."""


class MatchState:
    """A=0, B=1. points 는 실제 딴 포인트 수(일반 게임에서 40=3, AD 는 상대보다 1 많음)."""

    def __init__(self, fmt=Format(), first_server=0):
        self.fmt = fmt
        self.sets = [0, 0]
        self.games = [0, 0]
        self.points = [0, 0]
        self.server = first_server
        self.tiebreak = False
        self.tb_first = None
        self.winner = None
        self.set_scores = []   # [(ga, gb, tb_loser_points 또는 None)]

    # ------------------------------------------------------------ 기본
    def copy(self):
        s = MatchState(self.fmt, self.server)
        s.sets, s.games, s.points = list(self.sets), list(self.games), list(self.points)
        s.tiebreak, s.tb_first, s.winner = self.tiebreak, self.tb_first, self.winner
        s.set_scores = list(self.set_scores)
        return s

    @property
    def kind(self):
        return self.fmt.set_kind(self.sets[0] + self.sets[1])

    @property
    def finished(self):
        return self.winner is not None

    def _finish_set(self, w, tb_loser=None):
        self.set_scores.append((self.games[0], self.games[1], tb_loser))
        self.sets[w] += 1
        self.games = [0, 0]
        self.points = [0, 0]
        self.tiebreak = False
        self.tb_first = None
        if self.sets[w] >= self.fmt.sets_to_win:
            self.winner = w

    def apply_point(self, w):
        """선수 w(0/1)가 포인트를 딴 뒤의 상태로 바꾼다(제자리 변경, self 반환)."""
        if self.finished:
            raise ScoreError("경기가 이미 끝났습니다")
        o = 1 - w
        self.points[w] += 1
        if self.tiebreak:
            target = tb_target(self.kind)
            if self.points[w] >= target and self.points[w] - self.points[o] >= 2:
                loser_pts = self.points[o]
                first = self.tb_first
                self.games[w] += 1
                self._finish_set(w, loser_pts)
                self.server = 1 - first          # 다음 세트는 TB 첫 리시버가 서브
            else:
                self.server = tb_server(self.points[0] + self.points[1], self.tb_first)
            return self
        if self.points[w] >= 4 and self.points[w] - self.points[o] >= 2:
            self.games[w] += 1
            self.points = [0, 0]
            self.server = 1 - self.server
            kind = self.kind
            if set_finished(self.games[0], self.games[1], kind) is not None:
                self._finish_set(w)
            elif kind != "adv" and self.games == [6, 6]:
                self.tiebreak = True
                self.tb_first = self.server
        return self

    # ------------------------------------------------------------ 표기
    def point_label(self):
        a, b = self.points
        if self.tiebreak:
            return f"TB {a}-{b}"
        if a >= 3 and b >= 3:
            if a == b:
                return "40-40"
            return "AD-40" if a > b else "40-AD"
        return f"{POINT_NAMES[a]}-{POINT_NAMES[b]}"

    def label(self):
        if self.finished:
            line = self.scoreline()
            return f"경기 종료 ({'AB'[self.winner]} 승, 세트 {self.sets[0]}-{self.sets[1]})" + (f" {line}" if line else "")
        return f"{self.sets[0]}-{self.sets[1]} | {self.games[0]}-{self.games[1]} | {self.point_label()}"

    def scoreline(self):
        parts = []
        for ga, gb, tbl in self.set_scores:
            s = f"{ga}-{gb}"
            if tbl is not None:
                s += f"({tbl})"
            parts.append(s)
        return " ".join(parts)

    def situation(self):
        """게임/세트/매치 포인트 상황 설명 (없으면 빈 문자열)."""
        if self.finished:
            return ""
        notes = []
        for w in (0, 1):
            t = self.copy().apply_point(w)
            if t.finished:
                notes.append(f"매치 포인트 {'AB'[w]}")
            elif t.sets != self.sets:
                notes.append(f"세트 포인트 {'AB'[w]}")
            elif not self.tiebreak and t.games != self.games and w != self.server:
                notes.append(f"브레이크 포인트 {'AB'[w]}")
        return ", ".join(notes)

    # ------------------------------------------------------------ 확률
    def win_prob(self, pa, pb):
        """현재 상태에서 A 의 매치 승리 확률(정확)."""
        if self.finished:
            return 1.0 if self.winner == 0 else 0.0
        sa, sb = self.sets
        ga, gb = self.games
        a, b = self.points
        kind = self.kind
        if self.tiebreak:
            t = tiebreak(pa, pb, a, b, self.tb_first, tb_target(kind))
            ns = 1 - self.tb_first
            dist = ((0, ns, t), (1, ns, 1 - t))
        else:
            g = game_a(pa, pb, self.server, a, b)
            dist = []
            for w, gp in ((0, g), (1, 1 - g)):
                na, nb = ga + (w == 0), gb + (w == 1)
                for sw, ns, pr in set_dist(pa, pb, na, nb, 1 - self.server, kind):
                    dist.append((sw, ns, gp * pr))
        total = 0.0
        for sw, ns, pr in dist:
            if pr:
                total += pr * match_from(pa, pb, sa + (sw == 0), sb + (sw == 1), ns, self.fmt)
        return total

    def importance(self, pa, pb):
        """이 포인트를 A 가 딸 때와 B 가 딸 때 A 승리 확률 차."""
        if self.finished:
            return 0.0
        return self.copy().apply_point(0).win_prob(pa, pb) - self.copy().apply_point(1).win_prob(pa, pb)

    def p_point_a(self, pa, pb):
        return point_a(pa, pb, self.server)


# ---------------------------------------------------------------- 입력 파싱
def _pair(text, what):
    parts = str(text).replace(":", "-").split("-")
    if len(parts) != 2 or not all(p.strip() for p in parts):
        raise ScoreError(f"{what} 형식은 'a-b' 여야 합니다 (입력: {text})")
    return parts[0].strip().upper(), parts[1].strip().upper()


def _int_pair(text, what):
    a, b = _pair(text, what)
    if not (a.isdigit() and b.isdigit()):
        raise ScoreError(f"{what} 는 0 이상의 정수여야 합니다 (입력: {text})")
    return int(a), int(b)


def _game_points(text):
    a, b = _pair(text, "포인트")
    names = {"0": 0, "15": 1, "30": 2, "40": 3}
    if a == "AD" and b == "AD":
        raise ScoreError("포인트 AD-AD 는 있을 수 없습니다")
    if a == "AD" or b == "AD":
        other = b if a == "AD" else a
        if other != "40":
            raise ScoreError(f"AD 는 상대가 40 일 때만 가능합니다 (입력: {text})")
        return (4, 3) if a == "AD" else (3, 4)
    if a not in names or b not in names:
        raise ScoreError(f"포인트는 0, 15, 30, 40, AD 중 하나여야 합니다 (입력: {text})")
    return names[a], names[b]


def from_score(fmt=Format(), sets="0-0", games="0-0", points="0-0", server="A"):
    """사용자 입력 스코어로 MatchState 를 만든다. 잘못되면 ScoreError."""
    srv = str(server).strip().upper()
    if srv not in ("A", "B"):
        raise ScoreError(f"서버는 A 또는 B 여야 합니다 (입력: {server})")
    st = MatchState(fmt, 0 if srv == "A" else 1)
    sa, sb = _int_pair(sets, "세트 스코어")
    need = fmt.sets_to_win
    if sa > need or sb > need or (sa == need and sb == need):
        raise ScoreError(f"세트 스코어 {sa}-{sb} 는 {fmt.best_of}세트제에서 불가능합니다")
    st.sets = [sa, sb]
    if sa == need or sb == need:
        if str(games).strip() not in ("0-0", "") or str(points).strip() not in ("0-0", ""):
            raise ScoreError("경기가 끝난 세트 스코어에는 게임/포인트를 줄 수 없습니다")
        st.winner = 0 if sa == need else 1
        return st
    ga, gb = _int_pair(games, "게임 스코어")
    kind = st.kind
    if set_finished(ga, gb, kind) is not None:
        raise ScoreError(f"게임 스코어 {ga}-{gb} 는 이미 끝난 세트입니다 (세트 스코어에 반영하세요)")
    if kind != "adv" and max(ga, gb) > 6:
        raise ScoreError(f"게임 스코어 {ga}-{gb} 는 타이브레이크 세트에서 불가능합니다")
    st.games = [ga, gb]
    if kind != "adv" and ga == 6 and gb == 6:
        a, b = _int_pair(points, "타이브레이크 포인트")
        target = tb_target(kind)
        if max(a, b) >= target and abs(a - b) >= 2:
            raise ScoreError(f"타이브레이크 포인트 {a}-{b} 는 이미 끝났거나 불가능합니다 ({target}점, 2점 차)")
        st.tiebreak = True
        st.points = [a, b]
        st.tb_first = tb_first_from(a + b, st.server)
    else:
        st.points = list(_game_points(points))
    return st


def live(pa, pb, state):
    pa = check_p("pA", pa)
    pb = check_p("pB", pb)
    wp = state.win_prob(pa, pb)
    if state.finished:
        return {"score": state.label(), "finished": True, "winner": "AB"[state.winner], "win_prob": wp,
                "if_a": wp, "if_b": wp, "importance": 0.0, "situation": ""}
    ia = state.copy().apply_point(0).win_prob(pa, pb)
    ib = state.copy().apply_point(1).win_prob(pa, pb)
    return {"score": state.label(), "finished": False, "server": "AB"[state.server],
            "p_point_a": state.p_point_a(pa, pb), "win_prob": wp, "if_a": ia, "if_b": ib,
            "importance": ia - ib, "situation": state.situation()}
