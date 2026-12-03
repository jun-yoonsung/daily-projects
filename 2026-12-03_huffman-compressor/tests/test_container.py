import os
import random
import struct
import unittest
import zlib

from hufz import HufError, compress_bytes, decompress_bytes, read_header

HERE = os.path.dirname(os.path.abspath(__file__))
SAMPLES = os.path.join(HERE, "..", "samples")


class TestContainer(unittest.TestCase):
    def test_header_fields(self):
        data = b"hello huffman"
        blob = compress_bytes(data)
        magic, ver, size, crc, n = struct.unpack_from(">4sBQIH", blob)
        self.assertEqual((magic, ver, size), (b"HUFZ", 1, len(data)))
        self.assertEqual(crc, zlib.crc32(data))
        self.assertEqual(n, len(set(data)))

    def test_text_compresses(self):
        with open(os.path.join(SAMPLES, "novel_ko.txt"), "rb") as f:
            data = f.read()
        blob = compress_bytes(data)
        self.assertLessEqual(len(blob), 0.75 * len(data))
        self.assertEqual(decompress_bytes(blob), data)

    def test_random_roundtrip(self):
        rng = random.Random(7)
        for i in range(200):
            n = rng.randint(0, 3000)
            alphabet = rng.choice([2, 5, 30, 256])
            data = bytes(rng.randrange(alphabet) for _ in range(n))
            self.assertEqual(decompress_bytes(compress_bytes(data)), data, i)

    def test_corruption_detected(self):
        data = ("손상 감지 테스트 문장입니다. " * 50).encode("utf-8")
        blob = compress_bytes(data)
        _, _, _, start = read_header(blob)
        rng = random.Random(9)
        for _ in range(100):
            pos = rng.randrange(start, len(blob))
            bad = bytearray(blob)
            bad[pos] ^= 1 << rng.randrange(8)
            with self.assertRaises(HufError):
                decompress_bytes(bytes(bad))

    def test_bad_magic_version_truncated(self):
        blob = compress_bytes(b"abcabcabc")
        with self.assertRaisesRegex(HufError, "매직"):
            decompress_bytes(b"ZIPX" + blob[4:])
        with self.assertRaisesRegex(HufError, "버전"):
            decompress_bytes(blob[:4] + b"\x02" + blob[5:])
        with self.assertRaisesRegex(HufError, "잘렸"):
            decompress_bytes(blob[:10])
        with self.assertRaisesRegex(HufError, "잘렸"):
            decompress_bytes(blob[:-1])
        with self.assertRaisesRegex(HufError, "불필요한"):
            decompress_bytes(blob + b"\x00")
        with self.assertRaisesRegex(HufError, "헤더 손상"):
            bad = bytearray(blob)
            bad[20] = 9  # 첫 심볼의 코드 길이를 망가뜨림 → 크래프트 합 불일치
            decompress_bytes(bytes(bad))

    def test_empty(self):
        blob = compress_bytes(b"")
        self.assertEqual(len(blob), 19)
        self.assertEqual(decompress_bytes(blob), b"")

    def test_single_symbol(self):
        data = b"\x07" * 1000
        blob = compress_bytes(data)
        _, _, lengths, start = read_header(blob)
        self.assertEqual(lengths, {7: 1})
        self.assertEqual(len(blob) - start, 125)
        self.assertEqual(decompress_bytes(blob), data)

    def test_all_256_symbols(self):
        rng = random.Random(11)
        data = bytes(range(256)) + bytes(rng.randrange(256) for _ in range(5000))
        blob = compress_bytes(data)
        self.assertEqual(struct.unpack_from(">H", blob, 17)[0], 256)
        self.assertEqual(decompress_bytes(blob), data)

    def test_skewed_long_codes(self):
        # 피보나치 빈도 → 가장 깊은 트리 (코드 길이 최대)
        fib = [1, 1]
        while len(fib) < 25:
            fib.append(fib[-1] + fib[-2])
        data = b"".join(bytes([i]) * f for i, f in enumerate(fib))
        blob = compress_bytes(data)
        _, _, lengths, _ = read_header(blob)
        self.assertEqual(max(lengths.values()), 24)
        self.assertEqual(decompress_bytes(blob), data)


if __name__ == "__main__":
    unittest.main()
