#!/usr/bin/env python3
"""Reads a public repository with the ported GitHub client and compares each answer with `gh api`.

Run it by hand, never in CI. It only reads. See apps/github-read/README.md.

    blood build github_read.main -o target/github-read
    ./scripts/live-github.py              # everything
    ./scripts/live-github.py --only-tls   # no gh and no token

It needs `gh` with a signed-in account, `git`, and OpenSSL 3.4 or later. It prints names, counts and
times, and never the token.
"""
import argparse, base64, hashlib, json, os, pathlib, re, socket, ssl, subprocess, sys, tempfile, threading, time

parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
parser.add_argument("--program", default="target/github-read")
parser.add_argument("--repo", default="aiconsultancy/subspace-bloodwork")
parser.add_argument("--pull", type=int, default=50, help="a merged pull request with checks")
parser.add_argument("--commit", default="ef239bf3f54fcd7c3f293c927a0f7f6791327c1d")
parser.add_argument("--folder", default="clients/github")
parser.add_argument("--only-tls", action="store_true", help="only the TLS cases, without gh and without a token")
options = parser.parse_args()

failures, written = [], []
secrets = []
if not options.only_tls:
    token = subprocess.run(["gh", "auth", "token", "--hostname", "github.com"], capture_output=True, text=True, check=True).stdout.strip()
    secrets = [token, base64.b64encode(f"x-access-token:{token}".encode()).decode()]


def report(name, good, detail=""):
    if not good:
        failures.append(name)
    print(f"{'ok  ' if good else 'FAIL'}  {name}{': ' + detail if detail else ''}")


def gh(path):
    return json.loads(subprocess.run(["gh", "api", path], capture_output=True, text=True, check=True).stdout)


def watch_arguments(stop, seen):
    """Looks for the token in the command line of every process of this user."""
    while not stop.is_set():
        for entry in os.scandir("/proc") if os.path.isdir("/proc") else []:
            if entry.name.isdigit():
                try:
                    line = pathlib.Path(entry.path, "cmdline").read_bytes()
                except OSError:
                    continue
                seen["read"] += 1
                seen["git"] += b"git\0fetch" in line
                seen["found"] += any(secret.encode() in line for secret in secrets)
        time.sleep(0.005)


def run(arguments, variables=None):
    """The JSON answer, the request records and the exit status. No token variable is passed on."""
    clean = {k: v for k, v in os.environ.items() if k not in ("GH_TOKEN", "GITHUB_TOKEN")}
    done = subprocess.run([options.program, *arguments], capture_output=True, text=True, env={**clean, **(variables or {})}, timeout=300)
    written.append(done.stdout + done.stderr)
    records = [json.loads(line) for line in done.stderr.splitlines() if line.startswith("{")]
    other = [line for line in done.stderr.splitlines() if not line.startswith("{")]
    return (json.loads(done.stdout) if done.stdout else None), records, done.returncode, other


def read_arguments(repo, destination, run_id):
    return ["read", "--repo", repo, "--pull", str(options.pull), "--run", str(run_id), "--commit", options.commit,
            "--folder", options.folder, "--destination", str(destination)]


def blob(path):
    data = path.read_bytes()
    return hashlib.sha1(b"blob %d\0" % len(data) + data).hexdigest()


def compare_reads(work):
    repo = options.repo
    about = gh(f"repos/{repo}")
    if about["private"]:
        sys.exit("The repository is private. This script reads public data only.")
    pull = gh(f"repos/{repo}/pulls/{options.pull}")
    checks = gh(f"repos/{repo}/commits/{pull['head']['sha']}/check-runs?per_page=100")["check_runs"]
    chosen = next(c for c in checks if c["name"] == "blood")
    run_id = re.search(r"/runs/(\d+)/", chosen["details_url"])[1]
    before = gh(f"repos/{repo}/commits/{about['default_branch']}")["sha"]

    destination = work / "checkout"
    seen, stop = {"read": 0, "git": 0, "found": 0}, threading.Event()
    watcher = threading.Thread(target=watch_arguments, args=(stop, seen))
    watcher.start()
    started = time.monotonic()
    answer, records, code, other = run(read_arguments(repo, destination, run_id))
    seconds = time.monotonic() - started
    stop.set()
    watcher.join()
    report("every read has an answer", code == 0, f"exit status {code}, {seconds:.1f} s in total")
    for part in ("repository", "pulls", "item", "jobs", "folder"):
        print(f"      {part}: {answer[part]['ms']} ms{'; ' + answer[part]['error'] if answer[part].get('error') else ''}")
    for record in records:
        print("      " + (record.get("msg") or record.get("message") or json.dumps(record)))
    for line in other:
        print("      stderr: " + line)
    report("the token came from gh", answer["source"] == "gh", answer["source"])

    found = answer["repository"]["ok"]
    after = gh(f"repos/{repo}/commits/{about['default_branch']}")["sha"]
    report("repository", found["full_name"] == about["full_name"] and found["branch"] == about["default_branch"]
           and found["commit"] in (before, after), "the name, the default branch and its commit")

    rows = []
    for page in range(1, 5):
        rows.append(gh(f"repos/{repo}/pulls?state=all&sort=created&direction=asc&per_page=20&page={page}"))
    wanted = [{"number": r["number"], "title": r["title"], "state": r["state"], "merged_at": r["merged_at"], "head": {"sha": r["head"]["sha"]}}
              for page in rows[:3] for r in page]
    pulls = answer["pulls"]["ok"]
    same = [{**r, "merged_at": r.get("merged_at")} for r in pulls["rows"]] == wanted
    report("pull requests, 3 pages of 20", same and pulls["truncated"] == bool(rows[3]), f"{len(pulls['rows'])} rows, more: {pulls['truncated']}")

    item = answer["item"]["ok"]
    states = {"success": "success", "skipped": "skipped", "failure": "failure", "neutral": "neutral"}
    ours = sorted((c["name"], c["state"].lower()) for c in item["checks"])
    theirs = sorted((c["name"], states.get(c["conclusion"], c["conclusion"])) for c in checks)
    report("one pull request and its checks", item["title"] == pull["title"] and [n for n, _ in ours] == [n for n, _ in theirs],
           f"client {ours}, gh {theirs}")

    job = next((j for j in answer["jobs"]["ok"] if j["id"] == chosen["id"]), None)
    one = gh(f"repos/{repo}/check-runs/{chosen['id']}")
    fields = ("name", "status", "conclusion", "started_at", "completed_at", "html_url")
    report("one check run", job is not None and all(job[f] == one[f] for f in fields), f"{one['name']} {one['conclusion']}, {len(job['steps'])} steps")
    jobs = gh(f"repos/{repo}/actions/runs/{run_id}/jobs?per_page=100")["jobs"]
    report("the jobs of its workflow run", [(j["id"], [(s["number"], s["name"], s["conclusion"]) for s in j["steps"]]) for j in answer["jobs"]["ok"]]
           == [(j["id"], [(s["number"], s["name"], s["conclusion"]) for s in j["steps"]]) for j in jobs], f"{len(jobs)} job")

    tree = gh(f"repos/{repo}/git/trees/{options.commit}?recursive=1")
    prefix = options.folder + "/"
    listed = {e["path"]: (e["sha"], e["size"]) for e in tree["tree"] if e["type"] == "blob" and e["path"].startswith(prefix)}
    disk = {str(p.relative_to(destination)): (blob(p), p.stat().st_size) for p in destination.rglob("*")
            if p.is_file() and ".git" != p.relative_to(destination).parts[0]}
    report("one folder at a pinned commit", listed and disk == listed and not tree["truncated"], f"{len(disk)} files, {sum(s for _, s in disk.values())} bytes")
    report("the commit is not the newest one", options.commit != after)

    objects = subprocess.run(["git", "-C", str(destination), "rev-list", "--objects", "--all", "--missing=print"], capture_output=True, text=True, check=True).stdout.split("\n")
    absent, commits = sum(o.startswith("?") for o in objects), subprocess.run(["git", "-C", str(destination), "rev-list", "--count", "--all"], capture_output=True, text=True, check=True).stdout.strip()
    others = sum(e["type"] == "blob" and not e["path"].startswith(prefix) for e in tree["tree"])
    report("the other files were not fetched", absent > 0 and commits == "1", f"{absent} objects absent, {others} other files, {commits} commit")

    kept = b"".join(p.read_bytes() for p in destination.rglob("*") if p.is_file())
    report("no token in the checkout or its .git", not any(s.encode() in kept for s in secrets))
    report("no token in a command line", seen["found"] == 0 and seen["git"] > 0, f"{seen['read']} looked at, {seen['git']} of them git fetch")
    return run_id


def show_errors(answer):
    for part in ("repository", "pulls", "item", "jobs", "folder"):
        if part in answer:
            print(f"      {part}: {answer[part].get('status')} {answer[part].get('error')} ({answer[part]['ms']} ms)")


def refusals(work, run_id):
    parts = ("repository", "pulls", "item", "jobs", "folder")
    wrong = {"GH_TOKEN": "made-up-token"}
    answer, records, code, other = run(read_arguments(options.repo, work / "no-token", run_id), wrong)
    report("a wrong token is refused at the start", code == 1 and answer is None and len(records) == 2, f"{other[0]} ({len(records)} requests)")
    answer, _, code, _ = run([*read_arguments(options.repo, work / "no-token", run_id), "--login", "octocat"], wrong)
    report("a wrong token is refused by each read", code == 1 and all(answer[p]["status"] == 401 for p in parts))
    show_errors(answer)
    missing = options.repo.split("/")[0] + "/no-such-repository-bloodwork"
    answer, _, code, _ = run(read_arguments(missing, work / "no-repository", run_id))
    report("a missing repository is refused", code == 1 and all(answer[p].get("error") for p in parts))
    show_errors(answer)
    report("no failed read left a folder", not (work / "no-token").exists() and not (work / "no-repository").exists())
    probe("an unknown host name", ["--api-url", "https://no-such-host.invalid"], False, "no-such-host")
    probe("an address of this computer, without permission", ["--api-url", "https://localhost:9"], False, "not allowed")


def probe(name, arguments, accepted, words=""):
    answer, _, code, _ = run(["probe", *arguments])
    client = answer["client"]
    good = (code == 0 and client["ok"] == "trunk") if accepted else (code == 1 and "ok" not in {k for k, v in client.items() if v is not None})
    report(name, good and words.lower() in answer["cause"].lower(), f"{client.get('ok') or client.get('error')} | {answer['cause']} | {client['ms']} ms")


class Server:
    """A TLS server on this computer that counts the requests it could read."""

    def __init__(self, certificate, key, version=ssl.TLSVersion.TLSv1_3):
        self.context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        self.context.minimum_version = self.context.maximum_version = version
        self.context.load_cert_chain(certificate, key)
        self.requests, self.connections = 0, 0
        self.listener = socket.create_server(("127.0.0.1", 0))
        self.port = self.listener.getsockname()[1]
        threading.Thread(target=self.serve, daemon=True).start()

    def serve(self):
        while True:
            try:
                raw, _ = self.listener.accept()
            except OSError:
                return
            self.connections += 1
            threading.Thread(target=self.answer, args=(raw,), daemon=True).start()

    def answer(self, raw):
        raw.settimeout(5)
        # Otherwise the answer waits 40 ms behind the session ticket.
        raw.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
        body = b'{"default_branch":"trunk"}'
        try:
            with self.context.wrap_socket(raw, server_side=True) as connection:
                while connection.recv(65536):
                    self.requests += 1
                    connection.sendall(b"HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: %d\r\n\r\n" % len(body) + body)
        except OSError:
            pass


def openssl(*arguments):
    subprocess.run(["openssl", *map(str, arguments)], check=True, capture_output=True)


def issue(work, name, names="DNS:localhost", signer="ca", extensions="basicConstraints=critical,CA:FALSE\nextendedKeyUsage=serverAuth\n", dates=()):
    """Makes a certificate and its key, signed by `signer`, or by itself with `None`."""
    key, certificate = work / f"{name}.key", work / f"{name}.pem"
    openssl("genpkey", "-algorithm", "EC", "-pkeyopt", "ec_paramgen_curve:P-256", "-out", key)
    openssl("req", "-new", "-key", key, "-subj", "/CN=localhost" if name != "ca" else "/CN=Made-up test CA", "-out", work / "request")
    (work / "extensions").write_text(extensions + (f"subjectAltName={names}\n" if names else ""))
    by = ["-key", key] if signer is None else ["-CA", work / f"{signer}.pem", "-CAkey", work / f"{signer}.key"]
    openssl("x509", "-req", "-in", work / "request", *by, "-extfile", work / "extensions", *(dates or ("-days", "2")), "-out", certificate)
    return certificate, key


def altered(work, certificate):
    """The same certificate with one bit of its signature changed."""
    der = bytearray(ssl.PEM_cert_to_DER_cert(certificate.read_text()))
    der[-1] ^= 1
    path = work / "altered.pem"
    path.write_text(ssl.DER_cert_to_PEM_cert(bytes(der)))
    return path


def certificates(work):
    ca, _ = issue(work, "ca", names="", signer=None, extensions="basicConstraints=critical,CA:TRUE\nkeyUsage=critical,keyCertSign\n")
    good, key = issue(work, "good")
    middle, _ = issue(work, "middle")
    chained, chained_key = issue(work, "chained", signer="middle")
    (work / "chain.pem").write_text(chained.read_text() + middle.read_text())
    cases = [
        ("the right certificate", good, key, True, ()),
        ("an issuer that this computer does not trust", good, key, False, None),
        ("a certificate that signed itself", *issue(work, "self", signer=None), False, ()),
        ("a certificate for another name", *issue(work, "other", names="DNS:other.example.test"), False, ()),
        ("a name only in the subject", *issue(work, "subject", names=""), False, ()),
        ("an expired certificate", *issue(work, "old", dates=("-not_before", "20200101000000Z", "-not_after", "20200102000000Z")), False, ()),
        ("a certificate that is not valid yet", *issue(work, "early", dates=("-not_before", "20400101000000Z", "-not_after", "20400102000000Z")), False, ()),
        ("an issuer that is not a CA", work / "chain.pem", chained_key, False, ()),
        ("a changed signature", altered(work, good), key, False, ()),
    ]
    for name, certificate, private, accepted, roots in cases:
        server = Server(certificate, private)
        trust = [] if roots is None else ["--ca", str(ca)]
        probe("TLS, " + name, ["--api-url", f"https://localhost:{server.port}", "--private", "true", *trust], accepted, "HTTP 200" if accepted else "")
        report(f"TLS, {name}: what the server got", server.connections > 0 and server.requests == (2 if accepted else 0),
               f"{server.connections} connections, {server.requests} requests")
    server = Server(good, key, ssl.TLSVersion.TLSv1_2)
    probe("TLS 1.2 only", ["--api-url", f"https://localhost:{server.port}", "--private", "true", "--ca", str(ca)], False)


with tempfile.TemporaryDirectory(prefix="live-github-") as folder:
    work = pathlib.Path(folder)
    if not options.only_tls:
        refusals(work, compare_reads(work))
    probe("TLS, api.github.com with the certificates of this computer", ["--api-url", "https://api.github.com"], False, "HTTP ")
    certificates(work)
report("no token in any output of the program", not any(secret in text for secret in secrets for text in written))
print(f"\n{len(failures)} failed" if failures else "\nall passed")
sys.exit(1 if failures else 0)
