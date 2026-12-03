import random
import unittest

from hufz.bitio import BitReader, BitWriter
from hufz.errors import HufError


class TestBitIO(unittest.TestCase):
    def test_roundtrip(self):
        rng = random.Random(5)
        items = []
        for _ in range(2000):
            n = rng.randint(1, 20)
            items.append((rng.getrandbits(n), n))
        w = BitWriter()
        for v, n in items:
            w.write(v, n)
        total = sum(n for _, n in items)
        self.assertEqual(w.bit_count, total)
        data = w.getvalue()
        self.assertEqual(len(data), (total + 7) // 8)
        r = BitReader(data)
        for v, n in items:
            self.assertEqual(r.read(n), v)

    def test_msb_first_padding(self):
        w = BitWriter()
        w.write(1, 1)
        w.write(0b01, 2)
        self.assertEqual(w.getvalue(), bytes([0b10100000]))

    def test_read_past_end(self):
        r = BitReader(b"\xff")
        r.read(8)
        with self.assertRaises(HufError):
            r.read_bit()


if __name__ == "__main__":
    unittest.main()
