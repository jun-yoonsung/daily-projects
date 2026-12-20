# 푸리에 에피사이클 드로잉 (Fourier Epicycles)

- **상태: 완료**
- 분류: 일반 (신호 처리 · 수학 시각화 · 웹 프론트엔드)
- 웹사이트: https://jun-yoonsung.github.io/daily-projects/2026-12-19_fourier-epicycles/
- 시작일: 2026-12-19
- 마지막 업데이트: 2026-12-19
- 문서: [PRD.md](PRD.md) · [ACCEPTANCE.md](ACCEPTANCE.md) (필수 19/19 + 선택 2/2 = 22/22 충족) · [storyboard.html](storyboard.html)

## 프로젝트 설명
직접 그린 낙서(또는 프리셋 도형)를 **이산 푸리에 변환(DFT)** 으로 주파수 성분으로 분해하고,
성분 하나하나를 **회전하는 원(에피사이클)** 으로 바꿔 반지름이 큰 순서대로 이어 붙여 다시 그리는 웹 도구입니다.
원 개수 K 를 바꾸면 근사 곡선과 오차(%)가 즉시 바뀌어, "몇 개의 원이면 이 그림이 되는가"를 눈과 숫자로 확인할 수 있습니다.

- **재표본화**: 입력을 닫힌 곡선으로 보고 둘레(호 길이) 기준 N=256 개 균일 표본으로 변환 — 중복 점 제거, 길이 0/점 부족은 한국어 오류
- **DFT**: z = x + iy, 중심 주파수 표현(k = −128 … 127), 각도를 (k·n mod N) 으로 줄여 계산
- **정렬**: 진폭 내림차순(같으면 |k| 작은 순, 양수 먼저 — 결정적)
- **오차**: 파스발 정리로 RMS 오차² = 제외 성분 진폭² 합 → 곡선 크기 대비 %. K 에 대해 항상 단조 감소, 전 성분이면 0 (직접 복원 오차와 대조 테스트)
- **화면**: 캔버스 애니메이션(원·반지름 선·자취·원래 곡선 점선), K 슬라이더, 재생/일시정지·속도, 표시 토글, √진폭 눈금 스펙트럼(사용 중 성분 강조), 직접 그리기(마우스·터치·펜), 오차 1% 맞추기, 계수 JSON 내보내기
- 프리셋 7종: 하트, 별, 무한대, 사각형, 꽃(5잎 장미 곡선), 물고기, 음표

## 사용 방법
1. 웹사이트를 열면 하트가 원들로 그려지는 애니메이션이 재생됩니다.
2. 왼쪽 위 프리셋 목록에서 다른 도형을 고르거나, **✏ 직접 그리기** 를 누른 뒤 캔버스에 한 붓으로 그리고 손을 떼세요.
3. 오른쪽 **원 개수 K** 슬라이더로 원 개수를 조절하면 근사 오차가 바뀝니다. **오차 1% 맞추기** 는 오차 ≤ 1% 인 최소 K 로 맞춥니다.
4. **계수 JSON** 으로 계수 전체(`{format, version, n, coefficients:[{k,re,im}]}`)를 내려받을 수 있습니다.

## 로컬 실행
빌드·설치 없음. 폴더의 `index.html` 을 브라우저로 열거나:
```bash
cd 2026-12-19_fourier-epicycles
python3 -m http.server 8000   # → http://localhost:8000/
```
테스트:
```bash
node --test tests/*.test.js            # 수학 모듈 테스트 9개 (Node.js 18+)
node tools/ui_check.js [스크린샷폴더]   # 헤드리스 Chromium 화면 확인 14개 (Playwright 필요, 개발용)
python3 tools/check_html.py index.html storyboard.html   # 태그 짝·외부 의존성 검사
```

## 파일 구성
| 파일 | 내용 |
|------|------|
| `index.html` | 웹사이트(마크업 + 인라인 CSS) |
| `fourier.js` | 수학 모듈(UMD): resample · dft · sortByAmplitude · analyze · reconstruct · epicycles · errorPercent · minKForError · toJSON · 프리셋 |
| `app.js` | 화면 코드: 렌더링, 애니메이션, 포인터 그리기, 컨트롤 |
| `tests/fourier.test.js` | node:test 단위 테스트 |
| `tools/ui_check.js`, `tools/check_html.py` | 화면·HTML 확인 도구 |

## 사용 기술
HTML, CSS, 바닐라 JavaScript, Canvas 2D, Node.js 내장 테스트 러너. 외부 라이브러리·CDN·API 없음.

## 알려진 제약
- 손 그림의 시작과 끝이 떨어져 있으면 직선으로 이어 닫으므로, 그 구간 근처에서 작은 물결(깁스 현상)이 보일 수 있습니다.
- DFT 는 O(N²) 직접 계산(N=256 → 약 6.5만 회 곱셈)으로 충분히 빠르므로 FFT 는 쓰지 않았습니다.

## TODO
- [x] PRD · 인수 기준 · 스토리보드 작성
- [x] 수학 모듈 + 테스트 9개
- [x] 웹 UI (그리기 · 애니메이션 · 스펙트럼 · 오차 목표 · JSON 내보내기)
- [x] 헤드리스 화면 확인 14/14, 375px 모바일 확인
- [x] GitHub Pages 배포 확인
- (아이디어, 범위 밖) SVG 경로 불러오기, 여러 곡선 동시 그리기, GIF 내보내기

## 작업 기록
- 2026-12-19: 문서 작성 → 수학 모듈·테스트 → 웹사이트 구현 → 화면 확인 → 배포, 완료 처리
