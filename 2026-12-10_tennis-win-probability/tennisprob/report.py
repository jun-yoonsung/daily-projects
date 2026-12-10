"""시드 고정 1경기 시뮬레이션 → 포인트별 승리 확률 흐름 HTML 리포트 (인라인 SVG, 외부 의존성 없음)."""
import html
import random

from .engine import Format, check_p, match_from
from .sim import play_match


def match_trace(pa, pb, fmt=Format(), seed=0, first=0):
    pa = check_p("pA", pa)
    pb = check_p("pB", pb)
    rng = random.Random(seed)
    final, n, log = play_match(pa, pb, fmt, rng, first, record=True)
    probs, points, set_marks = [], [], []
    for i, (st, w) in enumerate(log):
        wp = st.win_prob(pa, pb)
        probs.append(wp)
        after = st.copy().apply_point(w)
        imp = st.importance(pa, pb)
        points.append({"index": i + 1, "score": st.label(), "server": "AB"[st.server], "winner": "AB"[w],
                       "before": wp, "after": after.win_prob(pa, pb), "importance": imp,
                       "situation": st.situation()})
        if after.sets != st.sets:
            set_marks.append(i + 1)
    probs.append(1.0 if final.winner == 0 else 0.0)
    return {"pa": pa, "pb": pb, "fmt": fmt, "seed": seed, "probs": probs, "points": points,
            "set_marks": set_marks, "winner": "AB"[final.winner], "scoreline": final.scoreline(),
            "start": match_from(pa, pb, 0, 0, first, fmt), "n_points": n}


def top_points(trace, k=5):
    return sorted(trace["points"], key=lambda p: (-p["importance"], p["index"]))[:k]


def svg_chart(trace, width=860, height=320):
    probs = trace["probs"]
    n = len(probs) - 1
    L, R, T, B = 44, 12, 14, 34
    W, H = width - L - R, height - T - B

    def x(i):
        return L + W * i / max(n, 1)

    def y(p):
        return T + H * (1 - p)

    pts = " ".join(f"{x(i):.1f},{y(p):.1f}" for i, p in enumerate(probs))
    parts = [f'<svg id="chart" viewBox="0 0 {width} {height}" role="img" aria-label="포인트별 A 승리 확률">']
    for v in (0, 0.25, 0.5, 0.75, 1):
        dash = ' stroke-dasharray="4 4"' if v == 0.5 else ""
        parts.append(f'<line class="grid" x1="{L}" y1="{y(v):.1f}" x2="{L + W}" y2="{y(v):.1f}"{dash}/>')
        parts.append(f'<text class="axis" x="{L - 6}" y="{y(v) + 4:.1f}" text-anchor="end">{v:.2f}</text>')
    prev = 0
    for si, m in enumerate(trace["set_marks"]):
        parts.append(f'<line class="setmark" x1="{x(m):.1f}" y1="{T}" x2="{x(m):.1f}" y2="{T + H}"/>')
        parts.append(f'<text class="axis" x="{(x(prev) + x(m)) / 2:.1f}" y="{height - 10}" text-anchor="middle">{si + 1}세트</text>')
        prev = m
    parts.append(f'<polyline id="line" class="line" points="{pts}"/>')
    for p in top_points(trace):
        i = p["index"] - 1
        parts.append(f'<circle class="key" cx="{x(i):.1f}" cy="{y(probs[i]):.1f}" r="5"><title>#{p["index"]} {html.escape(p["score"])} — 중요도 {p["importance"]:.3f}</title></circle>')
    parts.append("</svg>")
    return "\n".join(parts)


def render(trace):
    fmt = trace["fmt"]
    rows = []
    for p in top_points(trace):
        rows.append(
            f"<tr><td>#{p['index']}</td><td>{html.escape(p['score'])}</td><td>{p['server']}</td>"
            f"<td>{html.escape(p['situation']) or '-'}</td><td>{p['winner']}</td>"
            f"<td>{p['before']:.3f} → {p['after']:.3f}</td><td><b>{p['importance']:.3f}</b></td></tr>")
    return f"""<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>테니스 승리 확률 흐름</title>
<style>
:root {{ --bg:#f6f7f2; --card:#fff; --ink:#1d2321; --muted:#5d6762; --line:#d9ded8; --accent:#2f7d4f; --ball:#c9d53a; }}
@media (prefers-color-scheme: dark) {{ :root {{ --bg:#121614; --card:#1b201e; --ink:#e7ece8; --muted:#9aa59f; --line:#2c3430; --accent:#5cc48a; }} }}
* {{ box-sizing:border-box; }}
body {{ margin:0; background:var(--bg); color:var(--ink); font:15px/1.6 system-ui, -apple-system, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif; }}
main {{ max-width:920px; margin:0 auto; padding:24px 16px 40px; }}
h1 {{ font-size:24px; margin:0 0 4px; }}
.muted {{ color:var(--muted); }}
.cards {{ display:grid; grid-template-columns:repeat(auto-fit,minmax(160px,1fr)); gap:10px; margin:16px 0; }}
.card {{ background:var(--card); border:1px solid var(--line); border-radius:10px; padding:10px 12px; }}
.card b {{ display:block; font-size:20px; }}
.panel {{ background:var(--card); border:1px solid var(--line); border-radius:10px; padding:12px; overflow-x:auto; }}
svg {{ width:100%; height:auto; display:block; min-width:520px; }}
.grid {{ stroke:var(--line); }}
.axis {{ fill:var(--muted); font-size:11px; }}
.setmark {{ stroke:var(--muted); stroke-dasharray:5 4; }}
.line {{ fill:none; stroke:var(--accent); stroke-width:2; stroke-linejoin:round; }}
.key {{ fill:var(--ball); stroke:var(--ink); stroke-width:1; }}
table {{ border-collapse:collapse; width:100%; font-size:14px; }}
th, td {{ border-bottom:1px solid var(--line); padding:6px 8px; text-align:left; white-space:nowrap; }}
</style>
</head>
<body>
<main>
<h1>🎾 테니스 승리 확률 흐름</h1>
<p class="muted">{html.escape(fmt.describe())} · pA={trace['pa']:.3f} · pB={trace['pb']:.3f} · 시드 {trace['seed']} · 가상 시뮬레이션 경기</p>
<div class="cards">
  <div class="card">경기 전 A 승리 확률<b>{trace['start']:.3f}</b></div>
  <div class="card">승자<b id="winner">{trace['winner']}</b></div>
  <div class="card">최종 스코어 (A-B)<b id="scoreline">{html.escape(trace['scoreline'])}</b></div>
  <div class="card">총 포인트<b>{trace['n_points']}</b></div>
</div>
<div class="panel">
{svg_chart(trace)}
<p class="muted">선: 매 포인트 뒤 A 의 매치 승리 확률(정확 계산) · 점선: 세트 경계 · 노란 점: 가장 중요한 포인트 5개</p>
</div>
<h2>가장 중요한 포인트 Top 5</h2>
<div class="panel">
<table id="top">
<thead><tr><th>포인트</th><th>스코어(직전)</th><th>서버</th><th>상황</th><th>득점</th><th>A 확률 변화</th><th>중요도</th></tr></thead>
<tbody>
{chr(10).join(rows)}
</tbody>
</table>
</div>
<p class="muted">중요도 = (A 가 그 포인트를 딸 때 A 승리 확률) − (B 가 딸 때 A 승리 확률). 포인트는 독립·동일 분포라고 가정합니다.</p>
</main>
</body>
</html>
"""


def write_report(path, trace):
    import os
    d = os.path.dirname(path)
    if d:
        os.makedirs(d, exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        f.write(render(trace))
