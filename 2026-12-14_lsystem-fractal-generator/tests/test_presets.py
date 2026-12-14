import math
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from lsys import presets  # noqa: E402
from lsys.svg import to_svg  # noqa: E402
from lsys.turtle import interpret  # noqa: E402


def run(name, n=None, seed=1):
    ls = presets.get(name)
    s = ls.expand(ls.iterations if n is None else n, seed=seed)
    return interpret(s, ls.angle, ls.heading, ls.step)


class PresetTest(unittest.TestCase):
    def test_all_render(self):
        items = presets.all_presets()
        self.assertGreaterEqual(len(items), 10)
        self.assertEqual(len(set(presets.names())), len(items))
        for ls in items:
            with self.subTest(name=ls.name):
                self.assertTrue(ls.description)
                res = run(ls.name)
                self.assertGreater(len(res.segments), 0)
                self.assertIn("<svg", to_svg(res))

    def test_known_counts(self):
        snow = run("koch-snowflake", 4)
        self.assertEqual(len(snow.segments), 3 * 4 ** 4)
        self.assertTrue(math.isclose(snow.end[0], snow.start[0], abs_tol=1e-6))
        self.assertTrue(math.isclose(snow.end[1], snow.start[1], abs_tol=1e-6))
        self.assertEqual(len(run("dragon", 10).segments), 2 ** 10)
        self.assertEqual(len(run("koch", 4).segments), 5 ** 4)
        self.assertEqual(len(run("levy", 8).segments), 2 ** 8)
        self.assertEqual(len(run("gosper", 3).segments), 7 ** 3)
        self.assertEqual(len(run("sierpinski-arrowhead", 5).segments), 3 ** 5)
        # 드래곤 곡선은 자기 자신과 선분이 겹치지 않는다
        segs = run("dragon", 10).segments
        keys = {frozenset([(round(s.x1), round(s.y1)), (round(s.x2), round(s.y2))]) for s in segs}
        self.assertEqual(len(keys), len(segs))

    def test_hilbert_visits_grid(self):
        res = run("hilbert", 3)
        self.assertEqual(len(res.segments), 63)
        visited = [(round(res.segments[0].x1), round(res.segments[0].y1))]
        for s in res.segments:
            visited.append((round(s.x2), round(s.y2)))
            self.assertAlmostEqual(math.hypot(s.x2 - s.x1, s.y2 - s.y1), 1.0, places=9)
        self.assertEqual(len(visited), 64)
        self.assertEqual(len(set(visited)), 64)
        xs = {p[0] for p in visited}
        ys = {p[1] for p in visited}
        self.assertEqual(len(xs), 8)
        self.assertEqual(len(ys), 8)
        self.assertEqual(max(xs) - min(xs), 7)
        self.assertEqual(max(ys) - min(ys), 7)


if __name__ == "__main__":
    unittest.main()
