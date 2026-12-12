import io
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

from scheme import Interpreter, to_write  # noqa: E402


def make():
    out = io.StringIO()
    return Interpreter(out=out), out


def ev(src, it=None):
    """src 의 모든 식을 평가하고 마지막 값의 write 표기를 돌려준다."""
    if it is None:
        it, _ = make()
    return to_write(it.run(src)[-1])
