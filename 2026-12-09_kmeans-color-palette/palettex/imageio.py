"""PNG / PPM 읽기와 PNG 쓰기 (표준 라이브러리만 사용)."""
import struct
import zlib

PNG_SIG = b"\x89PNG\r\n\x1a\n"


class ImageError(Exception):
    """이미지를 읽거나 쓸 수 없을 때 (한국어 메시지)."""


class Image:
    """RGB 픽셀 목록과 선택적 알파 목록을 가진 단순 이미지."""

    __slots__ = ("width", "height", "pixels", "alpha")

    def __init__(self, width, height, pixels, alpha=None):
        if len(pixels) != width * height:
            raise ValueError("픽셀 수가 크기와 맞지 않습니다")
        if alpha is not None and len(alpha) != width * height:
            raise ValueError("알파 수가 크기와 맞지 않습니다")
        self.width = width
        self.height = height
        self.pixels = pixels  # list[tuple[int,int,int]]
        self.alpha = alpha    # list[int] | None

    def unique_colors(self):
        return len(set(self.pixels))


# ---------------------------------------------------------------- 읽기

def read_image(path):
    try:
        with open(path, "rb") as f:
            data = f.read()
    except FileNotFoundError:
        raise ImageError(f"파일을 찾을 수 없습니다: {path}")
    except IsADirectoryError:
        raise ImageError(f"파일이 아니라 폴더입니다: {path}")
    except OSError as e:
        raise ImageError(f"파일을 열 수 없습니다: {path} ({e.strerror})")
    if data.startswith(PNG_SIG):
        return decode_png(data)
    if data[:2] in (b"P3", b"P6"):
        return decode_ppm(data)
    raise ImageError(f"지원하지 않는 이미지 형식입니다 (PNG 또는 PPM 만 가능): {path}")


def _paeth(a, b, c):
    p = a + b - c
    pa = abs(p - a)
    pb = abs(p - b)
    pc = abs(p - c)
    if pa <= pb and pa <= pc:
        return a
    if pb <= pc:
        return b
    return c


def _unfilter(raw, width, height, bpp):
    stride = width * bpp
    expected = height * (stride + 1)
    if len(raw) < expected:
        raise ImageError("PNG 이미지 데이터가 잘렸습니다 (IDAT 길이 부족)")
    out = bytearray(height * stride)
    prev = bytearray(stride)
    pos = 0
    for y in range(height):
        ftype = raw[pos]
        line = bytearray(raw[pos + 1:pos + 1 + stride])
        pos += stride + 1
        if ftype == 0:
            pass
        elif ftype == 1:
            for i in range(bpp, stride):
                line[i] = (line[i] + line[i - bpp]) & 0xFF
        elif ftype == 2:
            for i in range(stride):
                line[i] = (line[i] + prev[i]) & 0xFF
        elif ftype == 3:
            for i in range(stride):
                left = line[i - bpp] if i >= bpp else 0
                line[i] = (line[i] + ((left + prev[i]) >> 1)) & 0xFF
        elif ftype == 4:
            for i in range(stride):
                left = line[i - bpp] if i >= bpp else 0
                upleft = prev[i - bpp] if i >= bpp else 0
                line[i] = (line[i] + _paeth(left, prev[i], upleft)) & 0xFF
        else:
            raise ImageError(f"PNG 필터 유형이 잘못되었습니다: {ftype} ({y}번째 줄)")
        out[y * stride:(y + 1) * stride] = line
        prev = line
    return out


def decode_png(data):
    pos = len(PNG_SIG)
    ihdr = None
    idat = bytearray()
    seen_iend = False
    while pos < len(data):
        if pos + 8 > len(data):
            raise ImageError("PNG 청크 헤더가 잘렸습니다")
        length, ctype = struct.unpack(">I4s", data[pos:pos + 8])
        body = data[pos + 8:pos + 8 + length]
        if len(body) != length or pos + 12 + length > len(data):
            raise ImageError(f"PNG 청크가 잘렸습니다: {ctype.decode('latin-1')}")
        (crc,) = struct.unpack(">I", data[pos + 8 + length:pos + 12 + length])
        if zlib.crc32(ctype + body) & 0xFFFFFFFF != crc:
            raise ImageError(f"PNG 청크 CRC 가 맞지 않습니다 (파일 손상): {ctype.decode('latin-1')}")
        pos += 12 + length
        if ctype == b"IHDR":
            ihdr = struct.unpack(">IIBBBBB", body)
        elif ctype == b"IDAT":
            idat += body
        elif ctype == b"IEND":
            seen_iend = True
            break
    if ihdr is None:
        raise ImageError("PNG 에 IHDR 청크가 없습니다")
    if not seen_iend:
        raise ImageError("PNG 에 IEND 청크가 없습니다 (파일이 잘렸을 수 있음)")
    width, height, depth, ctype_, comp, filt, interlace = ihdr
    if width == 0 or height == 0:
        raise ImageError("PNG 크기가 0 입니다")
    if ctype_ == 3:
        raise ImageError("팔레트(인덱스 색) PNG 는 지원하지 않습니다 (컬러 타입 3)")
    channels = {0: 1, 2: 3, 4: 2, 6: 4}.get(ctype_)
    if channels is None:
        raise ImageError(f"알 수 없는 PNG 컬러 타입입니다: {ctype_}")
    if depth != 8:
        raise ImageError(f"8비트 PNG 만 지원합니다 (이 파일은 {depth}비트)")
    if interlace != 0:
        raise ImageError("인터레이스(Adam7) PNG 는 지원하지 않습니다")
    if comp != 0 or filt != 0:
        raise ImageError("알 수 없는 PNG 압축/필터 방식입니다")
    try:
        raw = zlib.decompress(bytes(idat))
    except zlib.error:
        raise ImageError("PNG 이미지 데이터 압축을 풀 수 없습니다 (파일 손상)")
    buf = _unfilter(raw, width, height, channels)
    n = width * height
    if channels == 3:
        pixels = list(zip(buf[0::3], buf[1::3], buf[2::3]))
        alpha = None
    elif channels == 4:
        pixels = list(zip(buf[0::4], buf[1::4], buf[2::4]))
        alpha = list(buf[3::4])
    elif channels == 1:
        pixels = [(v, v, v) for v in buf]
        alpha = None
    else:
        g = buf[0::2]
        pixels = [(v, v, v) for v in g]
        alpha = list(buf[1::2])
    assert len(pixels) == n
    return Image(width, height, pixels, alpha)


def _ppm_tokens(data):
    """PPM 헤더 토큰 4개(매직, 너비, 높이, 최댓값)와 본문 시작 위치."""
    tokens = []
    i = 0
    n = len(data)
    while len(tokens) < 4:
        while i < n and data[i:i + 1].isspace():
            i += 1
        if i < n and data[i:i + 1] == b"#":
            while i < n and data[i:i + 1] not in (b"\n", b"\r"):
                i += 1
            continue
        if i >= n:
            raise ImageError("PPM 헤더가 잘렸습니다")
        j = i
        while j < n and not data[j:j + 1].isspace() and data[j:j + 1] != b"#":
            j += 1
        tokens.append(data[i:j])
        i = j
    return tokens, i + 1  # 최댓값 뒤 공백 한 글자


def decode_ppm(data):
    tokens, body_start = _ppm_tokens(data)
    magic = tokens[0]
    try:
        width, height, maxval = (int(t) for t in tokens[1:4])
    except ValueError:
        raise ImageError("PPM 헤더의 크기/최댓값이 숫자가 아닙니다")
    if width <= 0 or height <= 0:
        raise ImageError("PPM 크기가 0 이하입니다")
    if not 0 < maxval < 256:
        raise ImageError(f"8비트 PPM 만 지원합니다 (최댓값 {maxval})")
    n = width * height
    if magic == b"P6":
        body = data[body_start:body_start + 3 * n]
        if len(body) < 3 * n:
            raise ImageError("PPM 픽셀 데이터가 잘렸습니다")
        vals = list(body)
    else:
        text = data[body_start - 1:].decode("ascii", "replace")
        vals = []
        for line in text.splitlines():
            line = line.split("#", 1)[0]
            for tok in line.split():
                try:
                    vals.append(int(tok))
                except ValueError:
                    raise ImageError(f"PPM 값이 숫자가 아닙니다: {tok!r}")
        if len(vals) < 3 * n:
            raise ImageError("PPM 픽셀 데이터가 잘렸습니다")
        vals = vals[:3 * n]
        if any(v < 0 or v > maxval for v in vals):
            raise ImageError("PPM 값이 0..최댓값 범위를 벗어났습니다")
    if maxval != 255:
        vals = [(v * 255 + maxval // 2) // maxval for v in vals]
    pixels = list(zip(vals[0::3], vals[1::3], vals[2::3]))
    return Image(width, height, pixels, None)


# ---------------------------------------------------------------- 쓰기

def _chunk(ctype, body):
    return (struct.pack(">I", len(body)) + ctype + body
            + struct.pack(">I", zlib.crc32(ctype + body) & 0xFFFFFFFF))


def _filter_line(ftype, line, prev, bpp):
    n = len(line)
    out = bytearray(n)
    if ftype == 0:
        return bytearray(line)
    for i in range(n):
        left = line[i - bpp] if i >= bpp else 0
        up = prev[i]
        upleft = prev[i - bpp] if i >= bpp else 0
        if ftype == 1:
            p = left
        elif ftype == 2:
            p = up
        elif ftype == 3:
            p = (left + up) >> 1
        else:
            p = _paeth(left, up, upleft)
        out[i] = (line[i] - p) & 0xFF
    return out


def encode_png_raw(width, height, buf, color_type, filters=None):
    """원시 바이트(buf)를 PNG 로 만든다. filters: 줄별 필터 번호 목록, None 이면 적응형."""
    channels = {0: 1, 2: 3, 4: 2, 6: 4}[color_type]
    stride = width * channels
    prev = bytearray(stride)
    out = bytearray()
    for y in range(height):
        line = buf[y * stride:(y + 1) * stride]
        if filters is not None:
            ft = filters[y]
            fl = _filter_line(ft, line, prev, channels)
        else:
            best = None
            for ft in (0, 1, 2, 4):
                cand = _filter_line(ft, line, prev, channels)
                score = sum(v if v < 128 else 256 - v for v in cand)
                if best is None or score < best[0]:
                    best = (score, ft, cand)
            _, ft, fl = best
        out.append(ft)
        out += fl
        prev = line
    ihdr = struct.pack(">IIBBBBB", width, height, 8, color_type, 0, 0, 0)
    return (PNG_SIG + _chunk(b"IHDR", ihdr)
            + _chunk(b"IDAT", zlib.compress(bytes(out), 9))
            + _chunk(b"IEND", b""))


def encode_png(img, filters=None):
    if img.alpha is None:
        buf = bytearray(img.width * img.height * 3)
        i = 0
        for r, g, b in img.pixels:
            buf[i] = r
            buf[i + 1] = g
            buf[i + 2] = b
            i += 3
        return encode_png_raw(img.width, img.height, buf, 2, filters)
    buf = bytearray(img.width * img.height * 4)
    i = 0
    for (r, g, b), a in zip(img.pixels, img.alpha):
        buf[i:i + 4] = bytes((r, g, b, a))
        i += 4
    return encode_png_raw(img.width, img.height, buf, 6, filters)


def write_png(path, img):
    data = encode_png(img)
    try:
        with open(path, "wb") as f:
            f.write(data)
    except OSError as e:
        raise ImageError(f"파일을 쓸 수 없습니다: {path} ({e.strerror})")
    return data
