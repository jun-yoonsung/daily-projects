"""상태·이벤트 모델 (F1)

상태 = (주자 비트마스크, 아웃).  1루=1, 2루=2, 3루=4.  아웃 3 은 이닝 종료(흡수 상태).
진루 규칙은 PRD §6 표를 그대로 구현한 결정적 단순화 모델이다.
"""

EVENTS = ("1B", "2B", "3B", "HR", "BB", "K", "GO", "FO")
EVENT_NAMES = {
    "1B": "단타", "2B": "2루타", "3B": "3루타", "HR": "홈런",
    "BB": "볼넷", "K": "삼진", "GO": "땅볼 아웃", "FO": "뜬공 아웃",
}
OUT_EVENTS = ("K", "GO", "FO")

# 표시 순서: 주자 없음 → 1명 → 2명 → 만루
BASE_ORDER = (0, 1, 2, 4, 3, 5, 6, 7)


class StateError(ValueError):
    """잘못된 상태 문자열."""


def bases_str(mask):
    return "".join(str(i + 1) if mask & (1 << i) else "_" for i in range(3))


def parse_bases(text):
    s = text.strip()
    if len(s) != 3:
        raise StateError(f"주자 표기 '{text}' 는 3글자여야 합니다 (예: ___, 1__, 1_3, 123)")
    mask = 0
    for i, ch in enumerate(s):
        if ch == "_":
            continue
        if ch != str(i + 1):
            raise StateError(f"주자 표기 '{text}' 의 {i + 1}번째 글자는 '_' 또는 '{i + 1}' 이어야 합니다")
        mask |= 1 << i
    return mask


def parse_state(text):
    """'1_3,1' → (5, 1)"""
    parts = text.split(",")
    if len(parts) != 2:
        raise StateError(f"상태 '{text}' 는 '주자,아웃' 형식이어야 합니다 (예: \"1__,0\")")
    mask = parse_bases(parts[0])
    try:
        outs = int(parts[1].strip())
    except ValueError:
        raise StateError(f"상태 '{text}' 의 아웃 '{parts[1].strip()}' 은 0~2 정수여야 합니다") from None
    if not 0 <= outs <= 2:
        raise StateError(f"상태 '{text}' 의 아웃은 0~2 여야 합니다 (3아웃은 이닝 종료)")
    return mask, outs


def state_key(mask, outs):
    return f"{bases_str(mask)},{outs}"


def state_label(mask, outs):
    return f"{['무사', '1사', '2사'][outs]} {bases_str(mask)}"


def runners(mask):
    return bin(mask).count("1")


# 전이 상태 24개: index = outs*8 + mask
STATES = [(m, o) for o in range(3) for m in range(8)]


def index(mask, outs):
    return outs * 8 + mask


def transition(mask, outs, event):
    """(주자, 아웃, 이벤트) → (새 주자, 새 아웃, 득점). 새 아웃이 3 이면 새 주자는 0."""
    if event == "HR":
        return 0, outs, runners(mask) + 1
    if event == "3B":
        return 4, outs, runners(mask)
    if event == "2B":
        runs = (1 if mask & 2 else 0) + (1 if mask & 4 else 0)
        return 2 | (4 if mask & 1 else 0), outs, runs
    if event == "1B":
        runs = (1 if mask & 2 else 0) + (1 if mask & 4 else 0)
        return 1 | (2 if mask & 1 else 0), outs, runs
    if event == "BB":
        if not mask & 1:
            return mask | 1, outs, 0
        if not mask & 2:
            return mask | 3, outs, 0
        if not mask & 4:
            return 7, outs, 0
        return 7, outs, 1
    if event == "K":
        if outs + 1 == 3:
            return 0, 3, 0
        return mask, outs + 1, 0
    if event == "GO":
        if mask & 1 and outs < 2:  # 병살
            if outs + 2 == 3:
                return 0, 3, 0
            runs = 1 if mask & 4 else 0
            return (4 if mask & 2 else 0), outs + 2, runs
        if outs + 1 == 3:
            return 0, 3, 0
        runs = 1 if mask & 4 else 0
        return (mask << 1) & 7, outs + 1, runs
    if event == "FO":
        if outs + 1 == 3:
            return 0, 3, 0
        if mask & 4:
            return mask & 3, outs + 1, 1
        return mask, outs + 1, 0
    raise ValueError(f"알 수 없는 이벤트 '{event}'")
