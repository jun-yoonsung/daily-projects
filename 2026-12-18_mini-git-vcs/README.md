# 미니 Git — 내용 주소 기반 버전 관리 도구 (mgit)

- **상태: 완료**
- 분류: 일반 (자료 구조 · 해시 · 파일 시스템 · Python CLI)
- 시작일: 2026-12-18
- 마지막 업데이트: 2026-12-18
- 문서: [PRD.md](PRD.md) · [ACCEPTANCE.md](ACCEPTANCE.md) (필수 19/19 + 선택 2/2 + 문서 1/1 = 22/22 충족) · [storyboard.html](storyboard.html)

## 프로젝트 설명
Git 의 핵심 — **SHA-1 로 주소가 매겨지는 객체 저장소(blob · tree · commit)**, **브랜치 = 커밋 해시를 적은 파일**, **스테이징 영역(index)** — 을
외부 의존성 없이 직접 구현한 Python CLI 입니다. 객체 형식이 git 과 바이트 단위로 같아서,
**같은 파일·작성자·시각이면 blob/tree/commit 해시가 진짜 git 과 똑같고, mgit 이 만든 객체를 git 이 그대로 읽습니다**(테스트로 자동 대조).

- **객체 저장소**: `<type> <size>\0<내용>` → SHA-1 → zlib → `.mgit/objects/xx/yyyy…`. `hash-object [-w]`, `cat-file -t/-s/-p`, 4자 이상 짧은 해시(모호하면 오류)
- **tree**: git 정렬 규칙(하위 트리는 이름 뒤에 `/` 가 붙은 것처럼 비교 — `a-b` < `a.txt` < `a/` < `a0`), 실행 파일 `100755`
- **스테이징**: `add` (파일·폴더 재귀, 삭제된 파일 반영, 심볼릭 링크는 경고 후 건너뜀), `rm [--cached]`. index 는 사람이 읽을 수 있는 JSON
- **커밋**: `commit -m` (작성자·시각은 `MGIT_AUTHOR_NAME/EMAIL/DATE`, 변경 없는 커밋 거부), `write-tree`
- **기록**: `log [--oneline] [-n N] [rev]`, `rev-parse` (HEAD, 브랜치, 짧은 해시, `~N`), `ls-tree [-r]`
- **상태·비교**: `status` (HEAD ↔ index ↔ 작업 트리 3자 비교), `diff` / `diff --staged` — 직접 구현한 **LCS 최소 diff**, 문맥 3줄 unified 형식
- **브랜치**: `branch [이름 [시작]]`, `checkout <브랜치>` / `checkout -b` — 파일 추가·수정·삭제와 빈 폴더 정리, **커밋 안 된 변경이나 덮어쓸 추적 안 하는 파일이 있으면 거부**
- (선택) `merge` fast-forward 전용, `fsck` 객체 해시·zlib·헤더 검증과 참조 도달 객체 누락 검사

## 실행 방법
Python 3.8 이상(3.13 에서 테스트), 설치할 패키지 없음. git 은 테스트의 호환성 대조에만 쓰입니다(없으면 해당 테스트 건너뜀).

```bash
# 어디서든 쓰려면: 프로젝트 폴더를 PYTHONPATH 에 넣고 별칭 지정
export PYTHONPATH=/path/to/2026-12-18_mini-git-vcs
alias mgit='python3 -m mgit'

mkdir notes && cd notes
mgit init
mgit add .                      # 파일·폴더
mgit status
mgit commit -m "첫 커밋"
mgit diff                       # 작업 트리 vs index   (--staged: index vs HEAD)
mgit log --oneline -n 5
mgit cat-file -p HEAD           # 커밋 원문
mgit ls-tree -r HEAD
mgit rev-parse HEAD~1
mgit branch feature && mgit checkout feature   # 또는 checkout -b feature
mgit merge feature              # fast-forward 만
mgit fsck
mgit -C 다른/폴더 status        # 다른 폴더에서 실행

# 테스트 (21개) · 데모 · 스토리보드 검사
python3 -m unittest discover -s tests -v
sh tools/demo.sh
python3 tools/check_html.py storyboard.html
```
작성자 고정(재현용): `MGIT_AUTHOR_NAME=홍길동 MGIT_AUTHOR_EMAIL=hong@example.com MGIT_AUTHOR_DATE="1766066400 +0900"` (커미터는 `MGIT_COMMITTER_*`, 없으면 작성자와 같음).
종료 코드: 0 정상 · 1 `fsck` 문제 발견 · 2 사용자 입력·상태 오류(`오류:` 로 시작하는 한국어 메시지).

### 실행 예시 (`sh tools/demo.sh` 실제 출력, 일부)
```
$ mgit commit -m 첫 커밋
[main (root-commit) 03afbe8] 첫 커밋
 파일 2개 변경
$ mgit diff
diff --mgit a/hello.txt b/hello.txt
--- a/hello.txt
+++ b/hello.txt
@@ -1,2 +1,3 @@
 안녕하세요
-첫 줄
+고친 줄
+새 줄
$ mgit log --oneline
ab827d0 인사말 수정
03afbe8 첫 커밋
$ mgit checkout main
'main' 브랜치로 전환했습니다 (파일 1개 삭제)
$ mgit checkout feature
오류: 커밋하지 않은 변경이 있어 전환할 수 없습니다:
  hello.txt
(종료 코드 2)
$ mgit merge feature
Fast-forward: main ab827d0 → 2843662 (파일 1개 추가)
$ mgit fsck
객체 11개 검사 · 문제 없음
```

### git 호환성 검증 (테스트가 자동으로 하는 일)
- `git hash-object` 와 blob 해시 비교 (빈 파일·한글·바이너리)
- 까다로운 이름(`a.txt`, `a/`, `a-b`, `a0`, 한글 폴더)·실행 파일·바이너리가 섞인 트리에서 `git write-tree` 와 tree 해시 비교
- 같은 환경 변수로 `git commit-tree` 를 실행해 첫 커밋·두 번째 커밋 해시 비교
- 빈 git 저장소에 `.mgit/objects` 를 복사 → `git fsck --strict` 통과, `git log` 해시 목록·`git cat-file -p main:a.txt` 일치
- 변이 확인: tree 정렬 규칙에서 `/` 처리를 빼면 tree 해시 테스트가 실패함을 확인

## 사용 기술
Python 표준 라이브러리 (`hashlib`, `zlib`, `json`, `argparse`, `os`, `difflib`(대용량 diff 대체용)), `unittest`

## 파일 구성
```
mgit/repo.py     객체 직렬화·저장소·참조·index·tree/commit·status 비교·checkout
mgit/diff.py     LCS 최소 diff · hunk · unified 출력 (+ 테스트용 패치 적용기)
mgit/cli.py      명령 16개, 한국어 오류·종료 코드
tests/test_mgit.py  인수 기준 테스트 21개
tools/demo.sh    스토리보드 시나리오 데모 · tools/check_html.py  HTML 검사
```

## 알려진 제한 (비목표)
- index 는 git 바이너리 형식이 아닌 JSON, packfile·원격·태그·3-way 병합 없음
- stat 캐시가 없어 status/diff 때마다 모든 파일을 해시 (큰 저장소에서 느림)
- checkout 은 git 보다 보수적: 추적 파일에 커밋 안 된 변경이 하나라도 있으면 (대상 브랜치와 무관해도) 거부
- 줄 수 곱이 400만을 넘는 diff 는 `difflib` 로 대체되어 최소 diff 가 보장되지 않음

## TODO
- [x] PRD · 인수 기준 · 스토리보드
- [x] 객체 저장소 · init · add/rm · write-tree/commit · log/rev-parse/ls-tree · status · diff · branch/checkout
- [x] git 해시·fsck 대조 테스트
- [x] (선택) fsck · fast-forward merge
- [ ] (범위 밖 아이디어) stat 캐시로 status 가속, 3-way 병합, `.mgitignore`

## 작업 기록
- 2026-12-18: 문서 3종 작성 → 전체 기능 구현, 테스트 21개 통과(실제 git 해시·fsck 대조, 무작위 diff 300쌍 최소성·적용 검증 포함), 인수 기준 22/22 충족, 상태 완료
