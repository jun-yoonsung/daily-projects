"""빈도 계산, 허프만 코드 길이, 정규(canonical) 코드 할당."""
import heapq


def count_freq(data: bytes) -> list:
    """길이 256 빈도 배열."""
    freq = [0] * 256
    for b in data:
        freq[b] += 1
    return freq


def build_tree(freq):
    """허프만 트리를 만든다.

    노드: 잎 = int(심볼), 내부 = (왼쪽, 오른쪽) 튜플.
    동률은 (가중치, 생성 순서)로 깨므로 결과가 항상 같다(잎은 심볼 오름차순으로 먼저 생성).
    반환: (루트, 전체 가중치). 심볼이 없으면 (None, 0).
    """
    if isinstance(freq, dict):
        items = sorted((s, w) for s, w in freq.items() if w > 0)
    else:
        items = [(s, w) for s, w in enumerate(freq) if w > 0]
    if not items:
        return None, 0
    heap = []
    order = 0
    for s, w in items:
        heap.append((w, order, s))
        order += 1
    heapq.heapify(heap)
    while len(heap) > 1:
        w1, _, n1 = heapq.heappop(heap)
        w2, _, n2 = heapq.heappop(heap)
        heapq.heappush(heap, (w1 + w2, order, (n1, n2)))
        order += 1
    w, _, root = heap[0]
    return root, w


def code_lengths(freq) -> dict:
    """심볼 → 코드 길이. 심볼이 1종이면 길이 1."""
    root, _ = build_tree(freq)
    if root is None:
        return {}
    if isinstance(root, int):
        return {root: 1}
    lengths = {}
    stack = [(root, 0)]
    while stack:
        node, depth = stack.pop()
        if isinstance(node, int):
            lengths[node] = depth
        else:
            stack.append((node[0], depth + 1))
            stack.append((node[1], depth + 1))
    return lengths


def canonical_codes(lengths: dict) -> dict:
    """심볼 → (코드 값, 길이). (길이, 심볼) 오름차순으로 연속 할당."""
    codes = {}
    code = 0
    prev_len = 0
    for sym, ln in sorted(lengths.items(), key=lambda kv: (kv[1], kv[0])):
        if ln <= 0:
            raise ValueError("코드 길이는 1 이상이어야 합니다")
        code <<= (ln - prev_len)
        codes[sym] = (code, ln)
        code += 1
        prev_len = ln
    return codes


def code_str(code: int, length: int) -> str:
    return format(code, "0{}b".format(length)) if length else ""


def kraft_sum_num(lengths: dict, max_len: int = None):
    """크래프트 합을 정수 분자로 반환: Σ 2^(L-len), L=max_len. (분자, L)."""
    if not lengths:
        return 0, 0
    L = max_len or max(lengths.values())
    return sum(1 << (L - ln) for ln in lengths.values()), L


class Decoder:
    """정규 코드 디코딩 테이블 (길이별 첫 코드·첫 인덱스·개수)."""

    def __init__(self, lengths: dict):
        self.symbols = [s for s, _ in sorted(lengths.items(), key=lambda kv: (kv[1], kv[0]))]
        self.max_len = max(lengths.values()) if lengths else 0
        count = [0] * (self.max_len + 2)
        for ln in lengths.values():
            count[ln] += 1
        self.count = count
        self.first_code = [0] * (self.max_len + 2)
        self.first_index = [0] * (self.max_len + 2)
        code = 0
        index = 0
        for ln in range(1, self.max_len + 1):
            self.first_code[ln] = code
            self.first_index[ln] = index
            code = (code + count[ln]) << 1
            index += count[ln]
