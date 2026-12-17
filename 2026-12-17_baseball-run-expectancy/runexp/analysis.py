"""데이터 기반 RE24 행렬 (F4) · 타자 RE24 (F5) · 이벤트 빈도"""
from .model import EVENTS, STATES, index


def re24_matrix(halves):
    """→ (re, n): 24개 상태 index 별 평균 남은 득점(표본 없으면 None)과 표본 수."""
    total = [0.0] * len(STATES)
    count = [0] * len(STATES)
    for half in halves:
        remaining = sum(r["runs"] for r in half)
        for rec in half:
            i = index(rec["mask"], rec["outs"])
            total[i] += remaining
            count[i] += 1
            remaining -= rec["runs"]
    re = [total[i] / count[i] if count[i] else None for i in range(len(STATES))]
    return re, count


def _re_after(re, rec):
    if rec["outs_after"] == 3:
        return 0.0
    v = re[index(rec["mask_after"], rec["outs_after"])]
    return 0.0 if v is None else v


def player_re24(halves, re):
    """타자별 {'team','pa','re24'} (첫 등장 순서 유지)."""
    out = {}
    for half in halves:
        for rec in half:
            before = re[index(rec["mask"], rec["outs"])]
            val = _re_after(re, rec) - before + rec["runs"]
            p = out.setdefault(rec["batter"], {"batter": rec["batter"], "team": rec["team"], "pa": 0, "re24": 0.0})
            p["pa"] += 1
            p["re24"] += val
    return out


def event_counts(halves, batter=None):
    c = {e: 0 for e in EVENTS}
    for half in halves:
        for rec in half:
            if batter is None or rec["batter"] == batter:
                c[rec["event"]] += 1
    return c


def event_probs(halves, batter=None):
    c = event_counts(halves, batter)
    n = sum(c.values())
    if n == 0:
        raise ValueError(f"타자 '{batter}' 의 타석 기록이 없습니다")
    return {e: c[e] / n for e in EVENTS}, n


def summary(halves):
    games = {h[0]["game_id"] for h in halves}
    pa = sum(len(h) for h in halves)
    runs = sum(r["runs"] for h in halves for r in h)
    batters = {r["batter"] for h in halves for r in h}
    teams = {r["team"] for h in halves for r in h}
    return {"games": len(games), "half_innings": len(halves), "pa": pa, "runs": runs,
            "batters": len(batters), "teams": len(teams)}


def team_order(halves, team):
    """팀의 첫 경기에서 등장 순서대로 서로 다른 타자 9명 → 타순."""
    first_game = None
    order = []
    for half in halves:
        for rec in half:
            if rec["team"] != team:
                continue
            if first_game is None:
                first_game = rec["game_id"]
            if rec["game_id"] != first_game:
                continue
            if rec["batter"] not in order:
                order.append(rec["batter"])
    return order[:9]
