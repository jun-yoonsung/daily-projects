"""값 의미 규칙 (SQLite 와 같게): 타입 순서, 텍스트 변환, 수 변환, 비교, 반올림."""
import math
import re
from decimal import Decimal, ROUND_HALF_UP

_NUM_PREFIX = re.compile(r"\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)")


def is_num(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool)


def type_name(v):
    if v is None:
        return "null"
    if isinstance(v, int):
        return "integer"
    if isinstance(v, float):
        return "real"
    return "text"


def to_text(v):
    """값을 SQLite 의 텍스트 표현으로 바꾼다 (NULL 은 None)."""
    if v is None:
        return None
    if isinstance(v, str):
        return v
    if isinstance(v, int):
        return str(v)
    if math.isinf(v):
        return "Inf" if v > 0 else "-Inf"
    r = repr(v)
    if "e" in r:
        mant, exp = r.split("e")
        if "." not in mant:
            mant += ".0"
        return f"{mant}e{exp}"
    return r


def to_number(v):
    """산술용 수 변환. 텍스트는 앞부분의 수만 읽고, 없으면 0."""
    if v is None or is_num(v):
        return v
    m = _NUM_PREFIX.match(v)
    if not m:
        return 0
    s = m.group(1)
    if re.fullmatch(r"[+-]?\d+", s):
        return int(s)
    f = float(s)
    return int(f) if f.is_integer() and abs(f) < 2 ** 63 and not re.search(r"[.eE]", s) else f


def truthy(v):
    """조건 판정: None(=NULL) / True / False."""
    if v is None:
        return None
    return to_number(v) != 0


def sort_key(v):
    """NULL < 수 < 텍스트. 텍스트는 코드 포인트(UTF-8 바이트) 순."""
    if v is None:
        return (0, 0)
    if is_num(v):
        return (1, v)
    return (2, v)


def compare(a, b):
    """두 비-NULL 값 비교 → -1/0/1."""
    ka, kb = sort_key(a), sort_key(b)
    return (ka > kb) - (ka < kb)


def sql_round(x, digits=0):
    if x is None or digits is None:
        return None
    x = to_number(x)
    digits = int(to_number(digits))
    if digits < 0:
        digits = 0
    if digits > 30:
        digits = 30
    if isinstance(x, float) and (math.isinf(x) or math.isnan(x)):
        return x
    q = Decimal(1).scaleb(-digits)
    return float(Decimal(x).quantize(q, rounding=ROUND_HALF_UP))


def like(text, pattern):
    """SQLite LIKE: ASCII 대소문자 무시, % 는 0자 이상, _ 는 1자."""
    def fold(s):
        return "".join(c.lower() if c.isascii() else c for c in s)
    t, p = fold(text), fold(pattern)
    # 동적 계획법 대신 반복 매칭 (탐욕 + 되돌아가기)
    ti = pi = 0
    star_p, star_t = -1, 0
    while ti < len(t):
        if pi < len(p) and (p[pi] == "_" or p[pi] == t[ti]) and p[pi] != "%":
            ti += 1
            pi += 1
        elif pi < len(p) and p[pi] == "%":
            star_p, star_t = pi, ti
            pi += 1
        elif star_p >= 0:
            star_t += 1
            ti = star_t
            pi = star_p + 1
        else:
            return False
    while pi < len(p) and p[pi] == "%":
        pi += 1
    return pi == len(p)
