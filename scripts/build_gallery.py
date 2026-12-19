"""루트 index.html(전체 프로젝트 갤러리)을 README.md 의 프로젝트 목록 표에서 생성한다.

실행: python3 scripts/build_gallery.py   (저장소 루트 기준, 표준 라이브러리만 사용)
- 카드: 이름(프로젝트 README 첫 제목) · 날짜 · 분류 · 상태 · 한 줄 설명 · 링크(웹사이트/스토리보드/GitHub)
- "웹사이트 열기" 는 폴더에 index.html 이 있을 때만 표시
- 결과는 외부 의존성 없는 단일 정적 HTML (GitHub Pages 에서 그대로 열림)
"""
import html
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REPO = "https://github.com/jun-yoonsung/daily-projects/tree/main/"


def parse_table(readme):
    rows = []
    for line in readme.splitlines():
        if not line.startswith("| [20"):
            continue
        cells = [c.strip() for c in line.strip().strip("|").split(" | ")]
        folder = re.search(r"\[(.+?)\]", cells[0]).group(1)
        rows.append({
            "folder": folder,
            "desc": cells[1],
            "category": cells[2],
            "status": cells[3],
            "acceptance": cells[4],
            "date": folder[:10],
        })
    return rows


def project_title(folder):
    path = os.path.join(ROOT, folder, "README.md")
    try:
        with open(path, encoding="utf-8") as f:
            for line in f:
                if line.startswith("# "):
                    return line[2:].strip()
    except OSError:
        pass
    return folder


def short_desc(desc):
    # 표의 설명은 "이름 — 상세" 형식이 많다. 카드에는 상세 부분을 쓴다.
    desc = re.sub(r"`([^`]*)`", r"\1", desc)
    parts = desc.split(" — ", 1)
    return parts[1] if len(parts) == 2 else desc


def card(row):
    folder = row["folder"]
    has_site = os.path.exists(os.path.join(ROOT, folder, "index.html"))
    has_story = os.path.exists(os.path.join(ROOT, folder, "storyboard.html"))
    cat = "스포츠" if "스포츠" in row["category"] else "일반"
    links = []
    if has_site:
        links.append(f'<a class="btn primary" href="{html.escape(folder)}/">웹사이트 열기</a>')
    if has_story:
        links.append(f'<a class="btn" href="{html.escape(folder)}/storyboard.html">스토리보드</a>')
    links.append(f'<a class="btn" href="{REPO}{html.escape(folder)}">GitHub</a>')
    kind = "웹" if has_site else "CLI"
    return f"""    <article class="card" data-category="{cat}" data-site="{'1' if has_site else '0'}">
      <div class="top"><time>{row['date']}</time><span class="tag {'sport' if cat == '스포츠' else 'gen'}">{cat}</span><span class="tag kind">{kind}</span><span class="status">{html.escape(row['status'])}</span></div>
      <h2>{html.escape(project_title(folder))}</h2>
      <p>{html.escape(short_desc(row['desc']))}</p>
      <div class="acc">인수 기준 {html.escape(row['acceptance'])}</div>
      <div class="links">{''.join(links)}</div>
    </article>"""


PAGE = """<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>daily-projects 갤러리</title>
<meta name="description" content="매일 하나씩 만드는 미니 프로젝트 모음">
<style>
  :root {{ --bg:#f4f2ec; --card:#fffdf8; --ink:#1f2328; --muted:#646b73; --line:#ddd7ca; --accent:#e8590c; --sport:#2b8a3e; --gen:#1864ab; }}
  @media (prefers-color-scheme: dark) {{
    :root {{ --bg:#121418; --card:#1c1f24; --ink:#e8eaed; --muted:#9aa1aa; --line:#30353c; --accent:#ff7a33; --sport:#69db7c; --gen:#74c0fc; }}
  }}
  * {{ box-sizing:border-box; }}
  body {{ margin:0; background:var(--bg); color:var(--ink); font-family:system-ui, -apple-system, "Segoe UI", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif; line-height:1.5; }}
  header {{ max-width:1180px; margin:0 auto; padding:28px 16px 6px; }}
  h1 {{ margin:0; font-size:1.7rem; }}
  header p {{ margin:4px 0 12px; color:var(--muted); }}
  .filters {{ display:flex; gap:8px; flex-wrap:wrap; }}
  .filters button {{ font:inherit; font-size:.9rem; border:1px solid var(--line); background:var(--card); color:var(--ink); border-radius:999px; padding:4px 14px; cursor:pointer; }}
  .filters button[aria-pressed="true"] {{ background:var(--ink); color:var(--bg); border-color:var(--ink); }}
  main {{ max-width:1180px; margin:0 auto; padding:16px; display:grid; grid-template-columns:repeat(auto-fill, minmax(300px, 1fr)); gap:14px; }}
  .card {{ background:var(--card); border:1px solid var(--line); border-radius:14px; padding:14px 16px; display:flex; flex-direction:column; gap:6px; min-width:0; }}
  .card[hidden] {{ display:none; }}
  .top {{ display:flex; gap:6px; align-items:center; flex-wrap:wrap; font-size:.8rem; color:var(--muted); }}
  .tag {{ border-radius:999px; padding:0 8px; border:1px solid currentColor; font-weight:600; }}
  .tag.sport {{ color:var(--sport); }} .tag.gen {{ color:var(--gen); }} .tag.kind {{ color:var(--muted); font-weight:500; }}
  .status {{ margin-left:auto; }}
  .card h2 {{ margin:2px 0 0; font-size:1.08rem; line-height:1.35; }}
  .card p {{ margin:0; font-size:.9rem; color:var(--muted); display:-webkit-box; -webkit-line-clamp:4; -webkit-box-orient:vertical; overflow:hidden; overflow-wrap:anywhere; }}
  .acc {{ font-size:.8rem; color:var(--muted); }}
  .links {{ display:flex; gap:6px; flex-wrap:wrap; margin-top:auto; padding-top:6px; }}
  .btn {{ font-size:.85rem; text-decoration:none; color:var(--ink); border:1px solid var(--line); border-radius:8px; padding:4px 10px; }}
  .btn:hover {{ border-color:var(--accent); }}
  .btn.primary {{ background:var(--accent); border-color:var(--accent); color:#fff; font-weight:600; }}
  footer {{ max-width:1180px; margin:0 auto; padding:8px 16px 32px; font-size:.85rem; color:var(--muted); }}
  footer a {{ color:var(--accent); }}
</style>
</head>
<body>
<header>
  <h1>daily-projects 갤러리</h1>
  <p>매일 하나씩 만드는 미니 프로젝트 {count}개 (최신순). "웹사이트 열기"가 있는 프로젝트는 브라우저에서 바로 써 볼 수 있습니다.</p>
  <div class="filters" role="group" aria-label="분류 필터">
    <button data-f="all" aria-pressed="true">전체</button>
    <button data-f="스포츠" aria-pressed="false">스포츠</button>
    <button data-f="일반" aria-pressed="false">일반</button>
    <button data-f="site" aria-pressed="false">웹사이트 있음</button>
  </div>
</header>
<main id="grid">
{cards}
</main>
<footer>
  <a href="https://github.com/jun-yoonsung/daily-projects">GitHub 저장소</a> · 이 페이지는 README.md 표에서 <code>scripts/build_gallery.py</code> 로 생성됩니다.
</footer>
<script>
  (function () {{
    var buttons = document.querySelectorAll('.filters button');
    var cards = document.querySelectorAll('.card');
    buttons.forEach(function (b) {{
      b.addEventListener('click', function () {{
        var f = b.getAttribute('data-f');
        buttons.forEach(function (x) {{ x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); }});
        cards.forEach(function (c) {{
          var show = f === 'all' || (f === 'site' ? c.getAttribute('data-site') === '1' : c.getAttribute('data-category') === f);
          c.hidden = !show;
        }});
      }});
    }});
  }})();
</script>
</body>
</html>
"""


def main():
    with open(os.path.join(ROOT, "README.md"), encoding="utf-8") as f:
        rows = parse_table(f.read())
    if not rows:
        sys.exit("README.md 에서 프로젝트 표를 찾지 못했습니다.")
    rows.sort(key=lambda r: r["folder"], reverse=True)
    out = PAGE.format(count=len(rows), cards="\n".join(card(r) for r in rows))
    with open(os.path.join(ROOT, "index.html"), "w", encoding="utf-8") as f:
        f.write(out)
    print(f"index.html 생성: 프로젝트 {len(rows)}개")


if __name__ == "__main__":
    main()
