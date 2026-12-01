"""`label,text` CSV 로드와 검증."""
import csv


class DataError(Exception):
    """입력 데이터 형식 오류."""


def load_csv(path):
    """(라벨, 텍스트) 목록을 파일 순서대로 반환한다. UTF-8 BOM 허용."""
    try:
        f = open(path, encoding="utf-8-sig", newline="")
    except OSError as e:
        raise DataError(f"파일을 열 수 없습니다: {path} ({e.strerror})") from e
    with f:
        reader = csv.DictReader(f)
        fields = [(n or "").strip().lower() for n in (reader.fieldnames or [])]
        if "label" not in fields or "text" not in fields:
            raise DataError("1행: 헤더에 label, text 열이 필요합니다")
        reader.fieldnames = fields
        rows = []
        for lineno, row in enumerate(reader, start=2):
            label = (row.get("label") or "").strip()
            text = (row.get("text") or "").strip()
            if not label and not text:
                continue  # 완전히 빈 줄은 건너뛴다
            if not label:
                raise DataError(f"{lineno}행: label 값이 비어 있습니다")
            if not text:
                raise DataError(f"{lineno}행: text 값이 비어 있습니다")
            rows.append((label, text))
    if not rows:
        raise DataError("데이터 행이 없습니다")
    return rows
