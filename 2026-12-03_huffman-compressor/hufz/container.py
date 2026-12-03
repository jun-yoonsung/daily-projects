"""`.huf` 컨테이너 압축/해제."""
import struct
import zlib

from .bitio import BitWriter
from .codes import canonical_codes, code_lengths, count_freq, kraft_sum_num, Decoder
from .errors import HufError

MAGIC = b"HUFZ"
VERSION = 1
_FIXED = struct.Struct(">4sBQIH")
HEADER_FIXED = _FIXED.size  # 19


def compress_bytes(data: bytes) -> bytes:
    freq = count_freq(data)
    lengths = code_lengths(freq)
    if any(ln > 255 for ln in lengths.values()):  # 이론상 256심볼에서는 발생하지 않음
        raise HufError("코드 길이가 255를 넘었습니다.")
    codes = canonical_codes(lengths)
    header = bytearray(_FIXED.pack(MAGIC, VERSION, len(data), zlib.crc32(data) & 0xFFFFFFFF, len(lengths)))
    for sym in sorted(lengths):
        header += bytes((sym, lengths[sym]))
    w = BitWriter()
    table = [codes.get(i, (0, 0)) for i in range(256)]
    write = w.write
    for b in data:
        c, ln = table[b]
        write(c, ln)
    return bytes(header) + w.getvalue()


def read_header(blob: bytes):
    """헤더를 검증해 (원본 크기, CRC32, lengths, 비트열 시작 오프셋)을 돌려준다."""
    if len(blob) < 4 or blob[:4] != MAGIC:
        raise HufError("허프만 압축 파일이 아닙니다 (매직 넘버 'HUFZ' 불일치).")
    if len(blob) < HEADER_FIXED:
        raise HufError("파일이 잘렸습니다: 헤더가 불완전합니다.")
    magic, version, size, crc, n = _FIXED.unpack_from(blob, 0)
    if version != VERSION:
        raise HufError("지원하지 않는 형식 버전입니다: {} (지원: {}).".format(version, VERSION))
    if n > 256:
        raise HufError("헤더 손상: 심볼 수 {}는 256을 넘을 수 없습니다.".format(n))
    end = HEADER_FIXED + 2 * n
    if len(blob) < end:
        raise HufError("파일이 잘렸습니다: 코드 길이 표가 불완전합니다.")
    lengths = {}
    prev = -1
    for i in range(n):
        sym, ln = blob[HEADER_FIXED + 2 * i], blob[HEADER_FIXED + 2 * i + 1]
        if sym <= prev:
            raise HufError("헤더 손상: 심볼이 오름차순이 아닙니다.")
        if ln == 0:
            raise HufError("헤더 손상: 코드 길이 0.")
        lengths[sym] = ln
        prev = sym
    if (n == 0) != (size == 0):
        raise HufError("헤더 손상: 원본 크기와 심볼 수가 맞지 않습니다.")
    if n == 1:
        if next(iter(lengths.values())) != 1:
            raise HufError("헤더 손상: 단일 심볼의 코드 길이는 1이어야 합니다.")
    elif n > 1:
        num, L = kraft_sum_num(lengths)
        if num != (1 << L):
            raise HufError("헤더 손상: 코드 길이 표가 올바른 허프만 코드가 아닙니다.")
    return size, crc, lengths, end


def decompress_bytes(blob: bytes) -> bytes:
    size, crc, lengths, start = read_header(blob)
    payload = blob[start:]
    if size == 0:
        if payload:
            raise HufError("파일 손상: 빈 원본인데 비트열이 있습니다.")
        return b""
    dec = Decoder(lengths)
    symbols, count, first_code, first_index, max_len = (
        dec.symbols, dec.count, dec.first_code, dec.first_index, dec.max_len)
    out = bytearray()
    total_bits = len(payload) * 8
    pos = 0
    code = 0
    ln = 0
    # 바이트 단위로 돌며 비트를 하나씩 소비 (BitReader 보다 빠른 인라인 루프)
    for byte in payload:
        for shift in range(7, -1, -1):
            code = (code << 1) | ((byte >> shift) & 1)
            ln += 1
            pos += 1
            offset = code - first_code[ln]
            if offset < count[ln]:
                out.append(symbols[first_index[ln] + offset])
                if len(out) == size:
                    break
                code = 0
                ln = 0
            elif ln >= max_len:
                raise HufError("파일 손상: 올바르지 않은 코드가 비트열에 있습니다.")
        if len(out) == size:
            break
    if len(out) < size:
        raise HufError("파일이 잘렸습니다: 비트열이 원본 크기({} 바이트)보다 짧습니다.".format(size))
    used_bytes = (pos + 7) // 8
    if used_bytes != len(payload):
        raise HufError("파일 손상: 비트열 뒤에 불필요한 데이터가 {} 바이트 있습니다.".format(len(payload) - used_bytes))
    if pos % 8 and (payload[-1] & ((1 << (8 - pos % 8)) - 1)):
        raise HufError("파일 손상: 마지막 바이트의 패딩 비트가 0이 아닙니다.")
    actual = zlib.crc32(out) & 0xFFFFFFFF
    if actual != crc:
        raise HufError("CRC32 불일치 (기대 {:08x}, 실제 {:08x}): 파일이 손상되었습니다.".format(crc, actual))
    return bytes(out)
