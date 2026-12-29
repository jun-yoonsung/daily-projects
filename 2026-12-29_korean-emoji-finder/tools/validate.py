#!/usr/bin/env python3
"""data/emoji.json 을 자동 검증한다.

사용법:  python3 tools/validate.py              (정제 결과 자체 검증)
         python3 tools/validate.py --src DIR    (원본 package/ 폴더와 1:1 대조까지)
실패하면 종료 코드 1.
"""
import argparse
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "..", "data", "emoji.json")
KNOWN_VERSIONS = {0.6, 0.7, 1, 2, 3, 4, 5, 11, 12, 12.1, 13, 13.1, 14, 15, 15.1, 16, 17, 18}

fails = []


def check(cond, msg):
    if not cond:
        fails.append(msg)


def hex_of(s):
    """emojibase hexcode 는 변형 선택자 FE0F 를 뺀 코드 포인트 목록이다."""
    return "-".join(f"{ord(c):X}".rjust(4, "0") for c in s if ord(c) != 0xFE0F)


def strip_fe0f(h):
    """hexcode 쪽도 ZWJ 시퀀스에서는 FE0F 를 포함하는 경우가 있어 양쪽 모두 빼고 비교한다."""
    return "-".join(p for p in h.split("-") if p != "FE0F")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--src")
    a = ap.parse_args()
    d = json.load(open(DATA, encoding="utf-8"))
    rows = d["emojis"]
    group_ids = {g["id"] for g in d["groups"]}
    check(len(rows) == d["meta"]["count"], "meta.count 불일치")
    check(1800 <= len(rows) <= 2100, f"이모지 수 범위 이상: {len(rows)}")
    hexes = [r[1] for r in rows]
    check(len(hexes) == len(set(hexes)), "hexcode 중복")
    emojis = [r[0] for r in rows]
    check(len(emojis) == len(set(emojis)), "이모지 문자 중복")
    skin_total = 0
    for r in rows:
        e, h, label, tags, enl, g, sg, v, skins, sc, emo = r
        check(hex_of(e) == strip_fe0f(h), f"문자와 hexcode 불일치: {h}")
        check(bool(label.strip()), f"한국어 이름 없음: {h}")
        check(bool(enl.strip()), f"영어 이름 없음: {h}")
        check(g in group_ids, f"그룹 이상: {h} {g}")
        check(str(sg) in d["subgroups"], f"하위 그룹 이상: {h} {sg}")
        check(v in KNOWN_VERSIONS, f"버전 이상: {h} {v}")
        for s in skins:
            skin_total += 1
            check(hex_of(s[0]) == strip_fe0f(s[1]), f"피부색 문자 불일치: {s[1]}")
            check(any(m in s[1] for m in ("1F3FB", "1F3FC", "1F3FD", "1F3FE", "1F3FF")), f"피부색 수정자 없음: {s[1]}")
            tones = s[2] if isinstance(s[2], list) else [s[2]]
            check(all(1 <= t <= 5 for t in tones), f"피부색 톤 범위: {s[1]}")
            check(s[3] in KNOWN_VERSIONS and s[3] >= v, f"피부색 버전 이상: {s[1]}")
    check(skin_total == d["meta"]["skinCount"], "피부색 변형 수 불일치")
    check(sorted(d["tones"].keys()) == ["1", "2", "3", "4", "5"], "피부색 이름 5개가 아님")

    if a.src:
        ko = json.load(open(os.path.join(a.src, "ko/data.json"), encoding="utf-8"))
        en = json.load(open(os.path.join(a.src, "en/data.json"), encoding="utf-8"))
        kept = [e for e in ko if e.get("group") not in (None, 2)]
        check(len(kept) == len(rows), f"원본 대조: 개수 {len(kept)} != {len(rows)}")
        check(sum(len(e.get("skins", [])) for e in kept) == skin_total, "원본 대조: 피부색 변형 수")
        by = {r[1]: r for r in rows}
        enby = {e["hexcode"]: e for e in en}
        for e in kept:
            r = by.get(e["hexcode"])
            check(r is not None, f"원본 대조: 빠진 이모지 {e['hexcode']}")
            if r is None:
                continue
            check(r[2] == e["label"], f"원본 대조: 이름 {e['hexcode']}")
            check(r[3].split("|") == e.get("tags", [""]) or (r[3] == "" and not e.get("tags")), f"원본 대조: 키워드 {e['hexcode']}")
            check(r[4] == enby[e["hexcode"]]["label"], f"원본 대조: 영어 이름 {e['hexcode']}")
            check(r[7] == e["version"], f"원본 대조: 버전 {e['hexcode']}")
        print(f"원본 1:1 대조: {len(kept)}개 비교")

    if fails:
        print(f"실패 {len(fails)}건")
        for f in fails[:30]:
            print(" -", f)
        sys.exit(1)
    print(f"통과: 이모지 {len(rows)}개, 피부색 변형 {skin_total}개, 그룹 {len(group_ids)}개")


if __name__ == "__main__":
    main()
