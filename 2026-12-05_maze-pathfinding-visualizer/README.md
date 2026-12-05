# 미로 생성 · 경로 탐색 시각화기 (Maze & Pathfinding Visualizer)

- **상태: 완료**
- 분류: 일반 (알고리즘 · 웹 프론트엔드)
- 시작일: 2026-12-05
- 마지막 업데이트: 2026-12-05
- 문서: [PRD.md](PRD.md) · [ACCEPTANCE.md](ACCEPTANCE.md) (필수 19/19 + 선택 3/3 + 문서 1/1 = 23/23 충족) · [storyboard.html](storyboard.html)

## 프로젝트 설명
설치 없이 브라우저에서 **미로를 만들고, 그래프 탐색 알고리즘이 칸을 방문하는 순서를 애니메이션으로 비교**하는 단일 페이지 도구입니다.
`index.html` 을 열면 바로 동작하며, 엔진(`maze.js`)은 DOM 에 의존하지 않아 Node.js 에서도 그대로 테스트됩니다.

- **미로 생성 2종**: 재귀 백트래킹(긴 복도형), 무작위 Prim(짧은 가지형). 홀수 크기 5~101, **시드(mulberry32)** 가 같으면 항상 같은 미로.
- **루프 추가**: 막다른 길 중 비율 p 만큼 벽을 허물어 순환 경로를 만듦(100% 면 막다른 길 0개). 경로가 여러 개라 알고리즘 차이가 드러남.
- **탐색 4종**: BFS, DFS, Greedy(탐욕 최우선, 맨해튼), A*(맨해튼). 이웃 순서 상·우·하·좌 고정, 우선순위 큐 동점은 (h, 삽입 순서)로 처리해 결과가 항상 같음.
- **시각화**: 방문 칸을 순서대로 칠하는 애니메이션(현재 확장 칸 강조), 경로 강조, 속도 5단계(느림~즉시), 일시정지/재개.
- **통계·비교**: 방문 칸 수 · 경로 길이(이동 횟수) · 최단 여부(✓/✗), "모두 비교" 표, "경로 없음" 표시.
- **편집**: 캔버스 클릭·드래그로 벽 그리기/지우기(가장자리·S·G 보호), S·G 드래그 이동(벽·가장자리로는 이동 불가). 편집하면 이전 결과는 지워짐.
- **선택 기능**: 텍스트(`#` `.` `S` `G`) 내보내기/불러오기와 한국어 검증 오류, 단축키(Space 실행/일시정지 · N 새 미로 · C 결과 지우기, 입력 칸 포커스 시 무시).

## 실행 방법
```bash
# 사용: index.html 을 브라우저로 열기 (maze.js 와 같은 폴더에 있어야 함). 설치 불필요.
open index.html          # macOS  (Windows: start index.html, Linux: xdg-open index.html)

# 엔진 테스트 (Node 18+, 외부 의존성 없음)
node --test tests/*.test.js

# 화면 확인 (개발용 · Playwright 필요) — 스크린샷 폴더는 선택
node tools/ui_check.js [스크린샷 폴더]

# HTML 검사 (태그 균형 · 외부 의존성)
python3 tools/check_html.py storyboard.html index.html
```

엔진만 Node 에서 쓰기:
```js
const Maze = require("./maze.js");
const g = Maze.generate({ w: 31, h: 21, algorithm: "prim", seed: 7, loops: 0.3 });
console.log(Maze.toText(g));
console.table(Maze.compareAll(g));
```

## 사용 기술
- HTML + CSS + 순수 JavaScript(ES2020), Canvas 2D — 빌드·CDN 없음
- 엔진: UMD 모듈(`maze.js`), 직접 구현한 이진 힙, mulberry32 시드 난수
- 테스트: Node 내장 `node:test` 15개(무작위 미로 100개 속성 검사, 루프 미로 100개에서 BFS/A* 최단성을 독립 BFS 거리표와 대조 포함)
- 화면 확인: Playwright 스크립트 12개 항목(개발용, 저장소 의존성 아님)

## 파일 구성
| 파일 | 설명 |
|------|------|
| `index.html` | 화면(컨트롤 · 캔버스 · 비교 표 · 텍스트 입출력) |
| `maze.js` | 엔진: `generate`, `addLoops`, `deadEnds`, `solve`, `compareAll`, `setCell`/`toggleWall`, `moveEndpoint`, `toText`/`fromText` |
| `tests/maze.test.js` | 엔진 테스트 |
| `tools/ui_check.js` | 화면 인수 기준 확인 |
| `tools/check_html.py` | HTML 검사 |

## 검증 결과 (2026-12-05)
- `node --test tests/*.test.js` → 15/15 통과
- `node tools/ui_check.js` → 12/12 통과 (101×101 미로 생성 + 4종 비교 약 90ms)
- `python3 tools/check_html.py storyboard.html index.html` → 둘 다 OK

## 알려진 문제 / 한계
- 큰 미로(101×101)에서 "느림" 속도는 끝까지 보려면 오래 걸림 → "빠름"/"즉시" 사용 권장.
- 루프 비율은 "막다른 길 중 허무는 비율"이라, 낮은 비율(예: 30%)에서는 알고리즘 간 차이가 드러나지 않는 미로도 있음.
- 상태를 브라우저에 저장하지 않음(시드나 텍스트 내보내기로 재현).

## TODO
- [x] PRD · 인수 기준 · 스토리보드 작성
- [x] 엔진(생성 2종 · 루프 · 탐색 4종 · 편집 · 텍스트) + 테스트
- [x] 화면(캔버스 · 애니메이션 · 비교 표 · 편집 · 단축키) + 화면 확인
- [ ] (아이디어) 가중치 지형·Dijkstra, 양방향 BFS, 미로 PNG 내보내기 — PRD 비목표, 필요 시 별도 프로젝트

## 작업 기록
- 2026-12-05: 문서 작성 → 엔진·테스트 15개 → 화면·화면 확인 12개, 인수 기준 23/23 충족, 완료 처리
