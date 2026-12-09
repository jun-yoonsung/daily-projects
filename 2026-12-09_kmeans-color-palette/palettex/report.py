"""외부 의존성 없는 단일 HTML 리포트."""
import base64
import html
import os

from .imageio import encode_png


def _data_uri(img):
    return "data:image/png;base64," + base64.b64encode(encode_png(img)).decode("ascii")


def _text_color(rgb):
    r, g, b = rgb
    return "#111" if (0.299 * r + 0.587 * g + 0.114 * b) > 150 else "#fff"


def _swatches(res):
    cells = []
    for s in res.palette:
        cells.append(
            f'<div class="sw" style="background:{s.hex};color:{_text_color(s.rgb)}">'
            f'<b>{s.hex}</b><span>{s.ratio * 100:.1f}%</span></div>')
    return '<div class="sws">' + "".join(cells) + "</div>"


def _bar(res):
    segs = "".join(
        f'<span title="{s.hex} {s.ratio * 100:.1f}%" style="flex:{s.ratio:.6f};background:{s.hex}"></span>'
        for s in res.palette)
    return f'<div class="bar">{segs}</div>'


def _elbow_svg(rows):
    w, h, pad = 520, 220, 40
    if not rows:
        return ""
    max_sse = max(r[2] for r in rows) or 1
    ks = [r[0] for r in rows]
    kmin, kmax = min(ks), max(ks)
    span = (kmax - kmin) or 1

    def xy(k, sse):
        x = pad + (k - kmin) / span * (w - 2 * pad)
        y = h - pad - sse / max_sse * (h - 2 * pad)
        return x, y

    pts = [xy(r[0], r[2]) for r in rows]
    poly = " ".join(f"{x:.1f},{y:.1f}" for x, y in pts)
    dots = "".join(
        f'<circle cx="{x:.1f}" cy="{y:.1f}" r="4"><title>k={r[0]} SSE={r[2]:,} MSE={r[3]:.1f}</title></circle>'
        f'<text x="{x:.1f}" y="{h - pad + 16}" text-anchor="middle">{r[0]}</text>'
        for (x, y), r in zip(pts, rows))
    return (f'<svg class="elbow" viewBox="0 0 {w} {h}" role="img" aria-label="엘보 곡선">'
            f'<line x1="{pad}" y1="{h - pad}" x2="{w - pad}" y2="{h - pad}" class="axis"/>'
            f'<line x1="{pad}" y1="{pad - 10}" x2="{pad}" y2="{h - pad}" class="axis"/>'
            f'<text x="{w / 2}" y="{h - 4}" text-anchor="middle">k</text>'
            f'<text x="{pad - 6}" y="{pad - 16}" text-anchor="start">SSE</text>'
            f'<polyline points="{poly}" class="line"/>{dots}</svg>')


CSS = """
:root{--bg:#f6f5f2;--card:#fff;--ink:#1f2328;--muted:#5d6670;--line:#d9d6cf;--accent:#c2502e}
@media (prefers-color-scheme: dark){:root{--bg:#16181d;--card:#1f2228;--ink:#e6e8eb;--muted:#9aa3ad;--line:#343840;--accent:#f08a63}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font-family:system-ui,-apple-system,"Apple SD Gothic Neo","Noto Sans KR",sans-serif;line-height:1.5}
main{max-width:1000px;margin:0 auto;padding:24px 16px}
h1{font-size:1.5rem;margin:0 0 4px}h2{font-size:1.1rem;margin:0 0 10px}
.meta{color:var(--muted);margin:0 0 18px}
.card{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:16px;margin-bottom:16px}
.imgs{display:grid;grid-template-columns:1fr 1fr;gap:12px}
@media (max-width:640px){.imgs{grid-template-columns:1fr}}
.imgs figure{margin:0}.imgs img{width:100%;height:auto;image-rendering:pixelated;border-radius:6px;border:1px solid var(--line)}
figcaption{color:var(--muted);font-size:.85rem;margin-top:4px}
.sws{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:10px}
.sw{flex:1 1 110px;min-height:70px;border-radius:8px;padding:8px;display:flex;flex-direction:column;justify-content:flex-end;font-size:.85rem;font-family:ui-monospace,Menlo,Consolas,monospace}
.bar{display:flex;height:24px;border-radius:5px;overflow:hidden;border:1px solid var(--line)}
table{border-collapse:collapse;width:100%;font-size:.9rem}
th,td{text-align:left;padding:6px 8px;border-bottom:1px solid var(--line)}
td.num,th.num{font-variant-numeric:tabular-nums;text-align:right}
.mini{display:inline-block;width:18px;height:14px;border-radius:3px;margin-right:2px;vertical-align:-2px}
.elbow{width:100%;max-width:560px;height:auto}
.elbow .axis{stroke:var(--muted);stroke-width:1}
.elbow .line{fill:none;stroke:var(--accent);stroke-width:2}
.elbow circle{fill:var(--accent)}
.elbow text{fill:var(--muted);font-size:12px}
footer{color:var(--muted);font-size:.8rem;margin-top:8px}
"""


def build_report(src_path, img, quant_img, results, elbow_rows, k, seed):
    name = html.escape(os.path.basename(src_path))
    km = results["kmeans"]
    rows = []
    for algo, res in results.items():
        minis = "".join(f'<span class="mini" style="background:{s.hex}" title="{s.hex}"></span>'
                        for s in res.palette)
        rows.append(f"<tr><td>{algo}</td><td class=\"num\">{res.k}</td>"
                    f"<td class=\"num\">{res.mse:.1f}</td><td class=\"num\">{res.iterations}</td>"
                    f"<td>{minis}</td></tr>")
    elbow_table = "".join(f'<tr><td class="num">{r[0]}</td><td class="num">{r[2]:,}</td>'
                          f'<td class="num">{r[3]:.1f}</td></tr>' for r in elbow_rows)
    return f"""<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>palettex 리포트 — {name}</title>
<style>{CSS}</style>
</head>
<body>
<main>
<h1>palettex 리포트 — {name}</h1>
<p class="meta">{img.width}×{img.height} · 고유 색 {img.unique_colors():,}개 · k={k} · 시드 {seed} · 분석 픽셀 {km.total:,}개(군집화 샘플 {km.sampled:,}개)</p>

<section class="card">
<h2>원본과 양자화 결과</h2>
<div class="imgs">
<figure><img src="{_data_uri(img)}" alt="원본 이미지"><figcaption>원본</figcaption></figure>
<figure><img src="{_data_uri(quant_img)}" alt="K-means 양자화 이미지"><figcaption>K-means {km.k}색 양자화 (MSE {km.mse:.1f})</figcaption></figure>
</div>
</section>

<section class="card">
<h2>K-means 팔레트 (비율 순)</h2>
{_swatches(km)}
{_bar(km)}
</section>

<section class="card">
<h2>알고리즘 비교</h2>
<table>
<thead><tr><th>알고리즘</th><th class="num">색 수</th><th class="num">MSE</th><th class="num">반복</th><th>팔레트</th></tr></thead>
<tbody>{''.join(rows)}</tbody>
</table>
<h2 style="margin-top:14px">median cut 팔레트</h2>
{_swatches(results["mediancut"])}
</section>

<section class="card">
<h2>엘보 곡선 (k 별 오차)</h2>
{_elbow_svg(elbow_rows)}
<table>
<thead><tr><th class="num">k</th><th class="num">SSE</th><th class="num">MSE</th></tr></thead>
<tbody>{elbow_table}</tbody>
</table>
</section>
<footer>palettex 로 생성 · RGB 유클리드 거리 기준 · 외부 리소스 없음</footer>
</main>
</body>
</html>
"""
