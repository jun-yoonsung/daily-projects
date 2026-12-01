import unittest

from nbtc.evaluate import metrics, stratified_kfold, stratified_split

LABELS = ["a"] * 10 + ["b"] * 6 + ["c"] * 4


class TestEvaluate(unittest.TestCase):
    def test_stratified_split(self):
        tr, te = stratified_split(LABELS, 0.25, seed=3)
        self.assertEqual(sorted(tr + te), list(range(len(LABELS))))
        self.assertFalse(set(tr) & set(te))
        for c in "abc":
            self.assertTrue(any(LABELS[i] == c for i in tr))
            self.assertTrue(any(LABELS[i] == c for i in te))
        self.assertEqual([LABELS[i] for i in te].count("a"), 2)  # round(10*.25)=2
        self.assertEqual(stratified_split(LABELS, 0.25, seed=3), (tr, te))
        self.assertNotEqual(stratified_split(LABELS, 0.25, seed=4), (tr, te))
        with self.assertRaises(ValueError):
            stratified_split(["a", "a", "b"], 0.5)

    def test_metrics_hand_computed(self):
        y_true = ["a", "a", "a", "b", "b", "c"]
        y_pred = ["a", "a", "b", "b", "a", "a"]
        m = metrics(y_true, y_pred, ["a", "b", "c"])
        self.assertAlmostEqual(m["accuracy"], 3 / 6)
        self.assertEqual(m["confusion"], [[2, 1, 0], [1, 1, 0], [1, 0, 0]])
        pa = m["per_class"]["a"]
        self.assertAlmostEqual(pa["precision"], 2 / 4)
        self.assertAlmostEqual(pa["recall"], 2 / 3)
        self.assertAlmostEqual(pa["f1"], 2 * (.5 * 2 / 3) / (.5 + 2 / 3))
        pb = m["per_class"]["b"]
        self.assertAlmostEqual(pb["precision"], 1 / 2)
        self.assertAlmostEqual(pb["recall"], 1 / 2)
        pc = m["per_class"]["c"]
        self.assertEqual((pc["precision"], pc["recall"], pc["f1"], pc["support"]), (0.0, 0.0, 0.0, 1))

    def test_kfold_covers_all_once(self):
        folds = stratified_kfold(LABELS, 4, seed=1)
        self.assertEqual(len(folds), 4)
        seen = sorted(i for _, te in folds for i in te)
        self.assertEqual(seen, list(range(len(LABELS))))
        for tr, te in folds:
            self.assertEqual(sorted(tr + te), list(range(len(LABELS))))
            self.assertIn(len(te), (5,))  # 20 / 4
            self.assertEqual([LABELS[i] for i in te].count("c"), 1)

    def test_kfold_bad_k(self):
        with self.assertRaisesRegex(ValueError, "2 이상"):
            stratified_kfold(LABELS, 1)
        with self.assertRaisesRegex(ValueError, "가장 작은 클래스"):
            stratified_kfold(LABELS, 5)


if __name__ == "__main__":
    unittest.main()
