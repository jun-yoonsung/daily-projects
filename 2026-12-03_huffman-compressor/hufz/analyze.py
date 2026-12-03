"""엔트로피·평균 코드 길이·예상 크기 분석."""
import math

from .codes import canonical_codes, code_lengths, code_str, count_freq
from .container import HEADER_FIXED


def byte_label(b: int) -> str:
    if 0x21 <= b <= 0x7E and b != 0x27:
        return "'{}'".format(chr(b))
    return {0x20: "' '", 0x0A: "\\n", 0x0D: "\\r", 0x09: "\\t", 0x27: "\"'\""}.get(b, "\\x{:02x}".format(b))


def analyze_bytes(data: bytes) -> dict:
    n = len(data)
    freq = count_freq(data)
    lengths = code_lengths(freq)
    codes = canonical_codes(lengths)
    total_bits = sum(freq[s] * ln for s, ln in lengths.items())
    entropy = 0.0
    for f in freq:
        if f:
            p = f / n
            entropy -= p * math.log2(p)
    avg = total_bits / n if n else 0.0
    payload = (total_bits + 7) // 8
    header = HEADER_FIXED + 2 * len(lengths)
    predicted = header + payload
    rows = []
    for s in sorted(lengths, key=lambda s: (-freq[s], s)):
        c, ln = codes[s]
        rows.append({
            "byte": s, "label": byte_label(s), "count": freq[s],
            "share": freq[s] / n, "length": ln, "code": code_str(c, ln),
        })
    return {
        "size": n,
        "distinct": len(lengths),
        "entropy": entropy,
        "avg_code_length": avg,
        "efficiency": (entropy / avg) if avg else None,
        "header_bytes": header,
        "payload_bytes": payload,
        "total_bits": total_bits,
        "predicted_size": predicted,
        "ratio": (predicted / n) if n else None,
        "max_code_length": max(lengths.values()) if lengths else 0,
        "symbols": rows,
    }
