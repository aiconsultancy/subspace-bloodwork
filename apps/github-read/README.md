# github-read

Reads a public repository from GitHub with the ported client, [`clients/github`](../../clients/github/README.md),
and prints the answers as JSON. `scripts/live-github.py` runs it and compares each answer with `gh api`.

**Run it by hand, never in CI.** It needs a signed-in `gh`, `git` and OpenSSL 3.4 or later. It only
reads, and it stops if the repository is private.

```sh
blood build github_read.main -o target/github-read
./scripts/live-github.py
./target/github-read --help
```

The command `read` takes the token as the app does: from `GH_TOKEN`, `GITHUB_TOKEN` or `gh`. The script
removes the two variables, so the token comes from `gh`. `read` has no option for another address.
`probe` takes any address, and always sends a made-up token.

## Result on 25 December 2026

Arch Linux x86_64, Blood 0.0.23, Git 2.56.0, against `aiconsultancy/subspace-bloodwork`. Four
runs, and all 38 checks passed in the last one. The times are of the first three.

| Read | Same as `gh api` | Time |
| --- | --- | --- |
| The repository, its default branch and the commit of that branch | yes | 1.5 to 1.7 s, 5 requests |
| 60 pull requests from 3 pages, and that there are more | yes | 1.0 to 1.7 s, 3 requests |
| One pull request with its 3 checks | yes | 0.5 s, 1 request |
| One check run, with the 12 steps of its job | yes | 0.6 s, 2 requests |
| `clients/github` at `ef239bf` through Git: 91 files, 441,857 bytes | yes, each blob SHA | 2.8 to 3.4 s, 7 requests and Git |

GitHub needs most of the time: `curl` took 0.46 s for the repository, and the client 0.36 to 0.44 s.
The client keeps its connection open between requests.

| Wrong input | Answer |
| --- | --- |
| A wrong token in `GH_TOKEN` | `GitHub rejected the token in GH_TOKEN.` after 2 requests, before any read |
| The same, for each read alone | HTTP 401 each time |
| A repository that does not exist | HTTP 404, or `Could not resolve to a Repository` from GraphQL |
| A host name that does not exist | `GitHub could not be reached.` |
| An address of this computer | refused before a connection, unless the program allows it |

The script also starts a TLS server on this computer. The client trusts only a test CA for that one
request. It accepts the right certificate, which shows that the refusals below have the right cause:

| Certificate | Refused because |
| --- | --- |
| From an issuer that this computer does not trust | unknown issuer |
| Signed by itself | unknown issuer |
| For another name, or with the name only in its subject | name mismatch |
| Expired, or not valid yet | outside its dates |
| From an issuer that is not a CA | issuer is not a CA |
| With one changed bit in the signature | bad signature |
| The right one, from a server with only TLS 1.2 | no common version |

In each refused case the server got no request, so no token.

The token was in no output, no file of the checkout or its `.git`, and no command line. The script
reads the command line of every process while Git runs.

`./scripts/live-github.py --only-tls` runs these cases without `gh` and without a token. They also pass on
macOS 15 and 26: see [docs/macos.md](../../docs/macos.md).

## What the in-memory tests did not show

- GitHub's link to the next page is `/repositories/ID/pulls`, not `/repos/OWNER/NAME/pulls`. The client
  follows it, because it checks only the origin and the path of the API. A test now covers this form.
- GitHub gives a commit that is not the newest one of a branch, without its history and without the
  files outside the folder: all 508 were absent. Before, this had run only against a repository on the
  same disk.

## Limits

- Nothing checks if a certificate was revoked: Blood does not do that.
- TLS was tried with P-256 keys on this computer, and with what api.github.com sends.
- No write, no private repository, no rate limit, no proxy and no server error were tried.
