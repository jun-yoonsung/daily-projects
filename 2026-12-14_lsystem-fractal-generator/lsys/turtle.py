"""2D 거북이 해석기.

F G A B : 그리며 전진        f : 그리지 않고 전진
+ : 왼쪽(반시계) 회전        - : 오른쪽(시계) 회전      | : 180° 회전
[ : 상태 저장                ] : 상태 복원              그 밖의 기호: 무시
좌표계는 수학 좌표(y 가 위쪽)이며 SVG 출력 시 뒤집습니다.
"""
from __future__ import annotations

import math
from dataclasses import dataclass

from .grammar import LSystemError

DRAW = frozenset("FGAB")
MOVE = frozenset("f")


@dataclass(frozen=True)
class Segment:
    x1: float
    y1: float
    x2: float
    y2: float
    depth: int


@dataclass
class TurtleResult:
    segments: list
    max_stack: int
    bbox: tuple  # (minx, miny, maxx, maxy), 선분이 없으면 시작점
    end: tuple   # 마지막 위치 (x, y)
    start: tuple


def interpret(s: str, angle: float, heading: float = 0.0, step: float = 1.0,
              start=(0.0, 0.0)) -> TurtleResult:
    x, y = start
    h = float(heading)
    stack = []
    max_stack = 0
    segs = []
    cos, sin, rad = math.cos, math.sin, math.radians
    minx = maxx = x
    miny = maxy = y
    for i, ch in enumerate(s):
        if ch in DRAW or ch in MOVE:
            a = rad(h)
            nx = x + step * cos(a)
            ny = y + step * sin(a)
            if ch in DRAW:
                segs.append(Segment(x, y, nx, ny, len(stack)))
                if nx < minx: minx = nx
                if nx > maxx: maxx = nx
                if ny < miny: miny = ny
                if ny > maxy: maxy = ny
            x, y = nx, ny
        elif ch == "+":
            h += angle
        elif ch == "-":
            h -= angle
        elif ch == "|":
            h += 180.0
        elif ch == "[":
            stack.append((x, y, h))
            if len(stack) > max_stack:
                max_stack = len(stack)
        elif ch == "]":
            if not stack:
                raise LSystemError(f"위치 {i + 1}: 짝이 없는 ']' 입니다")
            x, y, h = stack.pop()
        # 그 밖의 기호는 무시
    if not segs:
        minx = maxx = start[0]
        miny = maxy = start[1]
    return TurtleResult(segs, max_stack, (minx, miny, maxx, maxy), (x, y), tuple(start))
