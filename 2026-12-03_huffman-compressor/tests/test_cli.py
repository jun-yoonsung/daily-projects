import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
SAMPLES = os.path.join(ROOT, "samples")


def run(*args, cwd=None):
    p = subprocess.run([sys.executable, "-m", "hufz", *args], cwd=cwd or ROOT,
                       capture_output=True, text=True, env=dict(os.environ, PYTHONPATH=ROOT))
    return p.returncode, p.stdout, p.stderr


class TestCli(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.src = os.path.join(self.tmp, "novel_ko.txt")
        shutil.copy(os.path.join(SAMPLES, "novel_ko.txt"), self.src)

    def tearDown(self):
        shutil.rmtree(self.tmp)

    def test_compress_decompress(self):
        out = os.path.join(self.tmp, "out.huf")
        code, so, se = run("compress", self.src, "-o", out)
        self.assertEqual(code, 0, se)
        self.assertTrue(os.path.exists(out))
        self.assertIn("원본 2,611 바이트", so)
        self.assertIn("%", so)
        restored = os.path.join(self.tmp, "restored.txt")
        code, so, se = run("decompress", out, "-o", restored)
        self.assertEqual(code, 0, se)
        self.assertIn("CRC32 확인", so)
        with open(self.src, "rb") as a, open(restored, "rb") as b:
            self.assertEqual(a.read(), b.read())

    def test_refuse_overwrite(self):
        self.assertEqual(run("compress", self.src)[0], 0)
        code, _, se = run("compress", self.src)
        self.assertEqual(code, 2)
        self.assertIn("이미 있습니다", se)
        self.assertEqual(run("compress", self.src, "--force")[0], 0)

    def test_default_output_name(self):
        run("compress", self.src)
        huf = self.src + ".huf"
        # 원본이 있으므로 .out 을 붙인다
        code, so, se = run("decompress", huf)
        self.assertEqual(code, 0, se)
        self.assertTrue(os.path.exists(self.src + ".out"))
        os.remove(self.src)
        code, so, se = run("decompress", huf)
        self.assertEqual(code, 0, se)
        self.assertTrue(os.path.exists(self.src))

    def test_corrupt_exit_code(self):
        huf = self.src + ".huf"
        run("compress", self.src)
        with open(huf, "rb") as f:
            blob = bytearray(f.read())
        blob[-5] ^= 0x10
        with open(huf, "wb") as f:
            f.write(blob)
        target = os.path.join(self.tmp, "x.txt")
        code, so, se = run("decompress", huf, "-o", target)
        self.assertEqual(code, 2)
        self.assertIn("오류", se)
        self.assertTrue("손상" in se or "잘렸" in se, se)
        self.assertFalse(os.path.exists(target))
        with open(huf, "wb") as f:
            f.write(b"PK\x03\x04 not huffman")
        code, _, se = run("decompress", huf, "-o", target)
        self.assertEqual(code, 2)
        self.assertIn("허프만 압축 파일이 아닙니다", se)

    def test_analyze_text_and_json(self):
        code, so, se = run("analyze", self.src, "--top", "5")
        self.assertEqual(code, 0, se)
        for word in ("엔트로피", "평균 코드 길이", "효율", "예상 압축 크기"):
            self.assertIn(word, so)
        table = so.split("순위", 1)[1].strip().splitlines()[1:]
        self.assertEqual(len(table), 5)
        code, so, se = run("analyze", self.src, "--top", "5", "--json")
        self.assertEqual(code, 0, se)
        r = json.loads(so)
        self.assertEqual(r["size"], 2611)
        self.assertEqual(len(r["symbols"]), 5)
        self.assertEqual(set(r["symbols"][0]), {"byte", "label", "count", "share", "length", "code"})

    def test_roundtrip_cmd(self):
        names = ["empty.bin", "novel_ko.txt", "random.bin", "readme_en.txt", "repeat.txt", "skewed.bin"]
        before = set(os.listdir(SAMPLES))
        code, so, se = run("roundtrip", *[os.path.join("samples", n) for n in names])
        self.assertEqual(code, 0, se)
        self.assertEqual(so.count("OK"), len(names))
        self.assertIn("모두 일치", so)
        self.assertEqual(set(os.listdir(SAMPLES)), before)

    def test_missing_file(self):
        for args in (("compress", "nope.txt"), ("decompress", "nope.huf"),
                     ("analyze", "nope.txt"), ("roundtrip", "nope.txt"), ("bench", "nope.txt")):
            code, _, se = run(*args)
            self.assertEqual(code, 2, args)
            self.assertIn("파일을 찾을 수 없습니다", se)

    def test_usage_error_exit_1(self):
        self.assertEqual(run()[0], 1)
        self.assertEqual(run("compress")[0], 1)

    def test_tree(self):
        code, so, se = run("tree", "abracadabra")
        self.assertEqual(code, 0, se)
        lines = so.splitlines()
        self.assertEqual(lines[0], "(11)")
        self.assertTrue(any("─0─" in l for l in lines) and any("─1─" in l for l in lines))
        self.assertIn("총 23 비트 (원본 88 비트)", so)
        from hufz.codes import canonical_codes, code_lengths, code_str, count_freq
        codes = canonical_codes(code_lengths(count_freq(b"abracadabra")))
        for ch in "abrcd":
            c, l = codes[ord(ch)]
            row = [x for x in lines if x.startswith("'{}' ".format(ch))]
            self.assertEqual(len(row), 1)
            self.assertTrue(row[0].endswith(" " + code_str(c, l)), row[0])
            self.assertTrue(any(x.strip().endswith("'{}' ({})".format(ch, "abracadabra".count(ch))) for x in lines))
        self.assertEqual(run("tree", "x" * 201)[0], 2)

    def test_bench(self):
        code, so, se = run("bench", "samples/novel_ko.txt", "samples/repeat.txt")
        self.assertEqual(code, 0, se)
        self.assertIn("zlib", so)
        self.assertIn("hufz", so)
        self.assertEqual(len(so.strip().splitlines()), 3)
        self.assertIn("ms", so)


if __name__ == "__main__":
    unittest.main()
