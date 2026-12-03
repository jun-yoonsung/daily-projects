# 인수 기준 (Acceptance Criteria) — 허프만 압축기

상태 표시: `[ ]` 미충족 / `[x]` 충족. 모든 명령은 프로젝트 폴더에서 실행합니다.
자동 테스트: `python -m unittest discover -s tests -v`

## F1. 허프만 코드 생성 (필수)
- [ ] **A1-1** Given 빈도 {a:5, b:2, r:2, c:1, d:1} ("abracadabra") / When 코드 길이 계산 / Then 가중 길이 합 Σ freq×len = 23 (최적값)이고 모든 길이가 1 이상이다. — 확인: `test_codes.TestCodes.test_abracadabra_optimal`
- [ ] **A1-2** Given 임의 빈도 / When 코드 길이 계산 / Then 크래프트 합 Σ 2^-len 이 정확히 1이다(완전 이진 트리). — 확인: `test_codes.TestCodes.test_kraft_equality`
- [ ] **A1-3** Given 코드 길이 표 / When 정규 코드 할당 / Then 어떤 코드도 다른 코드의 접두사가 아니고, 같은 입력이면 항상 같은 코드가 나온다. — 확인: `test_codes.TestCodes.test_prefix_free_and_deterministic`
- [ ] **A1-4** Given 여러 무작위 빈도 분포 / When 허프만 가중 길이를 무차별 최적과 비교(작은 알파벳) / Then 둘이 같다. — 확인: `test_codes.TestCodes.test_matches_bruteforce_optimum`

## F2. 비트 입출력 (필수)
- [ ] **A2-1** Given (값, 길이) 목록 / When `BitWriter` 로 쓰고 `BitReader` 로 같은 길이씩 읽으면 / Then 원래 값이 그대로 나온다. — 확인: `test_bitio.TestBitIO.test_roundtrip`
- [ ] **A2-2** Given 비트 `1`, `01` 을 쓰면 / When 바이트로 꺼내면 / Then `0b10100000` 한 바이트(MSB 우선, 0 패딩)다. — 확인: `test_bitio.TestBitIO.test_msb_first_padding`

## F3. 압축 (필수)
- [ ] **A3-1** Given 바이트열 / When `compress_bytes` / Then 결과가 `HUFZ` 매직·버전 1·원본 크기·CRC32 헤더로 시작한다. — 확인: `test_container.TestContainer.test_header_fields`
- [ ] **A3-2** Given 샘플 한국어 텍스트 / When 압축 / Then 압축 크기가 원본의 75% 이하다. — 확인: `test_container.TestContainer.test_text_compresses`
- [ ] **A3-3** Given 샘플 파일 / When `python -m hufz compress samples/novel_ko.txt -o out.huf` / Then 파일이 생성되고 원본·압축 크기와 비율이 출력된다. 출력 파일이 이미 있으면 `--force` 없이는 종료 코드 2로 거부한다. — 확인: `test_cli.TestCli.test_compress_decompress`, `test_cli.TestCli.test_refuse_overwrite`

## F4. 해제 · 손상 감지 (필수)
- [ ] **A4-1** Given 임의 바이트열(무작위 200개, 길이 0~3000) / When 압축→해제 / Then 원본과 완전히 같다. — 확인: `test_container.TestContainer.test_random_roundtrip`
- [ ] **A4-2** Given 비트열 1바이트를 바꾼 `.huf` / When 해제 / Then `HufError`(CRC32 불일치 또는 디코딩 오류)가 발생한다. — 확인: `test_container.TestContainer.test_corruption_detected`
- [ ] **A4-3** Given 매직이 다르거나, 버전이 다르거나, 잘린 파일 / When 해제 / Then 각각 이유를 담은 한국어 `HufError` 가 발생한다. — 확인: `test_container.TestContainer.test_bad_magic_version_truncated`
- [ ] **A4-4** Given 손상된 `.huf` / When `python -m hufz decompress` / Then 종료 코드 2, 한국어 오류 메시지, 출력 파일 미생성. — 확인: `test_cli.TestCli.test_corrupt_exit_code`
- [ ] **A4-5** Given 압축 파일 / When `python -m hufz decompress x.huf -o y` / Then 원본과 동일한 파일과 "CRC32 확인" 메시지. `-o` 생략 시 `.huf` 를 뗀 이름(이미 있으면 `.out` 추가)으로 저장한다. — 확인: `test_cli.TestCli.test_compress_decompress`, `test_cli.TestCli.test_default_output_name`

## F5. 분석 (필수)
- [ ] **A5-1** Given 균등 분포 4심볼 데이터 / When 엔트로피 계산 / Then 정확히 2.0 비트/심볼, 평균 코드 길이 2.0, 효율 100%. — 확인: `test_analyze.TestAnalyze.test_uniform_four`
- [ ] **A5-2** Given 임의 데이터 / When 분석 / Then 엔트로피 ≤ 평균 코드 길이 < 엔트로피 + 1 (허프만 한계), 예상 압축 크기가 실제 `compress_bytes` 결과 크기와 같다. — 확인: `test_analyze.TestAnalyze.test_bounds_and_predicted_size`
- [ ] **A5-3** Given 샘플 파일 / When `python -m hufz analyze samples/novel_ko.txt --top 5` / Then 엔트로피·평균 길이·효율·예상 크기와 빈도 상위 5개 바이트의 (표시 문자, 빈도, 코드) 표가 출력된다. `--json` 이면 같은 정보가 JSON으로 나온다. — 확인: `test_cli.TestCli.test_analyze_text_and_json`

## F6. 경계 사례 (필수)
- [ ] **A6-1** Given 빈 바이트열 / When 압축→해제 / Then 헤더만 있는 파일(19바이트)이 되고 해제 결과도 빈 바이트열이다. — 확인: `test_container.TestContainer.test_empty`
- [ ] **A6-2** Given 같은 바이트 1000개 / When 압축 / Then 코드 길이 1로 부호화되어 비트열이 125바이트이고 해제가 정확하다. — 확인: `test_container.TestContainer.test_single_symbol`
- [ ] **A6-3** Given 0~255 전 바이트가 등장하는 데이터 / When 압축→해제 / Then 정확히 복원되고 헤더 심볼 수가 256이다. — 확인: `test_container.TestContainer.test_all_256_symbols`

## F7. roundtrip 명령 (필수)
- [ ] **A7-1** Given 여러 샘플 파일 / When `python -m hufz roundtrip samples/*` / Then 파일마다 원본·압축 크기·압축률·`OK` 가 표로 출력되고 종료 코드 0이며 디스크에 파일을 남기지 않는다. — 확인: `test_cli.TestCli.test_roundtrip_cmd`
- [ ] **A7-2** Given 존재하지 않는 파일 경로 / When 어떤 명령이든 / Then 한국어 오류 메시지와 종료 코드 2. — 확인: `test_cli.TestCli.test_missing_file`

## 선택 기능
- [ ] **A8-1** (선택, F8) `python -m hufz tree "abracadabra"` 가 루트 빈도 11, 0/1 가지 표시가 있는 ASCII 트리와 문자별 코드 표를 출력하고, 표의 코드가 `compress` 가 쓰는 정규 코드와 같다. — 확인: `test_cli.TestCli.test_tree`
- [ ] **A9-1** (선택, F9) `python -m hufz bench samples/*` 가 파일별 hufz/zlib 압축 크기·비율·시간 표를 출력한다. — 확인: `test_cli.TestCli.test_bench`

## 문서 / 기타
- [ ] **A10-1** `storyboard.html` 이 외부 의존성 없이 열리고 태그가 올바르게 닫혀 있다. — 확인: `tests/check_storyboard.py`
