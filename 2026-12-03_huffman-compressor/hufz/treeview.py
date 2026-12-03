"""정규 코드를 이진 트리로 다시 세워 ASCII 로 그린다."""
from .analyze import byte_label
from .textfmt import ljust, rjust
from .codes import canonical_codes, code_lengths, code_str, count_freq


def build_code_tree(codes: dict, freq):
    """codes(심볼→(값,길이))로 트라이를 만든다. 노드: {'w':가중치, 'sym':심볼|None, 0:자식, 1:자식}."""
    root = {"w": 0, "sym": None}
    for sym, (c, ln) in codes.items():
        node = root
        node["w"] += freq[sym]
        for bit in code_str(c, ln):
            b = int(bit)
            if b not in node:
                node[b] = {"w": 0, "sym": None}
            node = node[b]
            node["w"] += freq[sym]
        node["sym"] = sym
    return root


def render_tree(data: bytes) -> str:
    freq = count_freq(data)
    lengths = code_lengths(freq)
    codes = canonical_codes(lengths)
    if not codes:
        return "(빈 입력: 트리가 없습니다)"
    root = build_code_tree(codes, freq)
    lines = ["({})".format(root["w"])]

    def walk(node, prefix):
        kids = [b for b in (0, 1) if b in node]
        for i, b in enumerate(kids):
            child = node[b]
            last = i == len(kids) - 1
            branch = "└─{}─ ".format(b) if last else "├─{}─ ".format(b)
            if child["sym"] is not None and 0 not in child and 1 not in child:
                lines.append("{}{}{} ({})".format(prefix, branch, byte_label(child["sym"]), child["w"]))
            else:
                lines.append("{}{}({})".format(prefix, branch, child["w"]))
                walk(child, prefix + ("    " if last else "│   "))

    walk(root, "")
    lines.append("")
    lines.append(ljust("문자", 8) + rjust("빈도", 6) + "  코드")
    total = 0
    for sym in sorted(codes, key=lambda s: (codes[s][1], -freq[s], s)):
        c, ln = codes[sym]
        total += freq[sym] * ln
        lines.append(ljust(byte_label(sym), 8) + rjust(freq[sym], 6) + "  " + code_str(c, ln))
    lines.append("총 {} 비트 (원본 {} 비트)".format(total, len(data) * 8))
    return "\n".join(lines)
