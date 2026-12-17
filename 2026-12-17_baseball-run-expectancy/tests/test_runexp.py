"""runexp 인수 기준 테스트 — python3 -m unittest discover -s tests -v"""
import json
import math
import os
import random
import subprocess
import sys
import tempfile
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

from runexp import analysis, data, lineup, markov, sim  # noqa: E402
from runexp.model import EVENTS, STATES, index, parse_bases, runners, transition  # noqa: E402

HEADER = ",".join(data.COLUMNS)


def run(*args):
    p = subprocess.run([sys.executable, "-m", "runexp", *args], cwd=ROOT, capture_output=True, text=True)
    return p.returncode, p.stdout, p.stderr


def random_probs(rng):
    w = {e: rng.uniform(0.01, 1.0) for e in EVENTS}
    for e in ("K", "GO", "FO"):
        w[e] += 0.3
    t = sum(w.values())
    return {e: v / t for e, v in w.items()}


_TMP = tempfile.mkdtemp(prefix="runexp-test-")
DATA = os.path.join(_TMP, "league.csv")


def setUpModule():
    rc, out, err = run("generate", "--games", "120", "--seed", "11", "-o", DATA)
    assert rc == 0, err


def write_tmp(text, name="t.csv"):
    path = os.path.join(_TMP, name)
    with open(path, "w", encoding="utf-8") as f:
        f.write(text)
    return path


def row(gid, inn, half, batter, ob, bb, ev, oa, ba, runs, team="가람"):
    return f"{gid},{inn},{half},{team},{batter},{ob},{bb},{ev},{oa},{ba},{runs}"


HAND = "\n".join([
    HEADER,
    row("g1", 1, "초", "A", 0, "___", "1B", 0, "1__", 0),
    row("g1", 1, "초", "B", 0, "1__", "HR", 0, "___", 2),
    row("g1", 1, "초", "C", 0, "___", "K", 1, "___", 0),
    row("g1", 1, "초", "A", 1, "___", "K", 2, "___", 0),
    row("g1", 1, "초", "B", 2, "___", "K", 3, "___", 0),
    row("g1", 1, "말", "C", 0, "___", "K", 1, "___", 0),
    row("g1", 1, "말", "A", 1, "___", "BB", 1, "1__", 0),
    row("g1", 1, "말", "B", 1, "1__", "GO", 3, "___", 0),
    row("g1", 2, "초", "C", 0, "___", "2B", 0, "_2_", 0),
    row("g1", 2, "초", "A", 0, "_2_", "1B", 0, "1__", 1),
    row("g1", 2, "초", "B", 0, "1__", "FO", 1, "1__", 0),
    row("g1", 2, "초", "C", 1, "1__", "K", 2, "1__", 0),
    row("g1", 2, "초", "A", 2, "1__", "K", 3, "___", 0),
]) + "\n"


class TestModel(unittest.TestCase):
    def test_runner_conservation(self):  # A1
        for (m, o) in STATES:
            for e in EVENTS:
                nm, no, r = transition(m, o, e)
                self.assertIn(no, (0, 1, 2, 3))
                self.assertGreaterEqual(no, o)
                self.assertTrue(0 <= nm <= 7)
                made = no - o
                if no == 3:
                    self.assertEqual(nm, 0)
                    self.assertEqual(r, 0)  # 이닝을 끝내는 플레이는 무득점
                    self.assertLessEqual(made, runners(m) + 1)
                else:
                    self.assertEqual(runners(m) + 1, runners(nm) + r + made, (m, o, e))

    def test_event_rules(self):  # A2
        cases = [
            ("1_3", 0, "1B", "12_", 0, 1),
            ("1__", 0, "GO", "___", 2, 0),
            ("1__", 1, "GO", "___", 3, 0),
            ("__3", 1, "FO", "___", 2, 1),
            ("__3", 2, "FO", "___", 3, 0),
            ("1_3", 0, "BB", "123", 0, 0),
            ("123", 0, "BB", "123", 0, 1),
            ("123", 1, "HR", "___", 1, 4),
            ("12_", 0, "2B", "_23", 0, 1),
            ("_2_", 1, "3B", "__3", 1, 1),
            ("123", 0, "GO", "__3", 2, 1),   # 병살, 2루 주자 3루, 3루 주자 득점
            ("_23", 0, "GO", "__3", 1, 1),   # 1루 주자 없음: 진루 땅볼
        ]
        for b, o, e, nb, no, r in cases:
            self.assertEqual(transition(parse_bases(b), o, e), (parse_bases(nb), no, r), (b, o, e))


class TestData(unittest.TestCase):
    def test_generate_deterministic(self):  # A3
        a = data.to_csv(data.generate(5, 3))
        b = data.to_csv(data.generate(5, 3))
        c = data.to_csv(data.generate(5, 4))
        self.assertEqual(a, b)
        self.assertNotEqual(a, c)
        p1, p2 = os.path.join(_TMP, "d1.csv"), os.path.join(_TMP, "d2.csv")
        run("generate", "--games", "5", "--seed", "3", "-o", p1)
        run("generate", "--games", "5", "--seed", "3", "-o", p2)
        with open(p1, "rb") as f1, open(p2, "rb") as f2:
            self.assertEqual(f1.read(), f2.read())

    def test_generated_valid(self):  # A4
        with open(DATA, encoding="utf-8") as f:
            halves, errors, _ = data.parse_text(f.read(), strict=True)
        self.assertEqual(errors, [])
        self.assertEqual(len(halves), 120 * 18)
        for h in halves:
            self.assertEqual((h[0]["mask"], h[0]["outs"]), (0, 0))
            self.assertEqual(h[-1]["outs_after"], 3)
        rc, out, _ = run("validate", DATA, "--strict")
        self.assertEqual(rc, 0)
        self.assertIn("오류 없음", out)

    def test_validate_errors(self):  # A5
        # 열 누락
        p = write_tmp("game_id,inning,half\ng1,1,초\n", "missing.csv")
        rc, out, _ = run("validate", p)
        self.assertEqual(rc, 1)
        self.assertIn("필요한 열이 없습니다", out)
        self.assertIn("batter", out)
        text = "\n".join([
            HEADER,
            row("g1", 1, "초", "A", 0, "___", "XX", 1, "___", 0),        # 2행: 이벤트
            row("g1", 1, "초", "B", 1, "4__", "K", 2, "___", 0),         # 3행: 주자 표기
            row("g1", 1, "초", "C", 2, "___", "K", 3, "___", 0),         # 4행
            row("g1", 1, "말", "A", 0, "___", "1B", 0, "1__", 0),        # 5행
            row("g1", 1, "말", "B", 1, "___", "K", 2, "___", 0),         # 6행: 불연속
            row("g1", 1, "말", "C", 2, "___", "K", 3, "___", 0),         # 7행
            row("g1", 2, "초", "A", 1, "___", "K", 2, "___", 0),         # 8행: 시작 상태
            row("g1", 2, "초", "B", 2, "___", "K", 3, "___", 0),
            row("g1", 2, "말", "A", 0, "___", "K", 1, "___", 0),         # 10행: 3아웃 아님
        ]) + "\n"
        p = write_tmp(text, "broken.csv")
        rc, out, _ = run("validate", p)
        self.assertEqual(rc, 1, out)
        self.assertIn("2행: 알 수 없는 이벤트 'XX'", out)
        self.assertIn("3행: bases_before", out)
        self.assertIn("6행: 이전 타석 후 상태(무사 1__)와 이 타석 전 상태(1사 ___)가 다릅니다", out)
        self.assertIn("8행: 반이닝(g1 2회 초)이 무사 주자 없음", out)
        self.assertIn("10행: 반이닝(g1 2회 말)이 3아웃으로 끝나지 않았습니다", out)
        # 분석 명령도 같은 데이터는 거부(종료 코드 1)
        rc, _, err = run("matrix", p)
        self.assertEqual(rc, 1)
        self.assertIn("데이터 오류", err)

    def test_validate_strict(self):  # A6
        text = "\n".join([
            HEADER,
            row("g1", 1, "초", "A", 0, "___", "1B", 0, "_2_", 0),  # 규칙상 1__ 인데 _2_ (형식은 정상)
            row("g1", 1, "초", "B", 0, "_2_", "K", 1, "_2_", 0),
            row("g1", 1, "초", "C", 1, "_2_", "K", 2, "_2_", 0),
            row("g1", 1, "초", "A", 2, "_2_", "K", 3, "___", 0),
        ]) + "\n"
        p = write_tmp(text, "rule.csv")
        rc, out, _ = run("validate", p)
        self.assertEqual(rc, 0, out)
        rc, out, _ = run("validate", p, "--strict")
        self.assertEqual(rc, 1)
        self.assertIn("2행: 진루 규칙 불일치", out)


class TestAnalysis(unittest.TestCase):
    def test_matrix_handcalc(self):  # A7
        halves, errors, _ = data.parse_text(HAND, strict=True)
        self.assertEqual(errors, [])
        re, n = analysis.re24_matrix(halves)
        expect = {("___", 0): (0.75, 4), ("1__", 0): (1.0, 2), ("___", 1): (0.0, 2), ("___", 2): (0.0, 1),
                  ("1__", 1): (0.0, 2), ("_2_", 0): (1.0, 1), ("1__", 2): (0.0, 1)}
        for (b, o), (v, k) in expect.items():
            i = index(parse_bases(b), o)
            self.assertAlmostEqual(re[i], v, delta=1e-12)
            self.assertEqual(n[i], k)
        self.assertEqual(sum(n), 13)
        self.assertIsNone(re[index(7, 0)])

    def test_cli_matrix(self):  # A8
        rc, out, _ = run("matrix", DATA)
        self.assertEqual(rc, 0)
        lines = out.strip().splitlines()
        self.assertEqual(len(lines), 2 + 8)
        for b in ("___", "1__", "_2_", "__3", "12_", "1_3", "_23", "123"):
            self.assertTrue(any(l.startswith(b) for l in lines), b)
        rc, out, _ = run("matrix", DATA, "--json")
        d = json.loads(out)
        self.assertEqual(len(d), 24)
        self.assertIn("___,0", d)
        self.assertEqual(set(d["123,2"]), {"re", "n"})
        p = write_tmp(HAND, "hand.csv")
        d = json.loads(run("matrix", p, "--json")[1])
        self.assertIsNone(d["123,0"]["re"])
        self.assertEqual(d["123,0"]["n"], 0)
        self.assertIn("    - (    0)", run("matrix", p)[1])

    def test_player_re24_identity(self):  # A9
        with open(DATA, encoding="utf-8") as f:
            big = f.read()
        for text in (HAND, big):
            halves, errors, _ = data.parse_text(text)
            self.assertEqual(errors, [])
            re, _ = analysis.re24_matrix(halves)
            total = sum(p["re24"] for p in analysis.player_re24(halves, re).values())
            runs = sum(r["runs"] for h in halves for r in h)
            self.assertAlmostEqual(total, runs - len(halves) * re[index(0, 0)], delta=1e-6)
        halves, _, _ = data.parse_text(HAND)
        re, _ = analysis.re24_matrix(halves)
        tot = sum(p["re24"] for p in analysis.player_re24(halves, re).values())
        self.assertAlmostEqual(tot, 3 - 3 * 0.75, delta=1e-12)
        # 무사 홈런이 없어 ___,0 이 이닝 시작에만 나오는 데이터 → 합 0
        no_hr = "\n".join(l for l in HAND.splitlines() if ",HR," not in l and not l.startswith("g1,1,초"))
        halves, errors, _ = data.parse_text(no_hr + "\n")
        self.assertEqual(errors, [])
        re, _ = analysis.re24_matrix(halves)
        self.assertAlmostEqual(sum(p["re24"] for p in analysis.player_re24(halves, re).values()), 0.0, delta=1e-12)

    def test_cli_players(self):  # A10
        rc, out, _ = run("players", DATA, "--top", "5", "--min-pa", "30", "--json")
        self.assertEqual(rc, 0)
        d = json.loads(out)
        ps = d["players"]
        self.assertEqual(len(ps), 5)
        self.assertTrue(all(p["pa"] >= 30 for p in ps))
        self.assertEqual([p["re24"] for p in ps], sorted([p["re24"] for p in ps], reverse=True))
        for p in ps:
            self.assertAlmostEqual(p["re24_per_pa"], p["re24"] / p["pa"], delta=1e-12)
        self.assertAlmostEqual(d["total"], d["runs"] - d["half_innings"] * d["re_start"], delta=1e-6)
        rc, out, _ = run("players", DATA, "--top", "5", "--min-pa", "30")
        self.assertEqual(rc, 0)
        self.assertEqual(len([l for l in out.splitlines() if l.strip()[:1].isdigit()]), 5)
        self.assertIn("(✓)", out)
        rc, out, _ = run("players", DATA, "--min-pa", "100000", "--top", "5")
        self.assertEqual(rc, 0)


class TestMarkov(unittest.TestCase):
    def test_markov_bellman(self):  # A11
        rng = random.Random(5)
        for _ in range(30):
            p = random_probs(rng)
            E = markov.expected_runs(p)
            for (m, o) in STATES:
                acc = 0.0
                for e in EVENTS:
                    nm, no, r = transition(m, o, e)
                    acc += p[e] * (r + (0.0 if no == 3 else E[index(nm, no)]))
                self.assertAlmostEqual(E[index(m, o)], acc, delta=1e-9)

    def test_markov_distribution(self):  # A12
        rng = random.Random(8)
        for _ in range(6):
            p = random_probs(rng)
            E = markov.expected_runs(p)
            Z = markov.prob_scoreless(p)
            for (m, o) in [(0, 0), (1, 0), (7, 1), (6, 2), (5, 0)]:
                d = markov.run_distribution(p, m, o)
                self.assertAlmostEqual(sum(d), 1.0, delta=1e-9)
                self.assertAlmostEqual(sum(k * v for k, v in enumerate(d)), E[index(m, o)], delta=1e-6)
                self.assertAlmostEqual(d[0], Z[index(m, o)], delta=1e-9)

    def test_markov_closed_form(self):  # A13
        for h in (0.05, 0.2, 0.5):
            p = markov.check_probs({"HR": h, "K": 1 - h})
            E = markov.expected_runs(p)
            self.assertAlmostEqual(E[index(0, 0)], 3 * h / (1 - h), delta=1e-9)
            self.assertAlmostEqual(E[index(7, 2)], h * (4 + h / (1 - h)), delta=1e-9)
        E = markov.expected_runs(markov.check_probs({"K": 1.0}))
        self.assertTrue(all(abs(v) < 1e-12 for v in E))

    def test_cli_markov(self):  # A14
        rc, out, _ = run("markov", "--from", DATA)
        self.assertEqual(rc, 0)
        self.assertIn("데이터 RE24", out)
        self.assertEqual(len([l for l in out.splitlines() if l[:3] in
                              ("___", "1__", "_2_", "__3", "12_", "1_3", "_23", "123") and "," in l[:5]]), 24)
        self.assertIn("이닝 득점 분포", out)
        probs = "1B=.15,2B=.045,3B=.005,HR=.025,BB=.09,K=.2,GO=.245,FO=.24"
        rc, out, _ = run("markov", "--probs", probs, "--json", "--state", "123,1")
        self.assertEqual(rc, 0)
        d = json.loads(out)
        self.assertEqual(len(d["states"]), 24)
        self.assertEqual(d["distribution_state"], "123,1")
        self.assertAlmostEqual(sum(d["distribution"]), 1.0, delta=1e-9)
        self.assertNotIn("data_re", d["states"]["___,0"])
        d = json.loads(run("markov", "--from", DATA, "--json")[1])
        self.assertIn("data_re", d["states"]["___,0"])


class TestSim(unittest.TestCase):
    P = markov.check_probs(data.BASE_PROBS)

    def test_simulate_deterministic(self):  # A15
        a = sim.simulate(self.P, 1, 0, 2000, 9)
        b = sim.simulate(self.P, 1, 0, 2000, 9)
        self.assertEqual(a, b)
        self.assertNotEqual(a["mean"], sim.simulate(self.P, 1, 0, 2000, 10)["mean"])

    def test_simulate_matches_markov(self):  # A16
        E = markov.expected_runs(self.P)
        Z = markov.prob_scoreless(self.P)
        for (m, o), seed in (((0, 0), 1), ((3, 1), 2), ((7, 2), 3)):
            r = sim.simulate(self.P, m, o, 20000, seed)
            self.assertLess(abs(r["mean"] - E[index(m, o)]), 4 * r["se"], (m, o))
            self.assertLess(abs(r["p_score"] - (1 - Z[index(m, o)])), 4 * r["p_score_se"], (m, o))

    def test_cli_simulate(self):  # A17
        rc, out, _ = run("simulate", "--from", DATA, "--state", "1__,0", "-n", "5000", "--seed", "1")
        self.assertEqual(rc, 0)
        for s in ("시뮬레이션", "95% CI", "정확값", "P(득점≥1)", "득점 분포", "무사 1__"):
            self.assertIn(s, out)
        d = json.loads(run("simulate", "-n", "3000", "--seed", "4", "--json")[1])
        self.assertEqual(d["n"], 3000)
        self.assertEqual(len(d["ci95"]), 2)


class TestErrors(unittest.TestCase):
    def test_cli_errors(self):  # A18
        cases = [
            (["markov", "--probs", "1B=.1,K=.8"], "합"),
            (["markov", "--probs", "1B=-.1,K=1.1"], "0 이상"),
            (["markov", "--probs", "SB=.1,K=.9"], "알 수 없는 이벤트"),
            (["markov", "--probs", "HR=.97,K=.03"], "아웃 확률"),
            (["simulate", "--state", "4__,0"], "주자 표기"),
            (["simulate", "--state", "1__,3"], "0~2"),
            (["markov", "--from", "없는파일.csv"], "찾을 수 없습니다"),
            (["matrix", "없는파일.csv"], "찾을 수 없습니다"),
            (["simulate", "-n", "1"], "-n"),
            (["lineup", "--from", DATA, "--team", "없는팀"], "데이터에 없습니다"),
            (["lineup", "--from", DATA, "--team", "가람", "--order", "1,1,2,3,4,5,6,7,8"], "한 번씩"),
            (["matrix"], "명령줄 인자"),
        ]
        for args, frag in cases:
            rc, out, err = run(*args)
            self.assertEqual(rc, 2, (args, out, err))
            self.assertIn("오류", err, args)
            self.assertIn(frag, err, args)


class TestLineup(unittest.TestCase):
    def test_lineup_uniform(self):  # A19
        rng = random.Random(3)
        for _ in range(3):
            p = random_probs(rng)
            total, per = lineup.game_expected_runs([p] * 9)
            self.assertAlmostEqual(total, 9 * markov.expected_runs(p)[index(0, 0)], delta=1e-9)
            self.assertEqual(len(per), 9)

    def test_cli_lineup(self):  # A20
        rc, out, _ = run("lineup", "--from", DATA, "--team", "가람", "--sim", "4000", "--seed", "2", "--json")
        self.assertEqual(rc, 0)
        d = json.loads(out)
        self.assertEqual(len(d["order"]), 9)
        self.assertLess(abs(d["sim"]["z"]), 4)
        self.assertAlmostEqual(sum(d["per_inning"]), d["expected_runs"], delta=1e-9)
        d2 = json.loads(run("lineup", "--from", DATA, "--team", "가람", "--order", "9,8,7,6,5,4,3,2,1", "--json")[1])
        self.assertNotAlmostEqual(d2["expected_runs"], d["expected_runs"], places=6)
        self.assertEqual(d2["order"], list(reversed(d["order"])))
        self.assertAlmostEqual(d2["default_expected_runs"], d["expected_runs"], delta=1e-9)


class TestReport(unittest.TestCase):
    def test_cli_report(self):  # A21 (파일 부분)
        out_path = os.path.join(_TMP, "r.html")
        rc, out, _ = run("report", DATA, "-o", out_path)
        self.assertEqual(rc, 0)
        with open(out_path, encoding="utf-8") as f:
            html = f.read()
        self.assertEqual(html.count('class="heat"'), 24)
        self.assertIn('id="compare"', html)
        self.assertEqual(html.count("<tr><td>"), 24)
        self.assertIn('<svg id="bars"', html)
        self.assertGreaterEqual(html.count('class="bar '), 10)
        self.assertNotRegex(html, r"https?://")
        sys.path.insert(0, os.path.join(ROOT, "tools"))
        import check_html
        self.assertEqual(check_html.check(out_path), [])


class TestDocs(unittest.TestCase):
    def test_storyboard(self):  # D1
        sys.path.insert(0, os.path.join(ROOT, "tools"))
        import check_html
        self.assertEqual(check_html.check(os.path.join(ROOT, "storyboard.html")), [])


if __name__ == "__main__":
    unittest.main()
