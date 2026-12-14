"""모든 프리셋을 인라인 SVG 카드로 모은 단일 HTML."""
from __future__ import annotations

import html

from . import presets
from .svg import to_svg
from .turtle import interpret

GRADIENT = ("#6b4f2a", "#3fa34d")

CSS = """
:root{--bg:#f5f6f2;--card:#fff;--ink:#1f2620;--muted:#5f6a62;--line:#d6dbd4;--accent:#2f7d4f}
@media (prefers-color-scheme: dark){:root{--bg:#14181a;--card:#1d2326;--ink:#e4ebe6;--muted:#9aa7a0;--line:#33403a;--accent:#6fcf97}}
*{box-sizing:border-box}
body{margin:0;font-family:system-ui,-apple-system,"Segoe UI","Apple SD Gothic Neo",sans-serif;background:var(--bg);color:var(--ink);line-height:1.5}
header,main{max-width:1200px;margin:0 auto;padding:16px 20px}
h1{margin:12px 0 4px;font-size:1.5rem} header p{margin:0;color:var(--muted)}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:14px}
.card{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:10px;display:flex;flex-direction:column;gap:6px}
.card .pic{aspect-ratio:1/1;display:flex;align-items:center;justify-content:center;background:#fbfcfa;border-radius:6px;overflow:hidden}
.card .pic svg{max-height:100%}
.card h2{margin:0;font-size:1rem} .meta{color:var(--muted);font-size:.8rem}
code{font-size:.75rem;word-break:break-all;color:var(--muted)}
h3{margin:24px 0 8px;font-size:1.1rem}
.row{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:10px}
"""


def _card(ls, n, seed, label=None):
    s = ls.expand(n, seed=seed)
    res = interpret(s, ls.angle, ls.heading, ls.step)
    grad = GRADIENT if res.max_stack > 0 else None
    svg = to_svg(res, inline=True, gradient=grad, stroke="#2f7d4f", stroke_width=1.2,
                 title=f"{ls.name} n={n}")
    rules = "<br>".join(html.escape(r.strip()) for r in ls.rule_text)
    title = html.escape(label or ls.name)
    return (f'<div class="card" data-name="{html.escape(ls.name)}" data-seed="{seed}">'
            f'<div class="pic">{svg}</div><h2>{title}</h2>'
            f'<div class="meta">{html.escape(ls.description)} · 각도 {ls.angle:g}° · 반복 {n} · '
            f'선분 {len(res.segments):,}개</div>'
            f'<code>공리 {html.escape(ls.axiom)}<br>{rules}</code></div>'), svg


def build_gallery(seeds: int = 0, seed: int = 1) -> str:
    items = presets.all_presets()
    cards = [_card(ls, ls.iterations, seed)[0] for ls in items]
    body = [f'<section><div class="grid" id="presets">{"".join(cards)}</div></section>']
    if seeds > 0:
        for ls in items:
            if not ls.stochastic:
                continue
            row = [_card(ls, ls.iterations, sd, label=f"{ls.name} · seed {sd}")[0] for sd in range(1, seeds + 1)]
            body.append(f'<section class="seeds" data-name="{html.escape(ls.name)}">'
                        f'<h3>{html.escape(ls.name)} — 시드 {seeds}개 비교</h3>'
                        f'<div class="row">{"".join(row)}</div></section>')
    return ("<!DOCTYPE html>\n<html lang=\"ko\">\n<head>\n<meta charset=\"utf-8\">\n"
            "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n"
            f"<title>L-시스템 갤러리</title>\n<style>{CSS}</style>\n</head>\n<body>\n"
            f"<header><h1>L-시스템 갤러리</h1><p>프리셋 {len(items)}종 · lsys 로 생성 · 외부 의존성 없음</p></header>\n"
            f"<main>{''.join(body)}</main>\n</body>\n</html>\n")
