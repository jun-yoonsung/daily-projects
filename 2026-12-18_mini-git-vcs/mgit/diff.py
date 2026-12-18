"""LCS 기반 최소 줄 diff 와 unified diff 출력."""
import difflib

DP_LIMIT = 4_000_000  # 줄 수 곱이 이보다 크면 difflib 로 대체 (최소 보장 없음)


def diff_ops(a, b):
    """a, b: 줄 리스트 → [(tag, line)], tag ∈ {' ', '-', '+'}. 공통 앞/뒤를 잘라낸 뒤 LCS DP."""
    pre = 0
    while pre < len(a) and pre < len(b) and a[pre] == b[pre]:
        pre += 1
    suf = 0
    while suf < len(a) - pre and suf < len(b) - pre and a[len(a) - 1 - suf] == b[len(b) - 1 - suf]:
        suf += 1
    ma, mb = a[pre:len(a) - suf], b[pre:len(b) - suf]
    ops = [(" ", x) for x in a[:pre]]
    n, m = len(ma), len(mb)
    if n * m > DP_LIMIT:
        sm = difflib.SequenceMatcher(None, ma, mb, autojunk=False)
        for tag, i1, i2, j1, j2 in sm.get_opcodes():
            if tag == "equal":
                ops += [(" ", x) for x in ma[i1:i2]]
            else:
                ops += [("-", x) for x in ma[i1:i2]] + [("+", x) for x in mb[j1:j2]]
    else:
        # L[i][j] = LCS(ma[i:], mb[j:])
        L = [[0] * (m + 1) for _ in range(n + 1)]
        for i in range(n - 1, -1, -1):
            row, nxt, ai = L[i], L[i + 1], ma[i]
            for j in range(m - 1, -1, -1):
                row[j] = nxt[j + 1] + 1 if ai == mb[j] else (nxt[j] if nxt[j] >= row[j + 1] else row[j + 1])
        i = j = 0
        while i < n and j < m:
            if ma[i] == mb[j]:
                ops.append((" ", ma[i])); i += 1; j += 1
            elif L[i + 1][j] >= L[i][j + 1]:
                ops.append(("-", ma[i])); i += 1
            else:
                ops.append(("+", mb[j])); j += 1
        ops += [("-", x) for x in ma[i:]] + [("+", x) for x in mb[j:]]
    ops += [(" ", x) for x in a[len(a) - suf:]]
    return ops


def hunks(ops, context=3):
    """ops → [(a_start, a_len, b_start, b_len, [(tag, line)])] (1부터 시작하는 줄 번호)."""
    changes = [k for k, (t, _) in enumerate(ops) if t != " "]
    if not changes:
        return []
    groups, start, end = [], changes[0], changes[0]
    for k in changes[1:]:
        if k - end - 1 <= 2 * context:
            end = k
        else:
            groups.append((start, end)); start = end = k
    groups.append((start, end))
    # 각 op 의 a/b 위치 미리 계산
    apos, bpos, ai, bi = [], [], 0, 0
    for t, _ in ops:
        apos.append(ai); bpos.append(bi)
        if t != "+":
            ai += 1
        if t != "-":
            bi += 1
    out = []
    for s, e in groups:
        lo, hi = max(0, s - context), min(len(ops), e + context + 1)
        body = ops[lo:hi]
        alen = sum(1 for t, _ in body if t != "+")
        blen = sum(1 for t, _ in body if t != "-")
        astart = apos[lo] + 1 if alen else apos[lo]
        bstart = bpos[lo] + 1 if blen else bpos[lo]
        out.append((astart, alen, bstart, blen, body))
    return out


def _range(start, length):
    return f"{start}" if length == 1 else f"{start},{length}"


def split_lines(data):
    """bytes → (줄 리스트, 마지막 줄 개행 없음 여부)."""
    text = data.decode("utf-8", "replace")
    lines = text.split("\n")
    no_eol = bool(text) and not text.endswith("\n")
    if not no_eol:
        lines.pop()  # 마지막 빈 조각
    return lines, no_eol


def is_binary(data):
    return b"\0" in data[:8000]


def unified(path, old, new, old_label=None, new_label=None, context=3):
    """old/new: bytes 또는 None(없음). 변경 없으면 빈 문자열."""
    if old == new:
        return ""
    a_label = old_label or ("/dev/null" if old is None else f"a/{path}")
    b_label = new_label or ("/dev/null" if new is None else f"b/{path}")
    head = [f"diff --mgit a/{path} b/{path}"]
    if old is None:
        head.append("새 파일")
    elif new is None:
        head.append("삭제된 파일")
    head += [f"--- {a_label}", f"+++ {b_label}"]
    old_b, new_b = old or b"", new or b""
    if is_binary(old_b) or is_binary(new_b):
        return "\n".join(head[:1] + [f"바이너리 파일 {a_label} 와 {b_label} 가 다릅니다"]) + "\n"
    a, a_noeol = split_lines(old_b)
    b, b_noeol = split_lines(new_b)
    # 마지막 줄 개행 여부가 다르면 내용이 다른 줄로 취급되도록 표식을 붙임
    if a_noeol:
        a[-1] = a[-1] + "\0noeol"
    if b_noeol:
        b[-1] = b[-1] + "\0noeol"
    lines = list(head)
    for astart, alen, bstart, blen, body in hunks(diff_ops(a, b), context):
        lines.append(f"@@ -{_range(astart, alen)} +{_range(bstart, blen)} @@")
        for t, x in body:
            if x.endswith("\0noeol"):
                lines.append(t + x[:-6])
                lines.append("\\ 파일 끝에 개행 문자 없음")
            else:
                lines.append(t + x)
    return "\n".join(lines) + "\n"


def apply_patch(old_lines, patch_text):
    """테스트용: unified diff 텍스트를 old_lines 에 적용 (개행 표식 없는 단순 줄 리스트)."""
    out, pos = [], 0
    lines = patch_text.split("\n")
    k = 0
    while k < len(lines):
        ln = lines[k]
        if ln.startswith("@@"):
            a = ln.split(" ")[1][1:]
            astart = int(a.split(",")[0])
            alen = int(a.split(",")[1]) if "," in a else 1
            idx = astart - 1 if alen else astart
            out += old_lines[pos:idx]
            pos = idx
            k += 1
            while k < len(lines) and lines[k][:1] in (" ", "-", "+"):
                t, x = lines[k][0], lines[k][1:]
                if t == " ":
                    assert old_lines[pos] == x, (old_lines[pos], x)
                    out.append(x); pos += 1
                elif t == "-":
                    assert old_lines[pos] == x, (old_lines[pos], x)
                    pos += 1
                else:
                    out.append(x)
                k += 1
            continue
        k += 1
    out += old_lines[pos:]
    return out
