import os
import tempfile
import unittest

from nbtc.data import DataError, load_csv


def write(content, bom=False):
    fd, path = tempfile.mkstemp(suffix=".csv")
    with os.fdopen(fd, "w", encoding="utf-8-sig" if bom else "utf-8", newline="") as f:
        f.write(content)
    return path


class TestLoad(unittest.TestCase):
    def tearDown(self):
        for p in getattr(self, "_paths", []):
            os.remove(p)

    def _w(self, *a, **k):
        p = write(*a, **k)
        self._paths = getattr(self, "_paths", []) + [p]
        return p

    def test_load_basic(self):
        p = self._w('label,text\n배송,택배 언제 와요\n환불,"환불, 해주세요"\n\n')
        self.assertEqual(load_csv(p), [("배송", "택배 언제 와요"), ("환불", "환불, 해주세요")])

    def test_bom(self):
        p = self._w("label,text\n배송,택배\n", bom=True)
        with open(p, "rb") as f:
            self.assertTrue(f.read().startswith(b"\xef\xbb\xbf"))
        self.assertEqual(load_csv(p), [("배송", "택배")])

    def test_empty_text(self):
        p = self._w("label,text\n배송,택배\n환불,\n")
        with self.assertRaisesRegex(DataError, "3행: text"):
            load_csv(p)
        p2 = self._w("label,text\n,택배\n")
        with self.assertRaisesRegex(DataError, "2행: label"):
            load_csv(p2)

    def test_missing_header(self):
        p = self._w("배송,택배\n환불,환불요\n")
        with self.assertRaisesRegex(DataError, "1행: 헤더"):
            load_csv(p)

    def test_missing_file(self):
        with self.assertRaises(DataError):
            load_csv("/nonexistent/x.csv")


if __name__ == "__main__":
    unittest.main()
