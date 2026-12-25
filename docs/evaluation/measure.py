#!/usr/bin/env python3
"""Measures Blood on this workspace. See docs/evaluation/blood.md for the method.

usage: measure.py CHECKOUT CACHE OUT.jsonl [PHASE...]

CHECKOUT is a separate checkout that this script edits and restores. CACHE is an empty folder that it
uses in place of ~/.cache/blood and clears between cold runs. Fetched packages come from the normal
cache, so no run uses the network. Each command takes the shared build lock on its own, and only when nobody waits for it.
"""
import fcntl, json, os, re, shutil, subprocess, sys, threading, time

CHECKOUT, CACHE, OUT = (os.path.abspath(p) for p in sys.argv[1:4])
PHASES = sys.argv[4:]
HOME = os.path.expanduser("~")
LOCK = "/tmp/opencode/blood-build.lock"
BLOOD = HOME + "/.blood/bin/blood"
PAGE = os.sysconf("SC_PAGE_SIZE")
ENV = {**os.environ, "PATH": HOME + "/.blood/bin:" + os.environ["PATH"], "BLOOD_CACHE_DIR": CACHE,
       "BLOOD_PKG_CACHE": HOME + "/.cache/blood/v1/pkgs", "BLOOD_CC": HOME + "/.local/opt/wgpu-native-v29.0.1.1/bin/clang"}


def tree_rss(session):
    """The resident memory of every process in `session`, and of its largest process, in bytes."""
    total = largest = 0
    for pid in os.listdir("/proc"):
        if not pid.isdigit(): continue
        try:
            with open(f"/proc/{pid}/stat") as f: fields = f.read().rsplit(")", 1)[1].split()
            if int(fields[3]) != session: continue
            rss = int(fields[21]) * PAGE
        except (OSError, IndexError, ValueError): continue
        total += rss; largest = max(largest, rss)
    return total, largest


def run(case, args, jobs="2", ok=(0,), extra=None):
    lock = quiet_lock()
    try: return locked_run(case, args, jobs, ok, extra)
    finally: lock.close()


def locked_run(case, args, jobs, ok, extra):
    env = {**ENV, **(extra or {})}
    env.pop("BLOOD_JOBS", None)
    if jobs: env["BLOOD_JOBS"] = jobs
    before = os.times(); load = os.getloadavg()[0]; peak = [0, 0]; done = threading.Event()
    start = time.monotonic()
    p = subprocess.Popen(args, cwd=CHECKOUT, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, start_new_session=True)
    def watch():
        while not done.is_set():
            t, l = tree_rss(p.pid); peak[0] = max(peak[0], t); peak[1] = max(peak[1], l); done.wait(0.02)
    w = threading.Thread(target=watch); w.start()
    text = p.communicate()[0].decode(errors="replace"); wall = time.monotonic() - start
    done.set(); w.join(); after = os.times()
    row = {"case": case, "jobs": jobs or "default", "wall_s": round(wall, 4), "user_s": round(after.children_user - before.children_user, 3),
           "sys_s": round(after.children_system - before.children_system, 3), "peak_tree_mb": round(peak[0] / 1e6, 1),
           "peak_process_mb": round(peak[1] / 1e6, 1), "load1": round(load, 1), "exit": p.returncode,
           "last": next((l for l in reversed(text.strip().split("\n")) if re.match(r"ok|listed=|error", l)), text.strip()[-160:])}
    with open(OUT, "a") as f: f.write(json.dumps(row) + "\n")
    print(json.dumps(row), flush=True)
    if p.returncode not in ok: sys.exit(f"{case} failed:\n{text[-3000:]}")


def clear():
    for root, dirs, _ in os.walk(CACHE):
        for d in dirs: os.chmod(os.path.join(root, d), 0o755)
    shutil.rmtree(CACHE, ignore_errors=True); os.makedirs(CACHE)


class Edit:
    """One changed line, a new value each time so that no cache has the result; restored at the end."""
    def __init__(self, path, find, make):
        self.path = os.path.join(CHECKOUT, path); self.text = open(self.path).read(); self.find, self.make, self.n = find, make, int(time.time()) % 100000
        assert self.text.count(find) == 1, (path, find)
    def next(self):
        self.n += 1
        with open(self.path, "w") as f: f.write(self.text.replace(self.find, self.make(self.n)))
    def restore(self):
        with open(self.path, "w") as f: f.write(self.text)


CHECK, TEST = [BLOOD, "check"], [BLOOD, "test"]
DEMO = [BLOOD, "build", "demo.main", "-o", "/tmp/opencode/eval-demo"]
TOOL = [BLOOD, "build", "port_check.main", "-o", "/tmp/opencode/eval-port-check"]


def edits():
    """A changed body in a leaf function that four packages reach, and a changed public constant."""
    text = open(os.path.join(CHECKOUT, "services/product/product.blood")).read()
    line = next(l for l in text.split("\n") if l.startswith("pub const SUBSPACE_VERSION"))
    return Edit("services/product/product.blood", line, lambda n: line.replace('0.22.1', f'0.22.{n}'))


CORE = ["services/core"]


def body():
    """One changed line in the body of a function: the case that Blood's README describes."""
    head = "pub fn safe_url(raw: str) -> Option<str> {\n"
    return Edit("services/core/text.blood", head, lambda n: head + f"    let _ = {n}u64\n")


def phase_core():
    for _ in range(3): clear(); run("core: check, cold", CHECK + CORE)
    for _ in range(3): clear(); run("core: check, cold", CHECK + CORE, jobs=None)
    for _ in range(5): run("core: check, no change", CHECK + CORE)
    b = body()
    for _ in range(5): b.next(); run("core: check, one line in a body", CHECK + CORE)
    b.restore(); run("core: check, after restore", CHECK + CORE)
    for _ in range(3): clear(); run("core: test, cold", TEST + CORE)
    for _ in range(3): clear(); run("core: test, cold", TEST + CORE, jobs=None)
    for _ in range(5): run("core: test, no change", TEST + CORE)
    b = body()
    for _ in range(5): b.next(); run("core: test, one line in a body", TEST + CORE)
    b.restore(); run("core: test, after restore", TEST + CORE)
    for _ in range(2): run("core: test, all tests again", TEST + CORE, extra={"BLOOD_NO_VERDICT_CACHE": "1"})


def phase_core2():
    clear(); run("core: test, cold", TEST + CORE, jobs=None)
    for _ in range(5): run("core: test, no change", TEST + CORE)
    b = body()
    for _ in range(5): b.next(); run("core: test, one line in a body", TEST + CORE)
    b.restore(); run("core: test, after restore", TEST + CORE)
    for _ in range(3): run("core: test, all tests again", TEST + CORE, extra={"BLOOD_NO_VERDICT_CACHE": "1"})


def phase_check():
    for _ in range(3): clear(); run("check, cold", CHECK)
    for _ in range(3): clear(); run("check, cold", CHECK, jobs=None)
    for _ in range(5): run("check, no change", CHECK)
    b = body()
    for _ in range(5): b.next(); run("check, one line in a body", CHECK)
    b.restore(); run("check, after restore", CHECK)
    c = edits()
    for _ in range(5): c.next(); run("check, one line: public constant", CHECK)
    c.restore(); run("check, after restore", CHECK)


def phase_disk():
    """The cache on a disk, as by default, and not in memory."""
    for _ in range(2): clear(); run("disk: check, cold", CHECK)
    for _ in range(5): run("disk: check, no change", CHECK)
    b = body()
    for _ in range(5): b.next(); run("disk: check, one line in a body", CHECK)
    b.restore()


def phase_test():
    for _ in range(2): clear(); run("test, cold", TEST)
    for _ in range(5): run("test, no change", TEST)
    b = body()
    for _ in range(3): b.next(); run("test, one line in a body", TEST)
    b.restore(); run("test, after restore", TEST)


def phase_build():
    for _ in range(2): clear(); run("build demo, release, cold", DEMO)
    for _ in range(3): run("build demo, release, no change", DEMO)
    c = edits()
    for _ in range(3): c.next(); run("build demo, release, one line", DEMO)
    c.restore(); run("build demo, release, after restore", DEMO)
    for _ in range(2): clear(); run("build port-check, release, cold", TOOL)


def phase_start():
    for _ in range(20): locked_run("start port-check --help", ["/tmp/opencode/eval-port-check", "--help"], "2", (0,), None)
    for _ in range(20): locked_run("start demo --help", ["/tmp/opencode/eval-demo", "--help"], "2", (0,), None)
    for _ in range(10): locked_run("demo, first frame headless", ["/tmp/opencode/eval-demo", "--headless-render", "/tmp/opencode/eval.png", "--frames", "1"], "2", (0,), None)


def quiet_lock():
    """Waits its turn for the shared lock, for one command."""
    f = open(LOCK, "a"); fcntl.flock(f, fcntl.LOCK_EX); return f


for name in PHASES or ["core", "check", "test", "build", "start"]:
    print(f"== {name}, load {os.getloadavg()}", flush=True); globals()["phase_" + name]()
print("== done", flush=True)
