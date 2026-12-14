"""선분 → 터미널 문자 그림 (래스터화)."""
from __future__ import annotations


def rasterize(result, cols: int = 60, char: str = "#") -> str:
    minx, miny, maxx, maxy = result.bbox
    w, h = maxx - minx, maxy - miny
    if not result.segments:
        return ""
    cols = max(2, cols)
    # 문자 셀은 세로가 가로의 약 2배 → 행 수를 절반으로
    if w == 0 and h == 0:
        return char
    scale = (cols - 1) / w if w > 0 else None
    if scale is None:
        rows = max(2, cols // 2)
        scale = (rows - 1) / h
    rows = max(1, int(round(h * scale / 2)) + 1)
    grid = [[" "] * cols for _ in range(rows)]

    def cell(x, y):
        c = int(round((x - minx) * scale))
        r = int(round((maxy - y) * scale / 2))
        return min(max(r, 0), rows - 1), min(max(c, 0), cols - 1)

    for s in result.segments:
        r1, c1 = cell(s.x1, s.y1)
        r2, c2 = cell(s.x2, s.y2)
        n = max(abs(r2 - r1), abs(c2 - c1)) * 2 + 1
        for k in range(n + 1):
            t = k / n
            r, c = cell(s.x1 + (s.x2 - s.x1) * t, s.y1 + (s.y2 - s.y1) * t)
            grid[r][c] = char
    return "\n".join("".join(row).rstrip() for row in grid)
