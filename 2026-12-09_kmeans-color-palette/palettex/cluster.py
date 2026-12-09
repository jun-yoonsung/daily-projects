"""K-means(k-means++ 초기화)와 median cut 색상 군집화."""
import random
from collections import Counter

MAX_K = 64


class Swatch:
    __slots__ = ("rgb", "count", "ratio")

    def __init__(self, rgb, count, ratio):
        self.rgb = rgb
        self.count = count
        self.ratio = ratio

    @property
    def hex(self):
        return "#%02x%02x%02x" % self.rgb

    def to_dict(self):
        return {"hex": self.hex, "rgb": list(self.rgb), "count": self.count,
                "ratio": round(self.ratio, 6)}


class Result:
    def __init__(self, algo, k, palette, mse, sse, iterations, sampled, total, warning=None):
        self.algo = algo
        self.k = k
        self.palette = palette
        self.mse = mse
        self.sse = sse
        self.iterations = iterations
        self.sampled = sampled
        self.total = total
        self.warning = warning

    def to_dict(self):
        return {"algo": self.algo, "k": self.k, "mse": round(self.mse, 4), "sse": self.sse,
                "iterations": self.iterations, "sampled_pixels": self.sampled,
                "total_pixels": self.total,
                "palette": [s.to_dict() for s in self.palette]}


def _d2(a, b):
    dr = a[0] - b[0]
    dg = a[1] - b[1]
    db = a[2] - b[2]
    return dr * dr + dg * dg + db * db


def nearest(color, centers):
    best_i = 0
    best = None
    r, g, b = color
    for i, c in enumerate(centers):
        dr = r - c[0]
        dg = g - c[1]
        db = b - c[2]
        d = dr * dr + dg * dg + db * db
        if best is None or d < best:
            best = d
            best_i = i
    return best_i, best


# ---------------------------------------------------------------- K-means 핵심

def kmeans_weighted(points, weights, k, seed=0, max_iter=100):
    """가중치 있는 점(고유 색)에 대한 K-means.

    반환: (centers: list[tuple[float,float,float]], labels, sse, iterations)
    배정이 더 이상 바뀌지 않으면(Lloyd 고정점) 멈춘다.
    """
    n = len(points)
    if not 1 <= k <= n:
        raise ValueError("k 는 1 이상 점 개수 이하여야 합니다")
    rng = random.Random(seed)
    # k-means++ 초기화: 첫 중심은 가중치 비례, 이후는 가중치×D² 비례
    first = rng.choices(range(n), weights=weights, k=1)[0]
    centers = [tuple(float(v) for v in points[first])]
    dist = [_d2(p, centers[0]) for p in points]
    chosen = {first}
    while len(centers) < k:
        wd = [w * d for w, d in zip(weights, dist)]
        total = sum(wd)
        if total <= 0:
            idx = next(i for i in range(n) if i not in chosen)
        else:
            idx = rng.choices(range(n), weights=wd, k=1)[0]
        chosen.add(idx)
        c = tuple(float(v) for v in points[idx])
        centers.append(c)
        for i, p in enumerate(points):
            d = _d2(p, c)
            if d < dist[i]:
                dist[i] = d

    labels = [-1] * n
    iterations = 0
    for iterations in range(1, max_iter + 1):
        changed = False
        for i, p in enumerate(points):
            j, _ = nearest(p, centers)
            if j != labels[i]:
                labels[i] = j
                changed = True
        sums = [[0.0, 0.0, 0.0, 0.0] for _ in range(k)]
        for p, w, j in zip(points, weights, labels):
            s = sums[j]
            s[0] += p[0] * w
            s[1] += p[1] * w
            s[2] += p[2] * w
            s[3] += w
        empty = [j for j in range(k) if sums[j][3] == 0]
        if empty:
            # 빈 군집: 현재 중심에서 가장 먼(가중) 점으로 옮기고 계속 반복
            far = sorted(range(n), key=lambda i: (-weights[i] * _d2(points[i], centers[labels[i]]), i))
            used = set()
            for j, i in zip(empty, (i for i in far if i not in used)):
                used.add(i)
                centers[j] = tuple(float(v) for v in points[i])
                labels[i] = j
            changed = True
            for j in range(k):
                if j not in empty:
                    s = sums[j]
                    centers[j] = (s[0] / s[3], s[1] / s[3], s[2] / s[3])
            continue
        centers = [(s[0] / s[3], s[1] / s[3], s[2] / s[3]) for s in sums]
        if not changed:
            break
    sse = sum(w * _d2(p, centers[j]) for p, w, j in zip(points, weights, labels))
    return centers, labels, sse, iterations


# ---------------------------------------------------------------- median cut

def median_cut(points, weights, k):
    """가장 범위가 넓은 채널의 가중 중앙값에서 상자를 나눈다. 반환: 상자 평균색(float) 목록."""
    boxes = [list(range(len(points)))]

    def box_range(box):
        best = (-1, 0)
        for ch in range(3):
            vals = [points[i][ch] for i in box]
            rng_ = max(vals) - min(vals)
            if rng_ > best[0]:
                best = (rng_, ch)
        return best

    while len(boxes) < k:
        cand = None
        for bi, box in enumerate(boxes):
            if len(box) < 2:
                continue
            r, ch = box_range(box)
            key = (r, sum(weights[i] for i in box))
            if cand is None or key > cand[0]:
                cand = (key, bi, ch)
        if cand is None:
            break
        _, bi, ch = cand
        box = sorted(boxes[bi], key=lambda i: (points[i][ch], points[i]))
        total = sum(weights[i] for i in box)
        acc = 0
        cut = 1
        for pos, i in enumerate(box):
            acc += weights[i]
            if acc * 2 >= total:
                cut = pos + 1
                break
        cut = min(max(cut, 1), len(box) - 1)
        boxes[bi:bi + 1] = [box[:cut], box[cut:]]
    centers = []
    for box in boxes:
        tw = sum(weights[i] for i in box)
        centers.append(tuple(sum(points[i][ch] * weights[i] for i in box) / tw for ch in range(3)))
    return centers


# ---------------------------------------------------------------- 이미지 단위 API

def collect(img, alpha_threshold=1):
    """팔레트 계산에 쓸 픽셀(알파 임계값 이상)을 돌려준다."""
    if img.alpha is None or alpha_threshold <= 0:
        return list(img.pixels)
    return [p for p, a in zip(img.pixels, img.alpha) if a >= alpha_threshold]


def sample_pixels(pixels, max_pixels, seed):
    if max_pixels is None or len(pixels) <= max_pixels:
        return pixels
    rng = random.Random(seed ^ 0x5EED)
    return rng.sample(pixels, max_pixels)


def to_palette_rgb(centers):
    return [tuple(max(0, min(255, int(round(v)))) for v in c) for c in centers]


def assign_all(pixels, palette):
    """모든 픽셀을 가장 가까운 팔레트 색에 배정. 반환: (개수 목록, sse, 색→인덱스 캐시)."""
    counts = [0] * len(palette)
    cache = {}
    sse = 0
    for color, cnt in Counter(pixels).items():
        j, d = nearest(color, palette)
        cache[color] = j
        counts[j] += cnt
        sse += d * cnt
    return counts, sse, cache


def extract(img, k, algo="kmeans", seed=0, max_pixels=20000, max_iter=100, alpha_threshold=1):
    if not 1 <= k <= MAX_K:
        raise ValueError(f"k 는 1 이상 {MAX_K} 이하여야 합니다 (입력: {k})")
    pixels = collect(img, alpha_threshold)
    if not pixels:
        raise ValueError("팔레트를 계산할 픽셀이 없습니다 (모두 투명)")
    sample = sample_pixels(pixels, max_pixels, seed)
    counter = Counter(sample)
    points = sorted(counter)
    weights = [counter[p] for p in points]
    warning = None
    k_eff = k
    if len(points) < k:
        k_eff = len(points)
        warning = f"경고: 고유 색이 {k_eff}개뿐이라 k 를 {k} 에서 {k_eff} 로 줄입니다"
    if algo == "kmeans":
        centers, _, _, iters = kmeans_weighted(points, weights, k_eff, seed=seed, max_iter=max_iter)
    elif algo == "mediancut":
        centers = median_cut(points, weights, k_eff)
        iters = 0
    else:
        raise ValueError(f"알 수 없는 알고리즘입니다: {algo} (kmeans 또는 mediancut)")
    palette_rgb = to_palette_rgb(centers)
    # 반올림으로 두 중심이 같은 색이 되면 합친다
    palette_rgb = list(dict.fromkeys(palette_rgb))
    counts, sse, _ = assign_all(pixels, palette_rgb)
    total = len(pixels)
    swatches = [Swatch(c, n, n / total) for c, n in zip(palette_rgb, counts) if n > 0]
    swatches.sort(key=lambda s: (-s.count, s.hex))
    return Result(algo, len(swatches), swatches, sse / total, sse, iters,
                  len(sample), total, warning)


def quantize(img, palette_rgb):
    _, sse, cache = assign_all(img.pixels, palette_rgb)
    from .imageio import Image
    pixels = [palette_rgb[cache[p]] for p in img.pixels]
    out = Image(img.width, img.height, pixels, None if img.alpha is None else list(img.alpha))
    return out, sse / len(img.pixels)


def elbow(img, max_k, seed=0, max_pixels=20000, max_iter=100, alpha_threshold=1):
    rows = []
    for k in range(1, max_k + 1):
        res = extract(img, k, "kmeans", seed, max_pixels, max_iter, alpha_threshold)
        rows.append((k, res.k, res.sse, res.mse))
        if res.k < k:  # 고유 색보다 커지면 중단
            break
    return rows
