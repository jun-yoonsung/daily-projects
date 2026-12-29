#!/usr/bin/env python3
"""emojibase-data(고정 버전)를 내려받아 웹에서 쓰는 data/emoji.json 을 만든다.

사용법:  python3 tools/build_data.py          (npm 이 필요합니다)
         python3 tools/build_data.py --src DIR (이미 풀어 둔 package/ 폴더 사용)

- npm pack 으로 받은 tarball 의 sha1 을 고정값과 비교해 다른 버전이 섞이지 않게 한다.
- 원본 tarball 과 압축 해제본은 임시 폴더에만 두고 저장소에는 정제 결과만 넣는다.
"""
import argparse
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tarfile
import tempfile

PKG = "emojibase-data"
VERSION = "18.0.0"
SHASUM = "a64ddfa7579ea27a90c0b7728ff8054bdab199eb"
GIT_HEAD = "c656dff16ee11add5e5c54a3e604fcd474d0d25e"
HERE = os.path.dirname(os.path.abspath(__file__))
OUT_DIR = os.path.join(HERE, "..", "data")
COMPONENT_GROUP = 2  # 피부색·머리 모양 '구성 요소'는 단독으로 쓰는 이모지가 아니므로 뺀다.


def fetch(tmp):
    out = subprocess.run(["npm", "pack", f"{PKG}@{VERSION}", "--silent"], cwd=tmp,
                         check=True, capture_output=True, text=True).stdout.strip().splitlines()[-1]
    path = os.path.join(tmp, out)
    sha = hashlib.sha1(open(path, "rb").read()).hexdigest()
    if sha != SHASUM:
        sys.exit(f"오류: tarball sha1 불일치 {sha} != {SHASUM}")
    with tarfile.open(path) as t:
        t.extractall(tmp, filter="data")
    return os.path.join(tmp, "package")


def load(src, rel):
    with open(os.path.join(src, rel), encoding="utf-8") as f:
        return json.load(f)


def build(src):
    ko = load(src, "ko/data.json")
    en = {e["hexcode"]: e for e in load(src, "en/data.json")}
    msgs = load(src, "ko/messages.json")
    gh = load(src, "en/shortcodes/github.json")
    pkg = load(src, "package.json")
    if pkg["version"] != VERSION:
        sys.exit("오류: 패키지 버전 불일치")

    tone_names = {}
    for e in ko:
        if e.get("group") == COMPONENT_GROUP and e["hexcode"] in ("1F3FB", "1F3FC", "1F3FD", "1F3FE", "1F3FF"):
            tone_names[int(e["hexcode"], 16) - 0x1F3FA] = e["label"]

    rows = []
    skipped = {"그룹 없음(지역 지표 문자)": 0, "구성 요소": 0}
    for e in sorted(ko, key=lambda x: x.get("order", 10**9)):
        if e.get("group") is None:
            skipped["그룹 없음(지역 지표 문자)"] += 1
            continue
        if e["group"] == COMPONENT_GROUP:
            skipped["구성 요소"] += 1
            continue
        h = e["hexcode"]
        en_e = en.get(h, {})
        sc = gh.get(h, [])
        if isinstance(sc, str):
            sc = [sc]
        skins = []
        for s in e.get("skins", []):
            tone = s["tone"]
            skins.append([s["emoji"], s["hexcode"], tone if isinstance(tone, int) else list(tone), s["version"]])
        rows.append([
            e["emoji"], h, e["label"], "|".join(e.get("tags", [])), en_e.get("label", ""),
            e["group"], e["subgroup"], e["version"], skins, "|".join(sc), e.get("emoticon", "") if isinstance(e.get("emoticon", ""), str) else "|".join(e["emoticon"]),
        ])

    groups = [{"id": g["order"], "key": g["key"], "ko": g["message"]} for g in msgs["groups"] if g["order"] != COMPONENT_GROUP]
    subgroups = {g["order"]: g["message"] for g in msgs["subgroups"]}
    out = {
        "meta": {
            "source": f"{PKG}@{VERSION}",
            "gitHead": GIT_HEAD,
            "shasum": SHASUM,
            "license": "MIT (emojibase), 이름·키워드는 Unicode CLDR (Unicode License v3)",
            "count": len(rows),
            "skinCount": sum(len(r[8]) for r in rows),
            "skipped": skipped,
            "fields": ["emoji", "hex", "koLabel", "koTags", "enLabel", "group", "subgroup", "version", "skins", "githubShortcodes", "emoticon"],
        },
        "groups": groups,
        "subgroups": {str(k): v for k, v in subgroups.items()},
        "tones": {str(k): v for k, v in sorted(tone_names.items())},
        "emojis": rows,
    }
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--src")
    a = ap.parse_args()
    tmp = None
    try:
        if a.src:
            src = a.src
        else:
            tmp = tempfile.mkdtemp()
            src = fetch(tmp)
        out = build(src)
        os.makedirs(OUT_DIR, exist_ok=True)
        with open(os.path.join(OUT_DIR, "emoji.json"), "w", encoding="utf-8") as f:
            json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
        shutil.copy(os.path.join(src, "LICENSE"), os.path.join(OUT_DIR, "LICENSE-emojibase.txt"))
        print(f"이모지 {out['meta']['count']}개, 피부색 변형 {out['meta']['skinCount']}개, 제외 {out['meta']['skipped']}")
    finally:
        if tmp:
            shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    main()
