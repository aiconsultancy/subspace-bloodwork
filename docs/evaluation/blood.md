# Blood

What this port shows about [Blood](https://github.com/anomalyco/blood) 0.0.23. The text
describes `main` at 2bb29e1, 25 December 2026. [friction.md](friction.md) has each
problem with its workaround and its upstream issue.

## Short answer

- **The language is better than its age.** Agents ported seven service crates with
  503 of 516 Rust tests in 2 hours and 7 minutes. The checks are as fast as Blood says, and
  tests can replace the network, files and the clock. Tests of the whole workspace are slower
  than the claim suggests.
- **The platform is not ready for user data.** Blood's authors say so themselves. There is no
  system keychain, TLS is unaudited, and nothing is stable before 1.0.
- **Good for now**: internal command-line tools that you can afford to rewrite.
- **Not known**: whether a server holds up under load, whether the interface stays smooth
  while an agent streams text, and what an update of Blood costs.

## Blood's claims

The claims are those of [its README](https://github.com/anomalyco/blood/blob/v0.0.23/README.md).

| Claim | Verdict | In one line |
| --- | --- | --- |
| Checks are incremental | Held | One changed line in the workspace: 0.11 s |
| `blood test` skips tests whose results cannot have changed | Partly | Tests with simulated services always run again: 528 of 880 with no change |
| Services make code easy to test | Held | No client test opens a socket, and no test needs global state |
| Memory safety without lifetimes | Partly | No crash seen and no unsafe code, at the price of copies |
| Structured concurrency | Partly | One scope runs the agent processes and joins them. `race` and time limits are not used |
| Code generation at compile time | Partly | JSON and command lines work. No files, variables or build profile |
| Libraries included | Partly | `http`, `regex` and `ui` carried the port. SQLite search and secrets did not |
| Native interface | Partly | Works on Wayland and without a window. Large gaps on Linux |
| Small WebAssembly | Not tested | Not a part of this port |

### Incremental checks: held, with a limit for tests

See [the measurements](#measurements). A change in the body of one function in `core` checks
as fast as no change. This is the case that Blood's README describes, and the time is below
its 0.2 seconds. To be sure that Blood looks at the change, the same line was also written with
a type error: the check refused it after 0.12 seconds. A new parameter that breaks a caller was
refused after 0.15 seconds. A change of a public constant takes longer, because Blood checks
what uses it.

The claim about tests holds only for pure tests. Blood puts each test into a tier and caches
the result of the pure ones. A test that provides `MemFs` counts as `HostEffectful`, although
nothing in it touches the computer. Of the 448 tests of `core` at 9521ece, 127 came from the
cache, and 321 ran. At least 153 of these 321 name `MemFs` and no real service. Upstream has
an open issue for it, [#2345](https://github.com/anomalyco/blood/issues/2345).

For one package the cost is small, because the tests are fast: with the cache off, all 412 tests
of `core` take 3.8 s, no longer than with it. For the workspace it shows. With no change at all,
528 of 880 tests run again, and `blood test` takes 18.0 s, against 89.6 s from an empty cache.
After one changed line in `core`, which many packages use, it takes 43.5 s. So test the
package that you change, and leave the workspace to CI.

### Services: held

A function lists what it uses, for example `needs { std.sys.Fs }`, and a test provides
another layer. The port has tests with DNS answers that change between two lookups
([#10](https://github.com/aiconsultancy/subspace-bloodwork/pull/10)), HTTP answers without a
socket ([#20](https://github.com/aiconsultancy/subspace-bloodwork/pull/20)), and a keychain
that stops at each step of a save
([#19](https://github.com/aiconsultancy/subspace-bloodwork/pull/19)). The statics and thread
locals of the Rust code became services, so each test has its own.

Two limits. A real socket, TLS and a certificate were never tested, because nothing forced it.
And the network access of `http` spreads: a package that depends on it asks for six
capabilities, so `core` leaves its transport to the caller
([README](../../services/core/README.md#http)).

### Memory safety without lifetimes: partly

- **No memory error was seen.** The system has no core dump of a Blood program or of the
  compiler from this day. The port has no `std.Unsafe` and no C code of its own. This is weak
  evidence: no sanitizer ran, and Blood's
  [security policy](https://github.com/anomalyco/blood/blob/v0.0.23/.github/SECURITY.md) says
  that the checker still accepts some unsafe programs.
- **The compiler caught real mistakes.** `linear` values must be closed. Seventeen steps in
  the logs show a refusal for a linear value, such as an open file or database, that was not
  closed on each path.
- **The price is copies.** Without lifetimes, a function cannot return a borrowed part of its
  input in a struct or an `Option`. Five crates (`core`, `web`, `search`, `product` and
  `contracts`) have 186 calls of `.clone()` in Rust and 744 in Blood, without test files. Nobody measured what this costs at run time.
- **Some refusals are errors of the compiler.** Upstream has open issues where `view_escapes`
  refuses safe code, or where its hint does not help.

The review findings about security were not about memory. Two examples from
[#19](https://github.com/aiconsultancy/subspace-bloodwork/pull/19): a file was checked and
then opened again, and a vault that could not be read counted as empty, so the next save would
have erased the secrets. Blood's checker does not look for such mistakes, and neither does
Rust's.

### Structured concurrency: partly

One part of the product uses tasks: the ACP engine
([#49](https://github.com/aiconsultancy/subspace-bloodwork/pull/49)), merged on the same day.

- **Used and tested**: one scope starts a task for each agent process, waits for commands, reports
  and deadlines at the same time, and joins every task before it returns. Tests cover Stop, an
  agent that ignores it, and a shutdown. They use a scripted agent in memory and a test clock,
  and one test starts a real process.
- **Not used**: `race`, and a block with a time limit. The port has no evidence for these.
- **Not tried**: a real agent, and many agents at the same time.
- **A gap**: `std` cannot wait for both pipes of a child process, so each idle agent task wakes
  50 times a second.
- **A limit**: `std.sys.Env` and the credential stores are not shareable between tasks, so each
  task needs its own layer over a shared lock
  ([#38](https://github.com/aiconsultancy/subspace-bloodwork/pull/38)).

The rest of the product code starts no task. Parallel requests are one call of
`http.Client.execute_all` ([#35](https://github.com/aiconsultancy/subspace-bloodwork/pull/35)).

### Compile-time generation, libraries and interface: partly

- `@derive(std.Json)` and `@derive(cli.Command)` do the work of `serde` and `clap`. A type with
  a field that must never be written needed its own `std.Json`
  ([#25](https://github.com/aiconsultancy/subspace-bloodwork/pull/25)).
- `http`, `regex`, `cli` and `ui` replaced Rust crates. A program compared the redaction with
  `regex` to the original Rust code: 18,000 results were the same
  ([#34](https://github.com/aiconsultancy/subspace-bloodwork/pull/34)).
- `bsqlite` needed most work. The port has its own index, ranking and excerpts
  ([#23](https://github.com/aiconsultancy/subspace-bloodwork/pull/23)).
- The demo ran in a live Wayland window, from the keyboard only
  ([#31](https://github.com/aiconsultancy/subspace-bloodwork/pull/31)). `ui` tests replay input
  without a window. Of the 210 source components, 74 are available, 118 are to port and 18 are
  blocked ([#24](https://github.com/aiconsultancy/subspace-bloodwork/pull/24)). No run on macOS
  or Windows.

## Measurements

Arch Linux, x86-64, AMD Ryzen 7 H 255 with 16 threads, 28 GB of memory, Clang 23.1.3,
Blood 0.0.23 (304e45c1). The checkout is `main` at 4d377ae, with 40,539 lines of Blood in 15
packages. [measure.py](measure.py) has the method, and
[measurements.jsonl](measurements.jsonl) has each run.

- Each command had the shared build lock, so no other Blood build ran.
- **The computer was not quiet.** Other projects used it. The load was 6.7 to 25.5, with a
  median of 11.0. So read the times as upper limits, and look at the CPU time too.
- *Cold* means an empty cache folder. Fetched packages stay, so no run used the network.
- The cache was on a disk for the tests of the workspace, the builds and the starts, as by
  default. For the checks and for `core` it was in memory. With the cache on a disk, a cold check
  took 26.7 and 23.6 s, no change 0.09 s and one line in a body 0.15 s, so this makes no
  large difference.
- One run of the tests is left out of the table. It refused 133 tests, because the quota of
  `/tmp` was full. After that, the cache moved to the disk.
- *One line in a body* adds a statement to `safe_url` in `services/core`, with a new value for
  each run. *A public constant* changes `SUBSPACE_VERSION` in `services/product`.
- Memory is the highest sum for the command and its children, read each 20 ms.
- Jobs is `BLOOD_JOBS`. This project sets it to 2, to save memory. *All* means not set.
- **There is no column for Rust.** The source needs Rust 1.100, and this computer has 1.99.
  Nobody installed another one.

### Check

| | Jobs | Runs | Median, s | Range, s | CPU, s | Peak memory, MB |
| --- | --- | --- | --- | --- | --- | --- |
| Workspace, cold | 2 | 3 | **23.9** | 23.2 to 25.6 | 45.2 | 2,087 |
| Workspace, cold | all | 3 | **10.2** | 9.4 to 14.9 | 64.8 | 2,523 |
| Workspace, no change | 2 | 5 | **0.09** | 0.08 to 0.12 | 0.09 | 32 |
| Workspace, one line in a body | 2 | 5 | **0.11** | 0.10 to 0.23 | 0.11 | 58 |
| Workspace, a public constant | 2 | 5 | **1.7** | 1.7 to 3.6 | 2.5 | 644 |
| `core`, cold | 2 | 3 | **8.0** | 7.0 to 9.0 | 13.3 | 853 |
| `core`, cold | all | 3 | **3.3** | 3.1 to 3.5 | 14.6 | 983 |
| `core`, no change | 2 | 5 | **0.13** | 0.12 to 0.14 | 0.13 | 67 |
| `core`, one line in a body | 2 | 5 | **0.16** | 0.16 to 0.17 | 0.17 | 100 |

### Test

The workspace had 880 tests at that commit, and `core` had 412.

| | Jobs | Runs | Median, s | Range, s | CPU, s | Peak memory, MB |
| --- | --- | --- | --- | --- | --- | --- |
| Workspace, cold | 2 | 2 | **89.6** | 88.2 to 91.0 | 158 | 2,164 |
| Workspace, no change: 528 run, 352 cached | 2 | 5 | **18.0** | 17.2 to 39.3 | 20.3 | 1,670 |
| Workspace, one line in a body | 2 | 3 | **43.5** | 37.1 to 56.2 | 65.3 | 1,906 |
| `core`, cold | 2 | 3 | **25.0** | 19.1 to 25.0 | 34.7 | 1,124 |
| `core`, cold | all | 4 | **15.8** | 14.4 to 16.3 | 37.5 | 1,461 |
| `core`, no change: 297 run, 115 cached | 2 | 5 | **5.9** | 4.4 to 13.1 | 3.5 | 496 |
| `core`, one line in a body | 2 | 5 | **5.7** | 4.5 to 6.2 | 4.3 | 566 |
| `core`, cache of results off: 412 run | 2 | 3 | **3.8** | 3.6 to 3.8 | 3.3 | 498 |

### Build and start

| | Jobs | Runs | Median, s | Range, s | CPU, s | Peak memory, MB |
| --- | --- | --- | --- | --- | --- | --- |
| Demo with interface, release, cold | 2 | 2 | **23.6** | 22.6 to 24.7 | 44.2 | 971 |
| Demo, release, no change | 2 | 3 | **1.2** | 1.2 to 1.7 | 1.5 | 460 |
| Demo, release, a public constant | 2 | 3 | **2.5** | 2.5 to 3.1 | 3.6 | 842 |
| `port-check`, release, cold | 2 | 2 | **9.8** | 9.7 to 9.8 | 17.5 | 880 |
| Start `port-check --help` | 2 | 20 | **0.0011** | 0.0009 to 0.0014 | under 0.01 | too short to see |
| Start `demo --help` | 2 | 20 | **0.0030** | 0.0027 to 0.0082 | under 0.01 | too short to see |
| Demo, one frame without a window | 2 | 10 | **0.12** | 0.11 to 0.16 | 0.10 | 88 |

| Program | Size, stripped | Needs |
| --- | --- | --- |
| `port-check` | 1.0 MB | `libc` only |
| Demo with interface | 2.5 MB | `libwgpu_native.so` (9.3 MB), Wayland, X11 and font libraries |

`--help` ends before a window opens. "One frame" starts the program, draws and writes a PNG.

### The edit loop

Agents waited a lot in this port. Most of that was not Blood.

- **The run that passed ten minutes** was four commands on `services/core`, at 11:36. It took
  616 seconds. A replay of the same four commands on the merged code, from an empty cache, took
  40 seconds: 6 for the check, and 20, 8 and 6 for the tests. The step took the shared
  build lock four times, so it stood in the queue four times. Nobody recorded the queue at that
  time, but the replay leaves about nine tenths of the time for it.
- **No test hung.** The slowest one waits two seconds on purpose. **Memory was not the cause**:
  at 11:48, processes had stalled on memory for 0.5% of the last five minutes,
  although 33 GB of swap were in use.
- **It ended with a real refusal.** A throwaway test used a helper that is private to another
  file. The agent learned that after ten minutes, not after seconds.
- A watcher recorded 139 uses of the lock by the leads and agents from 11:48 to
  12:26. They waited 69% of the time. The median wait was 19.4 s, and
  the median run 6.5 s. The measurements for this page
  used the same lock in that time and made the queue longer.

Two rules of ours made Blood look slower than it is:

1. **One build at a time.** The lock protects a computer with 28 GB of memory. A check of the
   whole workspace needs 2.1 GB, and the demo build 0.97 GB.
2. **`BLOOD_JOBS=2`.** Without it, a cold check of `core` takes 3.3 s in place of 8.0 s, for
   15% more memory.

A check with no lock for one package, and the lock for tests and builds only, would remove
most of the wait. Nobody has tested that yet.

## How agents write Blood

From the logs of 25 agent sessions on 25 December, up to 12:11. "Step" is one tool call of an
agent. The numbers are counts and not estimates, but they are lower limits: a log leaves out a
part of a long output, and a script can hide a run of `blood`. They cannot be split by pull
request, because one session made several.

| | |
| --- | --- |
| Steps that ran `blood` | 467 |
| of these, with a refusal by the compiler | 195 (42%) |
| of these, with a failed test | 15 (3%) |
| of these, with a lint warning | 14 (3%) |
| Sessions whose first `blood` result was a refusal | 15 of 20 |
| Checks of pull requests in CI | 57: 55 passed, 2 cancelled. One passed on its second try, after a failed download |

So agents learn Blood from its compiler, and what compiles is usually right. The first try is
usually wrong.

**The most common refusals**, by steps: `type_mismatch` 46, `dot_call` 38, `syntax_error` 20,
`unbound_name` 19, `moved_read_param` 19, `view_escapes` 18, `linear_not_consumed` 17,
`service_wiring` 16, `unhandled_failure` 13, `use_after_move` 11. Many of the first four are
Rust habits: methods that do not exist, an array for a `Vec`, or names of another library.

**What review found** that no compiler or test did:

| Finding | Pull request |
| --- | --- |
| Eleven chart types were missing while each ported test passed | [#16](https://github.com/aiconsultancy/subspace-bloodwork/pull/16) |
| A vault that cannot be read counted as empty, so a save would erase it | [#19](https://github.com/aiconsultancy/subspace-bloodwork/pull/19) |
| A file was checked and opened again, so it could be exchanged in between | [#19](https://github.com/aiconsultancy/subspace-bloodwork/pull/19) |
| 380 lines copied the sort of a script engine that the app does not use | [#27](https://github.com/aiconsultancy/subspace-bloodwork/pull/27) |
| A ported test passed without the code that it tests | [#31](https://github.com/aiconsultancy/subspace-bloodwork/pull/31) |
| `gh_token` in lower case passed a filter on Windows | [#38](https://github.com/aiconsultancy/subspace-bloodwork/pull/38) |

**What helped**: the hints in the refusals, `blood guide`, and the list of traps in
[AGENTS.md](../../AGENTS.md#traps-found-in-this-port). The list was there from the first port,
so the logs cannot show its effect.

### Lines of code

Only crates that are complete. Lines without blanks and comments, tests apart.

| Crate | Rust | Blood | Rust tests | Blood tests |
| --- | --- | --- | --- | --- |
| `services/product` | 1,024 | 797 | 1,168 | 666 |
| `services/contracts` | 961 | 547 | 695 | 517 |
| `services/web` | 409 | 392 | 210 | 520 |
| `services/core` | 9,659 | 7,948 | 8,496 | 7,476 |
| `services/agent-tools` | 1,949 | 1,206 | 997 | 1,079 |
| **Total** | **14,002** | **10,890** | **11,566** | **10,258** |

The Blood code is 22% shorter. A part of this is behaviour that Blood does not have, such as
the native keychains and the Windows code of `core`. `search` and `charts` are not in the
table: the port of `search` does the work of FTS5, and that of `charts` replaces a JavaScript
bundle, with 3,501 lines for 538.

## Can you use it?

| For | Answer today | Why | What would change it |
| --- | --- | --- | --- |
| A small internal tool | **Yes, with limits** | `port-check` is one: 1,300 lines, used in each pull request. Fast checks, one file to copy, typed arguments and JSON. Pin the version, and expect to rewrite parts at each update | One update to a newer release, with its cost measured |
| A service | **No** for the public internet. **Not known** behind a proxy | The port has no server. TLS is unaudited, and Blood's authors say to put another server in front. The HTTP client has no proxy support and uses IPv4 only | Port the HTTP server of `host/mcp` and put it under load |
| A desktop app | **Not yet** | The demo works, but a release build cannot keep a sign-in. On Linux there is no screen reader support, no input method, no right-click and no file dialog. macOS and Windows were never run | A keychain through native code, a chat panel that streams, and one run on macOS |
| A production app with user data | **No** | Pre-alpha, no compatibility before 1.0, unaudited cryptography, a checker with known gaps, no keychain, no private files on Windows, and deleted text can stay in a database file | An audit of TLS, a stable release and a store for secrets. All of these depend on upstream, which takes no outside pull requests |

The Services work gives most of this evidence: 503 of 516 Rust tests are ported, and 13 are
dropped with a reason in a README.

## What is not known, and what would answer it

The crates that are complete have 37,778 of the 236,328 Rust lines in scope, which is 16%. Most
of the rest would repeat what is known. Five pieces of work answer the open questions, in this
order:

| # | Work | Size in Rust | Answers |
| --- | --- | --- | --- |
| 1 | One chat tab from `host/chat` on the merged ACP engine, with a real agent: transcript, composer and Stop | A part of 12,903 lines and 187 tests | The interface while text streams, tasks with a real process, and text with one style |
| 2 | `host/mcp` with its HTTP server, then a load test behind a proxy | 3,942 lines, 56 tests | Whether Blood can be a service |
| 3 | One system keychain through native code, in a local package | None, it is new | Whether you can fill a gap yourself, and what native code costs |
| 4 | The next release of Blood, with the changed lines and the time counted | None | The cost of a language that changes |
| 5 | One read from GitHub with `clients/github`, and one run of the demo on a Mac | None | Real sockets, TLS and macOS |

The crates that are in scope and not complete have 198,550 lines. That number still counts the
parts of them that are merged or deferred. The other Spaces, the sign-in services, the updater,
and the rest of the GitHub client and of the board kit would show more of the same: that agents
can port logic, and that `ui` lacks some controls.

As a measure of pace: the seven service crates, with 31,448 Rust lines, took 2 hours and 7
minutes with one lead and 13 agents. Work 1 to 3 is of another kind, so this is not a forecast.

**If only one is done, do number 1.** A chat panel that streams is what the product is for. If
text or tasks fail there, a desktop app in Blood has to wait, and the rest of the port does not
matter for that decision.
