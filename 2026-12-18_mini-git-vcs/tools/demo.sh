#!/bin/sh
# 스토리보드 시나리오를 실제로 실행하는 데모 (임시 폴더 사용, 고정 작성자/시각)
set -e
HERE=$(cd "$(dirname "$0")/.." && pwd)
export PYTHONPATH="$HERE" MGIT_AUTHOR_NAME=홍길동 MGIT_AUTHOR_EMAIL=hong@example.com MGIT_AUTHOR_DATE="1766066400 +0900"
m() { echo "\$ mgit $*"; python3 -m mgit "$@" || echo "(종료 코드 $?)"; }
D=$(mktemp -d); cd "$D"
m init >/dev/null
printf '안녕하세요\n첫 줄\n' > hello.txt; mkdir src; echo 'print("hi")' > src/app.py
m add .
m commit -m "첫 커밋"
printf '안녕하세요\n고친 줄\n새 줄\n' > hello.txt
m diff
m add hello.txt
m commit -m "인사말 수정"
m log --oneline
m checkout -b feature
echo todo > todo.md; python3 -m mgit add todo.md
m commit -m "할 일 추가"
m checkout main
echo x >> hello.txt
m checkout feature 2>&1
printf '안녕하세요\n고친 줄\n새 줄\n' > hello.txt
m merge feature
m ls-tree -r HEAD
m fsck
rm -rf "$D"
