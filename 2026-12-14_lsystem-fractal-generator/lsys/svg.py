"""선분 목록 → SVG 문자열."""
from __future__ import annotations

from xml.sax.saxutils import quoteattr


def fmt(v: float) -> str:
    t = f"{v:.3f}".rstrip("0").rstrip(".")
    return "0" if t in ("-0", "") else t


def _hex(c: str) -> tuple:
    c = c.lstrip("#")
    if len(c) == 3:
        c = "".join(ch * 2 for ch in c)
    return tuple(int(c[i:i + 2], 16) for i in (0, 2, 4))


def gradient_color(t: float, start: str, end: str) -> str:
    a, b = _hex(start), _hex(end)
    return "#" + "".join(f"{round(a[i] + (b[i] - a[i]) * t):02x}" for i in range(3))


def build_paths(segments, key=lambda s: 0):
    """연속 선분을 path 명령으로 병합. key 별로 따로 모은다. 반환: {key: d 문자열}"""
    groups: dict = {}
    last: dict = {}
    for s in segments:
        k = key(s)
        cmds = groups.setdefault(k, [])
        x1, y1, x2, y2 = fmt(s.x1), fmt(-s.y1), fmt(s.x2), fmt(-s.y2)
        if last.get(k) != (x1, y1):
            cmds.append(f"M{x1} {y1}")
        cmds.append(f"L{x2} {y2}")
        last[k] = (x2, y2)
    return {k: "".join(v) for k, v in groups.items()}


def viewbox(bbox, margin: float = 0.05):
    minx, miny, maxx, maxy = bbox
    w, h = maxx - minx, maxy - miny
    pad = max(w, h) * margin
    if pad == 0:
        pad = 1.0
    # SVG 는 y 를 뒤집으므로 -maxy 가 위쪽
    return (minx - pad, -maxy - pad, w + 2 * pad, h + 2 * pad)


def to_svg(result, width: int = 600, stroke: str = "#2f7d4f", stroke_width: float = 1.0,
           bg: str | None = None, gradient: tuple | None = None, inline: bool = False,
           title: str | None = None) -> str:
    vx, vy, vw, vh = viewbox(result.bbox)
    height = max(1, round(width * vh / vw)) if vw > 0 else width
    parts = []
    if not inline:
        parts.append('<?xml version="1.0" encoding="UTF-8"?>\n')
        size = f'width="{width}" height="{height}" '
    else:
        size = 'width="100%" '
    parts.append(f'<svg xmlns="http://www.w3.org/2000/svg" {size}'
                 f'viewBox="{fmt(vx)} {fmt(vy)} {fmt(vw)} {fmt(vh)}" preserveAspectRatio="xMidYMid meet">')
    if title:
        parts.append(f"<title>{_esc(title)}</title>")
    if bg:
        parts.append(f'<rect x="{fmt(vx)}" y="{fmt(vy)}" width="{fmt(vw)}" height="{fmt(vh)}" fill={quoteattr(bg)}/>')
    common = (f'fill="none" stroke-width="{fmt(stroke_width)}" stroke-linecap="round" '
              f'stroke-linejoin="round" vector-effect="non-scaling-stroke"')
    if gradient:
        maxd = max((s.depth for s in result.segments), default=0)
        paths = build_paths(result.segments, key=lambda s: s.depth)
        for d in sorted(paths):
            color = gradient_color(d / maxd if maxd else 0.0, gradient[0], gradient[1])
            parts.append(f'<path data-depth="{d}" d="{paths[d]}" stroke="{color}" {common}/>')
    else:
        paths = build_paths(result.segments)
        if paths:
            parts.append(f'<path d="{paths[0]}" stroke={quoteattr(stroke)} {common}/>')
    parts.append("</svg>\n" if not inline else "</svg>")
    return "".join(parts)


def _esc(t: str) -> str:
    return t.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
