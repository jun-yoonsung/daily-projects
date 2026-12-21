# 유클리드 리듬 머신 (Euclidean Rhythm Machine)

- **상태: 완료**
- 분류: 일반 (음악 · 알고리즘 시각화 · 오디오 합성)
- 웹사이트: https://jun-yoonsung.github.io/daily-projects/2026-12-21_euclidean-rhythm-machine/
- 시작일: 2026-12-21
- 마지막 업데이트: 2026-12-21
- 문서: [PRD.md](PRD.md) · [ACCEPTANCE.md](ACCEPTANCE.md) (23/24 충족, 배포 확인 대기) · [storyboard.html](storyboard.html)

## 프로젝트 설명
"타격 k번을 n칸에 가장 고르게 나눈다"는 규칙(Bjorklund 알고리즘, 유클리드 호제법과 같은 구조)으로 리듬을 만들고 바로 듣는 브라우저 드럼 머신입니다.
칸 수가 다른 트랙을 겹쳐 동심원으로 보고, 직접 고친 리듬이 얼마나 고른지 수치로 확인할 수 있습니다.

## 사용 방법
1. 원판 가운데 **재생**(또는 스페이스바)을 누릅니다. 템포와 스윙은 재생 중에도 바꿀 수 있습니다.
2. 트랙마다 **타격·칸·회전**을 바꾸면 리듬이 즉시 다시 계산됩니다. 알려진 리듬이면 이름이 뜹니다.
3. 칸 버튼이나 원판의 점을 눌러 직접 고칩니다. "고르게 되돌리기"로 유클리드 리듬으로 돌아갑니다.
4. **트랙 추가**로 최대 6개까지 겹칩니다. 칸 수가 다르면 서로 어긋나며 돌고, 전체 주기가 표시됩니다.
5. **WAV 저장**은 반복해도 끊기지 않는 한 주기를 저장합니다(60초 초과 시 앞부분만). **주소 복사**로 리듬을 공유합니다.

## 로컬 실행
```bash
cd 2026-12-21_euclidean-rhythm-machine
python3 -m http.server 8000             # http://localhost:8000/
node --test tests/*.test.js             # 핵심 로직 테스트 14개
node tools/ui_check.js [스크린샷폴더]    # 화면 확인 12개 (Playwright 필요)
python3 tools/check_html.py index.html storyboard.html
```

## 파일 구성
- `rhythm.js` — 리듬 생성, 회전, 고른 정도, 이름, 칸 시간·스윙, 공유 주소
- `synth.js` — 음색 8종 합성, 한 주기 믹스, WAV 인코딩 (재생과 저장이 같은 표본 사용)
- `index.html`, `app.js` — 화면, 오디오 시계 기준 예약 재생
- `tests/core.test.js` — 문헌 표기 대조, 성질 전수(n 2~32), n≤12 모든 배치와 고른 정도 대조, 이음매 없는 반복 등

## 사용 기술
HTML · CSS · 순수 JavaScript, SVG, Web Audio API, Node.js `node:test`. 외부 라이브러리·음원 없음.

## 참고
G. Toussaint, "The Euclidean Algorithm Generates Traditional Musical Rhythms" (2005). 리듬 이름은 이 논문의 대표 이름이며 시작 위치는 구분하지 않습니다.

## 알려진 제약
- 재생에는 컴프레서가 걸리고 WAV 는 최대 음량만 맞추므로 큰 소리에서 질감이 조금 다를 수 있습니다.
- 소리의 듣기 품질은 자동 검사로 판단할 수 없어 신호 크기·감쇠·오류값 여부만 확인했습니다.

## TODO
- [x] PRD · 인수 기준 · 스토리보드
- [x] 핵심 모듈과 테스트 14개
- [x] 웹사이트(원판, 트랙 편집, 재생, 프리셋, WAV, 공유 주소)
- [x] 화면 확인 12/12 (375px 포함)
- [ ] GitHub Pages 배포 확인
- (아이디어, 범위 밖) 칸별 세기, MIDI 저장

## 작업 기록
- 2026-12-21: 문서 작성 → 핵심 모듈·테스트 → 웹사이트 구현 → 화면 확인, 완료 처리
