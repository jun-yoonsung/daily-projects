"""mgit 인수 기준 테스트. 실행: python3 -m unittest discover -s tests -v"""
import os
import random
import shutil
import stat
import subprocess
import sys
import tempfile
import unittest
import zlib
import hashlib

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

from mgit import diff as D  # noqa: E402
from mgit.repo import encode_tree, decode_tree  # noqa: E402

HAS_GIT = shutil.which("git") is not None
IDENT = {
    "MGIT_AUTHOR_NAME": "홍길동", "MGIT_AUTHOR_EMAIL": "hong@example.com", "MGIT_AUTHOR_DATE": "1766066400 +0900",
}
GIT_IDENT = {
    "GIT_AUTHOR_NAME": "홍길동", "GIT_AUTHOR_EMAIL": "hong@example.com", "GIT_AUTHOR_DATE": "1766066400 +0900",
    "GIT_COMMITTER_NAME": "홍길동", "GIT_COMMITTER_EMAIL": "hong@example.com", "GIT_COMMITTER_DATE": "1766066400 +0900",
    "GIT_CONFIG_GLOBAL": os.devnull, "GIT_CONFIG_NOSYSTEM": "1",
}


class Base(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp(prefix="mgit-test-")

    def tearDown(self):
        shutil.rmtree(self.dir, ignore_errors=True)

    def m(self, *args, cwd=None, ok=True, env=None):
        e = dict(os.environ, PYTHONPATH=ROOT, **IDENT)
        if env:
            e.update(env)
        r = subprocess.run([sys.executable, "-m", "mgit", *args], cwd=cwd or self.dir, env=e,
                           capture_output=True, text=True)
        if ok is True:
            self.assertEqual(r.returncode, 0, f"mgit {args} 실패: {r.stderr}")
        elif ok is not None:
            self.assertEqual(r.returncode, ok, f"mgit {args}: {r.stdout}{r.stderr}")
        self.assertNotIn("Traceback", r.stderr)
        return r

    def git(self, *args, cwd=None, inp=None):
        e = dict(os.environ, **GIT_IDENT)
        r = subprocess.run(["git", *args], cwd=cwd or self.dir, env=e, capture_output=True, input=inp)
        self.assertEqual(r.returncode, 0, f"git {args}: {r.stderr.decode(errors='replace')}")
        return r.stdout.decode().strip()

    def write(self, rel, content, exe=False):
        p = os.path.join(self.dir, *rel.split("/"))
        os.makedirs(os.path.dirname(p), exist_ok=True)
        with open(p, "wb") as f:
            f.write(content.encode() if isinstance(content, str) else content)
        if exe:
            os.chmod(p, os.stat(p).st_mode | stat.S_IXUSR | stat.S_IXGRP | stat.S_IXOTH)

    def exists(self, rel):
        return os.path.exists(os.path.join(self.dir, *rel.split("/")))

    def read(self, rel):
        with open(os.path.join(self.dir, *rel.split("/")), "rb") as f:
            return f.read()

    def tricky_tree(self):
        self.write("a.txt", "점 파일\n")
        self.write("a/b.txt", "폴더 안\n")
        self.write("a-b", "하이픈\n")
        self.write("a0", "숫자\n")
        self.write("한글 폴더/노트.md", "# 제목\n본문\n")
        self.write("bin/run.sh", "#!/bin/sh\necho hi\n", exe=True)
        self.write("empty", b"")
        self.write("deep/x/y/z.bin", bytes(range(256)))

    def git_exclude_mgit(self):
        self.git("init", "-q")
        with open(os.path.join(self.dir, ".git", "info", "exclude"), "a") as f:
            f.write(".mgit\n")


# ───────── F1 객체 저장소 ─────────
class TestObjects(Base):
    @unittest.skipUnless(HAS_GIT, "git 없음")
    def test_blob_hash_matches_git(self):
        samples = {"empty": b"", "text": b"hello world\n", "ko": "안녕하세요, 세계!\n둘째 줄".encode(),
                   "bin": bytes([0, 1, 2, 255, 0, 10, 13]) * 50}
        for name, data in samples.items():
            self.write(name, data)
            ours = self.m("hash-object", name).stdout.strip()
            theirs = self.git("hash-object", name)
            self.assertEqual(ours, theirs, name)
        self.assertEqual(self.m("hash-object", "empty").stdout.strip(), "e69de29bb2d1d6434b8b29ae775ad8c2e48c5391")

    def test_object_roundtrip(self):
        self.m("init")
        data = "내용 123\n".encode()
        self.write("f.txt", data)
        sha = self.m("hash-object", "-w", "f.txt").stdout.strip()
        self.assertEqual(self.m("cat-file", "-t", sha).stdout.strip(), "blob")
        self.assertEqual(self.m("cat-file", "-s", sha).stdout.strip(), str(len(data)))
        r = subprocess.run([sys.executable, "-m", "mgit", "cat-file", "-p", sha], cwd=self.dir,
                           env=dict(os.environ, PYTHONPATH=ROOT), capture_output=True)
        self.assertEqual(r.stdout, data)
        p = os.path.join(self.dir, ".mgit", "objects", sha[:2], sha[2:])
        with open(p, "rb") as f:
            raw = zlib.decompress(f.read())
        self.assertEqual(hashlib.sha1(raw).hexdigest(), sha)
        self.assertTrue(raw.startswith(b"blob %d\0" % len(data)))
        # tree 인코딩 왕복
        entries = [("100644", "b", "ab" * 20), ("40000", "a", "cd" * 20), ("100755", "a.x", "ef" * 20)]
        self.assertEqual(sorted(decode_tree(encode_tree(entries))), sorted(entries))

    def test_short_hash(self):
        self.m("init")
        # 같은 접두사를 갖는 blob 두 개를 찾을 때까지 생성
        seen = {}
        i = 0
        pair = None
        while pair is None:
            data = f"v{i}\n".encode()
            sha = hashlib.sha1(b"blob %d\0" % len(data) + data).hexdigest()
            if sha[:4] in seen:
                pair = (seen[sha[:4]], (data, sha))
            seen[sha[:4]] = (data, sha)
            i += 1
        for k, (data, sha) in enumerate(pair):
            self.write(f"p{k}", data)
            self.m("hash-object", "-w", f"p{k}")
        (d0, s0), (d1, s1) = pair
        common = os.path.commonprefix([s0, s1])
        r = self.m("cat-file", "-t", common[:4], ok=2)
        self.assertIn("모호한", r.stderr)
        self.assertEqual(self.m("cat-file", "-t", s0[:len(common) + 1]).stdout.strip(), "blob")
        self.assertEqual(self.m("rev-parse", s1[:len(common) + 1]).stdout.strip(), s1)
        r = self.m("rev-parse", s0[:3], ok=2)
        self.assertIn("4자 이상", r.stderr)


# ───────── F2 init ─────────
class TestInit(Base):
    def test_init_and_discovery(self):
        r = self.m("init")
        self.assertIn("빈 mgit 저장소", r.stdout)
        with open(os.path.join(self.dir, ".mgit", "HEAD")) as f:
            self.assertEqual(f.read(), "ref: refs/heads/main\n")
        self.assertTrue(os.path.isdir(os.path.join(self.dir, ".mgit", "objects")))
        self.assertTrue(os.path.isdir(os.path.join(self.dir, ".mgit", "refs", "heads")))
        self.write("x.txt", "x\n")
        self.m("add", "x.txt")
        r = self.m("init")
        self.assertIn("이미 mgit 저장소", r.stdout)
        self.assertTrue(os.path.exists(os.path.join(self.dir, ".mgit", "index")))
        sub = os.path.join(self.dir, "a", "b")
        os.makedirs(sub)
        r = self.m("status", cwd=sub)
        self.assertIn("새 파일", r.stdout)
        self.assertIn("x.txt", r.stdout)


# ───────── F3 스테이징 ─────────
class TestAdd(Base):
    def index(self):
        import json
        with open(os.path.join(self.dir, ".mgit", "index"), encoding="utf-8") as f:
            return json.load(f)["entries"]

    def test_add_recursive(self):
        self.m("init")
        self.tricky_tree()
        self.m("add", ".")
        idx = self.index()
        self.assertEqual(set(idx), {"a.txt", "a/b.txt", "a-b", "a0", "한글 폴더/노트.md", "bin/run.sh", "empty",
                                    "deep/x/y/z.bin"})
        self.assertEqual(idx["bin/run.sh"]["mode"], "100755")
        self.assertEqual(idx["a.txt"]["mode"], "100644")
        self.assertFalse(any(k.startswith(".mgit") for k in idx))

    def test_add_deleted_and_rm_cached(self):
        self.m("init")
        self.write("a.txt", "a\n"); self.write("d/b.txt", "b\n"); self.write("d/c.txt", "c\n")
        self.m("add", ".")
        os.remove(os.path.join(self.dir, "a.txt"))
        self.m("add", "a.txt")
        self.assertNotIn("a.txt", self.index())
        os.remove(os.path.join(self.dir, "d", "c.txt"))
        self.m("add", "d")
        self.assertEqual(set(self.index()), {"d/b.txt"})
        self.m("rm", "--cached", "d/b.txt")
        self.assertEqual(self.index(), {})
        self.assertTrue(self.exists("d/b.txt"))
        r = self.m("add", "nope.txt", ok=2)
        self.assertIn("오류:", r.stderr)


# ───────── F4 tree / commit ─────────
class TestCommit(Base):
    @unittest.skipUnless(HAS_GIT, "git 없음")
    def test_tree_hash_matches_git(self):
        self.m("init")
        self.tricky_tree()
        self.m("add", ".")
        ours = self.m("write-tree").stdout.strip()
        self.git_exclude_mgit()
        self.git("add", "-A")
        self.assertEqual(ours, self.git("write-tree"))

    @unittest.skipUnless(HAS_GIT, "git 없음")
    def test_commit_hash_matches_git(self):
        self.m("init")
        self.tricky_tree()
        self.m("add", ".")
        self.m("commit", "-m", "첫 커밋")
        c1 = self.m("rev-parse", "HEAD").stdout.strip()
        self.write("a.txt", "바뀜\n")
        self.m("add", ".")
        self.m("commit", "-m", "두 번째\n\n본문 줄")
        c2 = self.m("rev-parse", "HEAD").stdout.strip()
        t1 = self.m("rev-parse", "HEAD~1").stdout.strip()
        self.assertEqual(t1, c1)
        # git 으로 같은 tree 와 커밋을 만든다
        self.git_exclude_mgit()
        tree2 = self.m("ls-tree", "HEAD").stdout  # 존재 확인용
        self.assertTrue(tree2)
        self.write("a.txt", "점 파일\n")
        self.git("add", "-A")
        g_tree1 = self.git("write-tree")
        g1 = self.git("commit-tree", g_tree1, "-m", "첫 커밋")
        self.assertEqual(g1, c1)
        self.write("a.txt", "바뀜\n")
        self.git("add", "-A")
        g_tree2 = self.git("write-tree")
        g2 = self.git("commit-tree", g_tree2, "-p", g1, "-m", "두 번째\n\n본문 줄")
        self.assertEqual(g2, c2)

    def test_commit_nothing(self):
        self.m("init")
        r = self.m("commit", "-m", "빈", ok=2)
        self.assertIn("커밋할 파일이 없습니다", r.stderr)
        self.write("a", "1\n")
        self.m("add", "a")
        self.m("commit", "-m", "1")
        before = self.m("rev-parse", "main").stdout
        r = self.m("commit", "-m", "2", ok=2)
        self.assertIn("커밋할 변경이 없습니다", r.stderr)
        self.assertEqual(self.m("rev-parse", "main").stdout, before)


# ───────── F5 log / rev-parse / ls-tree ─────────
class TestHistory(Base):
    def make3(self):
        self.m("init")
        shas = []
        for k in range(3):
            self.write("f.txt", f"버전 {k}\n")
            self.write(f"d/n{k}.txt", f"{k}\n")
            self.m("add", ".")
            self.m("commit", "-m", f"커밋 {k}\n\n설명 {k}")
            shas.append(self.m("rev-parse", "HEAD").stdout.strip())
        return shas

    def test_log(self):
        shas = self.make3()
        lines = self.m("log", "--oneline").stdout.strip().split("\n")
        self.assertEqual(lines, [f"{shas[2][:7]} 커밋 2", f"{shas[1][:7]} 커밋 1", f"{shas[0][:7]} 커밋 0"])
        self.assertEqual(len(self.m("log", "--oneline", "-n", "2").stdout.strip().split("\n")), 2)
        full = self.m("log").stdout
        self.assertEqual(full.count("commit "), 3)
        self.assertIn("작성자: 홍길동 <hong@example.com>", full)
        self.assertIn("2025-12-18 23:00:00 +0900", full)
        self.assertIn("    설명 1", full)

    def test_rev_parse_and_ls_tree(self):
        shas = self.make3()
        self.assertEqual(self.m("rev-parse", "HEAD~2").stdout.strip(), shas[0])
        self.assertEqual(self.m("rev-parse", "main~1").stdout.strip(), shas[1])
        self.assertEqual(self.m("rev-parse", "HEAD~~").stdout.strip(), shas[0])
        self.assertEqual(self.m("rev-parse", shas[1][:8]).stdout.strip(), shas[1])
        r = self.m("rev-parse", "HEAD~3", ok=2)
        self.assertIn("첫 커밋보다", r.stderr)
        ours = self.m("ls-tree", "-r", "HEAD").stdout.strip()
        self.assertIn("\td/n2.txt", ours)
        if HAS_GIT:
            self.git("init", "-q", "g")
            g = os.path.join(self.dir, "g")
            shutil.copytree(os.path.join(self.dir, ".mgit", "objects"), os.path.join(g, ".git", "objects"),
                            dirs_exist_ok=True)
            self.assertEqual(ours, self.git("ls-tree", "-r", shas[2], cwd=g))
            self.assertEqual(self.m("ls-tree", "HEAD").stdout.strip(), self.git("ls-tree", shas[2], cwd=g))


# ───────── F6 status ─────────
class TestStatus(Base):
    def test_status(self):
        self.m("init")
        for n in ("staged_mod", "unstaged_mod", "deleted", "keep"):
            self.write(n, n + "\n")
        self.m("add", ".")
        self.m("commit", "-m", "기준")
        self.assertIn("작업 트리가 깨끗합니다", self.m("status").stdout)
        self.write("staged_mod", "변경\n"); self.m("add", "staged_mod")
        self.write("unstaged_mod", "변경\n")
        self.write("new_staged", "새\n"); self.m("add", "new_staged")
        os.remove(os.path.join(self.dir, "deleted"))
        self.write("untracked", "?\n")
        out = self.m("status").stdout
        self.assertTrue(out.startswith("현재 브랜치: main"))
        staged = out.split("커밋할 변경:")[1].split("스테이징 안 된 변경:")[0]
        unstaged = out.split("스테이징 안 된 변경:")[1].split("추적하지 않는 파일:")[0]
        untracked = out.split("추적하지 않는 파일:")[1]
        self.assertRegex(staged, r"수정됨:\s+staged_mod")
        self.assertRegex(staged, r"새 파일:\s+new_staged")
        self.assertNotIn("unstaged_mod", staged)
        self.assertRegex(unstaged, r"수정됨:\s+unstaged_mod")
        self.assertRegex(unstaged, r"삭제됨:\s+deleted")
        self.assertIn("untracked", untracked)
        self.assertNotIn("keep", out)


# ───────── F7 diff ─────────
def lcs_len(a, b):
    prev = [0] * (len(b) + 1)
    for x in a:
        cur = [0]
        for j, y in enumerate(b):
            cur.append(prev[j] + 1 if x == y else max(prev[j + 1], cur[j]))
        prev = cur
    return prev[-1]


class TestDiff(Base):
    def test_diff_minimal_and_applies(self):
        rng = random.Random(20261218)
        for trial in range(300):
            a = [rng.choice("abcde") for _ in range(rng.randint(0, 25))]
            b = list(a)
            for _ in range(rng.randint(0, 8)):
                op = rng.random()
                if op < 0.4 and b:
                    del b[rng.randrange(len(b))]
                elif op < 0.8:
                    b.insert(rng.randint(0, len(b)), rng.choice("abcdefx"))
                elif b:
                    b[rng.randrange(len(b))] = rng.choice("xyz")
            if rng.random() < 0.1:
                b = [rng.choice("pq") for _ in range(rng.randint(0, 6))]
            old = "".join(x + "\n" for x in a).encode()
            new = "".join(x + "\n" for x in b).encode()
            patch = D.unified("f", old, new, context=rng.choice([0, 1, 3]))
            if a == b:
                self.assertEqual(patch, "")
                continue
            self.assertEqual(D.apply_patch(a, patch), b, f"trial {trial}\n{patch}")
            body = [ln for ln in patch.split("\n") if ln and ln[0] in "+-" and not ln.startswith(("---", "+++"))]
            self.assertEqual(len(body), len(a) + len(b) - 2 * lcs_len(a, b), f"trial {trial}")

    def test_cli_diff(self):
        self.m("init")
        lines = [f"줄 {i}" for i in range(1, 21)]
        self.write("f.txt", "\n".join(lines) + "\n")
        self.m("add", "."); self.m("commit", "-m", "기준")
        self.assertEqual(self.m("diff").stdout, "")
        lines2 = list(lines); lines2[9] = "바뀐 줄 10"
        self.write("f.txt", "\n".join(lines2) + "\n")
        out = self.m("diff").stdout
        self.assertIn("--- a/f.txt\n+++ b/f.txt\n@@ -7,7 +7,7 @@\n 줄 7\n 줄 8\n 줄 9\n-줄 10\n+바뀐 줄 10\n 줄 11\n", out)
        self.assertEqual(self.m("diff", "--staged").stdout, "")
        self.m("add", "f.txt")
        self.assertEqual(self.m("diff").stdout, "")
        self.assertIn("-줄 10\n+바뀐 줄 10", self.m("diff", "--staged").stdout)
        self.write("new.txt", "하나\n둘\n"); self.m("add", "new.txt")
        out = self.m("diff", "--staged").stdout
        self.assertIn("--- /dev/null\n+++ b/new.txt\n@@ -0,0 +1,2 @@\n+하나\n+둘\n", out)
        if HAS_GIT:  # git 과 같은 hunk 헤더
            p = os.path.join(self.dir, "old"); q = os.path.join(self.dir, "new")
            with open(p, "w") as f:
                f.write("\n".join(lines) + "\n")
            with open(q, "w") as f:
                f.write("\n".join(lines2) + "\n")
            r = subprocess.run(["git", "diff", "--no-index", "old", "new"], cwd=self.dir, capture_output=True, text=True)
            self.assertIn("@@ -7,7 +7,7 @@", r.stdout)


# ───────── F8 branch / checkout ─────────
class TestBranch(Base):
    def base_repo(self):
        self.m("init")
        self.write("common.txt", "공통\n"); self.write("main_only/a.txt", "main\n"); self.write("mod.txt", "v1\n")
        self.m("add", "."); self.m("commit", "-m", "main 기준")

    def test_branch(self):
        self.m("init")
        r = self.m("branch", "feature", ok=2)
        self.assertIn("커밋이 없어", r.stderr)
        self.write("a", "a\n"); self.m("add", "a"); self.m("commit", "-m", "a")
        self.m("branch", "feature")
        self.assertEqual(self.m("branch").stdout, "  feature\n* main\n")
        self.assertIn("이미 있습니다", self.m("branch", "feature", ok=2).stderr)
        for bad in ("a..b", "has space", "/lead", "x~1", "end/", "-dash"):
            r = self.m("branch", "--", bad, ok=2) if bad.startswith("-") else self.m("branch", bad, ok=2)
            self.assertIn("오류:", r.stderr, bad)
        self.m("branch", "fix/login")
        self.assertIn("  fix/login", self.m("branch").stdout)

    def worktree_files(self):
        out = set()
        for root, dirs, files in os.walk(self.dir):
            dirs[:] = [d for d in dirs if d != ".mgit"]
            for f in files:
                out.add(os.path.relpath(os.path.join(root, f), self.dir).replace(os.sep, "/"))
        return out

    def test_checkout_switches_tree(self):
        self.base_repo()
        r = self.m("checkout", "-b", "feature")
        self.assertIn("새 브랜치 'feature'", r.stdout)
        shutil.rmtree(os.path.join(self.dir, "main_only"))
        self.write("mod.txt", "v2\n"); self.write("feat/deep/f.txt", "feature\n")
        self.write("tool.sh", "#!/bin/sh\n", exe=True)
        self.m("add", "."); self.m("commit", "-m", "feature 작업")
        self.assertEqual(self.worktree_files(), {"common.txt", "mod.txt", "feat/deep/f.txt", "tool.sh"})
        r = self.m("checkout", "main")
        self.assertIn("'main' 브랜치로 전환", r.stdout)
        self.assertEqual(self.worktree_files(), {"common.txt", "main_only/a.txt", "mod.txt"})
        self.assertFalse(self.exists("feat"))  # 빈 폴더 정리
        self.assertEqual(self.read("mod.txt"), b"v1\n")
        self.assertIn("작업 트리가 깨끗합니다", self.m("status").stdout)
        with open(os.path.join(self.dir, ".mgit", "HEAD")) as f:
            self.assertEqual(f.read(), "ref: refs/heads/main\n")
        self.m("checkout", "feature")
        self.assertEqual(self.read("mod.txt"), b"v2\n")
        self.assertTrue(os.stat(os.path.join(self.dir, "tool.sh")).st_mode & stat.S_IXUSR)
        self.assertIn("작업 트리가 깨끗합니다", self.m("status").stdout)
        self.assertEqual(self.m("rev-parse", "HEAD").stdout, self.m("rev-parse", "feature").stdout)

    def test_checkout_refuses_dirty(self):
        self.base_repo()
        self.m("checkout", "-b", "feature")
        self.write("new.txt", "feature 파일\n"); self.m("add", "."); self.m("commit", "-m", "f")
        self.m("checkout", "main")
        # ① 스테이징 안 된 수정
        self.write("mod.txt", "고치는 중\n")
        r = self.m("checkout", "feature", ok=2)
        self.assertIn("커밋하지 않은 변경", r.stderr); self.assertIn("mod.txt", r.stderr)
        self.assertEqual(self.read("mod.txt"), "고치는 중\n".encode())
        # ② 스테이징된 수정
        self.m("add", "mod.txt")
        self.assertIn("mod.txt", self.m("checkout", "feature", ok=2).stderr)
        self.write("mod.txt", "v1\n"); self.m("add", "mod.txt")
        # ③ 덮어쓸 추적 안 하는 파일
        self.write("new.txt", "내 로컬 파일\n")
        r = self.m("checkout", "feature", ok=2)
        self.assertIn("추적하지 않는 파일을 덮어쓰게", r.stderr); self.assertIn("new.txt", r.stderr)
        self.assertEqual(self.read("new.txt"), "내 로컬 파일\n".encode())
        with open(os.path.join(self.dir, ".mgit", "HEAD")) as fh:
            self.assertEqual(fh.read(), "ref: refs/heads/main\n")
        os.remove(os.path.join(self.dir, "new.txt"))
        self.m("checkout", "feature")


# ───────── F9 git 호환 · 오류 ─────────
class TestCompat(Base):
    @unittest.skipUnless(HAS_GIT, "git 없음")
    def test_git_reads_mgit_objects(self):
        self.m("init")
        self.tricky_tree()
        self.m("add", "."); self.m("commit", "-m", "하나")
        self.write("a.txt", "둘\n"); self.m("add", "."); self.m("commit", "-m", "둘")
        os.remove(os.path.join(self.dir, "a0")); self.m("add", "a0"); self.m("commit", "-m", "셋")
        ours = [ln.split(" ")[0] for ln in self.m("log", "--oneline").stdout.strip().split("\n")]
        head = self.m("rev-parse", "HEAD").stdout.strip()
        g = os.path.join(self.dir, "check")
        self.git("init", "-q", "-b", "main", "check")
        shutil.copytree(os.path.join(self.dir, ".mgit", "objects"), os.path.join(g, ".git", "objects"),
                        dirs_exist_ok=True)
        with open(os.path.join(g, ".git", "refs", "heads", "main"), "w") as f:
            f.write(head + "\n")
        self.git("fsck", "--strict", "--no-dangling", cwd=g)
        theirs = self.git("log", "--format=%H", cwd=g).split("\n")
        self.assertEqual([t[:7] for t in theirs], ours)
        self.assertEqual(theirs[0], head)
        self.assertEqual(self.git("cat-file", "-p", "main:a.txt", cwd=g), "둘")
        self.assertEqual(self.git("cat-file", "-p", "main~2:a0", cwd=g), "숫자")

    def test_cli_errors(self):
        r = self.m("status", ok=2)
        self.assertTrue(r.stderr.startswith("오류:"))
        self.assertIn("저장소가 아닙니다", r.stderr)
        self.m("init")
        for args in (("cat-file", "-p", "deadbeef"), ("checkout", "없는브랜치"), ("없는명령",), (),
                     ("log",), ("rev-parse", "HEAD"), ("ls-tree", "zzzz")):
            r = self.m(*args, ok=2)
            self.assertTrue(r.stderr.startswith("오류:"), (args, r.stderr))
        r = self.m("add", "../밖", ok=2)
        self.assertIn("저장소 밖", r.stderr)


# ───────── S1 fsck / S2 merge ─────────
class TestOptional(Base):
    def test_fsck(self):
        self.m("init")
        self.write("a.txt", "A\n"); self.write("d/b.txt", "B\n")
        self.m("add", "."); self.m("commit", "-m", "1")
        r = self.m("fsck")
        self.assertIn("문제 없음", r.stdout)
        blob = self.m("hash-object", "a.txt").stdout.strip()
        p = os.path.join(self.dir, ".mgit", "objects", blob[:2], blob[2:])
        with open(p, "wb") as f:
            f.write(zlib.compress(b"blob 2\0X\n"))
        r = self.m("fsck", ok=1)
        self.assertIn("해시 불일치", r.stdout)
        with open(p, "wb") as f:
            f.write(b"garbage")
        r = self.m("fsck", ok=1)
        self.assertIn("zlib", r.stdout)
        os.remove(p)
        r = self.m("fsck", ok=1)
        self.assertIn("누락", r.stdout); self.assertIn(blob, r.stdout)

    def test_merge_ff(self):
        self.m("init")
        self.write("a", "1\n"); self.m("add", "a"); self.m("commit", "-m", "1")
        self.m("checkout", "-b", "feature")
        self.write("b", "2\n"); self.m("add", "b"); self.m("commit", "-m", "2")
        f = self.m("rev-parse", "feature").stdout
        self.m("checkout", "main")
        self.assertFalse(self.exists("b"))
        r = self.m("merge", "feature")
        self.assertIn("Fast-forward", r.stdout)
        self.assertEqual(self.m("rev-parse", "main").stdout, f)
        self.assertTrue(self.exists("b"))
        self.assertIn("이미 최신", self.m("merge", "feature").stdout)
        self.assertIn("이미 최신", self.m("merge", "HEAD~1").stdout)
        # 분기
        self.write("c", "main\n"); self.m("add", "c"); self.m("commit", "-m", "main 쪽")
        self.m("checkout", "feature")
        self.write("d", "f\n"); self.m("add", "d"); self.m("commit", "-m", "feature 쪽")
        before = self.m("rev-parse", "HEAD").stdout
        r = self.m("merge", "main", ok=2)
        self.assertIn("fast-forward 할 수 없습니다", r.stderr)
        self.assertEqual(self.m("rev-parse", "HEAD").stdout, before)


if __name__ == "__main__":
    unittest.main()
