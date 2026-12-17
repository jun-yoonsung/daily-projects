"""단일 HTML 리포트 (F10, 선택) — 외부 참조 없음, 인라인 SVG"""
from html import escape

from .model import BASE_ORDER, EVENT_NAMES, EVENTS, bases_str, index


def _heat(v, vmax):
    if v is None:
        return "background:var(--empty)"
    t = max(0.0, min(1.0, v / vmax)) if vmax > 0 else 0
    # 밝은 녹색 → 짙은 녹색 (lightness 92% → 30%)
    light = 92 - 62 * t
    fg = "#fff" if light < 55 else "#14201b"
    return f"background:hsl(150 45% {light:.0f}%);color:{fg}"


def build(summary, re, n, exact, scoreless, probs, players, dist, title="runexp 리포트"):
    vals = [v for v in re if v is not None] + exact
    vmax = max(vals) if vals else 1.0
    rows = []
    for m in BASE_ORDER:
        cells = []
        for o in range(3):
            i = index(m, o)
            v = re[i]
            txt = "-" if v is None else f"{v:.3f}"
            cells.append(f'<td class="heat" style="{_heat(v, vmax)}" data-state="{bases_str(m)},{o}">'
                         f'{txt}<small>n={n[i]}</small></td>')
        rows.append(f"<tr><th>{bases_str(m)}</th>{''.join(cells)}</tr>")
    heat = "\n".join(rows)

    cmp_rows = []
    for o in range(3):
        for m in BASE_ORDER:
            i = index(m, o)
            d = "-" if re[i] is None else f"{re[i]:.3f}"
            diff = "-" if re[i] is None else f"{re[i] - exact[i]:+.3f}"
            cmp_rows.append(f"<tr><td>{bases_str(m)},{o}</td><td>{exact[i]:.3f}</td>"
                            f"<td>{1 - scoreless[i]:.3f}</td><td>{d}</td><td>{diff}</td><td>{n[i]}</td></tr>")
    cmp_html = "\n".join(cmp_rows)

    prob_txt = " · ".join(f"{EVENT_NAMES[e]}({e}) {probs[e]:.3f}" for e in EVENTS)

    # 타자 막대 (상위 10 + 하위 5)
    ranked = sorted(players, key=lambda p: -p["re24"])
    shown = ranked[:10] + ([{"gap": True}] if len(ranked) > 15 else []) + (ranked[-5:] if len(ranked) > 15 else ranked[10:])
    bar_h, label_w, width = 22, 170, 640
    amax = max((abs(p["re24"]) for p in players), default=1.0) or 1.0
    zero_x = label_w + (width - label_w - 60) / 2
    half_w = (width - label_w - 60) / 2
    parts = []
    y = 10
    for p in shown:
        if p.get("gap"):
            parts.append(f'<text x="{label_w - 8}" y="{y + 15}" text-anchor="end" class="muted">⋯</text>')
            y += bar_h
            continue
        w = abs(p["re24"]) / amax * half_w
        x = zero_x if p["re24"] >= 0 else zero_x - w
        cls = "pos" if p["re24"] >= 0 else "neg"
        parts.append(f'<text x="{label_w - 8}" y="{y + 15}" text-anchor="end">{escape(p["batter"])} '
                     f'<tspan class="muted">{escape(p["team"])}</tspan></text>')
        parts.append(f'<rect class="bar {cls}" x="{x:.1f}" y="{y + 3}" width="{max(w, 1):.1f}" height="{bar_h - 6}" rx="3"/>')
        tx = x + w + 6 if p["re24"] >= 0 else x - 6
        anchor = "start" if p["re24"] >= 0 else "end"
        parts.append(f'<text x="{tx:.1f}" y="{y + 15}" text-anchor="{anchor}" class="val">{p["re24"]:+.1f}</text>')
        y += bar_h
    svg_h = y + 10
    bars = (f'<svg id="bars" viewBox="0 0 {width} {svg_h}" width="100%" role="img" aria-label="타자 RE24 막대 그래프">'
            f'<line x1="{zero_x:.1f}" y1="4" x2="{zero_x:.1f}" y2="{svg_h - 4}" class="axis"/>'
            + "".join(parts) + "</svg>")

    dmax = max(dist) if dist else 1
    dist_cells = []
    for k, pk in enumerate(dist[:8]):
        label = f"{k}점" if k < 7 else "7점+"
        val = pk if k < 7 else sum(dist[7:])
        hpx = val / dmax * 120
        dist_cells.append(f'<div class="col"><div class="colbar" style="height:{hpx:.0f}px"></div>'
                          f'<span>{val * 100:.1f}%</span><b>{label}</b></div>')

    s = summary
    return f"""<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{escape(title)}</title>
<style>
:root {{ --bg:#f6f4ef; --card:#fff; --ink:#1d2321; --muted:#5d6763; --line:#d9d4c8; --pos:#1f6f4a; --neg:#b4432f; --empty:#eee; }}
@media (prefers-color-scheme: dark) {{ :root {{ --bg:#121614; --card:#1b211e; --ink:#e7ece9; --muted:#9aa7a1; --line:#2e3833; --pos:#5cc391; --neg:#ff8a73; --empty:#2a302d; }} }}
* {{ box-sizing:border-box; }}
body {{ margin:0; background:var(--bg); color:var(--ink); font:15px/1.55 system-ui, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif; }}
main {{ max-width:960px; margin:0 auto; padding:24px 16px 48px; }}
h1 {{ font-size:24px; margin:0 0 4px; }}
h2 {{ font-size:18px; margin:0 0 10px; }}
.card {{ background:var(--card); border:1px solid var(--line); border-radius:12px; padding:16px; margin-top:16px; overflow-x:auto; }}
.muted {{ color:var(--muted); fill:var(--muted); }}
.kpis {{ display:flex; flex-wrap:wrap; gap:10px; margin-top:12px; }}
.kpi {{ background:var(--card); border:1px solid var(--line); border-radius:10px; padding:8px 14px; }}
.kpi b {{ display:block; font-size:20px; }}
table {{ border-collapse:collapse; font-variant-numeric:tabular-nums; }}
th, td {{ border:1px solid var(--line); padding:4px 10px; text-align:right; }}
#heatmap td.heat {{ min-width:110px; text-align:center; font-weight:600; }}
#heatmap small {{ display:block; font-weight:400; opacity:.75; font-size:11px; }}
svg text {{ font-size:12.5px; fill:var(--ink); }}
svg .val {{ fill:var(--muted); }}
.bar.pos {{ fill:var(--pos); }} .bar.neg {{ fill:var(--neg); }}
.axis {{ stroke:var(--line); }}
.dist {{ display:flex; gap:10px; align-items:flex-end; height:180px; }}
.col {{ display:flex; flex-direction:column; align-items:center; justify-content:flex-end; width:56px; font-size:12px; }}
.colbar {{ width:34px; background:var(--pos); border-radius:4px 4px 0 0; }}
</style>
</head>
<body>
<main>
<h1>{escape(title)}</h1>
<p class="muted">모든 팀·선수·기록은 가상 데이터입니다. 진루 규칙은 단순화 모델(PRD §6)을 따릅니다.</p>
<div class="kpis">
  <div class="kpi"><span class="muted">경기</span><b>{s['games']:,}</b></div>
  <div class="kpi"><span class="muted">반이닝</span><b>{s['half_innings']:,}</b></div>
  <div class="kpi"><span class="muted">타석</span><b>{s['pa']:,}</b></div>
  <div class="kpi"><span class="muted">득점</span><b>{s['runs']:,}</b></div>
  <div class="kpi"><span class="muted">이닝당 득점</span><b>{s['runs'] / s['half_innings']:.3f}</b></div>
</div>

<section class="card">
<h2>RE24 행렬 (데이터)</h2>
<p class="muted">각 상태에서 반이닝이 끝날 때까지 낸 평균 득점. 색이 짙을수록 기대 득점이 큽니다.</p>
<table id="heatmap"><tr><th>주자</th><th>0아웃</th><th>1아웃</th><th>2아웃</th></tr>
{heat}
</table>
</section>

<section class="card">
<h2>마르코프 체인 정확값 vs 데이터</h2>
<p class="muted">리그 이벤트 확률: {prob_txt}</p>
<table id="compare"><tr><th>상태</th><th>정확 E[득점]</th><th>P(득점≥1)</th><th>데이터 RE24</th><th>차이</th><th>표본</th></tr>
{cmp_html}
</table>
</section>

<section class="card">
<h2>무사 주자 없음 이닝 득점 분포 (정확)</h2>
<div class="dist" id="dist">{''.join(dist_cells)}</div>
</section>

<section class="card">
<h2>타자 RE24 (상위 10 · 하위 5)</h2>
{bars}
</section>
</main>
</body>
</html>
"""
