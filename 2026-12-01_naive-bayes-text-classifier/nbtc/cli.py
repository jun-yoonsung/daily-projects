"""명령행 인터페이스: stats / train / predict / evaluate / cv / explain / tune"""
import argparse
import html
import json
import sys
import unicodedata

from .data import DataError, load_csv
from .evaluate import cross_validate, holdout
from .model import NaiveBayes
from .tokenizer import MODES, tokenize


# ---------- 출력 도우미 ----------
def _width(s):
    return sum(2 if unicodedata.east_asian_width(ch) in "WF" else 1 for ch in s)


def _ljust(s, w):
    return s + " " * max(0, w - _width(s))


def _rjust(s, w):
    return " " * max(0, w - _width(s)) + s


def _print_table(headers, rows, right=()):
    widths = [max(_width(str(x)) for x in col) for col in zip(headers, *rows)]
    for r in [headers] + rows:
        cells = [(_rjust if i in right else _ljust)(str(x), widths[i]) for i, x in enumerate(r)]
        print("  " + "  ".join(cells).rstrip())


def _parse_alpha(s):
    v = float(s)
    if v <= 0:
        raise argparse.ArgumentTypeError("alpha는 0보다 커야 합니다")
    return v


# ---------- 명령 ----------
def cmd_stats(a):
    rows = load_csv(a.csv)
    counts = {}
    vocab = set()
    for y, t in rows:
        counts[y] = counts.get(y, 0) + 1
        vocab.update(tokenize(t, a.features))
    print(f"문장 수: {len(rows)}  클래스: {len(counts)}  어휘({a.features}): {len(vocab):,}")
    _print_table(["클래스", "문장 수", "비율"],
                 [[c, n, f"{n / len(rows):.1%}"] for c, n in sorted(counts.items())], right=(1, 2))


def cmd_train(a):
    rows = load_csv(a.csv)
    model = NaiveBayes(a.features, a.alpha).fit([t for _, t in rows], [y for y, _ in rows])
    model.save(a.output)
    print(f"학습 완료: 문장 {len(rows)}개, 클래스 {len(model.classes)}개, "
          f"어휘 {len(model.vocab):,}개 (features={a.features}, alpha={a.alpha:g})")
    print(f"저장: {a.output}")


def _load_model(path):
    try:
        return NaiveBayes.load(path)
    except OSError as e:
        raise DataError(f"모델 파일을 열 수 없습니다: {path} ({e.strerror})") from e
    except (ValueError, KeyError) as e:
        raise DataError(f"모델 파일 형식이 올바르지 않습니다: {path} ({e})") from e


def cmd_predict(a):
    model = _load_model(a.model)
    if a.file:
        with open(a.file, encoding="utf-8-sig") as f:
            texts = [ln.strip() for ln in f if ln.strip()]
    elif a.text:
        texts = [" ".join(a.text)]
    else:
        raise DataError("예측할 문장 또는 --file 을 지정하세요")
    results = [(t, model.predict_proba(t)[:a.top]) for t in texts]
    if a.json:
        print(json.dumps([{"text": t, "top": [{"label": c, "prob": p} for c, p in r]} for t, r in results],
                         ensure_ascii=False, indent=1))
        return
    if a.file:
        for t, r in results:
            print("  ".join(f"{c}  {p:.2f}" for c, p in r) + f"  {t}")
        return
    for t, r in results:
        print(f'"{t}"')
        lw = max(_width(c) for c, _ in r)
        for i, (c, p) in enumerate(r, 1):
            print(f"  {i}. {_ljust(c, lw)}  {p:.2f}  " + "█" * round(p * 20))


def _write_html(path, res, title):
    classes = res["classes"]
    cm = res["confusion"]
    peak = max(max(row) for row in cm) or 1
    cells = []
    for i, row in enumerate(cm):
        tds = "".join(
            f'<td style="background:rgba(47,111,94,{v / peak:.3f});color:{"#fff" if v / peak > .55 else "#1f2328"}">{v}</td>'
            for v in row)
        cells.append(f"<tr><th>{html.escape(classes[i])}</th>{tds}</tr>")
    metric_rows = "".join(
        f"<tr><th>{html.escape(c)}</th><td>{m['precision']:.3f}</td><td>{m['recall']:.3f}</td>"
        f"<td>{m['f1']:.3f}</td><td>{m['support']}</td></tr>" for c, m in res["per_class"].items())
    errors = "".join(
        f"<tr><td>{html.escape(t)}</td><td>{html.escape(y)}</td><td>{html.escape(p)}</td></tr>"
        for t, y, p in res["errors"]) or '<tr><td colspan="3">오분류 없음</td></tr>'
    doc = f"""<!DOCTYPE html>
<html lang="ko"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>{html.escape(title)}</title>
<style>
body{{margin:0;background:#f6f5f1;color:#1f2328;font:15px/1.6 system-ui,"Apple SD Gothic Neo","Malgun Gothic",sans-serif}}
main{{max-width:860px;margin:0 auto;padding:24px 16px}}
table{{border-collapse:collapse;margin:8px 0 24px;background:#fff}}
th,td{{border:1px solid #d8d6cf;padding:6px 10px;text-align:center}}
.kpi{{display:flex;gap:16px;flex-wrap:wrap}} .kpi div{{background:#fff;border:1px solid #d8d6cf;border-radius:8px;padding:10px 16px}}
.kpi b{{display:block;font-size:24px}}
</style></head><body><main>
<h1>{html.escape(title)}</h1>
<div class="kpi"><div>정확도<b>{res['accuracy']:.3f}</b></div><div>기준선(최빈 클래스)<b>{res['baseline_accuracy']:.3f}</b></div>
<div>매크로 F1<b>{res['macro_f1']:.3f}</b></div><div>학습 / 검증<b>{res['n_train']} / {res['n_test']}</b></div></div>
<h2>혼동 행렬 (행=정답, 열=예측)</h2>
<table><tr><th></th>{''.join(f'<th>{html.escape(c)}</th>' for c in classes)}</tr>{''.join(cells)}</table>
<h2>클래스별 지표</h2>
<table><tr><th>클래스</th><th>정밀도</th><th>재현율</th><th>F1</th><th>개수</th></tr>{metric_rows}</table>
<h2>오분류 문장</h2>
<table><tr><th>문장</th><th>정답</th><th>예측</th></tr>{errors}</table>
</main></body></html>
"""
    with open(path, "w", encoding="utf-8") as f:
        f.write(doc)


def cmd_evaluate(a):
    rows = load_csv(a.csv)
    res = holdout(rows, a.test_ratio, a.seed, a.features, a.alpha)
    if a.html:
        _write_html(a.html, res, "나이브 베이즈 평가 리포트")
    if a.json:
        out = {k: v for k, v in res.items()}
        out["errors"] = [{"text": t, "true": y, "pred": p} for t, y, p in res["errors"]]
        print(json.dumps(out, ensure_ascii=False, indent=1))
        return
    print(f"학습 {res['n_train']} / 검증 {res['n_test']}  (test-ratio {a.test_ratio:g}, seed {a.seed}, "
          f"features={a.features}, alpha={a.alpha:g})")
    print(f"정확도: {res['accuracy']:.3f}   기준선(최빈 클래스 '{res['baseline_class']}'): "
          f"{res['baseline_accuracy']:.3f}   매크로 F1: {res['macro_f1']:.3f}")
    _print_table(["클래스", "정밀도", "재현율", "F1", "개수"],
                 [[c, f"{m['precision']:.2f}", f"{m['recall']:.2f}", f"{m['f1']:.2f}", m["support"]]
                  for c, m in res["per_class"].items()], right=(1, 2, 3, 4))
    print("혼동 행렬 (행=정답, 열=예측)")
    cl = res["classes"]
    _print_table([""] + cl, [[c] + row for c, row in zip(cl, res["confusion"])],
                 right=tuple(range(1, len(cl) + 1)))
    if res["errors"]:
        print("오분류:")
        for t, y, p in res["errors"]:
            print(f"  [{y} → {p}] {t}")
    if a.html:
        print(f"HTML 리포트 저장: {a.html}")


def cmd_cv(a):
    rows = load_csv(a.csv)
    res = cross_validate(rows, a.k, a.seed, a.features, a.alpha)
    for i, acc in enumerate(res["fold_accuracies"], 1):
        print(f"폴드 {i}: {acc:.3f}")
    print(f"평균 정확도: {res['mean']:.3f} ± {res['std']:.3f} (k={a.k})")


def cmd_explain(a):
    model = _load_model(a.model)
    if not a.text:
        for c, toks in model.top_tokens(a.top).items():
            print(f"[{c}] " + ", ".join(t for t, _ in toks))
        return
    text = " ".join(a.text)
    e = model.explain(text)
    print(f'"{text}"')
    print(f"예측: {e['predicted']} ({e['proba'][0][1]:.2f})  비교: {e['compared']} ({e['proba'][1][1]:.2f})  "
          f"로그 확률 차이 {e['log_diff']:+.2f}")
    print(f"  사전 확률 차이 {e['prior_diff']:+.2f}")
    if not e["contributions"]:
        print("  (어휘에 있는 토큰이 없어 사전 확률만으로 판단했습니다)")
        return
    _print_table(["토큰", "횟수", "기여도"],
                 [[t, k, f"{v:+.2f}"] for t, k, v in e["contributions"][:a.top]], right=(1, 2))


def cmd_tune(a):
    rows = load_csv(a.csv)
    try:
        alphas = [float(x) for x in a.alphas.split(",") if x.strip()]
    except ValueError as e:
        raise DataError(f"--alphas 형식이 올바르지 않습니다: {a.alphas}") from e
    if not alphas or any(x <= 0 for x in alphas):
        raise DataError("--alphas 의 값은 모두 0보다 커야 합니다")
    results = [(al, cross_validate(rows, a.k, a.seed, a.features, al)) for al in alphas]
    _print_table(["alpha", "평균 정확도", "표준편차"],
                 [[f"{al:g}", f"{r['mean']:.3f}", f"{r['std']:.3f}"] for al, r in results], right=(0, 1, 2))
    best = max(results, key=lambda x: (x[1]["mean"], -x[0]))  # 동률이면 작은 alpha
    print(f"최고 alpha: {best[0]:g} (평균 정확도 {best[1]['mean']:.3f}, k={a.k})")


def build_parser():
    p = argparse.ArgumentParser(prog="nbtc", description="나이브 베이즈 텍스트 분류기")
    sub = p.add_subparsers(dest="cmd", required=True)

    def common(sp, alpha=True):
        sp.add_argument("--features", choices=MODES, default="both", help="토큰 모드 (기본 both)")
        if alpha:
            sp.add_argument("--alpha", type=_parse_alpha, default=1.0, help="라플라스 스무딩 α (기본 1.0)")

    s = sub.add_parser("stats", help="데이터 통계")
    s.add_argument("csv")
    common(s, alpha=False)
    s.set_defaults(func=cmd_stats)

    s = sub.add_parser("train", help="학습 후 모델 저장")
    s.add_argument("csv")
    s.add_argument("-o", "--output", default="model.json")
    common(s)
    s.set_defaults(func=cmd_train)

    s = sub.add_parser("predict", help="문장 분류")
    s.add_argument("text", nargs="*")
    s.add_argument("-m", "--model", default="model.json")
    s.add_argument("--file", help="한 줄에 한 문장인 텍스트 파일")
    s.add_argument("--top", type=int, default=None, help="상위 k개만 출력 (기본: 전부, --file 이면 1)")
    s.add_argument("--json", action="store_true")
    s.set_defaults(func=cmd_predict)

    s = sub.add_parser("evaluate", help="층화 분할 평가")
    s.add_argument("csv")
    s.add_argument("--test-ratio", type=float, default=0.25)
    s.add_argument("--seed", type=int, default=7)
    s.add_argument("--json", action="store_true")
    s.add_argument("--html", help="HTML 리포트 저장 경로")
    common(s)
    s.set_defaults(func=cmd_evaluate)

    s = sub.add_parser("cv", help="층화 k-겹 교차 검증")
    s.add_argument("csv")
    s.add_argument("-k", type=int, default=5)
    s.add_argument("--seed", type=int, default=7)
    common(s)
    s.set_defaults(func=cmd_cv)

    s = sub.add_parser("explain", help="예측 근거 / 클래스별 대표 토큰")
    s.add_argument("text", nargs="*")
    s.add_argument("-m", "--model", default="model.json")
    s.add_argument("--top", type=int, default=10)
    s.set_defaults(func=cmd_explain)

    s = sub.add_parser("tune", help="alpha 그리드 탐색 (교차 검증)")
    s.add_argument("csv")
    s.add_argument("--alphas", default="0.1,0.25,0.5,1,2")
    s.add_argument("-k", type=int, default=5)
    s.add_argument("--seed", type=int, default=7)
    common(s, alpha=False)
    s.set_defaults(func=cmd_tune)
    return p


def main(argv=None):
    args = build_parser().parse_args(argv)
    if getattr(args, "top", 0) is None:
        args.top = 1 if getattr(args, "file", None) else 10 ** 9
    if getattr(args, "top", 1) < 1:
        print("오류: --top 은 1 이상이어야 합니다", file=sys.stderr)
        return 2
    try:
        args.func(args)
    except (DataError, ValueError) as e:
        print(f"오류: {e}", file=sys.stderr)
        return 2
    return 0
