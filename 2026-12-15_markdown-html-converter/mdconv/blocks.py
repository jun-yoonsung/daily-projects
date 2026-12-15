"""블록 파서: 마크다운 텍스트를 줄 단위로 읽어 블록 트리(Block)를 만든다.

컨테이너(인용문·목록 항목)는 해당 줄들의 접두어를 벗겨 낸 뒤 재귀적으로 다시 파싱한다.
"""
import re

FENCE_RE = re.compile(r"^( {0,3})(`{3,}|~{3,})(.*)$")
HEADING_RE = re.compile(r"^ {0,3}(#{1,6})(?:[ \t]+(.*?))?[ \t]*$")
HR_RE = re.compile(r"^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$")
QUOTE_RE = re.compile(r"^ {0,3}> ?")
LIST_RE = re.compile(r"^( {0,3})([-*+]|\d{1,9}[.)])(?=[ \t]|$)([ \t]*)(.*)$")
TABLE_DELIM_RE = re.compile(r"^ {0,3}\|?[ \t]*:?-+:?[ \t]*(\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$")
TASK_RE = re.compile(r"^\[([ xX])\](?=[ \t]|$)[ \t]?")


class Block:
    """블록 트리 노드. kind 에 따라 필요한 속성만 쓴다."""

    def __init__(self, kind, **attrs):
        self.kind = kind
        self.children = []
        self.text = ""
        self.__dict__.update(attrs)

    def __repr__(self):
        return f"Block({self.kind!r}, children={len(self.children)})"


def is_blank(line):
    return line.strip() == ""


def split_table_row(line):
    """표 한 줄을 셀 목록으로 나눈다. '\\|' 는 셀 구분자가 아니다."""
    s = line.strip()
    if s.startswith("|"):
        s = s[1:]
    if s.endswith("|") and not s.endswith("\\|"):
        s = s[:-1]
    cells, cur, i = [], [], 0
    while i < len(s):
        c = s[i]
        if c == "\\" and i + 1 < len(s) and s[i + 1] == "|":
            cur.append("|")
            i += 2
            continue
        if c == "|":
            cells.append("".join(cur).strip())
            cur = []
        else:
            cur.append(c)
        i += 1
    cells.append("".join(cur).strip())
    return cells


def table_aligns(delim_line):
    aligns = []
    for cell in split_table_row(delim_line):
        left, right = cell.startswith(":"), cell.endswith(":")
        aligns.append("center" if left and right else "left" if left else "right" if right else None)
    return aligns


def is_table_start(lines, i):
    if i + 1 >= len(lines) or "|" not in lines[i]:
        return False
    if not TABLE_DELIM_RE.match(lines[i + 1]) or "-" not in lines[i + 1]:
        return False
    if "|" not in lines[i + 1] and "|" not in lines[i].strip().strip("|"):
        return False
    return len(split_table_row(lines[i])) == len(split_table_row(lines[i + 1]))


def list_marker(line):
    """목록 항목 시작이면 (ordered, 기호, 시작 번호, 내용 시작 열, 첫 줄 내용) 을 돌려준다."""
    m = LIST_RE.match(line)
    if not m:
        return None
    indent, marker, spaces, rest = m.groups()
    if HR_RE.match(line):
        return None
    ordered = marker[-1] in ".)"
    if rest == "":
        width = len(indent) + len(marker) + 1
    elif len(spaces) > 4:  # 5칸 이상이면 1칸 + 들여쓴 내용으로 본다
        width = len(indent) + len(marker) + 1
        rest = spaces[1:] + rest
    else:
        width = len(indent) + len(marker) + len(spaces)
    start = int(marker[:-1]) if ordered else None
    kind = marker[-1] if ordered else marker
    return ordered, kind, start, width, rest


def starts_block(line, lines=None, i=None):
    """문단을 끊는 블록 시작 줄인지."""
    if FENCE_RE.match(line) or HR_RE.match(line) or QUOTE_RE.match(line):
        return True
    if HEADING_RE.match(line):
        return True
    lm = list_marker(line)
    if lm and lm[4].strip():
        return True
    if lines is not None and is_table_start(lines, i):
        return True
    return False


def strip_indent(line, n):
    """앞의 공백을 최대 n 칸 벗긴다."""
    k = 0
    while k < n and k < len(line) and line[k] == " ":
        k += 1
    return line[k:]


def parse_document(text):
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    lines = [ln.expandtabs(4) for ln in text.split("\n")]
    doc = Block("document")
    doc.children, _ = parse_blocks(lines)
    return doc


def parse_blocks(lines):
    """줄 목록 → (블록 목록, 최상위 블록 사이에 빈 줄이 있었는지)."""
    blocks = []
    blank_between = False
    pending_blank = False
    i, n = 0, len(lines)
    while i < n:
        line = lines[i]
        if is_blank(line):
            pending_blank = bool(blocks)
            i += 1
            continue
        if pending_blank:
            blank_between = True
            pending_blank = False

        m = FENCE_RE.match(line)
        if m and not (m.group(2)[0] == "`" and "`" in m.group(3)):
            indent, fence, info = len(m.group(1)), m.group(2), m.group(3).strip()
            body = []
            i += 1
            close_re = re.compile(r"^ {0,3}" + re.escape(fence[0]) + "{" + str(len(fence)) + r",}[ \t]*$")
            while i < n and not close_re.match(lines[i]):
                body.append(strip_indent(lines[i], indent))
                i += 1
            i += 1  # 닫는 펜스(없으면 문서 끝)
            blk = Block("code", info=info.split()[0] if info else "")
            blk.text = "\n".join(body) + ("\n" if body else "")
            blocks.append(blk)
            continue

        m = HEADING_RE.match(line)
        if m:
            content = m.group(2) or ""
            content = re.sub(r"(?:^|[ \t]+)#+[ \t]*$", "", content).strip()
            blk = Block("heading", level=len(m.group(1)))
            blk.text = content
            blocks.append(blk)
            i += 1
            continue

        if HR_RE.match(line):
            blocks.append(Block("hr"))
            i += 1
            continue

        if QUOTE_RE.match(line):
            inner = []
            while i < n:
                cur = lines[i]
                if QUOTE_RE.match(cur):
                    inner.append(QUOTE_RE.sub("", cur, count=1))
                elif inner and not is_blank(cur) and not is_blank(inner[-1]) and not starts_block(cur):
                    inner.append(cur)  # 지연 연속 줄(문단 이어 쓰기)
                else:
                    break
                i += 1
            blk = Block("blockquote")
            blk.children, _ = parse_blocks(inner)
            blocks.append(blk)
            continue

        lm = list_marker(line)
        if lm:
            i = parse_list(lines, i, blocks)
            continue

        if is_table_start(lines, i):
            header = split_table_row(lines[i])
            aligns = table_aligns(lines[i + 1])
            rows = []
            i += 2
            while i < n and not is_blank(lines[i]) and "|" in lines[i] and not (
                QUOTE_RE.match(lines[i]) or FENCE_RE.match(lines[i])
            ):
                cells = split_table_row(lines[i])
                cells = (cells + [""] * len(header))[: len(header)]
                rows.append(cells)
                i += 1
            blocks.append(Block("table", header=header, aligns=aligns, rows=rows))
            continue

        # 문단
        para = [line]
        i += 1
        while i < n and not is_blank(lines[i]) and not starts_block(lines[i], lines, i):
            para.append(lines[i])
            i += 1
        blk = Block("paragraph")
        # 각 줄 앞 공백은 제거, 줄 끝 공백은 강제 줄바꿈 판정을 위해 유지(문단 끝만 제거)
        blk.text = "\n".join([para[0].lstrip()] + [ln.lstrip() for ln in para[1:]]).rstrip()
        blocks.append(blk)
    return blocks, blank_between


def parse_list(lines, i, blocks):
    """lines[i] 에서 시작하는 목록 하나를 파싱해 blocks 에 붙이고 다음 줄 번호를 돌려준다."""
    n = len(lines)
    ordered, kind, start, _, _ = list_marker(lines[i])
    lst = Block("list", ordered=ordered, start=start, tight=True)
    loose = False
    while i < n:
        lm = list_marker(lines[i])
        if not lm or lm[0] != ordered or lm[1] != kind:
            break
        _, _, _, width, first = lm
        item_lines = [first]
        i += 1
        while i < n:
            cur = lines[i]
            if is_blank(cur):
                item_lines.append("")
                i += 1
                continue
            indent = len(cur) - len(cur.lstrip(" "))
            if indent >= width:
                item_lines.append(cur[width:])
                i += 1
                continue
            # 들여쓰기가 모자란 줄: 바로 앞이 문단 줄이면 지연 연속, 아니면 항목 끝
            if item_lines and not is_blank(item_lines[-1]) and not starts_block(cur):
                prev_is_para = not FENCE_RE.match(item_lines[-1])
                if prev_is_para:
                    item_lines.append(cur.lstrip())
                    i += 1
                    continue
            break
        # 항목 끝의 빈 줄은 항목 사이 빈 줄
        trailing = 0
        while len(item_lines) > 1 and is_blank(item_lines[-1]):  # 첫 줄(마커 줄)은 빼지 않는다
            item_lines.pop()
            trailing += 1
        item = Block("item", task=None)
        if item_lines:
            tm = TASK_RE.match(item_lines[0])
            if tm and (len(item_lines[0]) > tm.end() or len(item_lines) > 1):
                item.task = tm.group(1).lower() == "x"
                item_lines[0] = item_lines[0][tm.end():]
        item.children, gap = parse_blocks(item_lines)
        if gap:
            loose = True
        lst.children.append(item)
        if trailing:
            nxt = list_marker(lines[i]) if i < n else None
            if nxt and nxt[0] == ordered and nxt[1] == kind:
                loose = True
            else:
                # 빈 줄 뒤에 같은 종류의 항목이 없으면 목록 끝. 빈 줄은 상위에서 다시 센다.
                i -= trailing
                break
    lst.tight = not loose
    blocks.append(lst)
    return i
