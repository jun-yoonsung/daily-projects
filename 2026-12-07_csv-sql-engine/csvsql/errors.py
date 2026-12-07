"""csvsql 공통 예외."""


class SqlError(Exception):
    """사용자에게 보여줄 한국어 오류. pos 는 질의 문자열 안의 위치(0부터) 또는 None."""

    def __init__(self, message, pos=None):
        super().__init__(message)
        self.message = message
        self.pos = pos

    def __str__(self):
        return self.message


def format_error(err, sql=None):
    """오류 메시지와(가능하면) 질의 아래 '^' 위치 표시를 여러 줄 문자열로 만든다."""
    lines = [f"오류: {err.message}"]
    if sql is not None and err.pos is not None:
        pos = max(0, min(err.pos, len(sql)))
        start = sql.rfind("\n", 0, pos) + 1
        end = sql.find("\n", pos)
        if end < 0:
            end = len(sql)
        line = sql[start:end]
        col = pos - start
        # 넓은 문자(한글 등)는 터미널에서 2칸을 차지하므로 캐럿 위치도 맞춘다.
        from .output import display_width
        lines.append("  " + line)
        lines.append("  " + " " * display_width(line[:col]) + "^")
    return "\n".join(lines)
