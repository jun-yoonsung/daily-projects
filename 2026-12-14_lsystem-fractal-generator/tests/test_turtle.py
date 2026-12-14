import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from lsys.grammar import LSystemError  # noqa: E402
from lsys.turtle import interpret  # noqa: E402


def pts(seg):
    return (round(seg.x1, 9) + 0.0, round(seg.y1, 9) + 0.0, round(seg.x2, 9) + 0.0, round(seg.y2, 9) + 0.0)


class TurtleTest(unittest.TestCase):
    def test_square(self):
        r = interpret("F+F+F+F", 90)
        self.assertEqual(len(r.segments), 4)
        self.assertEqual([pts(s) for s in r.segments],
                         [(0, 0, 1, 0), (1, 0, 1, 1), (1, 1, 0, 1), (0, 1, 0, 0)])
        self.assertAlmostEqual(r.end[0], 0, delta=1e-9)
        self.assertAlmostEqual(r.end[1], 0, delta=1e-9)
        self.assertEqual(tuple(round(v, 9) for v in r.bbox), (0, 0, 1, 1))

    def test_brackets(self):
        r = interpret("F[+F]F", 90)
        self.assertEqual(len(r.segments), 3)
        self.assertEqual(pts(r.segments[1]), (1, 0, 1, 1))
        self.assertEqual(r.segments[1].depth, 1)
        self.assertEqual(pts(r.segments[2]), (1, 0, 2, 0))
        self.assertEqual(r.segments[2].depth, 0)
        self.assertEqual(r.max_stack, 1)
        self.assertEqual(interpret("[[F]][F]", 90).max_stack, 2)

    def test_moves(self):
        r = interpret("fFfF", 90)
        self.assertEqual([pts(s) for s in r.segments], [(1, 0, 2, 0), (3, 0, 4, 0)])
        r = interpret("F|F", 90)
        self.assertEqual([pts(s) for s in r.segments], [(0, 0, 1, 0), (1, 0, 0, 0)])
        r = interpret("FXYF", 90)
        self.assertEqual(len(r.segments), 2)
        self.assertEqual(pts(r.segments[1]), (1, 0, 2, 0))
        r = interpret("GAB", 90, heading=90, step=2)
        self.assertEqual(len(r.segments), 3)
        self.assertEqual(pts(r.segments[2]), (0, 4, 0, 6))
        r = interpret("F-F", 90)
        self.assertEqual(pts(r.segments[1]), (1, 0, 1, -1))
        empty = interpret("f+X", 90)
        self.assertEqual(empty.segments, [])
        self.assertEqual(empty.bbox, (0.0, 0.0, 0.0, 0.0))

    def test_unbalanced(self):
        with self.assertRaises(LSystemError) as cm:
            interpret("F]F", 90)
        self.assertEqual(str(cm.exception), "위치 2: 짝이 없는 ']' 입니다")
        r = interpret("[F", 90)
        self.assertEqual(len(r.segments), 1)


if __name__ == "__main__":
    unittest.main()
