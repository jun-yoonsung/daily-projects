"""한글(전각) 폭을 고려한 표 정렬 도우미."""
import unicodedata


def width(s: str) -> int:
    return sum(2 if unicodedata.east_asian_width(ch) in "WF" else 1 for ch in s)


def ljust(s, n: int) -> str:
    s = str(s)
    return s + " " * max(0, n - width(s))


def rjust(s, n: int) -> str:
    s = str(s)
    return " " * max(0, n - width(s)) + s
