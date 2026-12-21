# daily-projects

**🌐 프로젝트 갤러리: https://jun-yoonsung.github.io/daily-projects/** (GitHub Pages, main 브랜치 루트에서 자동 배포)

매일 하나씩 만들거나 이어서 개발하는 미니 프로젝트 모음입니다.
각 프로젝트는 `YYYY-MM-DD_영문-슬러그` 폴더에 있으며, 폴더 안 README.md 에 상태 · 실행 방법 · TODO · 작업 기록이 있고,
PRD.md(요구사항) · ACCEPTANCE.md(인수 기준) · storyboard.html(사용 흐름)이 함께 있습니다.
폴더에 `index.html` 이 있는 프로젝트는 `https://jun-yoonsung.github.io/daily-projects/<폴더명>/` 에서 바로 써 볼 수 있습니다.
루트 `index.html`(갤러리)은 `python3 scripts/build_gallery.py` 로 이 표에서 다시 만듭니다.
일별 작업 기록은 [PROJECT_LOG.md](PROJECT_LOG.md) 에서 볼 수 있습니다.

## 프로젝트 목록

| 폴더 | 설명 | 분류 | 상태 | 인수 기준 충족률 | 웹사이트 | 시작일 |
|------|------|------|------|------------------|----------|--------|
| [2026-11-24_sudoku-solver](2026-11-24_sudoku-solver/) | 스도쿠 솔버·생성기·난이도 평가·단계별 설명 CLI (Python) | 일반 | 완료 | 21/21 (100%) | — (CLI) | 2026-11-24 |
| [2026-11-26_football-season-simulator](2026-11-26_football-season-simulator/) | 축구 리그 잔여 시즌 몬테카를로 시뮬레이터 — 우승·상위4·강등 확률, 단일 경기 예측, What-if, 백테스트, HTML 리포트 (Python, 가상 데이터) | 스포츠 | 완료 | 33/33 (100%, 선택 포함) | — (CLI) | 2026-11-26 |
| [2026-11-30_text-diff-viewer](2026-11-30_text-diff-viewer/) | 브라우저 단일 파일 텍스트 비교 뷰어 — Myers 줄 diff, 단어 하이라이트, 나란히/통합 보기, 패치 복사, 파일 열기, 동일 구간 접기, 변경 이동 (HTML/JS) | 일반 | 완료 | 39/39 (100%, 선택 포함) | [열기](https://jun-yoonsung.github.io/daily-projects/2026-11-30_text-diff-viewer/) | 2026-11-30 |
| [2026-12-01_naive-bayes-text-classifier](2026-12-01_naive-bayes-text-classifier/) | 순수 Python 다항 나이브 베이즈 고객 문의 분류기 — 단어+문자 2-gram 토큰, 층화 평가·k-겹 교차 검증·혼동 행렬, 토큰 기여도 설명, α 탐색, HTML 리포트 (Python CLI, 가상 데이터) | 일반 | 완료 | 29/29 (100%, 선택 포함) | — (CLI) | 2026-12-01 |
| [2026-12-02_cron-explainer](2026-12-02_cron-explainer/) | 크론 표현식 해석기 CLI — 5필드·매크로 파싱, 한국어 오류·설명, 일·요일 OR 규칙을 반영한 다음 실행 시각(UTC 오프셋), JSON·종료 코드, 구간 집계·주간 히트맵 (Node.js, 의존성 없음) | 일반 | 완료 | 32/32 (100%, 선택 포함) | — (CLI) | 2026-12-02 |
| [2026-12-03_huffman-compressor](2026-12-03_huffman-compressor/) | 순수 Python 정규 허프만 압축기 — .huf 압축/해제, CRC32·헤더 검증 손상 감지, 엔트로피·코드 표 분석, roundtrip, 트리 출력, zlib 비교 (Python CLI) | 일반 | 완료 | 25/25 (100%, 선택 포함) | — (CLI) | 2026-12-03 |
| [2026-12-04_basketball-scorekeeper](2026-12-04_basketball-scorekeeper/) | 브라우저 단일 페이지 농구 경기 기록기 — 선수→기록 2클릭 입력, 박스스코어(EFF·TS%)·쿼터별 점수, FIBA 팀 파울 페널티·5반칙 퇴장, 되돌리기/삭제, 자동 저장·JSON/CSV (HTML/JS, 가상 로스터) | 스포츠 | 완료 | 26/26 (100%, 선택 포함) | [열기](https://jun-yoonsung.github.io/daily-projects/2026-12-04_basketball-scorekeeper/) | 2026-12-04 |
| [2026-12-05_maze-pathfinding-visualizer](2026-12-05_maze-pathfinding-visualizer/) | 미로 생성·경로 탐색 시각화기 — 시드 고정 재귀 백트래킹/Prim 생성, 루프 추가, BFS·DFS·Greedy·A* 방문 순서 애니메이션·비교 표, 벽 편집·S/G 드래그, 텍스트 입출력 (HTML/JS Canvas) | 일반 | 완료 | 23/23 (100%, 선택 포함) | [열기](https://jun-yoonsung.github.io/daily-projects/2026-12-05_maze-pathfinding-visualizer/) | 2026-12-05 |
| [2026-12-06_symbolic-differentiator](2026-12-06_symbolic-differentiator/) | 순수 Python 기호 미분기 — 재귀 하강 파서(암묵적 곱·오류 위치 표시), 고정점 간소화(계수·지수 합치기·약분), 곱·몫·연쇄·일반 거듭제곱 규칙, n계·편미분, 대입 평가, 중앙 차분 자동 검증, 테일러 전개·LaTeX (Python CLI) | 일반 | 완료 | 25/25 (100%, 선택 포함) | — (CLI) | 2026-12-06 |
| [2026-12-07_csv-sql-engine](2026-12-07_csv-sql-engine/) | CSV 미니 SQL 질의 엔진 — 토크나이저·재귀 하강 파서, WHERE·GROUP BY·HAVING·집계·ORDER BY·LIMIT, SQLite 와 같은 NULL/나눗셈/정렬 규칙, 한국어 오류 위치 표시, 표·CSV·JSON 출력, REPL·explain, sqlite3 무작위 대조 테스트 (Python CLI, 가상 데이터) | 일반 | 완료 | 29/29 (100%, 선택 포함) | — (CLI) | 2026-12-07 |
| [2026-12-08_2048-expectimax-ai](2026-12-08_2048-expectimax-ai/) | 2048 게임 + Expectimax AI — 시드 재현 규칙 엔진, 표 조회 휴리스틱·우연 노드 기대값 탐색, 방향별 평가 힌트·AI 자동 플레이·되돌리기·스와이프, AI vs 무작위 벤치마크 CLI (HTML/JS) | 일반 | 완료 | 22/22 (100%, 선택 포함) | [열기](https://jun-yoonsung.github.io/daily-projects/2026-12-08_2048-expectimax-ai/) | 2026-12-08 |
| [2026-12-09_kmeans-color-palette](2026-12-09_kmeans-color-palette/) | 순수 Python K-means 색상 팔레트 추출기 — PNG 디코더/인코더·PPM 리더 직접 구현, 시드 고정 k-means++·median cut 비교(MSE), 양자화 PNG, 엘보 곡선, CSS/GPL 내보내기, 단일 HTML 리포트 (Python CLI, 가상 예제 이미지) | 일반 | 완료 | 23/23 (100%, 선택 포함) | — (CLI) | 2026-12-09 |
| [2026-12-10_tennis-win-probability](2026-12-10_tennis-win-probability/) | 테니스 승리 확률 계산기 — 서브 포인트 확률로 게임·타이브레이크·세트·매치 확률 정확 계산, 실시간 스코어 확률·포인트 중요도, 몬테카를로 검증, 가상 선수 맞대결 예측, 승리 확률 흐름 HTML 리포트 (Python CLI, 가상 데이터) | 스포츠 | 완료 | 28/28 (100%, 선택 포함) | — (CLI) | 2026-12-10 |
| [2026-12-11_regex-automata-engine](2026-12-11_regex-automata-engine/) | 정규식 오토마타 엔진 — 재귀 하강 파서(한국어 오류 위치), Thompson NFA → 부분집합 DFA → Hopcroft 최소 DFA, 알파벳 분할, 선형 시간 매칭·가장 왼쪽-가장 긴 검색, 전이 표·DOT, 언어 동치 판정·최단 반례, RegExp 백트래킹 vs DFA 벤치마크 (Node.js CLI) | 일반 | 완료 | 24/24 (100%, 선택 포함) | — (CLI) | 2026-12-11 |
| [2026-12-12_mini-scheme-interpreter](2026-12-12_mini-scheme-interpreter/) | 미니 Scheme 인터프리터 — 위치 추적 리더(줄:열 오류), 환경 모델·클로저, 꼬리 호출 최적화 평가 루프, 정확수/유리수, 특수 형식 16종·내장 함수 100개, 호출 스택 오류 보고, REPL·파일·-e·--max-steps·--trace·--stats, SICP 예제 5개 (Python CLI) | 일반 | 완료 | 27/27 (100%, 선택 포함) | — (CLI) | 2026-12-12 |
| [2026-12-13_mini-spreadsheet](2026-12-13_mini-spreadsheet/) | 미니 스프레드시트 — 엑셀 우선순위 수식 파서·함수 20개·오류 값 전파, 의존성 그래프 증분 재계산(Kahn 위상 정렬)·순환 참조 #CYCLE!, 복사 시 상대/절대 참조 이동, 수식 입력줄·되돌리기·복사/붙여넣기·참조/의존 셀 강조, 자동 저장·JSON/CSV (HTML/JS, 가상 예제) | 일반 | 완료 | 26/26 (100%, 선택 포함) | [열기](https://jun-yoonsung.github.io/daily-projects/2026-12-13_mini-spreadsheet/) | 2026-12-13 |
| [2026-12-14_lsystem-fractal-generator](2026-12-14_lsystem-fractal-generator/) | L-시스템 프랙탈 생성기 — 결정적/가중치 확률 규칙 파서(한국어 오류), 시드 재현·길이 상한 확장, `[ ]` 분기 거북이, viewBox 자동·path 병합·깊이 그라데이션 SVG, 프리셋 13종, info 통계·ASCII 미리보기·단일 HTML 갤러리 (Python CLI) | 일반 | 완료 | 26/26 (100%, 선택 포함) | — (CLI) | 2026-12-14 |
| [2026-12-15_markdown-html-converter](2026-12-15_markdown-html-converter/) | 미니 마크다운 → HTML 변환기 — 제목·목록(촘촘/느슨)·인용·펜스 코드·GFM 표·작업 목록 블록 파서, 구분자 스택 강조·링크/이미지·코드 스팬 인라인 파서, HTML 이스케이프·위험 URL 차단(퍼즈 검증), 한글 슬러그 목차, standalone 문서·통계·AST (Python CLI) | 일반 | 완료 | 28/28 (100%, 선택 포함) | — (CLI) | 2026-12-15 |
| [2026-12-16_metro-route-planner](2026-12-16_metro-route-planner/) | 지하철 최단 경로 탐색기 — (역, 노선) 확장 그래프·환승 시간·순환선, 사전식 비용 다익스트라(최단 시간/최소 환승/최소 정거장), 노선 구간별 안내·출발 시각, 우회·도달권·데이터 검증, Floyd 무작위 대조 (Node.js CLI, 가상 데이터) | 일반 | 완료 | 20/20 (100%, 선택 포함) | — (CLI) | 2026-12-16 |
| [2026-12-17_baseball-run-expectancy](2026-12-17_baseball-run-expectancy/) | 야구 득점 기대값(RE24)·마르코프 체인 분석기 — 8종 이벤트 진루 규칙, 가상 리그 플레이 기록 생성·엄격 검증, RE24 행렬·타자 RE24, 흡수 마르코프 체인 정확 기대 득점·득점 분포, 몬테카를로 대조, 216상태 타순 기대 득점, HTML 리포트 (Python CLI, 가상 데이터) | 스포츠 | 완료 | 23/23 (100%, 선택 포함) | — (CLI) | 2026-12-17 |
| [2026-12-18_mini-git-vcs](2026-12-18_mini-git-vcs/) | 미니 Git(mgit) — git 호환 blob/tree/commit 객체 저장소(SHA-1·zlib), JSON index 스테이징, commit·log·rev-parse(~N)·ls-tree, 3자 비교 status, LCS 최소 diff, branch/checkout(데이터 손실 방지 거부), fast-forward merge·fsck, 실제 git 해시·fsck 대조 테스트 (Python CLI) | 일반 | 완료 | 22/22 (100%, 선택 포함) | — (CLI) | 2026-12-18 |
| [2026-12-19_fourier-epicycles](2026-12-19_fourier-epicycles/) | 푸리에 에피사이클 드로잉 — 직접 그린 그림·프리셋 7종을 호 길이 재표본화 + DFT 로 분해해 크기순 회전 원으로 다시 그리기, 원 개수별 오차(파스발)·스펙트럼, 오차 1% 맞추기, 계수 JSON (HTML/JS 웹사이트) | 일반 | 완료 | 22/22 | [열기](https://jun-yoonsung.github.io/daily-projects/2026-12-19_fourier-epicycles/) | 2026-12-19 |
| [2026-12-20_wave-function-collapse](2026-12-20_wave-function-collapse/) | 파동 함수 붕괴(WFC) 타일 맵 생성기 — 인접 규칙(소켓/이웃 목록·회전 자동 생성)만으로 지도 생성, 최소 엔트로피 관찰·AC-3 전파·백트래킹/재시작, 한 단계·애니메이션·엔트로피 농도, 타일 고정(핀), 타일셋 3종(지형·파이프·도로와 강), 시드 재현·위반 0 검증·PNG/JSON (HTML/JS 웹사이트, 가상 타일) | 일반 | 완료 | 24/24 | [열기](https://jun-yoonsung.github.io/daily-projects/2026-12-20_wave-function-collapse/) | 2026-12-20 |
| [2026-12-21_euclidean-rhythm-machine](2026-12-21_euclidean-rhythm-machine/) | 유클리드 리듬 머신 — 타격을 칸에 가장 고르게 나누는 Bjorklund 알고리즘 드럼 머신, 칸 수가 다른 트랙 6개까지 겹치는 동심원 시각화, 직접 고치기·고른 정도, 스윙, 코드 합성 음색 8종, 이음매 없는 WAV 저장·공유 주소 (HTML/JS 웹사이트) | 일반 | 완료 | 23/24 (배포 확인 대기) | [열기](https://jun-yoonsung.github.io/daily-projects/2026-12-21_euclidean-rhythm-machine/) | 2026-12-21 |
