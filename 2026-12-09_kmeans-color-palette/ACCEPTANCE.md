# 인수 기준 — K-means 색상 팔레트 추출기 (palettex)

상태 표시: [ ] 미충족 / [x] 충족. **현황(2026-12-09): 필수 19/19 + 선택 2/2 + 문서 2/2 = 23/23 충족** (테스트 20개 통과 + 화면 확인 1건) 확인 명령은 프로젝트 폴더(`2026-12-09_kmeans-color-palette`)에서 실행합니다.
테스트 전체 실행: `python3 -m unittest discover -s tests -v`

## F1. PNG / PPM 읽기 (필수)
- [x] A1. Given 필터 0~4 를 모두 섞어 직접 인코딩한 RGB PNG / When `read_image` / Then 원본 픽셀과 완전히 일치한다. (테스트 `test_png_all_filters`)
- [x] A2. Given 컬러 타입 0(그레이)·4(그레이+알파)·6(RGBA) PNG / When 읽기 / Then RGB 로 변환되고 알파가 보존된다. (테스트 `test_png_color_types`)
- [x] A3. Given CRC 가 깨진 PNG, 16비트 PNG, 인터레이스 PNG, 팔레트 PNG / When 읽기 / Then 각각 이유를 담은 한국어 `ImageError` 가 난다. (테스트 `test_png_errors`)
- [x] A4. Given P3·P6 PPM / When 읽기 / Then 같은 픽셀을 얻는다(주석 줄 허용). (테스트 `test_ppm_read`)

## F2. PNG 쓰기 (필수)
- [x] A5. Given 임의 RGB 이미지 / When `write_png` 후 `read_image` / Then 왕복 일치하고 표준 zlib 로 IDAT 가 풀린다. (테스트 `test_png_roundtrip`)

## F3. K-means (필수)
- [x] A6. Given 같은 이미지·k·시드 / When 두 번 실행 / Then 팔레트·MSE 가 완전히 같다. (테스트 `test_kmeans_deterministic`)
- [x] A7. Given 뚜렷한 색 3군집(잡음 포함) / When k=3 / Then 각 대표색이 실제 중심과 채널당 6 이내로 일치한다. (테스트 `test_kmeans_recovers_clusters`)
- [x] A8. Given 수렴 후 결과 / When 검사 / Then 각 대표색은 자기 소속 픽셀 평균이고(Lloyd 고정점), 각 픽셀은 가장 가까운 대표색에 배정되어 있다. (테스트 `test_kmeans_fixed_point`)
- [x] A9. Given 고유 색이 2개뿐인 이미지 / When k=5 / Then k 를 2 로 줄이고 경고를 내며 오류 없이 2색을 반환한다. (테스트 `test_k_larger_than_unique`)
- [x] A10. Given 작은 데이터(고유 색 ≤ 6, k=2) / When K-means 와 무차별 최적 분할 비교 / Then K-means SSE 가 최적값과 같다(여러 시드 중 최솟값 기준). (테스트 `test_kmeans_vs_bruteforce`)

## F4. Median cut (필수)
- [x] A11. Given 이미지와 k / When median cut / Then 정확히 min(k, 고유색 수)개 색을 반환하고 비율 합이 1 이다. (테스트 `test_mediancut_basic`)

## F5. 팔레트 출력 (필수)
- [x] A12. Given `extract samples/sunset.png -k 5 --seed 7 --no-color` / When 실행 / Then 비율 내림차순 표(HEX·RGB·%)와 MSE 가 출력되고 표시된 % 합이 100 이다(반올림 오차 ±0.3 이내, 실제 비율 합은 정확히 1). (테스트 `test_cli_extract_table`)
- [x] A13. Given `--format json` / When 실행 / Then 유효한 JSON(`palette[].hex/rgb/ratio`, `mse`, `algo`, `k`) 이다. (테스트 `test_cli_extract_json`)

## F6. 양자화 (필수)
- [x] A14. Given `quantize ... -k 4 -o out.png` / When 실행 후 결과 읽기 / Then 크기가 같고 고유 색이 4개 이하이며 모두 팔레트 색이다. (테스트 `test_cli_quantize`)

## F7. 엘보 (필수)
- [x] A15. Given `elbow ... --max-k 6` / When 실행 / Then k=1..6 행이 나오고 SSE 가 대체로 감소한다(k=1 이 최대, 마지막 ≤ 첫 값). (테스트 `test_cli_elbow`)

## F8. HTML 리포트 (필수)
- [x] A16. Given `report ... -o r.html` / When 실행 / Then 파일에 data URI 이미지 2개, 견본, 두 알고리즘 비교 표, 엘보 SVG 가 있고 `http(s)://` 외부 참조가 없다. (테스트 `test_cli_report`)
- [x] A17. Given 생성된 리포트 / When 헤드리스 브라우저로 열기 / Then 콘솔 오류 없이 렌더링된다. (화면 확인: `node tools/check_report.js out/report.html out/probe.json` — 외부 요청 없음, 이미지 2개 로드, 브라우저가 디코딩한 원본 픽셀 41개가 palettex 디코더 값과 일치)

## F9. 예제 생성 (필수)
- [x] A18. Given `sample out/x.png --seed 1` / When 두 번 실행 / Then 바이트가 동일한 유효 PNG 이다. (테스트 `test_cli_sample`)

## F10. 오류 처리 (필수)
- [x] A19. Given 없는 파일 / JPEG 파일 / k=0 또는 65 / When 실행 / Then 한국어 오류 메시지와 종료 코드 2. (테스트 `test_cli_errors`)

## 선택
- [x] A20. (F11) Given 절반이 투명한 RGBA / When `--alpha-threshold 128` / Then 투명 픽셀은 팔레트 계산에서 제외된다. (테스트 `test_alpha_threshold`)
- [x] A21. (F12) Given `--format css` / `--format gpl` / When 실행 / Then `--color-1: #rrggbb;` 형식 CSS, `GIMP Palette` 헤더 gpl 이 출력된다. (테스트 `test_export_formats`)

## 문서
- [x] D1. storyboard.html 이 외부 의존성 없이 태그가 모두 닫힌 단일 HTML 이다. (`python3 tools/check_html.py storyboard.html`)
- [x] D2. README 의 실행 예시 출력이 실제 실행 결과와 일치한다. (수동 대조)
