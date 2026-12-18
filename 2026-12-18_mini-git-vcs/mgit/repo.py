"""mgit 저장소 핵심: 객체 저장소 · 참조 · index · tree/commit.

객체 형식은 git 과 같습니다: SHA-1(b"<type> <size>\\0" + 내용) → zlib 압축 → objects/xx/yyyy…
"""
import hashlib
import json
import os
import re
import stat
import time
import zlib

MGIT_DIR = ".mgit"
OBJ_TYPES = ("blob", "tree", "commit")
MODE_FILE, MODE_EXEC, MODE_TREE = "100644", "100755", "40000"


class MgitError(Exception):
    """사용자에게 보여줄 한국어 오류 (종료 코드 2)."""


# ───────────────────────── 객체 직렬화 ─────────────────────────

def object_bytes(obj_type, data):
    return obj_type.encode() + b" " + str(len(data)).encode() + b"\0" + data


def hash_object(obj_type, data):
    return hashlib.sha1(object_bytes(obj_type, data)).hexdigest()


def parse_object(raw):
    """압축 해제된 바이트 → (type, data). 형식이 틀리면 ValueError."""
    nul = raw.find(b"\0")
    if nul < 0:
        raise ValueError("헤더에 NUL 없음")
    header = raw[:nul].decode("ascii", "replace")
    parts = header.split(" ")
    if len(parts) != 2 or parts[0] not in OBJ_TYPES or not parts[1].isdigit():
        raise ValueError(f"잘못된 헤더 '{header}'")
    data = raw[nul + 1:]
    if int(parts[1]) != len(data):
        raise ValueError(f"크기 불일치 (헤더 {parts[1]}, 실제 {len(data)})")
    return parts[0], data


def tree_sort_key(entry):
    """git 정렬 규칙: 하위 트리는 이름 뒤에 '/' 가 붙은 것처럼 비교."""
    mode, name, _ = entry
    nb = name.encode()
    return nb + b"/" if mode == MODE_TREE else nb


def encode_tree(entries):
    """entries: [(mode, name, sha_hex)] → tree 바이트."""
    out = bytearray()
    for mode, name, sha in sorted(entries, key=tree_sort_key):
        out += mode.encode() + b" " + name.encode() + b"\0" + bytes.fromhex(sha)
    return bytes(out)


def decode_tree(data):
    entries, i = [], 0
    while i < len(data):
        sp = data.index(b" ", i)
        nul = data.index(b"\0", sp)
        mode = data[i:sp].decode()
        name = data[sp + 1:nul].decode("utf-8", "surrogateescape")
        sha = data[nul + 1:nul + 21].hex()
        if len(sha) != 40:
            raise ValueError("tree 항목이 잘렸습니다")
        entries.append((mode, name, sha))
        i = nul + 21
    return entries


def parse_commit(data):
    text = data.decode("utf-8", "replace")
    head, _, message = text.partition("\n\n")
    info = {"tree": None, "parents": [], "author": "", "committer": "", "message": message}
    for line in head.split("\n"):
        key, _, val = line.partition(" ")
        if key == "tree":
            info["tree"] = val
        elif key == "parent":
            info["parents"].append(val)
        elif key in ("author", "committer"):
            info[key] = val
    return info


def format_commit(tree, parents, author, committer, message):
    lines = [f"tree {tree}"] + [f"parent {p}" for p in parents]
    lines += [f"author {author}", f"committer {committer}"]
    msg = message.rstrip("\n") + "\n"
    return ("\n".join(lines) + "\n\n" + msg).encode("utf-8")


def ident_from_env(kind="AUTHOR"):
    name = os.environ.get(f"MGIT_{kind}_NAME") or os.environ.get("MGIT_AUTHOR_NAME") or "mgit user"
    email = os.environ.get(f"MGIT_{kind}_EMAIL") or os.environ.get("MGIT_AUTHOR_EMAIL") or "mgit@example.com"
    date = os.environ.get(f"MGIT_{kind}_DATE") or os.environ.get("MGIT_AUTHOR_DATE")
    if date:
        if not re.fullmatch(r"\d+ [+-]\d{4}", date.strip()):
            raise MgitError(f"MGIT_{kind}_DATE 형식이 잘못되었습니다: '{date}' (예: '1766066400 +0900')")
        date = date.strip()
    else:
        now = int(time.time())
        off = time.localtime(now).tm_gmtoff // 60
        sign = "+" if off >= 0 else "-"
        date = f"{now} {sign}{abs(off) // 60:02d}{abs(off) % 60:02d}"
    return f"{name} <{email}> {date}"


BRANCH_RE = re.compile(r"^(?!/)(?!.*//)(?!.*\.\.)(?!.*/$)(?!.*\.lock$)(?!@$)[^\s~^:?*\[\\\x00-\x1f\x7f]+$")


def valid_branch_name(name):
    return bool(name) and not name.startswith("-") and not name.endswith(".") and bool(BRANCH_RE.match(name))


# ───────────────────────── 저장소 ─────────────────────────

class Repo:
    def __init__(self, worktree):
        self.worktree = os.path.abspath(worktree)
        self.gitdir = os.path.join(self.worktree, MGIT_DIR)

    # 생성 · 탐색
    @staticmethod
    def init(path):
        repo = Repo(path)
        if os.path.isdir(repo.gitdir):
            return repo, False
        os.makedirs(os.path.join(repo.gitdir, "objects"))
        os.makedirs(os.path.join(repo.gitdir, "refs", "heads"))
        with open(os.path.join(repo.gitdir, "HEAD"), "w") as f:
            f.write("ref: refs/heads/main\n")
        return repo, True

    @staticmethod
    def find(start="."):
        cur = os.path.abspath(start)
        while True:
            if os.path.isdir(os.path.join(cur, MGIT_DIR)):
                return Repo(cur)
            parent = os.path.dirname(cur)
            if parent == cur:
                raise MgitError("mgit 저장소가 아닙니다 (상위 폴더에도 .mgit 이 없음). 먼저 'mgit init' 을 실행하세요")
            cur = parent

    def path(self, *parts):
        return os.path.join(self.gitdir, *parts)

    # 객체
    def obj_path(self, sha):
        return self.path("objects", sha[:2], sha[2:])

    def write_object(self, obj_type, data):
        raw = object_bytes(obj_type, data)
        sha = hashlib.sha1(raw).hexdigest()
        p = self.obj_path(sha)
        if not os.path.exists(p):
            os.makedirs(os.path.dirname(p), exist_ok=True)
            tmp = p + ".tmp"
            with open(tmp, "wb") as f:
                f.write(zlib.compress(raw))
            os.replace(tmp, p)
        return sha

    def has_object(self, sha):
        return os.path.exists(self.obj_path(sha))

    def read_object(self, sha):
        p = self.obj_path(sha)
        if not os.path.exists(p):
            raise MgitError(f"객체를 찾을 수 없습니다: {sha}")
        with open(p, "rb") as f:
            raw = zlib.decompress(f.read())
        return parse_object(raw)

    def read_typed(self, sha, want):
        t, data = self.read_object(sha)
        if t != want:
            raise MgitError(f"{sha[:7]} 은(는) {want} 가 아니라 {t} 입니다")
        return data

    def all_objects(self):
        base = self.path("objects")
        out = []
        for d in sorted(os.listdir(base)):
            if len(d) == 2 and os.path.isdir(os.path.join(base, d)):
                for f in sorted(os.listdir(os.path.join(base, d))):
                    if len(f) == 38 and not f.endswith(".tmp"):
                        out.append(d + f)
        return out

    def expand_prefix(self, prefix):
        prefix = prefix.lower()
        if not re.fullmatch(r"[0-9a-f]{4,40}", prefix):
            return None
        if len(prefix) == 40:
            return prefix if self.has_object(prefix) else None
        d = self.path("objects", prefix[:2])
        if not os.path.isdir(d):
            return None
        matches = [prefix[:2] + f for f in os.listdir(d) if (prefix[:2] + f).startswith(prefix) and not f.endswith(".tmp")]
        if len(matches) > 1:
            raise MgitError(f"모호한 짧은 해시 '{prefix}': {', '.join(sorted(m[:10] for m in matches))}")
        return matches[0] if matches else None

    # 참조
    def head_ref(self):
        """HEAD 가 가리키는 브랜치 이름 (분리 HEAD 면 None)."""
        with open(self.path("HEAD")) as f:
            content = f.read().strip()
        if content.startswith("ref: refs/heads/"):
            return content[len("ref: refs/heads/"):]
        return None

    def set_head_branch(self, name):
        with open(self.path("HEAD"), "w") as f:
            f.write(f"ref: refs/heads/{name}\n")

    def branch_sha(self, name):
        p = self.path("refs", "heads", *name.split("/"))
        if not os.path.isfile(p):
            return None
        with open(p) as f:
            return f.read().strip() or None

    def set_branch(self, name, sha):
        p = self.path("refs", "heads", *name.split("/"))
        os.makedirs(os.path.dirname(p), exist_ok=True)
        with open(p, "w") as f:
            f.write(sha + "\n")

    def branches(self):
        base = self.path("refs", "heads")
        out = []
        for root, _, files in os.walk(base):
            for fn in files:
                rel = os.path.relpath(os.path.join(root, fn), base).replace(os.sep, "/")
                out.append(rel)
        return sorted(out)

    def head_commit(self):
        b = self.head_ref()
        if b is None:
            with open(self.path("HEAD")) as f:
                return f.read().strip()
        return self.branch_sha(b)

    def resolve(self, rev):
        """리비전 → 객체 해시. HEAD, 브랜치, 짧은 해시, 뒤에 ~N."""
        m = re.fullmatch(r"(.+?)((?:~\d*)*)", rev.strip())
        if not m or not rev.strip():
            raise MgitError(f"잘못된 리비전: '{rev}'")
        base, tildes = m.group(1), m.group(2)
        if base == "HEAD":
            sha = self.head_commit()
            if sha is None:
                raise MgitError("HEAD 에 아직 커밋이 없습니다")
        elif self.branch_sha(base):
            sha = self.branch_sha(base)
        else:
            if re.fullmatch(r"[0-9a-fA-F]{1,3}", base):
                raise MgitError(f"짧은 해시는 4자 이상이어야 합니다: '{base}'")
            sha = self.expand_prefix(base)
            if sha is None:
                raise MgitError(f"알 수 없는 리비전: '{base}'")
        for step in re.findall(r"~(\d*)", tildes):
            n = int(step) if step else 1
            for _ in range(n):
                info = parse_commit(self.read_typed(sha, "commit"))
                if not info["parents"]:
                    raise MgitError(f"'{rev}': 첫 커밋보다 더 거슬러 갈 수 없습니다")
                sha = info["parents"][0]
        return sha

    def resolve_tree(self, rev):
        sha = self.resolve(rev)
        t, data = self.read_object(sha)
        if t == "commit":
            return parse_commit(data)["tree"]
        if t == "tree":
            return sha
        raise MgitError(f"'{rev}' 은(는) 커밋이나 tree 가 아닙니다")

    # index
    def read_index(self):
        p = self.path("index")
        if not os.path.exists(p):
            return {}
        with open(p, encoding="utf-8") as f:
            return json.load(f).get("entries", {})

    def write_index(self, entries):
        p = self.path("index")
        tmp = p + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump({"version": 1, "entries": dict(sorted(entries.items()))}, f, ensure_ascii=False, indent=1)
        os.replace(tmp, p)

    # 작업 트리
    def abs(self, rel):
        return os.path.join(self.worktree, *rel.split("/"))

    def rel(self, path):
        ap = os.path.abspath(path)
        rel = os.path.relpath(ap, self.worktree)
        if rel == os.curdir:
            return ""
        if rel.startswith(os.pardir):
            raise MgitError(f"저장소 밖의 경로입니다: {path}")
        rel = rel.replace(os.sep, "/")
        if rel == MGIT_DIR or rel.startswith(MGIT_DIR + "/"):
            raise MgitError(f".mgit 내부는 추적할 수 없습니다: {path}")
        return rel

    def worktree_files(self, sub=""):
        """작업 트리의 일반 파일 상대 경로 목록 (.mgit, .git 제외, 심볼릭 링크 건너뜀)."""
        start = self.abs(sub) if sub else self.worktree
        out, skipped = [], []
        if os.path.isfile(start) and not os.path.islink(start):
            return [sub], skipped
        for root, dirs, files in os.walk(start):
            dirs[:] = sorted(d for d in dirs if not (root == self.worktree and d in (MGIT_DIR, ".git"))
                             and not os.path.islink(os.path.join(root, d)))
            for fn in sorted(files):
                full = os.path.join(root, fn)
                rel = os.path.relpath(full, self.worktree).replace(os.sep, "/")
                if os.path.islink(full):
                    skipped.append(rel)
                elif os.path.isfile(full):
                    out.append(rel)
        return out, skipped

    def file_mode(self, rel):
        st = os.stat(self.abs(rel))
        return MODE_EXEC if st.st_mode & stat.S_IXUSR else MODE_FILE

    def file_blob(self, rel, write=False):
        with open(self.abs(rel), "rb") as f:
            data = f.read()
        return self.write_object("blob", data) if write else hash_object("blob", data)

    # tree ↔ 평면 사전
    def write_tree_from_index(self, entries=None):
        entries = self.read_index() if entries is None else entries
        root = {}
        for path, e in entries.items():
            node = root
            parts = path.split("/")
            for d in parts[:-1]:
                node = node.setdefault(d, {})
            node[parts[-1]] = (e["mode"], e["sha"])

        def build(node):
            items = []
            for name, val in node.items():
                if isinstance(val, dict):
                    items.append((MODE_TREE, name, build(val)))
                else:
                    items.append((val[0], name, val[1]))
            return self.write_object("tree", encode_tree(items))
        return build(root)

    def flatten_tree(self, tree_sha, prefix=""):
        """tree → {경로: {"mode", "sha"}}"""
        out = {}
        for mode, name, sha in decode_tree(self.read_typed(tree_sha, "tree")):
            path = prefix + name
            if mode == MODE_TREE:
                out.update(self.flatten_tree(sha, path + "/"))
            else:
                out[path] = {"mode": mode, "sha": sha}
        return out

    def head_files(self):
        c = self.head_commit()
        if not c:
            return {}
        return self.flatten_tree(parse_commit(self.read_typed(c, "commit"))["tree"])

    def commit(self, message):
        if not message.strip():
            raise MgitError("커밋 메시지가 비어 있습니다")
        index = self.read_index()
        parent = self.head_commit()
        if not index and not parent:
            raise MgitError("커밋할 파일이 없습니다 (먼저 'mgit add' 로 파일을 추가하세요)")
        tree = self.write_tree_from_index(index)
        parents = [parent] if parent else []
        if parent and parse_commit(self.read_typed(parent, "commit"))["tree"] == tree:
            raise MgitError("커밋할 변경이 없습니다 (index 가 HEAD 와 같음)")
        data = format_commit(tree, parents, ident_from_env("AUTHOR"), ident_from_env("COMMITTER"), message)
        sha = self.write_object("commit", data)
        branch = self.head_ref()
        if branch:
            self.set_branch(branch, sha)
        else:
            with open(self.path("HEAD"), "w") as f:
                f.write(sha + "\n")
        return sha, parents

    def log(self, start=None, limit=None):
        sha = start or self.head_commit()
        out = []
        while sha and (limit is None or len(out) < limit):
            info = parse_commit(self.read_typed(sha, "commit"))
            out.append((sha, info))
            sha = info["parents"][0] if info["parents"] else None
        return out

    def is_ancestor(self, anc, desc):
        """anc 가 desc 의 조상(또는 같음)인가 — 모든 부모를 BFS."""
        seen, stack = set(), [desc]
        while stack:
            s = stack.pop()
            if s == anc:
                return True
            if s in seen:
                continue
            seen.add(s)
            stack.extend(parse_commit(self.read_typed(s, "commit"))["parents"])
        return False

    # 상태 비교
    def changes(self):
        """(staged, unstaged, untracked) — staged/unstaged 는 [(종류, 경로)]."""
        head = self.head_files()
        index = self.read_index()
        files, _ = self.worktree_files()
        fileset = set(files)
        staged = []
        for p in sorted(set(head) | set(index)):
            if p not in head:
                staged.append(("새 파일", p))
            elif p not in index:
                staged.append(("삭제됨", p))
            elif head[p] != {"mode": index[p]["mode"], "sha": index[p]["sha"]}:
                staged.append(("수정됨", p))
        unstaged = []
        for p in sorted(index):
            if p not in fileset:
                unstaged.append(("삭제됨", p))
            elif self.file_blob(p) != index[p]["sha"] or self.file_mode(p) != index[p]["mode"]:
                unstaged.append(("수정됨", p))
        untracked = sorted(fileset - set(index))
        return staged, unstaged, untracked

    def checkout_tree(self, target_files):
        """작업 트리와 index 를 target_files({경로: {mode, sha}}) 로 교체. 안전 검사는 호출 쪽에서."""
        current = self.read_index()
        removed = added = modified = 0
        for p in sorted(set(current) - set(target_files)):
            ap = self.abs(p)
            if os.path.exists(ap):
                os.remove(ap)
            removed += 1
            d = os.path.dirname(ap)
            while d != self.worktree and os.path.isdir(d) and not os.listdir(d):
                os.rmdir(d)
                d = os.path.dirname(d)
        for p, e in sorted(target_files.items()):
            if p in current and current[p] == e and os.path.isfile(self.abs(p)):
                continue
            ap = self.abs(p)
            os.makedirs(os.path.dirname(ap), exist_ok=True)
            with open(ap, "wb") as f:
                f.write(self.read_typed(e["sha"], "blob"))
            mode = os.stat(ap).st_mode
            if e["mode"] == MODE_EXEC:
                os.chmod(ap, mode | stat.S_IXUSR | stat.S_IXGRP | stat.S_IXOTH)
            else:
                os.chmod(ap, mode & ~(stat.S_IXUSR | stat.S_IXGRP | stat.S_IXOTH))
            if p in current:
                modified += 1
            else:
                added += 1
        self.write_index({p: dict(e) for p, e in target_files.items()})
        return added, modified, removed

    def checkout_conflicts(self, target_files):
        """전환하면 잃게 되는 변경이 있는 파일 목록."""
        staged, unstaged, untracked = self.changes()
        dirty = sorted({p for _, p in staged} | {p for _, p in unstaged})
        overwrite = []
        for p in untracked:
            if p in target_files:
                overwrite.append(p)
        # 대상 tree 의 파일이 놓일 경로에 추적 안 하는 파일이 '폴더 자리'를 막는 경우
        for p in target_files:
            parts = p.split("/")
            for i in range(1, len(parts)):
                anc = "/".join(parts[:i])
                if anc in untracked:
                    overwrite.append(anc)
        return dirty, sorted(set(overwrite))
