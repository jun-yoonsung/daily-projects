"""샘플 바이너리 파일 생성 (결정적 시드). 실행: python samples/make_samples.py"""
import os
import random

here = os.path.dirname(os.path.abspath(__file__))
rng = random.Random(20261203)
with open(os.path.join(here, "random.bin"), "wb") as f:
    f.write(bytes(rng.randrange(256) for _ in range(4096)))
with open(os.path.join(here, "repeat.txt"), "wb") as f:
    f.write(("가나다라 ABAB 0101 " * 400).encode("utf-8"))
with open(os.path.join(here, "skewed.bin"), "wb") as f:
    # 지수적으로 치우친 분포: 0이 절반, 1이 1/4, ... (긴 코드 길이 확인용)
    out = bytearray()
    for _ in range(8000):
        k = 0
        while k < 20 and rng.random() < 0.5:
            k += 1
        out.append(k)
    f.write(bytes(out))
open(os.path.join(here, "empty.bin"), "wb").close()
print("생성 완료:", sorted(os.listdir(here)))
