"""렌더러: 블록 트리 → HTML. 제목 id(슬러그)·목차·통계·독립 실행형 문서를 담당한다."""
import re
from html import escape, unescape

from .blocks import parse_document
from .inline import InlineParser, attr


def slugify(text):
    """한글 등 유니코드 글자·숫자는 유지하고, 공백은 '-', 나머지 기호는 지운다."""
    s = text.strip().lower()
    s = re.sub(r"[^\w\s-]", "", s)
    s = re.sub(r"\s+", "-", s).strip("-")
    return s or "section"


def plain_text(html_fragment):
    return unescape(re.sub(r"<[^>]*>", "", html_fragment))


class Renderer:
    def __init__(self):
        self.stats = {"links": 0, "images": 0}
        self.inline = InlineParser(self.stats)
        self.slugs = {}
        self.headings = []  # (level, id, 제목 HTML 평문 이스케이프)
        self.words = 0

    def unique_slug(self, text):
        base = slugify(text)
        if base not in self.slugs:
            self.slugs[base] = 0
            return base
        while True:
            self.slugs[base] += 1
            cand = f"{base}-{self.slugs[base]}"
            if cand not in self.slugs:
                self.slugs[cand] = 0
                return cand

    def inl(self, text):
        out = self.inline.render(text)
        self.words += len(plain_text(out).split())
        return out

    def render_blocks(self, blocks, tight=False):
        return "".join(self.render_block(b, tight) for b in blocks)

    def render_block(self, b, tight=False):
        k = b.kind
        if k == "paragraph":
            inner = self.inl(b.text)
            return inner + "\n" if tight else f"<p>{inner}</p>\n"
        if k == "heading":
            inner = self.inl(b.text)
            text = plain_text(inner)
            hid = self.unique_slug(text)
            self.headings.append((b.level, hid, escape(text, quote=False)))
            return f'<h{b.level} id="{attr(hid)}">{inner}</h{b.level}>\n'
        if k == "hr":
            return "<hr />\n"
        if k == "code":
            cls = f' class="language-{attr(b.info)}"' if b.info else ""
            return f"<pre><code{cls}>{escape(b.text, quote=False)}</code></pre>\n"
        if k == "blockquote":
            return "<blockquote>\n" + self.render_blocks(b.children) + "</blockquote>\n"
        if k == "list":
            tag = "ol" if b.ordered else "ul"
            start = f' start="{b.start}"' if b.ordered and b.start != 1 else ""
            cls = ' class="task-list"' if any(it.task is not None for it in b.children) else ""
            items = "".join(self.render_item(it, b.tight) for it in b.children)
            return f"<{tag}{start}{cls}>\n{items}</{tag}>\n"
        if k == "table":
            def cell(tagname, text, align):
                st = f' style="text-align:{align}"' if align else ""
                return f"<{tagname}{st}>{self.inl(text)}</{tagname}>"
            head = "".join(cell("th", t, a) for t, a in zip(b.header, b.aligns))
            body = "".join(
                "<tr>" + "".join(cell("td", t, a) for t, a in zip(row, b.aligns)) + "</tr>\n" for row in b.rows
            )
            tbody = f"<tbody>\n{body}</tbody>\n" if b.rows else ""
            return f"<table>\n<thead>\n<tr>{head}</tr>\n</thead>\n{tbody}</table>\n"
        raise ValueError(f"알 수 없는 블록: {k}")

    def render_item(self, it, tight):
        box = ""
        if it.task is not None:
            box = '<input type="checkbox" disabled' + (' checked' if it.task else "") + " /> "
        inner = self.render_blocks(it.children, tight)
        if tight:
            inner = inner.rstrip("\n")
            # 촘촘한 목록: 첫 문단은 <p> 없이, 뒤따르는 블록은 줄을 바꿔 붙인다
            if it.children and it.children[-1].kind != "paragraph":
                inner += "\n"
            return f"<li>{box}{inner}</li>\n"
        if box and inner.startswith("<p>"):
            inner = "<p>" + box + inner[3:]
            box = ""
        return f"<li>{box}\n{inner}</li>\n" if inner else f"<li>{box}</li>\n"

    def toc_html(self):
        """제목 목록 → 중첩 목차. 상위 제목보다 깊은 제목은 바로 앞 상위 제목의 하위 목록에 들어간다."""
        if not self.headings:
            return ""
        root = {"children": []}
        stack = []
        for lv, hid, text in self.headings:
            node = {"lv": lv, "id": hid, "text": text, "children": []}
            while stack and stack[-1]["lv"] >= lv:
                stack.pop()
            (stack[-1] if stack else root)["children"].append(node)
            stack.append(node)

        def ul(nodes):
            parts = ["<ul>\n"]
            for nd in nodes:
                parts.append(f'<li><a href="#{attr(nd["id"])}">{nd["text"]}</a>')
                if nd["children"]:
                    parts.append("\n" + ul(nd["children"]))
                parts.append("</li>\n")
            parts.append("</ul>\n")
            return "".join(parts)

        return '<nav class="toc">\n' + ul(root["children"]) + "</nav>\n"


def count_blocks(block, counter=None):
    counter = {} if counter is None else counter
    for ch in block.children:
        counter[ch.kind] = counter.get(ch.kind, 0) + 1
        count_blocks(ch, counter)
    return counter


def ast_text(block, depth=0):
    """블록 트리를 들여쓰기 텍스트로."""
    pad = "  " * depth
    k = block.kind
    if k == "list":
        desc = f"list ({'ordered, start=' + str(block.start) if block.ordered else 'bullet'}, {'tight' if block.tight else 'loose'})"
    elif k == "heading":
        desc = f"heading h{block.level} {block.text!r}"
    elif k == "paragraph":
        t = block.text.replace("\n", " ")
        desc = f"paragraph {t[:40]!r}" + ("…" if len(t) > 40 else "")
    elif k == "code":
        lines = block.text.count("\n")
        desc = f"code ({block.info or '-'}) {lines}줄"
    elif k == "item":
        desc = "item" + ("" if block.task is None else f" [{'x' if block.task else ' '}]")
    elif k == "table":
        desc = f"table {len(block.header)}열 × {len(block.rows)}행"
    else:
        desc = k
    lines = [pad + desc]
    for ch in block.children:
        lines.append(ast_text(ch, depth + 1))
    return "\n".join(lines)


def convert(text, toc=False):
    """마크다운 → HTML 조각. toc=True 면 앞에 목차(nav)를 붙인다."""
    html, _ = convert_full(text, toc=toc)
    return html


def convert_full(text, toc=False):
    doc = parse_document(text)
    r = Renderer()
    body = r.render_blocks(doc.children)
    if toc:
        body = r.toc_html() + body
    info = {
        "blocks": count_blocks(doc),
        "headings": len(r.headings),
        "links": r.stats.get("links", 0),
        "images": r.stats.get("images", 0),
        "words": r.words,
        "first_heading": plain_text(r.headings[0][2]) if r.headings else None,
        "doc": doc,
        "toc": r.toc_html(),
    }
    return body, info


STYLE = """
:root { color-scheme: light dark; --bg:#fdfdfc; --ink:#1e2128; --muted:#5f6675; --line:#dde1e8; --accent:#3557c4; --code:#f2f4f8; }
@media (prefers-color-scheme: dark) { :root { --bg:#16181d; --ink:#e4e7ee; --muted:#9aa2b2; --line:#30353f; --accent:#8fa8ff; --code:#22262e; } }
* { box-sizing: border-box; }
body { margin:0; background:var(--bg); color:var(--ink); font:16px/1.7 system-ui, -apple-system, "Segoe UI", "Apple SD Gothic Neo", sans-serif; }
.wrap { max-width: 1040px; margin: 0 auto; padding: 32px 16px 64px; display: grid; grid-template-columns: 220px minmax(0,1fr); gap: 32px; }
.wrap.notoc { grid-template-columns: minmax(0,1fr); max-width: 780px; }
@media (max-width: 760px) { .wrap { grid-template-columns: minmax(0,1fr); } }
nav.toc { position: sticky; top: 16px; align-self: start; font-size: .9rem; border-left: 2px solid var(--line); padding-left: 12px; }
nav.toc ul { list-style: none; margin: 0; padding-left: 12px; }
nav.toc > ul { padding-left: 0; }
nav.toc a { color: var(--muted); text-decoration: none; }
nav.toc a:hover { color: var(--accent); }
h1, h2, h3, h4, h5, h6 { line-height: 1.3; margin: 1.6em 0 .6em; scroll-margin-top: 16px; }
h1 { font-size: 2rem; margin-top: 0; } h2 { font-size: 1.5rem; border-bottom: 1px solid var(--line); padding-bottom: .2em; }
a { color: var(--accent); }
code { font: .9em ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; background: var(--code); padding: .1em .35em; border-radius: 4px; }
pre { background: var(--code); padding: 14px 16px; border-radius: 8px; overflow-x: auto; }
pre code { padding: 0; background: none; }
blockquote { margin: 1em 0; padding: .2em 1em; border-left: 4px solid var(--line); color: var(--muted); }
table { border-collapse: collapse; margin: 1em 0; display: block; overflow-x: auto; }
th, td { border: 1px solid var(--line); padding: 6px 12px; }
th { background: var(--code); }
hr { border: 0; border-top: 1px solid var(--line); margin: 2em 0; }
img { max-width: 100%; }
ul.task-list { list-style: none; padding-left: 1.2em; }
"""


def standalone(text, title=None, toc=False):
    body, info = convert_full(text, toc=False)
    r_toc = info["toc"] if toc else ""
    page_title = title or info["first_heading"] or "문서"
    wrap_cls = "wrap" if r_toc else "wrap notoc"
    html = (
        "<!DOCTYPE html>\n<html lang=\"ko\">\n<head>\n<meta charset=\"utf-8\">\n"
        "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n"
        f"<title>{escape(page_title, quote=False)}</title>\n<style>{STYLE}</style>\n</head>\n<body>\n"
        f"<div class=\"{wrap_cls}\">\n{r_toc}<main>\n{body}</main>\n</div>\n</body>\n</html>\n"
    )
    return html, info
