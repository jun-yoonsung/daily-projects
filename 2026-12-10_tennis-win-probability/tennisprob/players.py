"""가상 선수 통계 CSV 읽기와 Barnett–Clarke 결합식."""
import csv
import os


class PlayerError(ValueError):
    pass


def load_players(path):
    if not os.path.isfile(path):
        raise PlayerError(f"선수 파일을 찾을 수 없습니다: {path}")
    players = {}
    with open(path, encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        need = {"name", "serve_won", "return_won"}
        if not reader.fieldnames or not need <= set(reader.fieldnames):
            raise PlayerError(f"CSV 열은 name, serve_won, return_won 이 필요합니다 (현재: {reader.fieldnames})")
        for i, row in enumerate(reader, start=2):
            name = (row["name"] or "").strip()
            try:
                s, r = float(row["serve_won"]), float(row["return_won"])
            except ValueError:
                raise PlayerError(f"{path}:{i} 줄 — 숫자가 아닌 값이 있습니다")
            if not name or not (0 < s < 1) or not (0 < r < 1):
                raise PlayerError(f"{path}:{i} 줄 — 이름이 비었거나 비율이 0~1 범위가 아닙니다")
            players[name] = {"name": name, "serve_won": s, "return_won": r, "note": (row.get("note") or "").strip()}
    if len(players) < 2:
        raise PlayerError("선수가 2명 이상 필요합니다")
    return players


def averages(players):
    n = len(players)
    f_av = sum(p["serve_won"] for p in players.values()) / n
    g_av = sum(p["return_won"] for p in players.values()) / n
    return f_av, g_av


def clip(x):
    return min(0.99, max(0.01, x))


def combine(players, a, b):
    """pA = f̄ + (fA − f̄) − (gB − ḡ), pB = f̄ + (fB − f̄) − (gA − ḡ)."""
    for n in (a, b):
        if n not in players:
            raise PlayerError(f"선수 '{n}' 이(가) 목록에 없습니다. 가능한 이름: {', '.join(players)}")
    f_av, g_av = averages(players)
    A, B = players[a], players[b]
    pa = f_av + (A["serve_won"] - f_av) - (B["return_won"] - g_av)
    pb = f_av + (B["serve_won"] - f_av) - (A["return_won"] - g_av)
    return clip(pa), clip(pb), f_av, g_av
