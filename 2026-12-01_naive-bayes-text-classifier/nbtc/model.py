"""다항(Multinomial) 나이브 베이즈 분류기 (라플라스 스무딩)."""
import json
import math
from collections import Counter

from .tokenizer import tokenize, MODES

MODEL_VERSION = 1


class NaiveBayes:
    def __init__(self, features="both", alpha=1.0):
        if features not in MODES:
            raise ValueError(f"알 수 없는 토큰 모드: {features!r}")
        if not (isinstance(alpha, (int, float)) and alpha > 0):
            raise ValueError(f"alpha는 0보다 커야 합니다: {alpha}")
        self.features = features
        self.alpha = float(alpha)
        self.classes = []
        self.class_doc_counts = {}
        self.token_counts = {}
        self.class_token_totals = {}
        self.vocab = set()

    # ---------- 학습 ----------
    def fit(self, texts, labels):
        if len(texts) != len(labels) or not texts:
            raise ValueError("학습 데이터가 비어 있거나 텍스트/라벨 개수가 다릅니다")
        classes = sorted(set(labels))
        if len(classes) < 2:
            raise ValueError("클래스가 2개 이상 필요합니다")
        self.classes = classes
        self.class_doc_counts = {c: 0 for c in classes}
        counts = {c: Counter() for c in classes}
        for text, label in zip(texts, labels):
            self.class_doc_counts[label] += 1
            counts[label].update(tokenize(text, self.features))
        self.token_counts = {c: dict(counts[c]) for c in classes}
        self.class_token_totals = {c: sum(counts[c].values()) for c in classes}
        self.vocab = set().union(*(counts[c].keys() for c in classes))
        return self

    # ---------- 확률 ----------
    def _check_fitted(self):
        if not self.classes:
            raise ValueError("모델이 학습되지 않았습니다")

    def log_prior(self, c):
        total = sum(self.class_doc_counts.values())
        return math.log(self.class_doc_counts[c] / total)

    def log_cond(self, c, token):
        """log P(token | c) = log((n(c,t)+α) / (N(c)+α|V|))"""
        n = self.token_counts[c].get(token, 0)
        denom = self.class_token_totals[c] + self.alpha * len(self.vocab)
        return math.log((n + self.alpha) / denom)

    def _known_counts(self, text):
        return Counter(t for t in tokenize(text, self.features) if t in self.vocab)

    def joint_log(self, text):
        """클래스별 log P(c) + Σ count(t)·log P(t|c). 어휘에 없는 토큰은 무시."""
        self._check_fitted()
        counts = self._known_counts(text)
        return {
            c: self.log_prior(c) + sum(k * self.log_cond(c, t) for t, k in counts.items())
            for c in self.classes
        }

    def predict_proba(self, text):
        """[(클래스, 확률), ...] 확률 내림차순 (동률이면 클래스 이름순)."""
        scores = self.joint_log(text)
        m = max(scores.values())
        exps = {c: math.exp(s - m) for c, s in scores.items()}
        z = sum(exps.values())
        return sorted(((c, e / z) for c, e in exps.items()), key=lambda x: (-x[1], x[0]))

    def predict(self, text):
        return self.predict_proba(text)[0][0]

    # ---------- 설명 ----------
    def top_tokens(self, n=10):
        """클래스별 대표 토큰: log P(t|c) − 다른 클래스들의 평균 log P(t|c') 내림차순."""
        self._check_fitted()
        result = {}
        for c in self.classes:
            others = [o for o in self.classes if o != c]
            scored = []
            for t in self.token_counts[c]:  # 해당 클래스에 등장한 토큰만 후보
                other_mean = sum(self.log_cond(o, t) for o in others) / len(others)
                scored.append((t, self.log_cond(c, t) - other_mean))
            scored.sort(key=lambda x: (-x[1], x[0]))
            result[c] = scored[:n]
        return result

    def explain(self, text):
        """1위 vs 2위 클래스의 로그 확률 차이를 사전 차이 + 토큰별 기여도로 분해."""
        ranked = self.predict_proba(text)
        best, second = ranked[0][0], ranked[1][0]
        scores = self.joint_log(text)
        prior_diff = self.log_prior(best) - self.log_prior(second)
        contribs = [
            (t, k, k * (self.log_cond(best, t) - self.log_cond(second, t)))
            for t, k in self._known_counts(text).items()
        ]
        contribs.sort(key=lambda x: (-x[2], x[0]))
        return {
            "predicted": best,
            "compared": second,
            "log_diff": scores[best] - scores[second],
            "prior_diff": prior_diff,
            "contributions": contribs,  # (토큰, 등장 횟수, 기여도)
            "proba": ranked,
        }

    # ---------- 저장/불러오기 ----------
    def to_dict(self):
        self._check_fitted()
        return {
            "version": MODEL_VERSION,
            "features": self.features,
            "alpha": self.alpha,
            "classes": self.classes,
            "class_doc_counts": self.class_doc_counts,
            "token_counts": self.token_counts,
            "class_token_totals": self.class_token_totals,
            "vocab_size": len(self.vocab),
        }

    @classmethod
    def from_dict(cls, d):
        if d.get("version") != MODEL_VERSION:
            raise ValueError(f"지원하지 않는 모델 버전: {d.get('version')}")
        m = cls(d["features"], d["alpha"])
        m.classes = list(d["classes"])
        m.class_doc_counts = {c: int(v) for c, v in d["class_doc_counts"].items()}
        m.token_counts = {c: {t: int(k) for t, k in tc.items()} for c, tc in d["token_counts"].items()}
        m.class_token_totals = {c: int(v) for c, v in d["class_token_totals"].items()}
        m.vocab = set().union(*(m.token_counts[c].keys() for c in m.classes))
        return m

    def save(self, path):
        with open(path, "w", encoding="utf-8") as f:
            json.dump(self.to_dict(), f, ensure_ascii=False, indent=1, sort_keys=True)

    @classmethod
    def load(cls, path):
        with open(path, encoding="utf-8") as f:
            return cls.from_dict(json.load(f))
