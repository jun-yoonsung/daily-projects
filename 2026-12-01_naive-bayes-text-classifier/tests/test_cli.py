import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
SAMPLE = os.path.join(ROOT, "data", "inquiries.csv")


def run(*args):
    p = subprocess.run([sys.executable, "-m", "nbtc", *args], cwd=ROOT, capture_output=True, text=True)
    return p.returncode, p.stdout, p.stderr


class TestCli(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.mkdtemp()
        cls.model = os.path.join(cls.tmp, "model.json")
        code, cls.train_out, err = run("train", SAMPLE, "-o", cls.model, "--alpha", "0.5")
        assert code == 0, err

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.tmp)

    def test_stats(self):
        code, out, _ = run("stats", SAMPLE)
        self.assertEqual(code, 0)
        self.assertIn("문장 수: 200", out)
        self.assertIn("클래스: 4", out)
        self.assertIn("어휘(both):", out)
        for c in ["결제", "계정", "배송", "환불"]:
            self.assertIn(c, out)

    def test_bad_csv_exit_code(self):
        bad = os.path.join(self.tmp, "bad.csv")
        with open(bad, "w", encoding="utf-8") as f:
            f.write("label,text\n배송,택배\n환불,\n")
        code, out, err = run("stats", bad)
        self.assertEqual(code, 2)
        self.assertIn("오류: 3행: text 값이 비어 있습니다", err)

    def test_train_and_predict(self):
        self.assertTrue(os.path.exists(self.model))
        self.assertIn("문장 200개", self.train_out)
        self.assertIn("클래스 4개", self.train_out)
        self.assertIn("어휘", self.train_out)
        with open(self.model, encoding="utf-8") as f:
            self.assertEqual(json.load(f)["alpha"], 0.5)
        code, out, _ = run("predict", "-m", self.model, "택배가 아직도 안 왔어요")
        self.assertEqual(code, 0)
        self.assertTrue(out.splitlines()[1].strip().startswith("1. 배송"))
        code, out, _ = run("predict", "-m", self.model, "--top", "2", "택배가 아직도 안 왔어요")
        self.assertEqual(len([ln for ln in out.splitlines() if ln.strip()[:2] in ("1.", "2.", "3.", "4.")]), 2)
        code, out, _ = run("predict", "-m", self.model, "--json", "택배가 아직도 안 왔어요")
        data = json.loads(out)
        self.assertEqual(data[0]["top"][0]["label"], "배송")
        self.assertEqual(len(data[0]["top"]), 4)

    def test_predict_file(self):
        path = os.path.join(self.tmp, "new.txt")
        with open(path, "w", encoding="utf-8") as f:
            f.write("택배가 아직도 안 왔어요\n\n로그인이 자꾸 실패해요\n반품하고 싶어요\n")
        code, out, _ = run("predict", "-m", self.model, "--file", path)
        self.assertEqual(code, 0)
        lines = out.splitlines()
        self.assertEqual(len(lines), 3)
        self.assertTrue(lines[0].startswith("배송"))
        self.assertTrue(lines[1].startswith("계정"))
        self.assertTrue(lines[2].startswith("환불"))

    def test_evaluate(self):
        code, out, _ = run("evaluate", SAMPLE, "--seed", "7")
        self.assertEqual(code, 0)
        for s in ["정확도:", "기준선(최빈 클래스", "정밀도", "재현율", "F1", "혼동 행렬"]:
            self.assertIn(s, out)
        code, out, _ = run("evaluate", SAMPLE, "--seed", "7", "--json")
        res = json.loads(out)
        self.assertGreater(res["accuracy"], res["baseline_accuracy"])
        self.assertGreaterEqual(res["accuracy"], 0.80)

    def test_cv(self):
        code, out, _ = run("cv", SAMPLE, "-k", "5")
        self.assertEqual(code, 0)
        self.assertEqual(len([ln for ln in out.splitlines() if ln.startswith("폴드 ")]), 5)
        self.assertRegex(out, r"평균 정확도: 0\.\d{3} ± 0\.\d{3} \(k=5\)")
        code, _, err = run("cv", SAMPLE, "-k", "1")
        self.assertEqual(code, 2)
        self.assertIn("오류:", err)

    def test_explain(self):
        code, out, _ = run("explain", "-m", self.model, "카드 결제가 두 번 됐어요")
        self.assertEqual(code, 0)
        self.assertIn("예측: 결제", out)
        self.assertIn("비교:", out)
        self.assertIn("기여도", out)
        code, out, _ = run("explain", "-m", self.model, "--top", "5")
        self.assertEqual(code, 0)
        lines = [ln for ln in out.splitlines() if ln.startswith("[")]
        self.assertEqual(len(lines), 4)
        for ln in lines:
            self.assertEqual(len(ln.split("] ", 1)[1].split(", ")), 5)

    def test_tune(self):
        code, out, _ = run("tune", SAMPLE, "--alphas", "0.1,0.5,1,2", "-k", "5")
        self.assertEqual(code, 0)
        for a in ["0.1", "0.5", "1", "2"]:
            self.assertRegex(out, rf"(?m)^\s+{a}\s+0\.\d{{3}}")
        self.assertRegex(out, r"최고 alpha: (0\.1|0\.5|1|2) \(평균 정확도 0\.\d{3}, k=5\)")
        code, _, err = run("tune", SAMPLE, "--alphas", "0,1")
        self.assertEqual(code, 2)

    def test_html_report(self):
        path = os.path.join(self.tmp, "report.html")
        code, out, _ = run("evaluate", SAMPLE, "--html", path)
        self.assertEqual(code, 0)
        with open(path, encoding="utf-8") as f:
            doc = f.read()
        self.assertTrue(doc.startswith("<!DOCTYPE html>"))
        self.assertIn("혼동 행렬", doc)
        self.assertIn("정밀도", doc)
        self.assertNotIn("<script src", doc)
        self.assertNotIn("<link", doc)
        self.assertNotIn("http", doc)


if __name__ == "__main__":
    unittest.main()
