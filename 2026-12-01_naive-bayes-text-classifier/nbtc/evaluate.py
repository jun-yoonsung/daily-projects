"""층화 분할, k-겹 교차 검증, 분류 지표."""
import math
import random
from collections import Counter, defaultdict

from .model import NaiveBayes


def _by_class(labels):
    groups = defaultdict(list)
    for i, y in enumerate(labels):
        groups[y].append(i)
    return groups


def stratified_split(labels, test_ratio=0.25, seed=0):
    """클래스 비율을 유지하며 (학습 인덱스, 검증 인덱스)를 반환. 각 클래스가 양쪽에 최소 1개."""
    if not 0 < test_ratio < 1:
        raise ValueError("test-ratio는 0과 1 사이여야 합니다")
    rng = random.Random(seed)
    train, test = [], []
    for y in sorted(_by_class(labels)):
        idx = _by_class(labels)[y][:]
        if len(idx) < 2:
            raise ValueError(f"클래스 '{y}'의 문장이 2개 미만이라 분할할 수 없습니다")
        rng.shuffle(idx)
        n_test = min(len(idx) - 1, max(1, round(len(idx) * test_ratio)))
        test.extend(idx[:n_test])
        train.extend(idx[n_test:])
    return sorted(train), sorted(test)


def stratified_kfold(labels, k=5, seed=0):
    """k개의 (학습 인덱스, 검증 인덱스). 모든 샘플이 정확히 한 번 검증 폴드에 들어간다."""
    groups = _by_class(labels)
    smallest = min(len(v) for v in groups.values())
    if k < 2:
        raise ValueError("k는 2 이상이어야 합니다")
    if k > smallest:
        raise ValueError(f"k({k})가 가장 작은 클래스의 문장 수({smallest})보다 큽니다")
    rng = random.Random(seed)
    folds = [[] for _ in range(k)]
    offset = 0
    for y in sorted(groups):
        idx = groups[y][:]
        rng.shuffle(idx)
        for j, i in enumerate(idx):
            folds[(j + offset) % k].append(i)
        offset += len(idx)  # 클래스 경계에서 폴드 크기가 한쪽으로 쏠리지 않게
    n = len(labels)
    result = []
    for f in folds:
        test = sorted(f)
        ts = set(test)
        result.append(([i for i in range(n) if i not in ts], test))
    return result


def metrics(y_true, y_pred, classes=None):
    """정확도, 클래스별 정밀도/재현율/F1/개수, 혼동 행렬(행=정답, 열=예측)."""
    if classes is None:
        classes = sorted(set(y_true) | set(y_pred))
    pos = {c: i for i, c in enumerate(classes)}
    cm = [[0] * len(classes) for _ in classes]
    for t, p in zip(y_true, y_pred):
        cm[pos[t]][pos[p]] += 1
    per_class = {}
    for c in classes:
        i = pos[c]
        tp = cm[i][i]
        pred_n = sum(row[i] for row in cm)
        true_n = sum(cm[i])
        precision = tp / pred_n if pred_n else 0.0
        recall = tp / true_n if true_n else 0.0
        f1 = 2 * precision * recall / (precision + recall) if precision + recall else 0.0
        per_class[c] = {"precision": precision, "recall": recall, "f1": f1, "support": true_n}
    correct = sum(cm[i][i] for i in range(len(classes)))
    total = len(y_true)
    macro_f1 = sum(v["f1"] for v in per_class.values()) / len(classes) if classes else 0.0
    return {
        "accuracy": correct / total if total else 0.0,
        "macro_f1": macro_f1,
        "per_class": per_class,
        "classes": list(classes),
        "confusion": cm,
    }


def majority_baseline(train_labels, test_labels):
    """학습 구간 최빈 클래스(동률이면 이름순)를 항상 예측할 때의 정확도와 그 클래스."""
    counts = Counter(train_labels)
    top = sorted(counts.items(), key=lambda x: (-x[1], x[0]))[0][0]
    acc = sum(1 for y in test_labels if y == top) / len(test_labels)
    return acc, top


def holdout(rows, test_ratio=0.25, seed=0, features="both", alpha=1.0):
    texts = [t for _, t in rows]
    labels = [y for y, _ in rows]
    tr, te = stratified_split(labels, test_ratio, seed)
    model = NaiveBayes(features, alpha).fit([texts[i] for i in tr], [labels[i] for i in tr])
    y_true = [labels[i] for i in te]
    y_pred = [model.predict(texts[i]) for i in te]
    res = metrics(y_true, y_pred, model.classes)
    res["baseline_accuracy"], res["baseline_class"] = majority_baseline([labels[i] for i in tr], y_true)
    res["n_train"], res["n_test"] = len(tr), len(te)
    res["errors"] = [(texts[i], t, p) for i, t, p in zip(te, y_true, y_pred) if t != p]
    return res


def cross_validate(rows, k=5, seed=0, features="both", alpha=1.0):
    texts = [t for _, t in rows]
    labels = [y for y, _ in rows]
    accs = []
    for tr, te in stratified_kfold(labels, k, seed):
        model = NaiveBayes(features, alpha).fit([texts[i] for i in tr], [labels[i] for i in tr])
        accs.append(sum(1 for i in te if model.predict(texts[i]) == labels[i]) / len(te))
    mean = sum(accs) / len(accs)
    std = math.sqrt(sum((a - mean) ** 2 for a in accs) / len(accs))
    return {"k": k, "fold_accuracies": accs, "mean": mean, "std": std}
