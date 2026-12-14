import os
import re
import sys
import unittest
import xml.etree.ElementTree as ET

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from lsys import presets  # noqa: E402
from lsys.svg import to_svg  # noqa: E402
from lsys.turtle import interpret  # noqa: E402

NS = "{http://www.w3.org/2000/svg}"


def render(name, **kw):
    ls = presets.get(name)
    s = ls.expand(ls.iterations)
    res = interpret(s, ls.angle, ls.heading, ls.step)
    return res, to_svg(res, **kw)


class SvgTest(unittest.TestCase):
    def test_wellformed_viewbox(self):
        for name in ("koch-snowflake", "plant", "dragon", "bush"):
            with self.subTest(name=name):
                res, svg = render(name)
                root = ET.fromstring(svg.encode("utf-8"))
                self.assertEqual(root.tag, NS + "svg")
                vx, vy, vw, vh = map(float, root.get("viewBox").split())
                minx, miny, maxx, maxy = res.bbox
                self.assertLess(vx, minx)
                self.assertLess(vy, -maxy)
                self.assertGreater(vx + vw, maxx)
                self.assertGreater(vy + vh, -miny)
                for p in root.iter(NS + "path"):
                    nums = list(map(float, re.findall(r"-?\d+(?:\.\d+)?", p.get("d"))))
                    xs, ys = nums[0::2], nums[1::2]
                    self.assertTrue(all(vx <= x <= vx + vw for x in xs))
                    self.assertTrue(all(vy <= y <= vy + vh for y in ys))

    def test_path_merge(self):
        res = interpret("F+F+F+F", 90)
        root = ET.fromstring(to_svg(res))
        paths = list(root.iter(NS + "path"))
        self.assertEqual(len(paths), 1)
        d = paths[0].get("d")
        self.assertEqual(d.count("M"), 1)
        self.assertEqual(d.count("L"), 4)
        self.assertEqual(d, "M0 0L1 0L1 -1L0 -1L0 0")
        d2 = list(ET.fromstring(to_svg(interpret("FfF", 90))).iter(NS + "path"))[0].get("d")
        self.assertEqual(d2, "M0 0L1 0M2 0L3 0")
        d3 = list(ET.fromstring(to_svg(interpret("F[+F]F", 90))).iter(NS + "path"))[0].get("d")
        self.assertEqual(d3.count("M"), 2)

    def test_style_options(self):
        res = interpret("F+F+F+F", 90)
        svg = to_svg(res, width=400, stroke="#123456", bg="#ffffff", stroke_width=2)
        root = ET.fromstring(svg)
        self.assertEqual(root.get("width"), "400")
        self.assertEqual(root.get("height"), "400")
        rect = root.find(NS + "rect")
        self.assertEqual(rect.get("fill"), "#ffffff")
        path = root.find(NS + "path")
        self.assertEqual(path.get("stroke"), "#123456")
        self.assertEqual(path.get("stroke-width"), "2")
        # 그라데이션: 깊이별 다른 색
        res2, svg2 = render("plant", gradient=("#000000", "#00ff00"))
        paths = list(ET.fromstring(svg2).iter(NS + "path"))
        self.assertEqual(len(paths), len({s.depth for s in res2.segments}))
        self.assertGreater(len(paths), 3)
        colors = {p.get("stroke") for p in paths}
        self.assertEqual(len(colors), len(paths))
        self.assertIn("#000000", colors)
        self.assertIn("#00ff00", colors)
        # 선분 0개
        empty = to_svg(interpret("f+X", 90))
        root = ET.fromstring(empty)
        self.assertEqual(list(root.iter(NS + "path")), [])
        self.assertEqual(len(root.get("viewBox").split()), 4)
        # 제목 이스케이프
        ET.fromstring(to_svg(res, title="<a&b>"))


if __name__ == "__main__":
    unittest.main()
