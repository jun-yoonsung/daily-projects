# 허프만 압축기 (Huffman Compressor · `hufz`)

- **상태: 완료**
- 분류: 일반 (알고리즘 · Python CLI)
- 시작일: 2026-12-03
- 마지막 업데이트: 2026-12-03
- 문서: [PRD.md](PRD.md) · [ACCEPTANCE.md](ACCEPTANCE.md) (필수 22/22 + 선택 2/2 + 문서 1/1 = 25/25 충족) · [storyboard.html](storyboard.html)

## 프로젝트 설명
외부 라이브러리 없이 **순수 Python으로 직접 구현한 바이트 단위 허프만 압축기**입니다.
파일을 `.huf` 형식으로 압축·해제하고, 엔트로피 대비 얼마나 효율적인지, 어떤 바이트가 몇 비트 코드를 받았는지 숫자로 보여 줍니다.

- **정규(canonical) 허프만 코드**: 최소 힙으로 코드 길이를 구한 뒤 (길이, 심볼) 순으로 코드를 연속 할당합니다. 헤더에는 심볼별 *길이만* 저장해 헤더가 작고(심볼당 2바이트), 동률 처리가 결정적이라 같은 입력은 항상 같은 파일이 됩니다.
- **`.huf` 형식**: `HUFZ` 매직 · 버전 · 원본 크기(uint64) · CRC32 · 심볼 수 · (심볼, 길이) 표 · MSB 우선 비트열 — 자세한 표는 [PRD.md 6장](PRD.md).
- **무결성 검사**: 매직/버전/잘림/심볼 순서/크래프트 합(올바른 허프만 코드인지)/불필요한 꼬리 데이터/패딩 비트/CRC32 를 검사해 이유별 한국어 오류를 내고 종료 코드 2로 끝냅니다. 실패 시 출력 파일을 만들지 않습니다.
- **빠른 디코딩**: 길이별 (첫 코드, 첫 인덱스, 개수) 정규 코드 테이블로 트리 없이 디코딩 — 1MB 텍스트 압축 약 0.35초, 해제 약 0.8초(순수 Python).
- **경계 사례**: 빈 파일(헤더 19바이트), 한 종류 바이트만 있는 파일(코드 길이 1), 256종 바이트 전부, 피보나치 빈도(코드 길이 24)까지 테스트.
- **분석**: 섀넌 엔트로피 · 평균 코드 길이 · 효율 · 예상 압축 크기(실제 결과와 바이트 단위로 일치) · 바이트별 빈도/코드 표, `--json` 지원.
- **선택 기능**: `tree`(짧은 문자열의 허프만 트리 ASCII 출력), `bench`(zlib 과 압축률·시간 비교).

## 실행 방법
Python 3.10 이상 (설치할 패키지 없음). 이 폴더에서 실행하세요.

```bash
python -m hufz analyze samples/novel_ko.txt --top 5          # 엔트로피·코드 표 (--json 가능)
python -m hufz compress samples/novel_ko.txt -o /tmp/n.huf   # 압축 (기존 파일은 --force 로만 덮어씀)
python -m hufz decompress /tmp/n.huf -o /tmp/n.txt           # 해제 + 크기·CRC32 검증
python -m hufz roundtrip samples/*                           # 압축→해제→비교 (파일 남기지 않음)
python -m hufz tree "abracadabra"                            # 허프만 트리 보기 (200바이트 이하)
python -m hufz bench samples/*                               # hufz vs zlib
python samples/make_samples.py                               # 바이너리 샘플 다시 생성 (시드 고정)
```

종료 코드: `0` 성공 · `1` 사용법 오류 · `2` 파일/데이터 오류(없는 파일, 손상, 덮어쓰기 거부, roundtrip 불일치).

### 테스트
```bash
python -m unittest discover -s tests -v   # 32개 테스트
python tests/check_storyboard.py          # storyboard.html 태그·외부 의존성 검사
```

### 샘플 결과 (실제 실행 값)
| 파일 | 원본 | hufz | zlib(-9) | 메모 |
|------|-----:|-----:|-----:|------|
| novel_ko.txt (직접 쓴 한국어 단편) | 2,611 | 1,839 (70.4 %) | 1,342 (51.4 %) | 엔트로피 5.105, 평균 5.135 비트/바이트, 효율 99.4 % |
| readme_en.txt | 1,035 | 662 (64.0 %) | 551 (53.2 %) | |
| repeat.txt (같은 구절 400번) | 9,200 | 4,449 (48.4 %) | 77 (0.8 %) | 반복은 LZ77 이 압도적 |
| skewed.bin (기하 분포 바이트) | 8,000 | 2,058 (25.7 %) | 2,676 (33.5 %) | 반복 없이 빈도만 치우치면 허프만이 더 작음 |
| random.bin (난수) | 4,096 | 4,617 (112.7 %) | 4,107 | 엔트로피 ≈ 8 → 헤더만큼 커짐 |
| empty.bin | 0 | 19 | 8 | 헤더만 |

샘플 텍스트는 이 프로젝트를 위해 직접 작성한 글이며, 바이너리 샘플은 `make_samples.py` 로 생성한 가상 데이터입니다.

## 구조
```
hufz/
  codes.py      빈도, 허프만 트리/코드 길이(결정적 동률 처리), 정규 코드, 디코딩 테이블
  bitio.py      BitWriter / BitReader (MSB 우선, 0 패딩)
  container.py  .huf 헤더 쓰기·검증, compress_bytes / decompress_bytes
  analyze.py    엔트로피·평균 길이·효율·예상 크기·코드 표
  treeview.py   정규 코드로 트리를 다시 세워 ASCII 출력
  textfmt.py    한글 폭을 고려한 표 정렬
  cli.py        argparse CLI (compress/decompress/analyze/roundtrip/tree/bench)
tests/          unittest 32개 + storyboard 검사 스크립트
samples/        샘플 파일과 생성 스크립트
```

## 사용 기술
Python 3 표준 라이브러리 (`heapq`, `struct`, `zlib.crc32`, `argparse`, `math`, `unicodedata`, `unittest`). `zlib` 은 CRC32 와 `bench` 비교에만 사용하고 압축 자체는 직접 구현했습니다.

## TODO
- [x] PRD / 인수 기준 / 스토리보드 작성
- [x] 코드 길이·정규 코드·비트 입출력·컨테이너 구현
- [x] compress / decompress / analyze / roundtrip CLI
- [x] 손상 감지와 한국어 오류, 경계 사례
- [x] 선택: tree, bench
- [ ] (아이디어, 범위 밖) 코드 길이 제한(length-limited Huffman, 예: 최대 15비트) — deflate 호환을 위한 다음 단계
- [ ] (아이디어, 범위 밖) 큰 파일용 스트리밍 처리

## 알려진 문제
- 파일 전체를 메모리에 올려 처리하므로 수백 MB 파일에는 적합하지 않습니다(PRD 비목표).

## 작업 기록
- 2026-12-03: PRD·인수 기준·스토리보드 작성 → 정규 허프만 코덱·`.huf` 형식·CLI 6개 명령 구현, 테스트 32개 통과, 상태 완료 (인수 기준 25/25 충족)
