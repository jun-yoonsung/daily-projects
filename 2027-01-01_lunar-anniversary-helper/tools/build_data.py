#!/usr/bin/env python3
"""korean-lunar-calendar(고정 버전)에 들어 있는 한국천문연구원 기준 음력 표를 풀어
웹에서 쓰는 data/lunar.json 을 만든다.

사용법:  python3 tools/build_data.py          (npm 과 node 가 필요합니다)
         python3 tools/build_data.py --src DIR (이미 풀어 둔 package/ 폴더 사용)

- npm pack 으로 받은 tarball 의 sha1 을 고정값과 비교해 다른 버전이 섞이지 않게 한다.
- 원본 tarball 과 압축 해제본은 임시 폴더에만 두고 저장소에는 정제 결과만 넣는다.
- 결과: 음력 1900–2049년, 해마다 달(윤달 포함)의 [달, 윤달 여부, 일수, 그 달 1일의 양력 날짜].
"""
import argparse
import hashlib
import json
import os
import subprocess
import sys
import tarfile
import tempfile

PKG = "korean-lunar-calendar"
VERSION = "0.4.0"
SHASUM = "9be00ef21e60f969e4bfc7957da70ec92e2c8a0d"
GIT_HEAD = "7764086911b26e41d40f8dba80673b076c064cc2"
FIRST_YEAR, LAST_YEAR = 1900, 2049
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "data", "lunar.json")

# 라이브러리의 공개 메서드(setLunarDate·getSolarCalendar)와 달 길이 조회만으로 표를 뽑는다.
DUMP_JS = r"""
const mod = await import(process.argv[2]);
const K = mod.default;
const [first, last] = [Number(process.argv[3]), Number(process.argv[4])];
const c = new K();
const pad = (n) => String(n).padStart(2, '0');
const years = [];
for (let y = first; y <= last; y++) {
  const leap = c.getLunarIntercalationMonth(c.getLunarData(y));
  const months = [];
  for (let m = 1; m <= 12; m++) {
    for (const isLeap of (leap === m ? [false, true] : [false])) {
      if (!c.setLunarDate(y, m, 1, isLeap)) throw new Error(`setLunarDate 실패 ${y}-${m} ${isLeap}`);
      const s = c.getSolarCalendar();
      months.push([m, isLeap ? 1 : 0, c.getLunarMonthDays(y, m, isLeap), `${s.year}-${pad(s.month)}-${pad(s.day)}`]);
    }
  }
  years.push({ y, leap, gapja: c.getKoreanGapja().year, months });
}
process.stdout.write(JSON.stringify(years));
"""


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


def build(src):
    entry = os.path.join(src, "dist", "korean-lunar-calendar.mjs")
    with tempfile.NamedTemporaryFile("w", suffix=".mjs", delete=False) as f:
        f.write(DUMP_JS)
        script = f.name
    try:
        raw = subprocess.run(["node", script, "file://" + os.path.abspath(entry), str(FIRST_YEAR), str(LAST_YEAR)],
                             check=True, capture_output=True, text=True).stdout
    finally:
        os.unlink(script)
    years = json.loads(raw)
    return {
        "source": {
            "package": PKG, "version": VERSION, "npmShasum": SHASUM, "gitHead": GIT_HEAD,
            "license": "MIT (Copyright (c) 2022 Jinil Lee)",
            "standard": "한국천문연구원(KASI) 음력 기준",
        },
        "firstYear": FIRST_YEAR,
        "lastYear": LAST_YEAR,
        # months: [달, 윤달(1)/평달(0), 일수(29/30), 그 달 1일의 양력 날짜]
        "years": [{"y": y["y"], "leap": y["leap"], "gapja": y["gapja"], "months": y["months"]} for y in years],
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--src")
    a = ap.parse_args()
    with tempfile.TemporaryDirectory() as tmp:
        data = build(a.src or fetch(tmp))
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
    n = sum(len(y["months"]) for y in data["years"])
    print(f"완료: {OUT} — 음력 {FIRST_YEAR}–{LAST_YEAR}년 {len(data['years'])}해, 달 {n}개, {os.path.getsize(OUT):,} bytes")


if __name__ == "__main__":
    main()
