# PRD — 미니 Git: 내용 주소 기반 버전 관리 도구 (mgit)

- 작성일: 2026-12-18
- 분류: 일반 (자료 구조 · 해시 · 파일 시스템 · Python CLI)
- 상태: 진행 중 → 구현 후 인수 기준으로 판정

## 1. 배경 / 문제 정의
Git 은 매일 쓰지만 내부는 "블랙박스"로 남기 쉽습니다. 실제로 Git 의 핵심은 생각보다 작습니다.
**내용을 SHA-1 로 주소 매기는 객체 저장소(blob · tree · commit)** 와 **브랜치 이름 → 커밋 해시를 가리키는 참조(ref)**, 그리고
작업 트리와 커밋 사이의 **스테이징 영역(index)** 이 전부입니다.

이 프로젝트는 이 구조를 외부 의존성 없이 직접 구현해 보고, **진짜 git 과 같은 해시를 만드는지**(바이트 단위 호환)를 테스트로 증명합니다.
"직접 만든 저장소의 객체를 git 이 그대로 읽을 수 있다"는 것이 이번 프로젝트의 핵심 검증 포인트입니다.

## 2. 목표 / 비목표
### 목표
- git 과 같은 형식(`<type> <size>\0<내용>` → SHA-1 → zlib)으로 blob/tree/commit 객체를 저장하고 읽는다.
- 같은 파일·같은 디렉터리 구조·같은 작성자/시각이면 **git 과 같은 blob·tree·commit 해시**가 나온다.
- 일상적인 흐름(init → add → status → commit → log → diff → branch → checkout)을 CLI 로 제공한다.
- 모든 오류는 한국어 메시지와 일관된 종료 코드로 알린다.

### 비목표 (이번 범위에서 하지 않음)
- git 의 바이너리 index 형식, packfile, 델타 압축 (index 는 JSON 으로 저장)
- 원격 저장소(clone/fetch/push), 태그 객체, 서명
- 3-way 병합·충돌 해결 (병합은 fast-forward 만, 선택 기능)
- 심볼릭 링크·서브모듈·`.gitignore` 패턴 (심볼릭 링크는 건너뛰고 경고)
- 대용량 저장소 성능 최적화 (stat 캐시 없이 매번 내용 해시로 비교)

## 3. 대상 사용자
- Git 내부 구조(객체 모델, 참조, 스테이징)를 코드로 이해하고 싶은 개발자·학생
- "커밋 해시는 무엇으로 결정되는가?" 를 직접 실험해 보고 싶은 사람

## 4. 핵심 기능 (우선순위)
| ID | 기능 | 우선순위 |
|----|------|----------|
| F1 | 객체 저장소: `hash-object [-w]`, `cat-file -t/-s/-p`, git 호환 해시·zlib 저장, 짧은 해시(4자 이상) 해석·모호성 오류 | 필수 |
| F2 | `init`: `.mgit/` (HEAD → `refs/heads/main`, objects/, refs/heads/) 생성, 상위 폴더로 저장소 탐색, `-C <dir>` | 필수 |
| F3 | 스테이징: `add <경로...>` (파일·폴더 재귀, 삭제된 파일 반영), `rm --cached <경로>`, 실행 비트 → 100755 | 필수 |
| F4 | `write-tree` / `commit -m`: index → 중첩 tree(git 정렬 규칙), 작성자·시각 환경 변수, 부모 연결, 변경 없는 커밋 거부 | 필수 |
| F5 | `log [--oneline] [-n N]`, `rev-parse <rev>` (HEAD, 브랜치, 짧은 해시, `~N`), `ls-tree [-r] <rev>` | 필수 |
| F6 | `status`: 현재 브랜치, 커밋할 변경(index vs HEAD), 스테이징 안 된 변경(작업 트리 vs index), 추적 안 함 | 필수 |
| F7 | `diff` (작업 트리 vs index), `diff --staged` (index vs HEAD): LCS 기반 최소 unified diff, 문맥 3줄 | 필수 |
| F8 | `branch` (목록/생성), `checkout <브랜치>` / `checkout -b`: 작업 트리·index 교체, 덮어쓸 변경이 있으면 거부 | 필수 |
| F9 | 오류 처리: 저장소 없음, 알 수 없는 객체/브랜치, 잘못된 브랜치 이름, 빈 index 커밋 등 → 한국어 오류 + 종료 코드 | 필수 |
| S1 | `fsck`: 모든 객체의 해시·헤더·zlib 검증, 참조 도달 가능 객체 누락 검사 → 손상 보고 | 선택 |
| S2 | `merge <브랜치>`: fast-forward 전용 (분기된 경우 거부) | 선택 |

## 5. 사용자 시나리오
1. 사용자가 빈 폴더에서 `mgit init` → `.mgit` 이 만들어지고 "빈 저장소를 만들었습니다" 출력.
2. `hello.txt`, `src/app.py` 를 만들고 `mgit status` → 둘 다 "추적하지 않는 파일". `mgit add .` 후 status → "커밋할 변경: 새 파일 2개".
3. `mgit commit -m "첫 커밋"` → `[main (root-commit) 1a2b3c4] 첫 커밋` 과 변경 파일 수 출력.
4. `hello.txt` 를 고치고 `mgit diff` → `@@ -1,2 +1,3 @@` 형식의 diff. `mgit add hello.txt && mgit commit -m "인사말 수정"`.
5. `mgit log --oneline` → 최신 커밋부터 두 줄. `mgit cat-file -p HEAD` → tree/parent/author 줄이 보이는 커밋 원문.
6. `mgit checkout -b feature` → 새 브랜치에서 파일 추가·커밋, `mgit checkout main` 하면 그 파일이 작업 트리에서 사라짐. 수정 중인 파일이 있으면 checkout 거부.
7. (호환 확인) `git` 저장소에 `.mgit/objects` 를 복사하면 `git log`, `git fsck` 가 그대로 동작하고, 같은 파일로 `git add` 했을 때 `git write-tree` 해시가 `mgit write-tree` 와 같다.
8. (선택) `mgit merge feature` 로 fast-forward, 객체 파일을 일부러 망가뜨린 뒤 `mgit fsck` → 손상된 객체 보고.

## 6. 입력·출력 및 데이터 구조
### 저장소 레이아웃 (`.mgit/`)
```
.mgit/
  HEAD                 "ref: refs/heads/main\n"
  refs/heads/<브랜치>   "<40자 커밋 해시>\n"
  objects/ab/cdef...   zlib(<type> <size>\0<내용>)  — 파일 이름 = SHA-1(압축 전 바이트)
  index                JSON: {"version": 1, "entries": {"경로": {"mode": "100644", "sha": "..."}}}
```
### 객체 형식 (git 과 동일)
- **blob**: 파일 바이트 그대로
- **tree**: 항목마다 `<mode> <이름>\0<20바이트 이진 SHA>`. 정렬은 이름 바이트 순이되 **하위 트리는 이름 뒤에 `/` 를 붙인 것처럼 비교** (`a.txt` < `a/` 순서 규칙). 모드: 일반 `100644`, 실행 `100755`, 폴더 `40000`.
- **commit**:
  ```
  tree <sha>
  parent <sha>            (첫 커밋은 없음)
  author <이름> <<이메일>> <유닉스초> <+0900>
  committer <이름> <<이메일>> <유닉스초> <+0900>

  <메시지>\n
  ```
- 작성자 정보: `MGIT_AUTHOR_NAME`, `MGIT_AUTHOR_EMAIL`, `MGIT_AUTHOR_DATE`(`"<초> <+hhmm>"`), 없으면 기본값(`mgit user`, `mgit@example.com`, 현재 시각·로컬 시간대).
### 리비전 표기
`HEAD`, `<브랜치>`, 40자 또는 4자 이상 짧은 해시, 위 표기 뒤 `~N`(첫 부모를 N번 따라감).
### 종료 코드
0 정상 · 1 결과가 "다름/문제 있음"(예: `fsck` 손상 발견) · 2 사용자 입력·상태 오류(저장소 없음, 잘못된 리비전, checkout 거부 등).

## 7. 기술 스택과 선택 이유
- **Python 3.8+ 표준 라이브러리만** (`hashlib`, `zlib`, `json`, `argparse`, `os`): 설치 없이 실행, 내부 구조가 코드에 그대로 드러남.
- diff 는 직접 구현한 LCS 동적 계획법(최소 편집 보장). 매우 큰 파일(줄 수 곱 > 400만)만 `difflib` 으로 대체.
- 테스트: `unittest` + 실제 `git` 실행 결과와 해시 대조 (git 이 없으면 해당 테스트만 건너뜀).

## 8. 일정
- 1일차(2026-12-18): 문서 3종 → 객체 저장소·init·index·commit·log·status·diff·branch/checkout 구현 → git 해시 대조 테스트 → (여유 시) fsck·fast-forward merge.
- 2~3일차(필요 시): 남은 인수 기준, 성능(stat 캐시) 개선은 범위 밖으로 기록.

## 9. 리스크 / 제약
- **git 정렬 규칙·메시지 개행 등 미세한 형식 차이** 로 해시가 어긋날 수 있음 → 실제 git 과 직접 대조하는 테스트로 확인.
- 파일 권한(실행 비트)은 POSIX 에서만 의미 있음 → Windows 에서는 항상 100644.
- 매번 파일 전체를 해시하므로 큰 저장소에서는 느림 (비목표).
- checkout 이 작업 파일을 지우므로 데이터 손실 위험 → 추적 파일에 커밋 안 된 변경이 있거나 추적 안 하는 파일을 덮어쓰게 되면 **반드시 거부**.
