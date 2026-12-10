import json
import os
import random
import re
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, ROOT)
os.chdir(ROOT)

from tennisprob.engine import Format, game, tiebreak, set_dist, set_win, match_win  # noqa: E402
from tennisprob.state import MatchState, ScoreError, from_score  # noqa: E402
from tennisprob.sim import simulate  # noqa: E402
from tennisprob.players import load_players, combine  # noqa: E402
from tennisprob.cli import main  # noqa: E402

FORMATS = [Format(b, f) for b in (3, 5) for f in ("tb", "super", "adv")]
EPS = 1e-9


def run(*argv):
    out, err = [], []
    code = main(list(argv), out=out.append, err=err.append)
    return code, "\n".join(out), "\n".join(err)


def tb_forward(pa, pb, first, target, max_points=200):
    """독립 구현: 닫힌 형식 없이 포인트 200개까지 전방 DP (서버 공식도 다르게 작성)."""
    probs = {(0, 0): 1.0}
    win = 0.0
    for k in range(max_points):
        nxt = {}
        srv = first if ((k + 1) // 2) % 2 == 0 else 1 - first
        x = pa if srv == 0 else 1 - pb
        for (a, b), pr in probs.items():
            for (na, nb, q) in ((a + 1, b, x), (a, b + 1, 1 - x)):
                if na >= target and na - nb >= 2:
                    win += pr * q
                elif nb >= target and nb - na >= 2:
                    pass
                else:
                    nxt[(na, nb)] = nxt.get((na, nb), 0.0) + pr * q
        probs = nxt
    return win


class TestGame(unittest.TestCase):
    def test_game_known_values(self):
        self.assertAlmostEqual(game(0.6), 0.735729, places=6)
        for a, b in ((0, 0), (2, 2), (3, 3)):
            self.assertAlmostEqual(game(0.5, a, b), 0.5, delta=EPS)
        self.assertAlmostEqual(game(0.5, 3, 0), 0.9375, delta=EPS)

    def test_game_recursion(self):
        rng = random.Random(1)
        for _ in range(300):
            p = rng.uniform(0.05, 0.95)
            a, b = rng.randint(0, 6), rng.randint(0, 6)
            if (a >= 4 and a - b >= 2) or (b >= 4 and b - a >= 2):
                continue
            if a >= 3 and b >= 3 and abs(a - b) > 1:
                continue
            self.assertAlmostEqual(game(p, a, b), p * game(p, a + 1, b) + (1 - p) * game(p, a, b + 1), delta=EPS)


class TestTiebreak(unittest.TestCase):
    def test_tiebreak_symmetry(self):
        for p in (0.3, 0.5, 0.62, 0.8):
            self.assertAlmostEqual(tiebreak(p, p, 0, 0, 0, 7), 0.5, delta=EPS)
            self.assertAlmostEqual(tiebreak(p, p, 0, 0, 1, 10), 0.5, delta=EPS)

    def test_tiebreak_vs_enumeration(self):
        rng = random.Random(2)
        for _ in range(40):
            pa, pb = rng.uniform(0.4, 0.85), rng.uniform(0.4, 0.85)
            for first in (0, 1):
                for target in (7, 10):
                    self.assertAlmostEqual(tiebreak(pa, pb, 0, 0, first, target), tb_forward(pa, pb, first, target), delta=EPS)


class TestSetMatch(unittest.TestCase):
    def test_set_symmetry(self):
        for p in (0.55, 0.64, 0.75):
            for kind in ("tb7", "tb10", "adv"):
                for srv in (0, 1):
                    self.assertAlmostEqual(set_win(p, p, srv, kind), 0.5, delta=EPS)

    def test_set_distribution(self):
        for kind in ("tb7", "tb10", "adv"):
            d = set_dist(0.66, 0.6, 0, 0, 0, kind)
            self.assertAlmostEqual(sum(pr for _, _, pr in d), 1.0, delta=EPS)
            for w, ns, pr in d:
                self.assertIn(w, (0, 1)); self.assertIn(ns, (0, 1)); self.assertGreaterEqual(pr, 0)

    def test_match_symmetry(self):
        for fmt in FORMATS:
            for p in (0.58, 0.67):
                self.assertAlmostEqual(match_win(p, p, fmt), 0.5, delta=EPS)

    def test_match_longer_favors_stronger(self):
        for f in ("tb", "super", "adv"):
            self.assertGreater(match_win(0.66, 0.62, Format(5, f)), match_win(0.66, 0.62, Format(3, f)))

    def test_match_swap(self):
        rng = random.Random(3)
        for fmt in FORMATS:
            pa, pb = rng.uniform(0.5, 0.8), rng.uniform(0.5, 0.8)
            for first in (0, 1):
                self.assertAlmostEqual(match_win(pa, pb, fmt, first) + match_win(pb, pa, fmt, 1 - first), 1.0, delta=EPS)
            # iid 모델에서는 첫 서버가 매치 확률에 영향을 주지 않는다(Newton & Keller)
            self.assertAlmostEqual(match_win(pa, pb, fmt, 0), match_win(pa, pb, fmt, 1), delta=1e-9)


class TestState(unittest.TestCase):
    def test_state_game_and_server(self):
        st = MatchState()
        for _ in range(4):
            st.apply_point(0)
        self.assertEqual(st.games, [1, 0])
        self.assertEqual(st.points, [0, 0])
        self.assertEqual(st.server, 1)

    def test_state_tiebreak_serving(self):
        st = from_score(Format(), "0-0", "5-6", "0-0", "A")
        for _ in range(4):
            st.apply_point(0)          # A 가 서브 게임 지킴 → 6-6
        self.assertTrue(st.tiebreak)
        self.assertEqual(st.tb_first, 1)   # 다음 게임 서버 B 가 TB 첫 서버
        servers = [st.server]
        seq = [0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 0]   # 7-5 로 A 승
        for w in seq[:-1]:
            st.apply_point(w)
            servers.append(st.server)
        self.assertEqual(servers, [1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1])
        st.apply_point(seq[-1])
        self.assertEqual(st.sets, [1, 0])
        self.assertEqual(st.set_scores[-1], (7, 6, 5))
        self.assertEqual(st.server, 0)     # TB 첫 리시버(A)가 다음 세트 첫 서버
        self.assertFalse(st.tiebreak)

    def test_state_validation(self):
        bad = [("0-0", "0-0", "AD-AD"), ("0-0", "8-3", "0-0"), ("0-0", "6-2", "0-0"), ("0-0", "7-6", "0-0"),
               ("2-0", "1-0", "0-0"), ("3-0", "0-0", "0-0"), ("0-0", "6-6", "30-15"), ("0-0", "6-6", "8-5"),
               ("0-0", "3-3", "AD-30"), ("0-0", "3-3", "50-0"), ("x", "0-0", "0-0")]
        for s, g, p in bad:
            with self.assertRaises(ScoreError, msg=(s, g, p)):
                from_score(Format(), s, g, p, "A")
        with self.assertRaises(ScoreError):
            from_score(Format(), "0-0", "0-0", "0-0", "C")
        # 올바른 예
        st = from_score(Format(3, "adv"), "1-1", "9-8", "AD-40", "B")
        self.assertEqual(st.points, [4, 3])
        st = from_score(Format(3, "super"), "1-1", "6-6", "9-9", "A")
        self.assertTrue(st.tiebreak)

    def test_martingale_consistency(self):
        rng = random.Random(4)
        checked = 0
        for fmt in FORMATS:
            for _ in range(6):
                pa, pb = rng.uniform(0.45, 0.8), rng.uniform(0.45, 0.8)
                st = MatchState(fmt, rng.randint(0, 1))
                while not st.finished:
                    x = st.p_point_a(pa, pb)
                    pa_after = st.copy().apply_point(0).win_prob(pa, pb)
                    pb_after = st.copy().apply_point(1).win_prob(pa, pb)
                    self.assertAlmostEqual(st.win_prob(pa, pb), x * pa_after + (1 - x) * pb_after, delta=EPS)
                    checked += 1
                    st.apply_point(0 if rng.random() < x else 1)
                self.assertIn(st.win_prob(pa, pb), (0.0, 1.0))
        self.assertGreater(checked, 3000)


class TestSimulate(unittest.TestCase):
    def test_simulate_deterministic(self):
        self.assertEqual(simulate(0.64, 0.6, n=500, seed=9), simulate(0.64, 0.6, n=500, seed=9))

    def test_simulate_matches_exact(self):
        for fmt, seed in ((Format(3, "tb"), 1), (Format(5, "adv"), 2), (Format(3, "super"), 3)):
            r = simulate(0.65, 0.62, fmt, n=20000, seed=seed)
            self.assertLess(abs(r["win_rate"] - r["exact"]), 4 * r["se"], msg=fmt)


class TestCLI(unittest.TestCase):
    def test_cli_live(self):
        code, out, _ = run("live", "--pa", "0.65", "--pb", "0.62", "--sets", "1-0", "--games", "5-4", "--points", "40-0", "--server", "A")
        self.assertEqual(code, 0)
        self.assertIn("1-0 | 5-4 | 40-0", out)
        self.assertIn("포인트 중요도", out)
        wp = float(re.search(r"A 매치 승리 확률\s+([\d.]+)", out).group(1))
        self.assertGreaterEqual(wp, 0.95)

    def test_cli_live_finished(self):
        code, out, _ = run("live", "--pa", "0.65", "--pb", "0.62", "--sets", "2-0")
        self.assertEqual(code, 0)
        self.assertIn("경기가 이미 끝났습니다", out)
        self.assertIn("1.0000", out)
        code, out, _ = run("live", "--pa", "0.65", "--pb", "0.62", "--sets", "1-3", "--best-of", "5")
        self.assertIn("0.0000", out)

    def test_cli_simulate(self):
        code, out, _ = run("simulate", "--pa", "0.65", "--pb", "0.62", "-n", "5000", "--seed", "1")
        self.assertEqual(code, 0)
        for key in ("A 승률(시뮬레이션)", "95% CI", "A 승률(정확 계산)", "평균: 세트", "포인트", "세트 스코어(A-B)", "2-0", "0-2"):
            self.assertIn(key, out)

    def test_cli_players(self):
        code, out, _ = run("players", "samples/players.csv")
        self.assertEqual(code, 0)
        self.assertGreaterEqual(len(load_players("samples/players.csv")), 8)
        self.assertIn("강서브", out)
        self.assertIn("0.72", out)

    def test_predict_formula(self):
        pl = load_players("samples/players.csv")
        n = len(pl)
        f_av = sum(p["serve_won"] for p in pl.values()) / n
        g_av = sum(p["return_won"] for p in pl.values()) / n
        A, B = pl["강서브"], pl["철벽리턴"]
        pa, pb, _, _ = combine(pl, "강서브", "철벽리턴")
        self.assertAlmostEqual(pa, f_av + (A["serve_won"] - f_av) - (B["return_won"] - g_av), delta=EPS)
        self.assertAlmostEqual(pb, f_av + (B["serve_won"] - f_av) - (A["return_won"] - g_av), delta=EPS)
        code, out, _ = run("predict", "강서브", "철벽리턴")
        self.assertEqual(code, 0)
        self.assertIn(f"{match_win(pa, pb):.4f}", out)
        code, out, _ = run("predict", "신예", "신예")
        self.assertIn("신예 매치 승리 확률  0.5000", out)

    def test_cli_report(self):
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, "r.html")
            code, out, _ = run("report", "--pa", "0.65", "--pb", "0.62", "--seed", "3", "-o", path)
            self.assertEqual(code, 0)
            with open(path, encoding="utf-8") as f:
                src = f.read()
        n_points = int(re.search(r"\((\d+)포인트\)", out).group(1))
        coords = re.search(r'<polyline id="line" class="line" points="([^"]+)"', src).group(1).split()
        self.assertEqual(len(coords), n_points + 1)
        self.assertGreaterEqual(src.count('class="setmark"'), 2)
        self.assertEqual(src.count('class="key"'), 5)
        self.assertEqual(len(re.findall(r"<tr><td>#\d+", src)), 5)
        self.assertIn('id="scoreline"', src)
        self.assertNotRegex(src, r"https?://")

    def test_cli_errors(self):
        cases = [("prob", "--pa", "1.2", "--pb", "0.6"), ("prob", "--pa", "0", "--pb", "0.6"),
                 ("prob", "--pa", "0.6", "--pb", "0.6", "--best-of", "4"),
                 ("players", "nope.csv"), ("predict", "강서브", "없는선수"),
                 ("live", "--pa", "0.6", "--pb", "0.6", "--points", "50-0"),
                 ("prob", "--pa", "abc", "--pb", "0.6"), ("prob", "--pa", "0.6", "--pb", "0.6", "--final-set", "x")]
        for c in cases:
            code, _, err = run(*c)
            self.assertEqual(code, 2, c)
            self.assertTrue(err.startswith("오류:"), (c, err))
            self.assertRegex(err, r"[가-힣]")

    def test_cli_table(self):
        code, out, _ = run("table", "--pb", "0.62", "--from", "0.55", "--to", "0.75", "--step", "0.05")
        self.assertEqual(code, 0)
        rows = [l.split() for l in out.splitlines() if re.match(r"\s*0\.\d{3}\s", l)]
        self.assertEqual(len(rows), 5)
        m = [float(r[3]) for r in rows]
        self.assertEqual(m, sorted(m))
        self.assertTrue(all(a < b for a, b in zip(m, m[1:])))

    def test_cli_json(self):
        code, out, _ = run("prob", "--pa", "0.65", "--pb", "0.62", "--json")
        d = json.loads(out)
        for k in ("match", "set", "tiebreak", "hold_a", "hold_b"):
            self.assertIn(k, d)
        code, out, _ = run("live", "--pa", "0.65", "--pb", "0.62", "--games", "3-2", "--points", "15-30", "--json")
        d = json.loads(out)
        self.assertIn("win_prob", d); self.assertIn("importance", d)
        self.assertAlmostEqual(d["importance"], d["if_a"] - d["if_b"], delta=EPS)


if __name__ == "__main__":
    unittest.main()
