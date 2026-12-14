import io
import json
import os
import re
import subprocess
import sys
import tempfile
import unittest
import xml.etree.ElementTree as ET

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

from lsys import presets  # noqa: E402
from lsys.cli import main  # noqa: E402

NS = "{http://www.w3.org/2000/svg}"


def call(*argv):
    out, err = io.StringIO(), io.StringIO()
    code = main(list(argv), out=out, err=err)
    return code, out.getvalue(), err.getvalue()


def count_segments(svg_text):
    root = ET.fromstring(svg_text.encode("utf-8"))
    return sum(p.get("d").count("L") for p in root.iter(NS + "path"))


class CliTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.d = self.tmp.name

    def tearDown(self):
        self.tmp.cleanup()

    def test_render_preset(self):
        path = os.path.join(self.d, "out", "snow.svg")
        proc = subprocess.run([sys.executable, "-m", "lsys", "render", "koch-snowflake", "-n", "4", "-o", path],
                              cwd=ROOT, capture_output=True, text=True)
        self.assertEqual(proc.returncode, 0, proc.stderr)
        self.assertIn("선분 768개", proc.stdout)
        self.assertRegex(proc.stdout, r"저장: .*snow\.svg \(\d+\.\d KB\)")
        with open(path, encoding="utf-8") as fh:
            self.assertEqual(count_segments(fh.read()), 768)

    def test_custom_rules(self):
        path = os.path.join(self.d, "x.svg")
        code, out, err = call("render", "--axiom", "F", "--rule", "F=F+F-F-F+F", "--angle", "90", "-n", "2", "-o", path)
        self.assertEqual(code, 0, err)
        self.assertIn("선분 25개", out)
        with open(path, encoding="utf-8") as fh:
            self.assertEqual(count_segments(fh.read()), 25)
        spec = os.path.join(self.d, "def.json")
        with open(spec, "w", encoding="utf-8") as fh:
            json.dump({"name": "sq", "axiom": "F+F+F+F", "rules": ["F=FF"], "angle": 90, "iterations": 2}, fh)
        code, out, err = call("render", "--file", spec, "-o", path)
        self.assertEqual(code, 0, err)
        self.assertIn("sq (반복 2)", out)
        self.assertIn("선분 16개", out)
        with open(spec, "w", encoding="utf-8") as fh:
            json.dump({"axiom": "F"}, fh)
        code, out, err = call("render", "--file", spec, "-o", path)
        self.assertEqual(code, 1)
        self.assertIn("정의 파일에 'rules' 키가 없습니다", err)
        with open(spec, "w", encoding="utf-8") as fh:
            fh.write("{bad")
        code, out, err = call("info", "--file", spec)
        self.assertEqual(code, 1)
        self.assertIn("JSON 오류", err)

    def test_expand(self):
        code, out, _ = call("expand", "algae", "-n", "4")
        self.assertEqual((code, out), (0, "ABAABABA\n"))
        code, out, _ = call("expand", "algae", "-n", "4", "--limit", "5")
        self.assertEqual(out, "ABAAB… (총 8자)\n")

    def test_errors(self):
        code, out, err = call("render", "--axiom", "F", "--rule", "FF+F", "-o", os.path.join(self.d, "a.svg"))
        self.assertEqual(code, 1)
        self.assertIn("오류: 규칙 1 'FF+F': '=' 가 없습니다", err)
        code, out, err = call("render", "nope", "-o", os.path.join(self.d, "a.svg"))
        self.assertEqual(code, 2)
        self.assertIn("알 수 없는 프리셋: nope", err)
        code, out, err = call("render", "--axiom", "F]F", "-n", "0", "-o", os.path.join(self.d, "a.svg"))
        self.assertEqual(code, 1)
        self.assertIn("위치 2: 짝이 없는 ']'", err)
        code, out, err = call("render", "koch")
        self.assertEqual(code, 2)
        code, out, err = call("info", "plant", "-n", "12")
        self.assertEqual(code, 1)
        self.assertIn("최대 길이", err)
        # 서브프로세스에서도 트레이스백이 없어야 한다
        proc = subprocess.run([sys.executable, "-m", "lsys", "render", "--axiom", "F", "--rule", "F=(0)F",
                               "-o", os.path.join(self.d, "a.svg")], cwd=ROOT, capture_output=True, text=True)
        self.assertEqual(proc.returncode, 1)
        self.assertNotIn("Traceback", proc.stderr)
        self.assertIn("가중치는 0보다 큰", proc.stderr)

    def test_info(self):
        code, out, _ = call("info", "koch", "-n", "3")
        self.assertEqual(code, 0)
        for n in range(4):
            self.assertRegex(out, rf"(?m)^{n}\s+[\d,]+$")
        self.assertIn("선분 125개", out)
        self.assertIn("최대 스택 깊이 0", out)
        code, out, _ = call("info", "koch", "-n", "3", "--json")
        data = json.loads(out)
        self.assertEqual([r["n"] for r in data["iterations"]], [0, 1, 2, 3])
        self.assertEqual(data["iterations"][-1]["length"], len(presets.get("koch").expand(3)))
        self.assertEqual(data["segments"], 125)
        self.assertEqual(len(data["bbox"]), 4)
        code, out, _ = call("info", "plant", "-n", "3", "--json")
        self.assertGreater(json.loads(out)["max_stack"], 0)

    def test_gallery(self):
        path = os.path.join(self.d, "out", "gallery.html")
        code, out, err = call("gallery", "-o", path)
        self.assertEqual(code, 0, err)
        with open(path, encoding="utf-8") as fh:
            page = fh.read()
        self.assertEqual(page.count('class="card"'), len(presets.names()))
        self.assertEqual(page.count("<svg"), len(presets.names()))
        for name in presets.names():
            self.assertIn(f'data-name="{name}"', page)
        self.assertNotRegex(page, r"https?://(?!www\.w3\.org/2000/svg)")
        self.assertNotIn("<script src", page)
        self.assertNotIn("<link", page)

    def test_ascii(self):
        code, out, _ = call("render", "hilbert", "-n", "2", "--ascii", "--cols", "40")
        self.assertEqual(code, 0)
        art = out.split("\n", 2)[2].rstrip("\n").split("\n")
        self.assertTrue(all(len(line) <= 40 for line in art))
        self.assertGreater(sum(line.count("#") for line in art), 40)

    def test_gallery_seeds(self):
        path = os.path.join(self.d, "g.html")
        code, _, err = call("gallery", "-o", path, "--seeds", "4")
        self.assertEqual(code, 0, err)
        with open(path, encoding="utf-8") as fh:
            page = fh.read()
        sec = re.search(r'<section class="seeds" data-name="bush">(.*?)</section>', page, re.S)
        self.assertIsNotNone(sec)
        svgs = re.findall(r"<svg.*?</svg>", sec.group(1), re.S)
        self.assertEqual(len(svgs), 4)
        # 제목(시드 표기) 제외한 그림 내용이 모두 달라야 한다
        bodies = {re.sub(r"<title>.*?</title>", "", s) for s in svgs}
        self.assertEqual(len(bodies), 4)
        stochastic = [ls.name for ls in presets.all_presets() if ls.stochastic]
        self.assertEqual(page.count('class="seeds"'), len(stochastic))


if __name__ == "__main__":
    unittest.main()
