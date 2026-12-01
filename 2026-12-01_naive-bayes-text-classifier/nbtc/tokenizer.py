"""텍스트 정규화와 토큰화.

- word : 정규화된 단어 토큰
- char : 각 단어에 경계 기호를 붙인 `<단어>` 의 문자 2-gram
- both : `w:단어` + `c:2gram` (접두사로 구분)
"""
import re

MODES = ("word", "char", "both")

# 한글(완성형·자모), 영문, 숫자 이외의 문자는 공백으로 바꾼다.
_NON_WORD = re.compile(r"[^0-9a-z가-힣ㄱ-ㆎ]+")


def words(text):
    """소문자화 후 한글/영문/숫자 외 문자를 제거하고 공백으로 나눈 단어 목록."""
    return _NON_WORD.sub(" ", text.lower()).split()


def char_bigrams(word):
    """`<단어>` 의 문자 2-gram. 예) 택배 → ['<택', '택배', '배>']"""
    padded = "<" + word + ">"
    return [padded[i:i + 2] for i in range(len(padded) - 1)]


def tokenize(text, mode="both"):
    if mode not in MODES:
        raise ValueError(f"알 수 없는 토큰 모드: {mode!r} (가능: {', '.join(MODES)})")
    ws = words(text)
    if mode == "word":
        return ws
    if mode == "char":
        return [g for w in ws for g in char_bigrams(w)]
    tokens = ["w:" + w for w in ws]
    tokens.extend("c:" + g for w in ws for g in char_bigrams(w))
    return tokens
