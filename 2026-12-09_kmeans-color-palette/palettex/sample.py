"""가상 예제 이미지(노을 풍경) 생성기 — 실제 사진이 아닌 합성 이미지."""
import math
import random

from .imageio import Image


def _lerp(a, b, t):
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))


SKY = [(0.0, (43, 45, 110)), (0.55, (233, 119, 74)), (1.0, (246, 194, 122))]


def _sky(t):
    for (t0, c0), (t1, c1) in zip(SKY, SKY[1:]):
        if t <= t1:
            return _lerp(c0, c1, (t - t0) / (t1 - t0))
    return SKY[-1][1]


def make_sunset(width=160, height=100, seed=1):
    rng = random.Random(seed)
    horizon = int(height * 0.78)
    sun = (width * 0.66, height * 0.55, height * 0.14)
    # 산 능선: 몇 개의 꼭짓점을 선형 보간
    ridge_pts = [(0, 0.62), (0.23, 0.42), (0.43, 0.58), (0.65, 0.46), (0.85, 0.6), (1.0, 0.56)]

    def ridge(x):
        fx = x / (width - 1)
        for (x0, y0), (x1, y1) in zip(ridge_pts, ridge_pts[1:]):
            if fx <= x1:
                return (y0 + (y1 - y0) * (fx - x0) / (x1 - x0)) * height
        return ridge_pts[-1][1] * height

    pixels = []
    for y in range(height):
        for x in range(width):
            if y >= horizon:
                wave = 0.5 + 0.5 * math.sin(x * 0.35 + y * 1.7)
                base = _lerp((36, 64, 98), (58, 92, 122), wave * (y - horizon) / (height - horizon))
            elif y >= ridge(x):
                base = (60, 42, 63)
            else:
                d = math.hypot(x - sun[0], y - sun[1])
                if d <= sun[2]:
                    base = (255, 227, 138)
                else:
                    base = _sky(y / horizon)
            noise = rng.randint(-3, 3)
            pixels.append(tuple(max(0, min(255, int(round(c)) + noise)) for c in base))
    return Image(width, height, pixels)
