# Blood

What this port shows about [Blood](https://github.com/anomalyco/blood) 0.0.23. The text
describes `main` at 96ce407, 25 December 2026. The
[README](README.md#conclusion) has the conclusion. [friction.md](friction.md) has each
problem with its workaround and its upstream issue.

## Short answer

- **The language is better than its age.** Agents ported seven service crates with
  503 of 516 Rust tests in 2 hours and 7 minutes. The checks are as fast as Blood says, and
  tests can replace the network, files and the clock. Tests of the whole workspace are slower
  than the claim suggests.
- **A local service works.** The port's MCP server answered 1.8 million requests in 15 minutes
  without a failure, on about a fifth of a processor core. It has much less peak throughput than
  the Rust original, and clients that stay silent can still lock out others.
- **A desktop window works with a real agent, in an automated check on Linux.** Each of the 26
  requests got a card, and the 9 commands that were allowed ran exactly as shown. The first run found
  several defects, which are fixed. **No person has used the app.**
- **The code moves to macOS without a change of the program.** The tests pass and the scenes draw,
  without a window. Nobody looked at a live window there.
- **The platform is not ready for user data.** Blood's authors say so themselves. TLS is
  unaudited, nothing is stable before 1.0, and only Linux has a store for secrets that this port
  can use.
- **Good for now**: internal command-line tools, and services on one computer, that you can
  afford to rewrite.
- **Not known**: how the app feels to a person, a server with public traffic, Windows, and what an
  update of Blood costs.

## Blood's claims

The claims are those of [its README](https://github.com/anomalyco/blood/blob/v0.0.23/README.md).

| Claim | Verdict | In one line |
| --- | --- | --- |
| Checks are incremental | Held | One changed line in the workspace: 0.11 s |
| `blood test` skips tests whose results cannot have changed | Partly | Tests with simulated services always run again: 528 of 880 with no change |
| Services make code easy to test | Held | Tests need no global state. Only the server tests open sockets, on the same computer |
| Memory safety without lifetimes | Partly | No crash of a Blood program seen, at the price of copies |
| Structured concurrency | Partly | Tasks run the server and the agents, and passed a load test. `race` and time limits are not used |
| Code generation at compile time | Partly | JSON and command lines work. No files, variables or build profile |
| Libraries included | Partly | `http`, `mcp`, `regex` and `ui` carried the port. SQLite search and secrets did not |
| Native interface | Partly | 60 frames a second while text streams. Same pictures on macOS. Large gaps in text and on Linux |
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

Three limits. The tests of the clients in CI never meet a real server or a certificate, and nothing
forced that. A script that a person starts now does it: see [with real systems](#with-real-systems).
Only the tests of the MCP server use real sockets, on the same computer
([#54](https://github.com/aiconsultancy/subspace-bloodwork/pull/54)). A test cannot replace a C function, so the keyring tests start a real or a scripted
keyring ([#59](https://github.com/aiconsultancy/subspace-bloodwork/pull/59)). And the network access of `http` spreads: a package that depends on it asks for six
capabilities, so `core` leaves its transport to the caller
([README](../../services/core/README.md#http)).

### Memory safety without lifetimes: partly

- **No memory error was seen.** The system has no core dump of a Blood program or of the
  compiler from this day. Only one package has native code: the binding to the Linux keyring,
  with about 340 lines of C ([#59](https://github.com/aiconsultancy/subspace-bloodwork/pull/59), [#60](https://github.com/aiconsultancy/subspace-bloodwork/pull/60)). There, an assertion in a system library can end the
  program. This is weak evidence: no sanitizer ran, and Blood's
  [security policy](https://github.com/anomalyco/blood/blob/v0.0.23/.github/SECURITY.md) says
  that the checker still accepts some unsafe programs.
- **The compiler caught real mistakes.** `linear` values must be closed. Seventeen steps in
  the logs show a refusal for a linear value, such as an open file or database, that was not
  closed on each path.
- **The price is copies.** Without lifetimes, a function cannot return a borrowed part of its
  input in a struct or an `Option`. Five crates (`core`, `web`, `search`, `product` and
  `contracts`) have 186 calls of `.clone()` in Rust and 744 in Blood, without test files. A copy
  can be expensive, and the compiler does not warn: the chat engine copied the whole message for
  each new piece, and a long answer took a full core ([#58](https://github.com/aiconsultancy/subspace-bloodwork/pull/58)).
- **Some refusals are errors of the compiler.** Upstream has open issues where `view_escapes`
  refuses safe code, or where its hint does not help.

The review findings about security were not about memory. Two of them were mistakes in how the
file vault reads its file ([#19](https://github.com/aiconsultancy/subspace-bloodwork/pull/19)). Blood's checker does not look for such mistakes, and
neither does Rust's.

### Structured concurrency: partly

Two parts of the product use tasks: the ACP engine ([#49](https://github.com/aiconsultancy/subspace-bloodwork/pull/49)), and the MCP server
([#53](https://github.com/aiconsultancy/subspace-bloodwork/pull/53), [#54](https://github.com/aiconsultancy/subspace-bloodwork/pull/54), [#56](https://github.com/aiconsultancy/subspace-bloodwork/pull/56)).

- **Used and tested**: one scope starts a task for each agent process, waits for commands, reports
  and deadlines at the same time, and joins every task before it returns. The server has one task
  for all connections and up to 64 workers for the tools. A client that leaves cancels its call.
- **Under load**: the server ran for 15 minutes with slow, broken and dropped clients beside the
  normal ones. No request failed, and the open files were back at 7 at the end.
- **The compiler stopped mistakes** before they ran: a service that is not safe to share cannot go
  into a task (`worker_violation`).
- **Not used**: `race`, and a block with a time limit. The port has no evidence for these.
- **A real agent** ran on it in an automated check, with Stop, a crash and a restart
  ([#69](https://github.com/aiconsultancy/subspace-bloodwork/pull/69)).
- **Not tried**: many agents at the same time.
- **A gap**: `std` cannot wait for both pipes of a child process, so each idle agent task wakes
  50 times a second.
- **A limit**: `std.sys.Env` and the credential stores are not shareable between tasks, so each
  task needs its own layer over a shared lock ([#38](https://github.com/aiconsultancy/subspace-bloodwork/pull/38)), or a copy of the environment
  ([#54](https://github.com/aiconsultancy/subspace-bloodwork/pull/54)).

### Compile-time generation, libraries and interface: partly

- `@derive(std.Json)` and `@derive(cli.Command)` do the work of `serde` and `clap`. A type with
  a field that must never be written needed its own `std.Json`
  ([#25](https://github.com/aiconsultancy/subspace-bloodwork/pull/25)).
- `http`, `regex`, `cli` and `ui` replaced Rust crates. A program compared the redaction with
  `regex` to the original Rust code: 18,000 results were the same
  ([#34](https://github.com/aiconsultancy/subspace-bloodwork/pull/34)).
- `bsqlite` needed most work. The port has its own index, ranking and excerpts
  ([#23](https://github.com/aiconsultancy/subspace-bloodwork/pull/23)).
- Blood's `mcp` library handles the versions of that protocol. The official TypeScript clients
  worked with the port's server over standard input, HTTP and a relay ([#53](https://github.com/aiconsultancy/subspace-bloodwork/pull/53), [#56](https://github.com/aiconsultancy/subspace-bloodwork/pull/56)).
- **Secrets**: Blood's `ui.desktop` has a binding for the macOS Keychain. `services` may not use
  `ui` in this repository, so the port has no layer for it. For Linux the port wrote its own
  binding, in C, to the system library libsecret ([#59](https://github.com/aiconsultancy/subspace-bloodwork/pull/59)). `std` has no D-Bus client and no
  public AES-CBC, so the way without C needs our own cryptography. The binding is a package of its
  own, because each package between a program and native code must allow it. No app uses it yet.
  CI tests it with a real GNOME Keyring since [#60](https://github.com/aiconsultancy/subspace-bloodwork/pull/60). One defect of libsecret stays: if the keyring
  ends while its prompt is open, the call never returns ([#63](https://github.com/aiconsultancy/subspace-bloodwork/pull/63)). Windows has none.
- The demo ran in a live Wayland window, from the keyboard only ([#31](https://github.com/aiconsultancy/subspace-bloodwork/pull/31)). `ui` tests replay input
  without a window. Of the 210 source components, 74 were available, 118 were to port and 18 were
  blocked when they were counted ([#24](https://github.com/aiconsultancy/subspace-bloodwork/pull/24)). On macOS the demo was drawn without a window. No run on
  Windows.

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
- **There is no column for Rust.** The source asks for Rust 1.100, and this computer has 1.99.
  The load test later built one crate with 1.99, so a comparison is possible for a part of the
  source. Nobody made one.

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

### The server under load

The MCP server of the port ([#56](https://github.com/aiconsultancy/subspace-bloodwork/pull/56)) and the Rust original, with the same two small tools, on one
computer. [load-test.json](load-test.json) has the reviewed numbers and the method.

- **The computer was shared.** The load generator ran on it too, and other work kept it busy. Each
  short case ran one time, for 10 or 15 seconds.
- **Rust has two columns.** As it is, Rust does not set `TCP_NODELAY`, and many answers wait
  40 ms. That is a missing setting and not a property of the language, so the third column has it
  set.
- Both servers allow 60 requests each minute. The test raised that limit, so these are limits of
  the programs and not what a user of the app gets.

| Requests per second (p50 / p99, ms) | Blood | Rust as it is | Rust with `TCP_NODELAY` |
| --- | --- | --- | --- |
| List the tools, 1 client | **21,429** (0.04 / 0.10) | 149 (0.13 / 42) | 13,571 (0.07 / 0.14) |
| List the tools, 64 clients | 33,205 (1.7 / 4.5) | 12,602 (0.10 / 42) | **114,553** (0.49 / 1.5) |
| Call a small tool, 1 client | 7,911 (0.11 / 0.27) | **9,873** (0.07 / 0.14) | 9,518 (0.09 / 0.27) |
| Call a small tool, 64 clients | 14,933 (3.7 / 12) | 44,964 (0.11 / 41) | **110,655** (0.53 / 1.6) |
| Call a tool that takes 20 ms, 256 clients | 3,178 (80 / 83) | 11,506 (21 / 61) | **12,394** (20 / 23) |
| Return 1 MiB, 8 clients | 173 (43 / 84) | 452 (11 / 56) | **769** (8.7 / 16) |

- **Peak throughput: Rust wins clearly.** At 64 clients it had 3.4 times the lists and 7.4 times the
  tool calls. It used about 9 cores for that. In Blood one task reads all requests, so the server
  stays at about one core and stops at about 40,000 lists each second.
- **One client: mixed.** Blood was faster for lists and slower for tool calls. A tool call opens a
  new connection each time, because Blood's `http` closes a streamed answer.
- **Processor time for each request: Blood is lower.** A list cost 21 to 34 µs in Blood and 75 to
  83 µs in Rust with `TCP_NODELAY`. For a tool call it was 68 to 94 µs and 84 to 106 µs.

**The long run**: 2,000 requests each second, with slow, broken and dropped clients beside them.
Five percent of the calls take 20 ms on purpose, which sets p95 and p99.

| | Blood, 15 minutes | Rust as it is, 10 minutes |
| --- | --- | --- |
| Requests that failed | 0 of 1,800,000 | 0 of 1,200,000 |
| p50 / p95 / p99 / longest, ms | 1.3 / 21 / 22 / 430 | 1.4 / 43 / 63 / 209 |
| Memory: start, highest, after a rest, MiB | 3.5, 171, 41 | 6, 336, 152 |
| Open files: start, highest, end | 7, 188, 7 | 10, 126, 10 |
| Cores used, mean | 0.21 | 0.36 |

Blood's memory went up and down between 39 and 125 MiB in the samples of each second, with no upward trend. After
the load it stayed at 41 MiB. Fifteen minutes can hide a slow leak.

**What failed, in Blood's server:**

1. **Silent clients lock out the others. Still open.** With 1,100 connections that sent nothing,
   11,598 of 14,000 normal requests failed, until the time limit of 60 seconds closed the silent
   ones. The limit was 1,024 connections then. [#61](https://github.com/aiconsultancy/subspace-bloodwork/pull/61) raised it to 2,048, so it now takes more
   of them, and the weakness is the same. The Rust server answered each request in this test.
2. **Slow readers are not cut off. Still open.** 100 clients that read slowly were all still
   connected after 75 seconds, and each keeps its answer in memory. Clients that *send* slowly are
   closed after 60 seconds.
3. **One task reads all requests. Still open.** Ten requests of 3 MiB at the same time hold up
   everybody for about 0.2 seconds ([README](../../host/mcp/README.md#limits-under-load)).
4. **Waits of 1 to 4 seconds with 1,000 clients. Fixed in [#61](https://github.com/aiconsultancy/subspace-bloodwork/pull/61).** The queue for new connections
   had 128 places, the default of Blood. The p99 went from 1,050 ms to between 85 and 97 ms.

33 kinds of broken requests, 10 times each, and 20,000 dropped connections did not crash it.

**Not tested**: TLS in the server, a proxy in front, other computers, and public traffic. The long run used the
build before [#61](https://github.com/aiconsultancy/subspace-bloodwork/pull/61), which changed two limits.

### Text that streams into a window

The Chat Space of the demo ([#55](https://github.com/aiconsultancy/subspace-bloodwork/pull/55), [#64](https://github.com/aiconsultancy/subspace-bloodwork/pull/64)) with a **scripted** agent, at 60 Hz in a compositor
without a screen. [docs/chat.md](../chat.md#does-the-window-stay-responsive) has the method and all
runs. These numbers are of [#64](https://github.com/aiconsultancy/subspace-bloodwork/pull/64).

| 77 typed keys | Input delay p50 / p95 / longest | Frame time p50 / p95 / longest |
| --- | --- | --- |
| Nothing streams | 1.0 / 1.1 / 3.9 ms | one frame for each key |
| 24 characters each 5 ms | 9.5 / 17.2 / 17.6 ms | 16.7 / 16.8 / 17.8 ms |
| 370 characters each millisecond | 9.3 / 16.8 / 17.2 ms | 16.7 / 16.8 / 18.0 ms |
| 40 MB as fast as the agent can | 30 / 87 / 188 ms | 52 / 121 / 193 ms |
| 4,000 KiB in the transcript, nothing streams | 5.2 / 9.7 / 13.7 ms | one frame for each key |

- **At any speed that a model reaches, typing stays smooth.** A flood of megabytes slows it down. In
  one of 13 runs at the slow speed, one frame came after 127 ms, and nobody knows why.
- **It needed work.** `ui` lays out and paints each node of a scroll container, also far outside the
  window. With 400 KiB in the transcript and all of it drawn, the delay was 33 / 54 / 63 ms. The app
  now draws only the parts near the window.
- **The engine used a full core**, because it copied the message for each piece. 4,000 KiB took 22
  to 40 seconds, and takes about one second since [#58](https://github.com/aiconsultancy/subspace-bloodwork/pull/58).
- **Limits of the text**: one style in a paragraph, so bold and italic are lost and links cannot be
  opened. The text cannot be selected, and the message field has one line.

## With real systems

### A real agent in the window

[#69](https://github.com/aiconsultancy/subspace-bloodwork/pull/69) ran the 14 steps of [docs/chat.md](../chat.md#use-a-real-agent) with `opencode acp` 2.3.0
and one low-cost model. **An agent did the check, in a sandbox. No person used or saw the app.**

- 21 messages gave 26 requests for approval. No action ran without a card.
- The 9 commands that were allowed are the 9 that ran, byte for byte. None of the 5 others ran. The
  changed files were as shown.
- OpenCode was set to ask for each action. By default it does most of them without asking, and then no
  card can appear.
- **The first run failed at one step**: Reconnect opened an empty chat. It also showed that a card
  did not name the tool, that the chat did not keep what ran, and that a request of a subagent left no
  trace. All of this is fixed, and the steps pass.
- **Still open**: a subagent can ask without the name of its tool, its report shows only after a
  restart, and the port drops the kind of an action that OpenCode sends.

The scripted agent and 280 tests had not shown these defects. A real program did, in one afternoon.

### GitHub and TLS

[#66](https://github.com/aiconsultancy/subspace-bloodwork/pull/66) read a public repository with `clients/github` and compared each answer with `gh api`. A
person starts this script, and CI does not. All 38 checks passed in the last of four runs.

- **Tried**: the repository, 60 pull requests in 3 pages, checks, and 91 files through Git. Also a
  wrong token, a missing repository and a wrong host name.
- **TLS as a client**: it accepted the right certificate and refused 8 kinds of bad ones, and a server
  with only TLS 1.2. The server got no request in these cases. The same cases passed on macOS.
- **One surprise**: GitHub's link to the next page has another form than the tests had. The client
  already followed it.
- **Not tried**: a write, a private repository, a rate limit, a proxy, and a server error. TLS in a
  server was not tested. **Blood's TLS stays unaudited, and does not check if a certificate was
  revoked.** A list of cases that pass is not an audit.

### macOS

[#68](https://github.com/aiconsultancy/subspace-bloodwork/pull/68) ran the workspace on hosted Apple silicon machines with macOS 15 and 26.
[docs/macos.md](../macos.md) has the runs.

- **No program code had to change**, only tests. The checks, 1,474 tests and the build pass, and 18
  scenes draw without a window, with the same picture on both versions.
- **20 of the 1,474 tests do nothing there**, because they need a Linux keyring. So 1,454 tested
  something.
- **The first run had 1 failure and 27 skipped tests.** `@target(os: "linux")` was there to leave out
  Windows, and left out macOS too. The run did not fail for that, and only the count of skipped tests
  showed it.
- **Not tried**: a live window, real input, the prompt of the Keychain, VoiceOver, a signed app, and an
  Intel Mac. The port has no store for secrets on macOS. Nothing ran on Windows.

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
| Two mistakes in how the file vault reads its file | [#19](https://github.com/aiconsultancy/subspace-bloodwork/pull/19) |
| 380 lines copied the sort of a script engine that the app does not use | [#27](https://github.com/aiconsultancy/subspace-bloodwork/pull/27) |
| A ported test passed without the code that it tests | [#31](https://github.com/aiconsultancy/subspace-bloodwork/pull/31) |
| `gh_token` in lower case passed a filter on Windows | [#38](https://github.com/aiconsultancy/subspace-bloodwork/pull/38) |
| The first approval card did not show each request in full | [#57](https://github.com/aiconsultancy/subspace-bloodwork/pull/57) |
| A card that waited behind another one could be allowed as soon as it came on the screen | [#64](https://github.com/aiconsultancy/subspace-bloodwork/pull/64) |

**A check that passes is not a build that passes.** In [#53](https://github.com/aiconsultancy/subspace-bloodwork/pull/53), `blood check` accepted a loop in
`host/mcp/stdio.blood`, and `blood test` then refused the 15 tests that use it, with the ownership
error `UseUninit` from a later stage. The loop had to be written in another way. The [friction log](friction.md#language-and-compiler)
has two more cases. So run the tests of a package, and not only its check.

**A test that passes is not a test that checked something.** 17 of the 19 keyring tests passed in
CI without the tools that they need ([#60](https://github.com/aiconsultancy/subspace-bloodwork/pull/60)). They now fail there when a tool is missing. This was our
mistake and not one of Blood. On macOS, 27 tests were left out and the run still passed
([#68](https://github.com/aiconsultancy/subspace-bloodwork/pull/68)). So read the number of skipped tests, and not only the result.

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
| A small internal tool | **Yes, with limits** | `port-check` is one: 1,300 lines, used in each pull request. `github-read` is another, and it reads the real GitHub. Fast checks, one file to copy, typed arguments and JSON, and the same code for Linux and macOS. Pin the version, and expect to rewrite parts at each update | One update to a newer release, with its cost measured |
| A service on one computer | **Yes, with limits** | The MCP server ran 15 minutes under load without a failed request, with little memory and processor time. Set your own limits for connections and time. A client that stays silent can lock out others | A week of real use, and a fix for silent and slow clients |
| A public service | **No** | TLS is unaudited, and it was tested only as a client. Blood's authors say to put another server in front, and nobody tested that. Silent clients can lock out others, and one task reads all requests | A test behind a proxy from another computer, and limits for each client |
| A desktop app | **Not yet.** A trial by one person on Linux is reasonable | It worked with a real agent in an automated check, and typing stays smooth. But no person has used it. Text has one style in a paragraph. On Linux there is no screen reader support, no input method, no right-click and no file dialog. On macOS nobody saw a live window, and a sign-in cannot be kept | A week of daily use by a person, a live window on a Mac, and the missing parts of `ui` |
| A production app with user data | **No** | Pre-alpha, no compatibility before 1.0, unaudited cryptography, a checker with known gaps, secrets on Linux only, no private files on Windows, and deleted text can stay in a database file | An audit of TLS, a stable release, and a store for secrets on each system. The first two depend on upstream, which takes no outside pull requests |

In the seven service crates, 503 of 516 Rust tests are ported, and 13 are dropped with a reason in
a README.

## What is not known, and what would answer it

The five pieces of work that this page first asked for are done, except the update of Blood. The
crates that are complete have 41,720 of the 236,328 Rust lines in scope, which is 18%. More of the port
would mostly repeat what is known.

| # | Work | State | Answers |
| --- | --- | --- | --- |
| 1 | A person uses the chat for a week, for real work | Not started. [docs/chat.md](../chat.md#use-a-real-agent) has the steps | Whether it is a good app, and what a check by an agent misses |
| 2 | The next release of Blood, with the cost counted | No release after 0.0.23 exists yet. The [plan](update-plan.md) is ready | The cost of a language that changes |
| 3 | A live window on a Mac, with a store for secrets | Not started | Whether one app can serve both systems |
| 4 | The server behind a proxy, from another computer | Not started. Only needed for a public service | Whether Blood can be a public service |

**Numbers 1 and 2 decide most.** Number 1 needs a person, and number 2 needs a release.

One day of work by agents cannot show how the code is to maintain, what later updates break, or how
people read it after some months. The [conclusion](README.md#conclusion) says more about this.
