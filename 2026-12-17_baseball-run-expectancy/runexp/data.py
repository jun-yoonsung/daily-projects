"""가상 리그 데이터 생성 (F2) · CSV 입출력 · 검증 (F3)"""
import csv
import io
import math
import random

from .model import EVENTS, StateError, bases_str, parse_bases, runners, state_label, transition

COLUMNS = ["game_id", "inning", "half", "team", "batter", "outs_before", "bases_before",
           "event", "outs_after", "bases_after", "runs"]

TEAMS = ["가람", "누리", "다온", "라온", "마루", "바다"]
SURNAMES = ["김", "이", "박", "최", "정", "강", "조", "윤", "장", "임", "한", "오", "서", "신", "권"]
GIVEN = ["도윤", "서준", "하준", "은우", "시우", "지호", "예준", "유준", "주원", "민준",
         "건우", "현우", "지환", "선우", "우진", "연우", "정우", "승현", "태윤", "민재"]

# 리그 기본 확률 (합 1.0) — 가상 리그의 평균적인 타자
BASE_PROBS = {"1B": 0.150, "2B": 0.045, "3B": 0.005, "HR": 0.025,
              "BB": 0.090, "K": 0.200, "GO": 0.245, "FO": 0.240}


class DataError(Exception):
    """데이터 검증 실패. errors: [(줄 번호 또는 None, 메시지)]"""

    def __init__(self, errors):
        super().__init__(f"데이터 오류 {len(errors)}개")
        self.errors = errors


def make_roster():
    """팀 6개 × 타자 9명. 이름·능력치는 고정 시드(2026)로 만든 가상 값."""
    rng = random.Random(2026)
    names = [s + g for s in SURNAMES for g in GIVEN]
    rng.shuffle(names)
    roster = {}
    idx = 0
    for team in TEAMS:
        players = []
        for _ in range(9):
            talent = rng.gauss(0, 0.18)       # 출루·장타 능력
            power = rng.gauss(0, 0.30)        # 장타 편향
            contact = rng.gauss(0, 0.20)      # 삼진 회피
            w = dict(BASE_PROBS)
            w["1B"] *= math.exp(talent)
            w["2B"] *= math.exp(talent + 0.5 * power)
            w["3B"] *= math.exp(talent)
            w["HR"] *= math.exp(talent + power)
            w["BB"] *= math.exp(0.8 * talent + rng.gauss(0, 0.15))
            w["K"] *= math.exp(-contact + 0.3 * power)
            tot = sum(w.values())
            probs = {e: w[e] / tot for e in EVENTS}
            players.append({"name": names[idx], "team": team, "probs": probs})
            idx += 1
        # 출루 기대(안타+볼넷 확률)가 높은 순으로 타순
        players.sort(key=lambda pl: -(1 - sum(pl["probs"][e] for e in ("K", "GO", "FO"))))
        roster[team] = players
    return roster


def _draw(rng, cum):
    u = rng.random()
    for e, c in cum:
        if u < c:
            return e
    return cum[-1][0]


def _cum(probs):
    acc, out = 0.0, []
    for e in EVENTS:
        acc += probs[e]
        out.append((e, acc))
    return out


def generate(games, seed):
    """games 경기 시뮬레이션 → 행(dict) 리스트."""
    if games < 1:
        raise ValueError("경기 수는 1 이상이어야 합니다")
    roster = make_roster()
    cums = {t: [_cum(pl["probs"]) for pl in roster[t]] for t in TEAMS}
    rng = random.Random(seed)
    rows = []
    for g in range(games):
        away, home = rng.sample(TEAMS, 2)
        gid = f"g{g + 1:04d}"
        nxt = {away: 0, home: 0}
        for inning in range(1, 10):
            for half, team in (("초", away), ("말", home)):
                mask, outs = 0, 0
                while outs < 3:
                    b = nxt[team]
                    ev = _draw(rng, cums[team][b])
                    nm, no, r = transition(mask, outs, ev)
                    rows.append({
                        "game_id": gid, "inning": inning, "half": half, "team": team,
                        "batter": roster[team][b]["name"], "outs_before": outs,
                        "bases_before": bases_str(mask), "event": ev, "outs_after": no,
                        "bases_after": bases_str(nm), "runs": r,
                    })
                    nxt[team] = (b + 1) % 9
                    mask, outs = nm, no
    return rows


def to_csv(rows):
    buf = io.StringIO()
    w = csv.DictWriter(buf, fieldnames=COLUMNS, lineterminator="\n")
    w.writeheader()
    for r in rows:
        w.writerow(r)
    return buf.getvalue()


# ---------------------------------------------------------------- 읽기·검증

def _int(v, lo, hi):
    try:
        x = int(v)
    except (TypeError, ValueError):
        return None
    return x if lo <= x <= hi else None


def parse_text(text, strict=False):
    """CSV 텍스트 → (반이닝 리스트, 오류 리스트, 전체 행 수).

    반이닝 = 타석 dict 리스트(mask/outs 정수 필드 포함). 오류가 있으면 반이닝은 신뢰할 수 없다.
    """
    errors = []
    reader = csv.reader(io.StringIO(text))
    try:
        header = next(reader)
    except StopIteration:
        return [], [(None, "빈 파일입니다 (헤더 행이 필요합니다)")], 0
    header = [h.strip().lstrip("\ufeff") for h in header]
    missing = [c for c in COLUMNS if c not in header]
    if missing:
        return [], [(1, f"헤더에 필요한 열이 없습니다: {', '.join(missing)}")], 0
    pos = {c: header.index(c) for c in COLUMNS}

    parsed = []  # (line, rec or None)
    nrows = 0
    for line_no, raw in enumerate(reader, start=2):
        if not raw or all(not x.strip() for x in raw):
            continue
        nrows += 1
        if len(raw) < len(header):
            errors.append((line_no, f"열 개수가 {len(raw)}개입니다 (헤더는 {len(header)}개)"))
            parsed.append((line_no, None))
            continue
        get = lambda c: raw[pos[c]].strip()  # noqa: E731
        rec = {"line": line_no, "game_id": get("game_id"), "team": get("team"), "batter": get("batter"),
               "half": get("half"), "event": get("event").upper()}
        bad = []
        if not rec["game_id"]:
            bad.append("game_id 가 비어 있습니다")
        if not rec["batter"]:
            bad.append("batter 가 비어 있습니다")
        rec["inning"] = _int(get("inning"), 1, 99)
        if rec["inning"] is None:
            bad.append(f"inning '{get('inning')}' 은 1 이상 정수여야 합니다")
        if rec["half"] not in ("초", "말"):
            bad.append(f"half '{rec['half']}' 는 '초' 또는 '말' 이어야 합니다")
        rec["outs"] = _int(get("outs_before"), 0, 2)
        if rec["outs"] is None:
            bad.append(f"outs_before '{get('outs_before')}' 는 0~2 여야 합니다")
        rec["outs_after"] = _int(get("outs_after"), 0, 3)
        if rec["outs_after"] is None:
            bad.append(f"outs_after '{get('outs_after')}' 는 0~3 이어야 합니다")
        rec["runs"] = _int(get("runs"), 0, 4)
        if rec["runs"] is None:
            bad.append(f"runs '{get('runs')}' 는 0~4 정수여야 합니다")
        for col, key in (("bases_before", "mask"), ("bases_after", "mask_after")):
            try:
                rec[key] = parse_bases(get(col))
            except StateError as ex:
                rec[key] = None
                bad.append(f"{col}: {ex}")
        if rec["event"] not in EVENTS:
            bad.append(f"알 수 없는 이벤트 '{get('event')}' (가능: {','.join(EVENTS)})")
        if not bad:
            if rec["outs_after"] < rec["outs"]:
                bad.append(f"outs_after({rec['outs_after']}) 가 outs_before({rec['outs']}) 보다 작습니다")
            if rec["outs_after"] == 3 and rec["mask_after"] != 0:
                bad.append("3아웃 뒤에는 bases_after 가 ___ 이어야 합니다")
            if rec["runs"] > runners(rec["mask"]) + 1:
                bad.append(f"득점 {rec['runs']} 이 가능한 최대(주자 {runners(rec['mask'])}명 + 타자)보다 큽니다")
        if bad:
            for msg in bad:
                errors.append((line_no, msg))
            parsed.append((line_no, None))
        else:
            parsed.append((line_no, rec))

    # 반이닝 묶기 (연속 행 기준)
    halves, seen = [], set()
    cur_key, cur = None, None
    for line_no, rec in parsed:
        if rec is None:
            cur_key = ("?bad", line_no)
            cur = None
            continue
        key = (rec["game_id"], rec["inning"], rec["half"])
        if key != cur_key:
            if key in seen:
                errors.append((line_no, f"반이닝({_hname(key)})의 행이 연속되지 않습니다"))
            seen.add(key)
            cur_key, cur = key, []
            halves.append(cur)
        cur.append(rec)

    for half in halves:
        first = half[0]
        name = _hname((first["game_id"], first["inning"], first["half"]))
        if first["outs"] != 0 or first["mask"] != 0:
            errors.append((first["line"], f"반이닝({name})이 무사 주자 없음(___,0)으로 시작하지 않습니다 "
                                          f"({state_label(first['mask'], first['outs'])})"))
        for prev, rec in zip(half, half[1:]):
            if prev["outs_after"] == 3:
                errors.append((rec["line"], f"반이닝({name})이 3아웃 뒤에도 계속됩니다"))
                break
            if (prev["mask_after"], prev["outs_after"]) != (rec["mask"], rec["outs"]):
                errors.append((rec["line"], f"이전 타석 후 상태({state_label(prev['mask_after'], prev['outs_after'])})와 "
                                            f"이 타석 전 상태({state_label(rec['mask'], rec['outs'])})가 다릅니다"))
        if half[-1]["outs_after"] != 3:
            errors.append((half[-1]["line"], f"반이닝({name})이 3아웃으로 끝나지 않았습니다"))
        if strict:
            for rec in half:
                nm, no, r = transition(rec["mask"], rec["outs"], rec["event"])
                if (nm, no, r) != (rec["mask_after"], rec["outs_after"], rec["runs"]):
                    errors.append((rec["line"], f"진루 규칙 불일치: {state_label(rec['mask'], rec['outs'])} 에서 "
                                                f"{rec['event']} → 규칙상 {_after(nm, no)}·{r}점, "
                                                f"기록은 {_after(rec['mask_after'], rec['outs_after'])}·{rec['runs']}점"))
    errors.sort(key=lambda e: (e[0] or 0))
    return halves, errors, nrows


def _after(mask, outs):
    return "3아웃" if outs == 3 else state_label(mask, outs)


def _hname(key):
    gid, inning, half = key
    return f"{gid} {inning}회 {half}"


def load(path, strict=False):
    """파일 → 반이닝 리스트. 오류가 있으면 DataError."""
    with open(path, encoding="utf-8-sig", newline="") as f:
        text = f.read()
    halves, errors, _ = parse_text(text, strict=strict)
    if errors:
        raise DataError(errors)
    if not halves:
        raise DataError([(None, "타석 기록이 하나도 없습니다")])
    return halves
