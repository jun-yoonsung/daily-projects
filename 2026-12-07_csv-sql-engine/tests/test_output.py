import unittest

from tests.helpers import ROOT  # noqa: F401
from csvsql.output import display_width, format_table


class TestOutput(unittest.TestCase):
    def test_table_format(self):
        text = format_table(["name", "n", "r"], [["김철수", 1, None], ["ab", 120, 2.5]])
        lines = text.split("\n")
        self.assertEqual(lines[-1], "(2행)")
        self.assertEqual(lines[1], "------  ---  ----")
        # 한글 3자는 폭 6, 수는 오른쪽 정렬, NULL 표기
        self.assertEqual(lines[2], "김철수    1  NULL")
        self.assertEqual(lines[3], "ab      120   2.5")
        self.assertEqual(display_width("김철수"), 6)
        # 모든 데이터 줄의 표시 폭이 헤더 구분선 이하로 맞춰진다
        sep = display_width(lines[1])
        for ln in lines[2:-1]:
            self.assertLessEqual(display_width(ln), sep + 1)

    def test_empty_result(self):
        text = format_table(["a"], [])
        self.assertEqual(text.split("\n"), ["a", "-", "(0행)"])


if __name__ == "__main__":
    unittest.main()
