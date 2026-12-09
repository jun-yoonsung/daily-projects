import io
import itertools
import json
import os
import random
import re
import struct
import subprocess
import sys
import tempfile
import unittest
import zlib
from contextlib import redirect_stderr, redirect_stdout

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

from palettex import cluster  # noqa: E402
from palettex.cli import main  # noqa: E402
from palettex.imageio import (Image, ImageError, PNG_SIG, _chunk, decode_png,  # noqa: E402
                              encode_png, encode_png_raw, read_image, write_png)


def read_bytes(p):
    with open(p, "rb") as f:
        return f.read()


def run_cli(*argv):
    out, err = io.StringIO(), io.StringIO()
    with redirect_stdout(out), redirect_stderr(err):
        code = main(list(argv))
    return code, out.getvalue(), err.getvalue()


def rand_image(w, h, seed, alpha=False):
    rng = random.Random(seed)
    px = [(rng.randrange(256), rng.randrange(256), rng.randrange(256)) for _ in range(w * h)]
    a = [rng.randrange(256) for _ in range(w * h)] if alpha else None
    return Image(w, h, px, a)


def clustered_image(seed=3):
    rng = random.Random(seed)
    centers = [(200, 40, 40), (30, 160, 60), (40, 60, 210)]
    px = []
    for i in range(3000):
        c = centers[i % 3]
        px.append(tuple(max(0, min(255, v + rng.randint(-10, 10))) for v in c))
    return Image(60, 50, px), centers


class Tmp(unittest.TestCase):
    def setUp(self):
        self._td = tempfile.TemporaryDirectory()
        self.tmp = self._td.name

    def tearDown(self):
        self._td.cleanup()

    def path(self, name):
        return os.path.join(self.tmp, name)


class TestPng(Tmp):
    def test_png_all_filters(self):
        img = rand_image(13, 10, 1)
        buf = bytearray(b for p in img.pixels for b in p)
        filters = [y % 5 for y in range(img.height)]  # 0,1,2,3,4 모두 사용
        data = encode_png_raw(img.width, img.height, buf, 2, filters)
        out = decode_png(data)
        self.assertEqual((out.width, out.height), (13, 10))
        self.assertEqual(out.pixels, img.pixels)
        self.assertIsNone(out.alpha)

    def test_png_color_types(self):
        w, h = 7, 5
        rng = random.Random(2)
        gray = bytearray(rng.randrange(256) for _ in range(w * h))
        out = decode_png(encode_png_raw(w, h, gray, 0, [y % 5 for y in range(h)]))
        self.assertEqual(out.pixels, [(v, v, v) for v in gray])
        ga = bytearray(rng.randrange(256) for _ in range(w * h * 2))
        out = decode_png(encode_png_raw(w, h, ga, 4, [4 - y % 5 for y in range(h)]))
        self.assertEqual(out.pixels, [(v, v, v) for v in ga[0::2]])
        self.assertEqual(out.alpha, list(ga[1::2]))
        img = rand_image(w, h, 3, alpha=True)
        out = decode_png(encode_png(img, [y % 5 for y in range(h)]))
        self.assertEqual(out.pixels, img.pixels)
        self.assertEqual(out.alpha, img.alpha)

    def _ihdr_png(self, depth=8, ctype=2, interlace=0, w=2, h=2):
        ihdr = struct.pack(">IIBBBBB", w, h, depth, ctype, 0, 0, interlace)
        return PNG_SIG + _chunk(b"IHDR", ihdr) + _chunk(b"IDAT", zlib.compress(b"\0" * 64)) + _chunk(b"IEND", b"")

    def test_png_errors(self):
        good = encode_png(rand_image(4, 4, 5))
        bad = bytearray(good)
        bad[45] ^= 0xFF  # IDAT 데이터 바이트 손상 → CRC 불일치
        cases = [
            (bytes(bad), "CRC"),
            (self._ihdr_png(depth=16), "16비트"),
            (self._ihdr_png(interlace=1), "인터레이스"),
            (self._ihdr_png(ctype=3), "팔레트"),
            (good[:-12], "IEND"),
        ]
        for data, word in cases:
            with self.subTest(word=word):
                with self.assertRaises(ImageError) as cm:
                    decode_png(data)
                self.assertIn(word, str(cm.exception))

    def test_ppm_read(self):
        img = rand_image(4, 3, 7)
        p6 = self.path("a.ppm")
        with open(p6, "wb") as f:
            f.write(b"P6\n# comment\n4 3\n255\n" + bytes(b for p in img.pixels for b in p))
        p3 = self.path("b.ppm")
        with open(p3, "w") as f:
            f.write("P3\n4 3 # size\n255\n")
            for p in img.pixels:
                f.write("%d %d %d\n" % p)
        self.assertEqual(read_image(p6).pixels, img.pixels)
        self.assertEqual(read_image(p3).pixels, img.pixels)

    def test_png_roundtrip(self):
        for seed in range(5):
            img = rand_image(1 + seed * 7, 1 + seed * 3, seed)
            p = self.path("r%d.png" % seed)
            data = write_png(p, img)
            back = read_image(p)
            self.assertEqual(back.pixels, img.pixels)
            # IDAT 가 표준 zlib 로 풀리는지
            pos, idat = 8, b""
            while pos < len(data):
                ln, ct = struct.unpack(">I4s", data[pos:pos + 8])
                if ct == b"IDAT":
                    idat += data[pos + 8:pos + 8 + ln]
                pos += 12 + ln
            raw = zlib.decompress(idat)
            self.assertEqual(len(raw), img.height * (img.width * 3 + 1))


class TestCluster(unittest.TestCase):
    def test_kmeans_deterministic(self):
        img, _ = clustered_image()
        a = cluster.extract(img, 4, seed=11).to_dict()
        b = cluster.extract(img, 4, seed=11).to_dict()
        self.assertEqual(a, b)
        sun = read_image(os.path.join(ROOT, "samples", "sunset.png"))
        self.assertEqual(cluster.extract(sun, 6, seed=3, max_pixels=5000).to_dict(),
                         cluster.extract(sun, 6, seed=3, max_pixels=5000).to_dict())

    def test_kmeans_recovers_clusters(self):
        img, centers = clustered_image()
        for seed in range(5):
            res = cluster.extract(img, 3, seed=seed)
            got = sorted(s.rgb for s in res.palette)
            for g, c in zip(got, sorted(centers)):
                for ch in range(3):
                    self.assertLessEqual(abs(g[ch] - c[ch]), 6, (seed, got))
            for s in res.palette:
                self.assertAlmostEqual(s.ratio, 1 / 3, places=6)

    def test_kmeans_fixed_point(self):
        rng = random.Random(9)
        pts = sorted({(rng.randrange(256), rng.randrange(256), rng.randrange(256)) for _ in range(300)})
        w = [rng.randint(1, 5) for _ in pts]
        centers, labels, sse, iters = cluster.kmeans_weighted(pts, w, 6, seed=4)
        self.assertLess(iters, 100)
        for j in range(6):
            mem = [(p, wi) for p, wi, l in zip(pts, w, labels) if l == j]
            self.assertTrue(mem)
            tw = sum(wi for _, wi in mem)
            for ch in range(3):
                self.assertAlmostEqual(centers[j][ch], sum(p[ch] * wi for p, wi in mem) / tw, places=9)
        for p, l in zip(pts, labels):
            d = [cluster._d2(p, c) for c in centers]
            self.assertAlmostEqual(d[l], min(d), places=9)

    def test_k_larger_than_unique(self):
        img = Image(4, 2, [(255, 0, 0)] * 5 + [(0, 0, 255)] * 3)
        res = cluster.extract(img, 5)
        self.assertEqual(res.k, 2)
        self.assertIn("고유 색이 2개", res.warning)
        self.assertEqual([s.hex for s in res.palette], ["#ff0000", "#0000ff"])
        self.assertEqual(res.mse, 0)
        with tempfile.TemporaryDirectory() as td:
            p = os.path.join(td, "two.png")
            write_png(p, img)
            code, out, err = run_cli("extract", p, "-k", "5", "--no-color")
        self.assertEqual(code, 0)
        self.assertIn("k 를 5 에서 2 로 줄입니다", err)
        self.assertEqual(len(re.findall(r"#[0-9a-f]{6}", out)), 2)

    def test_kmeans_vs_bruteforce(self):
        rng = random.Random(21)
        for trial in range(25):
            n = rng.randint(3, 6)
            pts = sorted({(rng.randrange(0, 256, 17), rng.randrange(0, 256, 17), rng.randrange(0, 256, 17))
                          for _ in range(n)})
            w = [rng.randint(1, 9) for _ in pts]
            k = 2 if len(pts) >= 2 else 1
            best = None
            for mask in range(1, 2 ** len(pts) - 1):
                groups = [[i for i in range(len(pts)) if (mask >> i) & 1 == g] for g in (0, 1)]
                sse = 0.0
                for g in groups:
                    tw = sum(w[i] for i in g)
                    m = [sum(pts[i][ch] * w[i] for i in g) / tw for ch in range(3)]
                    sse += sum(w[i] * cluster._d2(pts[i], m) for i in g)
                best = sse if best is None else min(best, sse)
            got = min(cluster.kmeans_weighted(pts, w, k, seed=s)[2] for s in range(8))
            self.assertAlmostEqual(got, best, places=6, msg=(trial, pts, w))

    def test_mediancut_basic(self):
        img = read_image(os.path.join(ROOT, "samples", "sunset.png"))
        for k in (1, 2, 5, 9, 16):
            res = cluster.extract(img, k, algo="mediancut")
            self.assertEqual(res.k, k)
            self.assertAlmostEqual(sum(s.ratio for s in res.palette), 1.0, places=9)
        small = Image(3, 1, [(1, 2, 3), (9, 9, 9), (1, 2, 3)])
        res = cluster.extract(small, 8, algo="mediancut")
        self.assertEqual(res.k, 2)
        km = cluster.extract(img, 5, seed=0)
        mc = cluster.extract(img, 5, algo="mediancut")
        self.assertLess(km.mse, mc.mse)

    def test_alpha_threshold(self):
        w, h = 10, 10
        px = [(250, 10, 10) if i < 50 else (10, 10, 250) for i in range(w * h)]
        alpha = [255 if i < 50 else 60 for i in range(w * h)]
        img = Image(w, h, px, alpha)
        res = cluster.extract(img, 2, alpha_threshold=128)
        self.assertEqual([s.hex for s in res.palette], ["#fa0a0a"])
        self.assertEqual(res.total, 50)
        res0 = cluster.extract(img, 2, alpha_threshold=0)
        self.assertEqual(res0.k, 2)
        with self.assertRaises(ValueError):
            cluster.extract(Image(1, 1, [(0, 0, 0)], [0]), 1)


class TestCli(Tmp):
    SUN = os.path.join(ROOT, "samples", "sunset.png")

    def test_cli_extract_table(self):
        code, out, _ = run_cli("extract", self.SUN, "-k", "5", "--seed", "7", "--no-color")
        self.assertEqual(code, 0)
        rows = re.findall(r"^\s*(\d+)\s+(#[0-9a-f]{6})\s+\(\s*(\d+),\s*(\d+),\s*(\d+)\)\s+([\d.]+)%$", out, re.M)
        self.assertEqual(len(rows), 5)
        ratios = [float(r[5]) for r in rows]
        self.assertEqual(ratios, sorted(ratios, reverse=True))
        self.assertLessEqual(abs(sum(ratios) - 100.0), 0.3)
        for r in rows:
            self.assertEqual(r[1], "#%02x%02x%02x" % (int(r[2]), int(r[3]), int(r[4])))
        self.assertRegex(out, r"MSE: \d+\.\d")
        self.assertNotIn("\x1b[", out)

    def test_cli_extract_json(self):
        code, out, _ = run_cli("extract", self.SUN, "-k", "4", "--format", "json")
        self.assertEqual(code, 0)
        d = json.loads(out)
        self.assertEqual(d["algo"], "kmeans")
        self.assertEqual(d["k"], 4)
        self.assertIsInstance(d["mse"], float)
        self.assertEqual(len(d["palette"]), 4)
        self.assertAlmostEqual(sum(p["ratio"] for p in d["palette"]), 1.0, places=4)
        for p in d["palette"]:
            self.assertRegex(p["hex"], r"^#[0-9a-f]{6}$")
            self.assertEqual(len(p["rgb"]), 3)

    def test_cli_quantize(self):
        out_png = self.path("sub/q.png")
        code, out, _ = run_cli("quantize", self.SUN, "-k", "4", "-o", out_png, "--seed", "2")
        self.assertEqual(code, 0, out)
        q = read_image(out_png)
        src = read_image(self.SUN)
        self.assertEqual((q.width, q.height), (src.width, src.height))
        _, jout, _ = run_cli("extract", self.SUN, "-k", "4", "--seed", "2", "--format", "json")
        pal = {tuple(p["rgb"]) for p in json.loads(jout)["palette"]}
        self.assertLessEqual(len(set(q.pixels)), 4)
        self.assertTrue(set(q.pixels) <= pal)

    def test_cli_elbow(self):
        code, out, _ = run_cli("elbow", self.SUN, "--max-k", "6")
        self.assertEqual(code, 0)
        rows = re.findall(r"^\s*(\d+)\s+([\d,]+)\s+([\d.]+)", out, re.M)
        self.assertEqual([int(r[0]) for r in rows], [1, 2, 3, 4, 5, 6])
        sse = [int(r[1].replace(",", "")) for r in rows]
        self.assertEqual(max(sse), sse[0])
        self.assertLessEqual(sse[-1], sse[0])

    def test_cli_report(self):
        out_html = self.path("r.html")
        code, _, _ = run_cli("report", self.SUN, "-k", "5", "--max-k", "6", "-o", out_html)
        self.assertEqual(code, 0)
        with open(out_html, encoding="utf-8") as f:
            page = f.read()
        self.assertEqual(page.count('src="data:image/png;base64,'), 2)
        self.assertIn('class="sws"', page)
        self.assertIn("<td>kmeans</td>", page)
        self.assertIn("<td>mediancut</td>", page)
        self.assertIn('<svg class="elbow"', page)
        self.assertNotRegex(page, r"https?://")
        r = subprocess.run([sys.executable, os.path.join(ROOT, "tools", "check_html.py"), out_html],
                           capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)

    def test_cli_sample(self):
        a, b = self.path("a.png"), self.path("b.png")
        self.assertEqual(run_cli("sample", a, "--seed", "1")[0], 0)
        self.assertEqual(run_cli("sample", b, "--seed", "1")[0], 0)
        self.assertEqual(read_bytes(a), read_bytes(b))
        img = read_image(a)
        self.assertEqual((img.width, img.height), (160, 100))
        c = self.path("c.png")
        run_cli("sample", c, "--seed", "2")
        self.assertNotEqual(read_bytes(a), read_bytes(c))

    def test_cli_errors(self):
        jpg = self.path("photo.jpg")
        with open(jpg, "wb") as f:
            f.write(b"\xff\xd8\xff\xe0" + b"\0" * 20)
        cases = [
            (["extract", self.path("none.png")], "파일을 찾을 수 없습니다"),
            (["extract", jpg], "지원하지 않는 이미지 형식"),
            (["extract", self.SUN, "-k", "0"], "k 는 1 이상 64 이하"),
            (["extract", self.SUN, "-k", "65"], "k 는 1 이상 64 이하"),
            (["extract", self.SUN, "-k", "abc"], "정수"),
            (["extract", self.SUN, "--algo", "dbscan"], "인수 오류"),
            (["quantize", self.SUN], "인수 오류"),
        ]
        for argv, msg in cases:
            with self.subTest(argv=argv):
                code, out, err = run_cli(*argv)
                self.assertEqual(code, 2)
                self.assertIn("오류", err)
                self.assertIn(msg, err)
        # 실제 프로세스 종료 코드
        r = subprocess.run([sys.executable, "-m", "palettex", "extract", jpg], cwd=ROOT,
                           capture_output=True, text=True)
        self.assertEqual(r.returncode, 2)
        self.assertIn("지원하지 않는 이미지 형식", r.stderr)

    def test_export_formats(self):
        code, out, _ = run_cli("extract", self.SUN, "-k", "3", "--format", "css")
        self.assertEqual(code, 0)
        self.assertEqual(len(re.findall(r"--color-\d: #[0-9a-f]{6};", out)), 3)
        self.assertTrue(out.startswith(":root {"))
        code, out, _ = run_cli("extract", self.SUN, "-k", "3", "--format", "gpl")
        self.assertEqual(code, 0)
        lines = out.splitlines()
        self.assertEqual(lines[0], "GIMP Palette")
        self.assertEqual(len([l for l in lines if re.match(r"^\s*\d+\s+\d+\s+\d+\t", l)]), 3)


if __name__ == "__main__":
    unittest.main()
