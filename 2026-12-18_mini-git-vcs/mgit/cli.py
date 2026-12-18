"""mgit 명령줄 인터페이스."""
import argparse
import os
import sys
import zlib

from . import diff as D
from .repo import (MODE_TREE, Repo, MgitError, decode_tree, hash_object, parse_commit, parse_object,
                   valid_branch_name)


class KoParser(argparse.ArgumentParser):
    def error(self, message):
        raise MgitError(f"명령 인자 오류: {message}")


def out(s=""):
    sys.stdout.write(s + "\n")


# ───────── 명령 구현 ─────────

def cmd_init(args):
    path = args.path or "."
    os.makedirs(path, exist_ok=True)
    repo, created = Repo.init(path)
    if created:
        out(f"빈 mgit 저장소를 만들었습니다: {repo.gitdir}")
    else:
        out(f"이미 mgit 저장소입니다: {repo.gitdir} (변경 없음)")


def cmd_hash_object(args):
    repo = Repo.find() if args.write else None
    for f in args.files:
        if not os.path.isfile(f):
            raise MgitError(f"파일이 없습니다: {f}")
        with open(f, "rb") as fh:
            data = fh.read()
        out(repo.write_object("blob", data) if args.write else hash_object("blob", data))


def cmd_cat_file(args):
    repo = Repo.find()
    sha = repo.resolve(args.object)
    t, data = repo.read_object(sha)
    if args.t:
        out(t)
    elif args.s:
        out(str(len(data)))
    elif t == "tree":
        for mode, name, s in decode_tree(data):
            kind = "tree" if mode == MODE_TREE else "blob"
            out(f"{mode.zfill(6)} {kind} {s}\t{name}")
    else:
        sys.stdout.flush()
        sys.stdout.buffer.write(data)
        sys.stdout.buffer.flush()


def cmd_add(args):
    repo = Repo.find()
    index = repo.read_index()
    changed = 0
    for p in args.paths:
        rel = repo.rel(p)
        ap = repo.abs(rel) if rel else repo.worktree
        if os.path.exists(ap):
            files, skipped = repo.worktree_files(rel)
            for s in skipped:
                sys.stderr.write(f"경고: 심볼릭 링크는 건너뜁니다: {s}\n")
            prefix = rel + "/" if rel else ""
            # 폴더 안에서 사라진 추적 파일도 반영
            for tracked in [q for q in index if rel == "" or q == rel or q.startswith(prefix)]:
                if tracked not in files:
                    del index[tracked]; changed += 1
            for f in files:
                e = {"mode": repo.file_mode(f), "sha": repo.file_blob(f, write=True)}
                if index.get(f) != e:
                    index[f] = e; changed += 1
        else:
            prefix = rel + "/"
            gone = [q for q in index if q == rel or q.startswith(prefix)]
            if not gone:
                raise MgitError(f"경로가 없고 추적 중인 파일도 아닙니다: {p}")
            for q in gone:
                del index[q]; changed += 1
    repo.write_index(index)
    if args.verbose:
        out(f"index 항목 {changed}개 갱신")


def cmd_rm(args):
    repo = Repo.find()
    index = repo.read_index()
    for p in args.paths:
        rel = repo.rel(p)
        gone = [q for q in index if q == rel or q.startswith(rel + "/")]
        if not gone:
            raise MgitError(f"추적 중인 파일이 아닙니다: {p}")
        for q in gone:
            del index[q]
            if not args.cached and os.path.exists(repo.abs(q)):
                os.remove(repo.abs(q))
            out(f"rm '{q}'")
    repo.write_index(index)


def cmd_write_tree(args):
    repo = Repo.find()
    out(repo.write_tree_from_index())


def cmd_commit(args):
    repo = Repo.find()
    before = repo.head_files()
    sha, parents = repo.commit(args.message)
    after = repo.head_files()
    n = sum(1 for p in set(before) | set(after) if before.get(p) != after.get(p))
    branch = repo.head_ref() or "분리된 HEAD"
    root = " (root-commit)" if not parents else ""
    out(f"[{branch}{root} {sha[:7]}] {args.message.strip().splitlines()[0]}")
    out(f" 파일 {n}개 변경")


def cmd_log(args):
    repo = Repo.find()
    start = repo.resolve(args.rev) if args.rev else repo.head_commit()
    if not start:
        raise MgitError(f"현재 브랜치 '{repo.head_ref()}' 에 아직 커밋이 없습니다")
    entries = repo.log(start, args.n)
    for k, (sha, info) in enumerate(entries):
        subject = info["message"].strip().splitlines()[0] if info["message"].strip() else ""
        if args.oneline:
            out(f"{sha[:7]} {subject}")
            continue
        if k:
            out()
        out(f"commit {sha}")
        name, _, rest = info["author"].rpartition(">")
        out(f"작성자: {name}>")
        out(f"시각:   {format_date(rest.strip())}")
        out()
        for line in info["message"].rstrip("\n").split("\n"):
            out("    " + line)


def format_date(stamp):
    import datetime
    try:
        sec, tz = stamp.split(" ")
        sign = 1 if tz[0] == "+" else -1
        off = datetime.timedelta(hours=int(tz[1:3]), minutes=int(tz[3:5])) * sign
        dt = datetime.datetime.fromtimestamp(int(sec), datetime.timezone(off))
        return dt.strftime("%Y-%m-%d %H:%M:%S ") + tz
    except (ValueError, IndexError):
        return stamp


def cmd_rev_parse(args):
    repo = Repo.find()
    out(repo.resolve(args.rev))


def cmd_ls_tree(args):
    repo = Repo.find()
    tree = repo.resolve_tree(args.rev)

    def walk(sha, prefix):
        for mode, name, s in decode_tree(repo.read_typed(sha, "tree")):
            path = prefix + name
            if mode == MODE_TREE and args.r:
                walk(s, path + "/")
            else:
                kind = "tree" if mode == MODE_TREE else "blob"
                out(f"{mode.zfill(6)} {kind} {s}\t{path}")
    walk(tree, "")


def cmd_status(args):
    repo = Repo.find()
    branch = repo.head_ref()
    head = repo.head_commit()
    out(f"현재 브랜치: {branch}" + ("" if head else " (아직 커밋 없음)") if branch else f"분리된 HEAD: {head[:7]}")
    staged, unstaged, untracked = repo.changes()
    if staged:
        out(); out("커밋할 변경:")
        for kind, p in staged:
            out(f"  {kind + ':':<10}{p}")
    if unstaged:
        out(); out("스테이징 안 된 변경:")
        for kind, p in unstaged:
            out(f"  {kind + ':':<10}{p}")
    if untracked:
        out(); out("추적하지 않는 파일:")
        for p in untracked:
            out(f"  {p}")
    if not (staged or unstaged or untracked):
        out(); out("커밋할 것 없음, 작업 트리가 깨끗합니다")


def cmd_diff(args):
    repo = Repo.find()
    index = repo.read_index()
    chunks = []
    if args.staged:
        head = repo.head_files()
        for p in sorted(set(head) | set(index)):
            old = head.get(p); new = index.get(p)
            if old == new:
                continue
            ob = repo.read_typed(old["sha"], "blob") if old else None
            nb = repo.read_typed(new["sha"], "blob") if new else None
            chunks.append(D.unified(p, ob, nb) or mode_change(p, old, new))
    else:
        for p in sorted(index):
            ap = repo.abs(p)
            ob = repo.read_typed(index[p]["sha"], "blob")
            if not os.path.isfile(ap):
                chunks.append(D.unified(p, ob, None))
                continue
            with open(ap, "rb") as f:
                nb = f.read()
            text = D.unified(p, ob, nb)
            if not text and repo.file_mode(p) != index[p]["mode"]:
                text = mode_change(p, index[p], {"mode": repo.file_mode(p)})
            chunks.append(text)
    sys.stdout.write("".join(chunks))


def mode_change(p, old, new):
    return f"diff --mgit a/{p} b/{p}\n모드 변경: {old['mode']} → {new['mode']}\n"


def cmd_branch(args):
    repo = Repo.find()
    if args.name is None:
        cur = repo.head_ref()
        for b in repo.branches():
            out(("* " if b == cur else "  ") + b)
        if cur and cur not in repo.branches():
            out(f"* {cur} (아직 커밋 없음)")
        return
    create_branch(repo, args.name, args.start)
    out(f"브랜치 '{args.name}' 을(를) 만들었습니다")


def create_branch(repo, name, start=None):
    if not valid_branch_name(name):
        raise MgitError(f"올바르지 않은 브랜치 이름입니다: '{name}'")
    if repo.branch_sha(name):
        raise MgitError(f"브랜치 '{name}' 이(가) 이미 있습니다")
    if any(b.startswith(name + "/") or name.startswith(b + "/") for b in repo.branches()):
        raise MgitError(f"'{name}' 은(는) 기존 브랜치 이름과 경로가 겹칩니다")
    sha = repo.resolve(start) if start else repo.head_commit()
    if not sha:
        raise MgitError("아직 커밋이 없어 브랜치를 만들 수 없습니다")
    repo.read_typed(sha, "commit")
    repo.set_branch(name, sha)
    return sha


def switch_to(repo, target_sha):
    target = repo.flatten_tree(parse_commit(repo.read_typed(target_sha, "commit"))["tree"])
    dirty, overwrite = repo.checkout_conflicts(target)
    if dirty:
        raise MgitError("커밋하지 않은 변경이 있어 전환할 수 없습니다:\n" + "\n".join(f"  {p}" for p in dirty))
    if overwrite:
        raise MgitError("전환하면 추적하지 않는 파일을 덮어쓰게 됩니다:\n" + "\n".join(f"  {p}" for p in overwrite))
    return repo.checkout_tree(target)


def summary(added, modified, removed):
    parts = [f"{n}개 {k}" for n, k in ((added, "추가"), (modified, "수정"), (removed, "삭제")) if n]
    return f" (파일 {', '.join(parts)})" if parts else ""


def cmd_checkout(args):
    repo = Repo.find()
    if args.b:
        if repo.head_commit() is None:
            raise MgitError("아직 커밋이 없어 브랜치를 만들 수 없습니다")
        create_branch(repo, args.b, args.target)
        if args.target:
            res = switch_to(repo, repo.branch_sha(args.b))
        else:
            res = (0, 0, 0)
        repo.set_head_branch(args.b)
        out(f"새 브랜치 '{args.b}' 로 전환했습니다{summary(*res)}")
        return
    if not args.target:
        raise MgitError("전환할 브랜치를 지정하세요")
    name = args.target
    sha = repo.branch_sha(name)
    if not sha:
        raise MgitError(f"브랜치가 없습니다: '{name}'")
    if name == repo.head_ref():
        out(f"이미 '{name}' 브랜치입니다")
        return
    res = switch_to(repo, sha)
    repo.set_head_branch(name)
    out(f"'{name}' 브랜치로 전환했습니다{summary(*res)}")


def cmd_merge(args):
    repo = Repo.find()
    cur = repo.head_ref()
    head = repo.head_commit()
    if not cur or not head:
        raise MgitError("현재 브랜치에 커밋이 있어야 병합할 수 있습니다")
    target = repo.resolve(args.rev)
    repo.read_typed(target, "commit")
    if repo.is_ancestor(target, head):
        out("이미 최신입니다")
        return
    if not repo.is_ancestor(head, target):
        raise MgitError("두 브랜치가 분기되어 fast-forward 할 수 없습니다 (3-way 병합은 지원하지 않음)")
    res = switch_to(repo, target)
    repo.set_branch(cur, target)
    out(f"Fast-forward: {cur} {head[:7]} → {target[:7]}{summary(*res)}")


def cmd_fsck(args):
    repo = Repo.find()
    problems = []
    objs = repo.all_objects()
    types = {}
    for sha in objs:
        try:
            with open(repo.obj_path(sha), "rb") as f:
                raw = zlib.decompress(f.read())
        except zlib.error:
            problems.append(f"손상: {sha} — zlib 해제 실패"); continue
        try:
            t, data = parse_object(raw)
        except ValueError as e:
            problems.append(f"손상: {sha} — {e}"); continue
        if hash_object(t, data) != sha:
            problems.append(f"손상: {sha} — 해시 불일치 (내용의 실제 해시 {hash_object(t, data)})"); continue
        types[sha] = (t, data)
    # 참조에서 도달 가능한 객체 확인
    roots = [(f"refs/heads/{b}", repo.branch_sha(b)) for b in repo.branches()]
    if repo.head_ref() is None:
        roots.append(("HEAD", repo.head_commit()))
    for idx_path, e in repo.read_index().items():
        roots.append((f"index:{idx_path}", e["sha"]))
    seen, stack = set(), [(src, s, None) for src, s in roots if s]
    while stack:
        src, sha, want = stack.pop()
        if sha in seen:
            continue
        seen.add(sha)
        if sha not in types:
            if not any(sha in p for p in problems):
                problems.append(f"누락: {sha} ({src} 에서 참조)")
            continue
        t, data = types[sha]
        if want and t != want:
            problems.append(f"형식 오류: {sha} 은(는) {want} 여야 하지만 {t} ({src})")
            continue
        try:
            if t == "commit":
                info = parse_commit(data)
                stack.append((f"commit {sha[:7]}", info["tree"], "tree"))
                stack += [(f"commit {sha[:7]}", p, "commit") for p in info["parents"]]
            elif t == "tree":
                for mode, _, s in decode_tree(data):
                    stack.append((f"tree {sha[:7]}", s, "tree" if mode == MODE_TREE else "blob"))
        except ValueError as e:
            problems.append(f"형식 오류: {sha} — {e}")
    for p in problems:
        out(p)
    out(f"객체 {len(objs)}개 검사 · " + (f"문제 {len(problems)}개" if problems else "문제 없음"))
    return 1 if problems else 0


# ───────── 진입점 ─────────

def build_parser():
    p = KoParser(prog="mgit", description="미니 Git — 내용 주소 기반 버전 관리 (git 호환 객체 형식)")
    p.add_argument("-C", dest="chdir", metavar="폴더", help="이 폴더에서 실행")
    sub = p.add_subparsers(dest="cmd", parser_class=KoParser)

    s = sub.add_parser("init", help="저장소 만들기"); s.add_argument("path", nargs="?"); s.set_defaults(fn=cmd_init)
    s = sub.add_parser("hash-object", help="blob 해시 계산 (-w 저장)")
    s.add_argument("-w", dest="write", action="store_true"); s.add_argument("files", nargs="+"); s.set_defaults(fn=cmd_hash_object)
    s = sub.add_parser("cat-file", help="객체 보기")
    g = s.add_mutually_exclusive_group(required=True)
    g.add_argument("-t", action="store_true"); g.add_argument("-s", action="store_true"); g.add_argument("-p", action="store_true")
    s.add_argument("object"); s.set_defaults(fn=cmd_cat_file)
    s = sub.add_parser("add", help="파일을 index 에 추가")
    s.add_argument("-v", dest="verbose", action="store_true"); s.add_argument("paths", nargs="+"); s.set_defaults(fn=cmd_add)
    s = sub.add_parser("rm", help="index 에서 제거")
    s.add_argument("--cached", action="store_true"); s.add_argument("paths", nargs="+"); s.set_defaults(fn=cmd_rm)
    s = sub.add_parser("write-tree", help="index → tree 객체"); s.set_defaults(fn=cmd_write_tree)
    s = sub.add_parser("commit", help="커밋 만들기")
    s.add_argument("-m", dest="message", required=True); s.set_defaults(fn=cmd_commit)
    s = sub.add_parser("log", help="커밋 기록")
    s.add_argument("--oneline", action="store_true"); s.add_argument("-n", type=int)
    s.add_argument("rev", nargs="?"); s.set_defaults(fn=cmd_log)
    s = sub.add_parser("rev-parse", help="리비전 → 해시"); s.add_argument("rev"); s.set_defaults(fn=cmd_rev_parse)
    s = sub.add_parser("ls-tree", help="tree 내용")
    s.add_argument("-r", action="store_true"); s.add_argument("rev"); s.set_defaults(fn=cmd_ls_tree)
    s = sub.add_parser("status", help="작업 상태"); s.set_defaults(fn=cmd_status)
    s = sub.add_parser("diff", help="변경 내용")
    s.add_argument("--staged", "--cached", dest="staged", action="store_true"); s.set_defaults(fn=cmd_diff)
    s = sub.add_parser("branch", help="브랜치 목록/생성")
    s.add_argument("name", nargs="?"); s.add_argument("start", nargs="?"); s.set_defaults(fn=cmd_branch)
    s = sub.add_parser("checkout", help="브랜치 전환")
    s.add_argument("-b", metavar="새브랜치"); s.add_argument("target", nargs="?"); s.set_defaults(fn=cmd_checkout)
    s = sub.add_parser("merge", help="fast-forward 병합"); s.add_argument("rev"); s.set_defaults(fn=cmd_merge)
    s = sub.add_parser("fsck", help="객체 무결성 검사"); s.set_defaults(fn=cmd_fsck)
    return p


def main(argv=None):
    try:
        args = build_parser().parse_args(argv)
        if not args.cmd:
            raise MgitError("명령을 지정하세요 (mgit -h 로 목록 확인)")
        if args.chdir:
            if not os.path.isdir(args.chdir):
                raise MgitError(f"폴더가 없습니다: {args.chdir}")
            os.chdir(args.chdir)
        return args.fn(args) or 0
    except MgitError as e:
        sys.stdout.flush()
        sys.stderr.write(f"오류: {e}\n")
        return 2
    except BrokenPipeError:
        return 0
    except (OSError, ValueError, zlib.error) as e:
        sys.stderr.write(f"오류: {type(e).__name__}: {e}\n")
        return 2
