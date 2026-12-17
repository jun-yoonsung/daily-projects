"""부분 피벗 가우스 소거 (여러 우변 동시 풀이)"""


def solve(a, b):
    """a: n×n 리스트, b: n×k 리스트 → x (n×k). 입력은 복사해서 사용한다."""
    n = len(a)
    k = len(b[0]) if n else 0
    m = [list(a[i]) + list(b[i]) for i in range(n)]
    for col in range(n):
        piv = max(range(col, n), key=lambda r: abs(m[r][col]))
        if abs(m[piv][col]) < 1e-14:
            raise ArithmeticError("특이 행렬입니다")
        if piv != col:
            m[col], m[piv] = m[piv], m[col]
        row = m[col]
        inv = 1.0 / row[col]
        for j in range(col, n + k):
            row[j] *= inv
        for r in range(n):
            if r == col:
                continue
            f = m[r][col]
            if f == 0.0:
                continue
            mr = m[r]
            for j in range(col, n + k):
                mr[j] -= f * row[j]
    return [m[i][n:] for i in range(n)]
