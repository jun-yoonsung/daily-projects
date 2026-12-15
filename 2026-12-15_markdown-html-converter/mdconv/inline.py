"""인라인 파서: 문단·제목·표 셀 안의 텍스트를 HTML 로 바꾼다.

1) 왼쪽부터 훑으며 이스케이프·코드 스팬·자동 링크·링크/이미지·줄바꿈을 완성된 조각으로 만들고,
   `*` `_` `~` 연속 구간은 '구분자' 노드로 남긴다.
2) 구분자 스택 알고리즘(CommonMark 단순화판)으로 여는/닫는 구분자를 짝지어 em/strong/del 태그를 붙인다.
"""
import re
import unicodedata
from html import escape

ASCII_PUNCT = set("!\"#$%&'()*+,-./:;<=>?@[\\]^_`{|}~")
AUTOLINK_RE = re.compile(r"<([A-Za-z][A-Za-z0-9+.\-]{1,31}:[^\s<>]*)>")
EMAIL_RE = re.compile(r"<([A-Za-z0-9.!#$%&'*+/=?^_`{|}~\-]+@[A-Za-z0-9](?:[A-Za-z0-9\-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9\-]{0,61}[A-Za-z0-9])?)*)>")
UNSAFE_SCHEMES = ("javascript:", "vbscript:", "data:", "file:")
SAFE_DATA_IMAGE = re.compile(r"^data:image/(png|gif|jpe?g|webp);", re.I)


def is_punct(ch):
    return ch in ASCII_PUNCT or unicodedata.category(ch).startswith("P")


def is_space(ch):
    return ch.isspace()


def safe_url(url, image=False):
    """위험한 스킴의 URL 을 '#' 으로 바꾼다. 제어 문자·공백을 지운 소문자로 판정한다."""
    probe = re.sub(r"[\x00-\x20\x7f]", "", url).lower()
    if probe.startswith(UNSAFE_SCHEMES):
        if image and SAFE_DATA_IMAGE.match(probe):
            return url.strip()
        return "#"
    return url.strip()


def attr(s):
    return escape(s, quote=True)


class Delim:
    __slots__ = ("ch", "count", "can_open", "can_close", "open_tags", "close_tags", "active")

    def __init__(self, ch, count, can_open, can_close):
        self.ch, self.count = ch, count
        self.can_open, self.can_close = can_open, can_close
        self.open_tags, self.close_tags = [], []
        self.active = True

    def render(self):
        return "".join(self.close_tags) + escape(self.ch * self.count) + "".join(self.open_tags)


class InlineParser:
    """stats(dict) 가 주어지면 링크/이미지 수를 센다."""

    def __init__(self, stats=None):
        self.stats = stats if stats is not None else {}

    def bump(self, key):
        self.stats[key] = self.stats.get(key, 0) + 1

    # ------------------------------------------------------------------ 진입점
    def render(self, text, in_link=False):
        nodes = self.scan(text, in_link)
        self.process_emphasis(nodes)
        out = []
        for nd in nodes:
            out.append(nd.render() if isinstance(nd, Delim) else nd)
        return "".join(out)

    # ------------------------------------------------------------------ 1단계: 훑기
    def scan(self, text, in_link):
        nodes = []
        buf = []

        def flush():
            if buf:
                nodes.append(escape("".join(buf), quote=False))
                buf.clear()

        i, n = 0, len(text)
        while i < n:
            c = text[i]
            if c == "\\":
                if i + 1 < n and text[i + 1] in ASCII_PUNCT:
                    buf.append(text[i + 1])
                    i += 2
                    continue
                if i + 1 < n and text[i + 1] == "\n":
                    flush()
                    nodes.append("<br />\n")
                    i += 2
                    continue
                buf.append(c)
                i += 1
                continue
            if c == "`":
                j = i
                while j < n and text[j] == "`":
                    j += 1
                k = j - i
                end = self.find_backticks(text, j, k)
                if end is None:
                    buf.append("`" * k)
                    i = j
                    continue
                code = text[j:end].replace("\n", " ")
                if len(code) >= 2 and code[0] == " " and code[-1] == " " and code.strip(" "):
                    code = code[1:-1]
                flush()
                nodes.append("<code>" + escape(code, quote=False) + "</code>")
                i = end + k
                continue
            if c == "<":
                m = AUTOLINK_RE.match(text, i)
                if m and not in_link:
                    url = m.group(1)
                    flush()
                    nodes.append(f'<a href="{attr(safe_url(url))}">{escape(url, quote=False)}</a>')
                    self.bump("links")
                    i = m.end()
                    continue
                m = EMAIL_RE.match(text, i)
                if m and not in_link:
                    flush()
                    nodes.append(f'<a href="mailto:{attr(m.group(1))}">{escape(m.group(1), quote=False)}</a>')
                    self.bump("links")
                    i = m.end()
                    continue
                buf.append(c)
                i += 1
                continue
            if c == "[" or (c == "!" and i + 1 < n and text[i + 1] == "["):
                image = c == "!"
                res = self.try_link(text, i + (1 if image else 0))
                if res and not (in_link and not image):
                    label, dest, title, end = res
                    flush()
                    if image:
                        alt = re.sub(r"<[^>]*>", "", self.render(label, in_link=True))
                        t = f' title="{attr(title)}"' if title is not None else ""
                        nodes.append(f'<img src="{attr(safe_url(dest, image=True))}" alt="{alt}"{t} />')
                        self.bump("images")
                    else:
                        t = f' title="{attr(title)}"' if title is not None else ""
                        inner = self.render(label, in_link=True)
                        nodes.append(f'<a href="{attr(safe_url(dest))}"{t}>{inner}</a>')
                        self.bump("links")
                    i = end
                    continue
                buf.append(c)
                i += 1
                continue
            if c in "*_~":
                j = i
                while j < n and text[j] == c:
                    j += 1
                before = text[i - 1] if i > 0 else " "
                after = text[j] if j < n else " "
                left = not is_space(after) and (not is_punct(after) or is_space(before) or is_punct(before))
                right = not is_space(before) and (not is_punct(before) or is_space(after) or is_punct(after))
                if c == "_":
                    can_open = left and (not right or is_punct(before))
                    can_close = right and (not left or is_punct(after))
                else:
                    can_open, can_close = left, right
                if c == "~" and j - i != 2:
                    buf.append(text[i:j])
                    i = j
                    continue
                flush()
                nodes.append(Delim(c, j - i, can_open, can_close))
                i = j
                continue
            if c == "\n":
                # 줄 끝 공백 2개 이상 → 강제 줄바꿈, 아니면 부드러운 줄바꿈
                trailing = 0
                while buf and buf[-1] == " ":
                    buf.pop()
                    trailing += 1
                flush()
                nodes.append("<br />\n" if trailing >= 2 else "\n")
                i += 1
                while i < n and text[i] == " ":
                    i += 1
                continue
            buf.append(c)
            i += 1
        flush()
        return nodes

    @staticmethod
    def find_backticks(text, start, k):
        """start 이후에서 정확히 k 개짜리 백틱 연속 구간의 시작 위치."""
        i, n = start, len(text)
        while i < n:
            if text[i] == "`":
                j = i
                while j < n and text[j] == "`":
                    j += 1
                if j - i == k:
                    return i
                i = j
            else:
                i += 1
        return None

    def try_link(self, text, i):
        """text[i] == '[' 에서 [label](dest "title") 를 찾는다. 실패하면 None."""
        n = len(text)
        depth, j = 0, i
        while j < n:
            ch = text[j]
            if ch == "\\":
                j += 2
                continue
            if ch == "`":
                k = j
                while k < n and text[k] == "`":
                    k += 1
                end = self.find_backticks(text, k, k - j)
                j = end + (k - j) if end is not None else k
                continue
            if ch == "[":
                depth += 1
            elif ch == "]":
                depth -= 1
                if depth == 0:
                    break
            j += 1
        if j >= n or text[j] != "]" or j + 1 >= n or text[j + 1] != "(":
            return None
        label = text[i + 1 : j]
        p = j + 2
        while p < n and text[p] in " \t\n":
            p += 1
        # 목적지
        if p < n and text[p] == "<":
            q = text.find(">", p)
            if q == -1 or "\n" in text[p:q]:
                return None
            dest = text[p + 1 : q]
            p = q + 1
        else:
            start, paren = p, 0
            while p < n:
                ch = text[p]
                if ch == "\\" and p + 1 < n:
                    p += 2
                    continue
                if ch.isspace() or ord(ch) < 0x20:
                    break
                if ch == "(":
                    paren += 1
                elif ch == ")":
                    if paren == 0:
                        break
                    paren -= 1
                p += 1
            if paren != 0:
                return None
            dest = re.sub(r"\\([!-/:-@\[-`{-~])", r"\1", text[start:p])
        # 제목
        title = None
        q = p
        while q < n and text[q] in " \t\n":
            q += 1
        if q < n and q > p and text[q] in "\"'(":
            close = ")" if text[q] == "(" else text[q]
            r = q + 1
            while r < n and text[r] != close:
                if text[r] == "\\":
                    r += 1
                r += 1
            if r >= n:
                return None
            title = re.sub(r"\\([!-/:-@\[-`{-~])", r"\1", text[q + 1 : r])
            q = r + 1
            while q < n and text[q] in " \t\n":
                q += 1
        if q >= n or text[q] != ")":
            return None
        return label, dest, title, q + 1

    # ------------------------------------------------------------------ 2단계: 강조 처리
    @staticmethod
    def process_emphasis(nodes):
        delims = [nd for nd in nodes if isinstance(nd, Delim)]
        for ci, closer in enumerate(delims):
            if not closer.can_close:
                continue
            while closer.count > 0 and closer.active:
                opener = None
                for oi in range(ci - 1, -1, -1):
                    cand = delims[oi]
                    if cand.active and cand.can_open and cand.ch == closer.ch and cand.count > 0:
                        if cand.ch == "~" and (cand.count != 2 or closer.count != 2):
                            continue
                        opener = (oi, cand)
                        break
                if opener is None:
                    break
                oi, op = opener
                use = 2 if (op.count >= 2 and closer.count >= 2) else 1
                tag = "del" if closer.ch == "~" else ("strong" if use == 2 else "em")
                op.count -= use
                closer.count -= use
                op.open_tags.insert(0, f"<{tag}>")
                closer.close_tags.append(f"</{tag}>")
                # 사이에 있는 구분자는 더 이상 짝지을 수 없다(글자로 남는다)
                for mid in delims[oi + 1 : ci]:
                    mid.active = False
                if op.count == 0:
                    op.active = False
