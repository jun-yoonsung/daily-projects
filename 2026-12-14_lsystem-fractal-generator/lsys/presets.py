"""내장 프리셋. (이름, 공리, 규칙, 각도, 시작 방향, 권장 반복, 설명)"""
from __future__ import annotations

from .grammar import LSystem

_PRESETS = [
    ("koch", "F", ["F=F+F-F-F+F"], 90, 0, 4, "코흐 곡선 (사각형 변형)"),
    ("koch-snowflake", "F--F--F", ["F=F+F--F+F"], 60, 0, 4, "코흐 눈송이 (닫힌 도형)"),
    ("sierpinski", "F-G-G", ["F=F-G+F+G-F", "G=GG"], 120, 0, 6, "시에르핀스키 삼각형"),
    ("sierpinski-arrowhead", "A", ["A=B-A-B", "B=A+B+A"], 60, 0, 6, "시에르핀스키 화살촉 곡선"),
    ("dragon", "FX", ["X=X+YF+", "Y=-FX-Y"], 90, 0, 12, "하이웨이 드래곤 곡선"),
    ("levy", "F", ["F=+F--F+"], 45, 0, 12, "레비 C 곡선"),
    ("hilbert", "X", ["X=+YF-XFX-FY+", "Y=-XF+YFY+FX-"], 90, 0, 5, "힐베르트 공간 채움 곡선"),
    ("gosper", "A", ["A=A-B--B+A++AA+B-", "B=+A-BB--B-A++A+B"], 60, 0, 4, "고스퍼(플로우스네이크) 곡선"),
    ("crystal", "F+F+F+F", ["F=FF+F++F+F"], 90, 0, 4, "크리스털 (사각 프랙탈)"),
    ("plant", "X", ["X=F+[[X]-X]-F[-FX]+X", "F=FF"], 25, 90, 5, "프랙탈 식물"),
    ("weed", "F", ["F=F[+F]F[-F][F]"], 20, 90, 5, "가지가 많은 잡초"),
    ("bush", "F", ["F=(1)F[+F]F[-F]F", "F=(1)F[+F]F", "F=(1)F[-F]F"], 25.7, 90, 5,
     "확률적 덤불 (시드로 재현)"),
    ("algae", "A", ["A=AB", "B=A"], 0, 0, 6, "린덴마이어 조류 성장 (문자열 예제, 직선)"),
]


def names():
    return [p[0] for p in _PRESETS]


def all_presets():
    return [get(n) for n in names()]


def get(name: str) -> LSystem:
    for n, axiom, rules, angle, heading, iters, desc in _PRESETS:
        if n == name:
            return LSystem.from_strings(axiom, rules, angle=angle, heading=heading,
                                        name=n, iterations=iters, description=desc)
    raise KeyError(name)
