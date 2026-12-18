# 인수 기준 — 미니 Git (mgit)

상태 표시: [ ] 미충족 / [x] 충족. **현황(2026-12-18): 필수 19/19 + 선택 2/2 + 문서 1/1 = 22/22 충족** (unittest 21개 통과 — 실제 git 2.43 해시·fsck 대조 포함, storyboard 검사, README 예시는 `sh tools/demo.sh` 실제 출력)
확인 명령은 프로젝트 폴더(`2026-12-18_mini-git-vcs`)에서 실행합니다.
테스트 전체 실행: `python3 -m unittest discover -s tests -v`

## F1. 객체 저장소 (필수)
- [x] A1. Given 빈 파일·텍스트·한글·바이너리(0x00 포함) 내용 / When `hash-object` / Then 해시가 `git hash-object` 와 같다. (테스트 `test_blob_hash_matches_git`)
- [x] A2. Given `hash-object -w` 로 쓴 객체 / When `cat-file -t/-s/-p` / Then 각각 `blob`, 바이트 크기, 원래 내용이 출력되고, 저장 파일은 `objects/xx/yyyy…` 에 있으며 zlib 해제 후 SHA-1 이 파일 이름과 같다. (테스트 `test_object_roundtrip`)
- [x] A3. Given 4자 이상 짧은 해시 / When 리비전 해석 / Then 유일하면 전체 해시로 풀리고, 두 객체가 같은 접두사를 가지면 "모호한" 오류(종료 코드 2), 4자 미만이면 오류. (테스트 `test_short_hash`)

## F2. init / 저장소 탐색 (필수)
- [x] A4. Given 빈 폴더 / When `init` / Then `.mgit/HEAD` 가 `ref: refs/heads/main`, `objects/`, `refs/heads/` 가 생기고, 두 번 실행하면 "이미 저장소" 안내 후 기존 데이터 유지. 하위 폴더에서 실행한 명령도 상위 `.mgit` 을 찾는다. (테스트 `test_init_and_discovery`)

## F3. 스테이징 (필수)
- [x] A5. Given 파일 여러 개·하위 폴더·실행 파일 / When `add .` / Then index 에 모든 파일이 상대 경로(`/` 구분)로 들어가고 실행 파일 모드는 `100755`, `.mgit` 내부는 제외된다. (테스트 `test_add_recursive`)
- [x] A6. Given 추적 중 파일을 삭제 / When `add <그 경로>` / Then index 에서 빠진다. `rm --cached <경로>` 는 작업 파일은 남기고 index 에서만 뺀다. 없는 경로 `add` 는 오류(종료 코드 2). (테스트 `test_add_deleted_and_rm_cached`)

## F4. tree / commit (필수)
- [x] A7. Given 같은 작업 트리(중첩 폴더, `a.txt`·`a/`·`a-b` 처럼 정렬이 까다로운 이름, 실행 파일 포함) / When `mgit add . && mgit write-tree` 와 `git add -A && git write-tree` / Then 두 tree 해시가 같다. (테스트 `test_tree_hash_matches_git`)
- [x] A8. Given 같은 tree·부모·작성자·시각(환경 변수) / When `mgit commit -m` 과 `git commit-tree -m` / Then 커밋 해시가 같다(첫 커밋·두 번째 커밋 모두). (테스트 `test_commit_hash_matches_git`)
- [x] A9. Given 직전 커밋과 같은 index / When `commit -m` / Then "커밋할 변경이 없습니다" 오류(종료 코드 2)이고 ref 는 그대로. 빈 index 첫 커밋도 거부. (테스트 `test_commit_nothing`)

## F5. log / rev-parse / ls-tree (필수)
- [x] A10. Given 커밋 3개 / When `log`, `log --oneline`, `log -n 2` / Then 최신 순, oneline 은 `<7자> <제목>`, `-n` 개수 제한이 지켜진다. (테스트 `test_log`)
- [x] A11. Given 커밋 3개 / When `rev-parse HEAD~2`, `rev-parse main~1`, 짧은 해시 / Then 올바른 커밋 해시. 부모보다 더 거슬러 가면 오류. `ls-tree -r HEAD` 는 `<mode> <type> <sha>\t<경로>` 형식으로 git 과 같은 줄을 출력한다. (테스트 `test_rev_parse_and_ls_tree`)

## F6. status (필수)
- [x] A12. Given 커밋 후 ① 수정 후 add 한 파일 ② 수정만 한 파일 ③ 새로 add 한 파일 ④ 삭제한 추적 파일 ⑤ 새 파일(add 안 함) / When `status` / Then ①③ 은 "커밋할 변경"(수정됨/새 파일), ②④ 는 "스테이징 안 된 변경"(수정됨/삭제됨), ⑤ 는 "추적하지 않는 파일" 에 나오고 브랜치 이름이 첫 줄에 나온다. 깨끗하면 "작업 트리가 깨끗합니다". (테스트 `test_status`)

## F7. diff (필수)
- [x] A13. Given 무작위로 생성한 옛/새 텍스트 300쌍 / When 내부 diff / Then 출력 패치를 옛 텍스트에 적용하면 새 텍스트가 되고, `-`/`+` 줄 수 합이 `len(a)+len(b)−2·LCS` (독립 계산)와 같다(최소 diff). (테스트 `test_diff_minimal_and_applies`)
- [x] A14. Given 작업 트리 수정·스테이징 수정 / When `diff` 와 `diff --staged` / Then 각각 `--- a/경로`, `+++ b/경로`, `@@ -l,s +l,s @@` 헤더와 문맥 3줄의 올바른 변경을 보여주고, 새 파일은 `--- /dev/null`, 변경 없으면 출력 없음. (테스트 `test_cli_diff`)

## F8. branch / checkout (필수)
- [x] A15. Given 커밋이 있는 저장소 / When `branch feature`, `branch` / Then 목록에 현재 브랜치가 `*` 로 표시. 이미 있는 이름·잘못된 이름(`a..b`, 공백, `/` 로 시작)·커밋 없는 상태 생성은 오류. (테스트 `test_branch`)
- [x] A16. Given main 과 파일 구성이 다른 feature / When `checkout feature` → `checkout main` / Then 작업 트리·index 가 각 브랜치 tree 와 정확히 같아지고(추가·삭제·수정·빈 폴더 정리), HEAD 가 바뀐다. `checkout -b new` 는 만들고 전환. (테스트 `test_checkout_switches_tree`)
- [x] A17. Given 추적 파일에 커밋 안 된 변경(스테이징 여부 무관), 또는 대상 브랜치가 만들 파일과 같은 이름의 추적 안 하는 파일 / When `checkout` / Then 거부(종료 코드 2), 해당 파일 목록 출력, 작업 트리 변화 없음. (테스트 `test_checkout_refuses_dirty`)

## F9. git 호환 · 오류 처리 (필수)
- [x] A18. Given mgit 으로 커밋 3개를 만든 저장소 / When 빈 git 저장소에 `.mgit/objects` 를 복사하고 ref 를 설정 / Then `git fsck --strict` 가 오류 없이 끝나고 `git log --format=%H` 가 `mgit log` 해시 목록과 같으며 `git cat-file -p` 로 파일 내용을 읽을 수 있다. (테스트 `test_git_reads_mgit_objects`)
- [x] A19. Given 저장소 밖에서 `status`, 없는 객체 `cat-file`, 없는 브랜치 `checkout`, 알 수 없는 명령 / When 실행 / Then 한국어 오류(`오류:` 로 시작)와 종료 코드 2, 파이썬 traceback 없음. (테스트 `test_cli_errors`)

## S1. fsck (선택)
- [x] A20. Given 정상 저장소 / When `fsck` / Then "문제 없음", 종료 코드 0. Given 객체 파일 하나를 다른 내용으로 덮어씀 / 객체 하나 삭제 / Then 각각 "해시 불일치"·"누락" 을 보고하고 종료 코드 1. (테스트 `test_fsck`)

## S2. fast-forward merge (선택)
- [x] A21. Given feature 가 main 보다 앞선 경우 / When main 에서 `merge feature` / Then main 이 feature 커밋으로 이동하고 작업 트리가 갱신("Fast-forward"). 이미 포함된 경우 "이미 최신", 분기된 경우 거부(종료 코드 2). (테스트 `test_merge_ff`)

## 문서
- [x] A22. `storyboard.html` 이 태그 균형이 맞고 외부 참조가 없다(`python3 tools/check_html.py storyboard.html`), README 의 실행 예시가 실제 출력과 일치한다.
