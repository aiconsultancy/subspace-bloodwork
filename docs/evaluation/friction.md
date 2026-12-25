# Friction log

What got in the way of this port, in Blood 0.0.23. The entries come from merged pull
requests, package READMEs and the session logs of the agents, up to 25 December 2026.
[blood.md](blood.md) uses them for its verdicts. [docs/suco.md](../suco.md) has the
friction found in suco.

- **High**: a product feature is missing or a promise of the source is lost.
- **Medium**: a workaround costs code or time in more than one place.
- **Low**: a surprise with a short fix.

"Upstream" is an issue of `anomalyco/blood`, read on 25 December 2026. "None found" means
that a search of the 2,446 issue titles found none. Nobody opened an issue for this log.

## Missing from the platform

| What | Severity | Workaround and its cost | Seen in | Upstream |
| --- | --- | --- | --- | --- |
| No binding for the macOS Keychain, Windows Credential Manager or the Linux Secret Service | High | None. `Keychain.Unavailable` fails each operation, so a release build cannot keep a sign-in | [#19][19], [#38][38] | [#351][u351], open, for Windows in `ui.desktop` only |
| Cryptography and TLS are unaudited. TLS 1.3 only, no check of revocation | High | None. Each README that uses TLS has a warning | [#10][10], [#35][35] | [#1815][u1815] (OCSP) and [#177][u177] (TLS 1.2), open |
| No way to limit a file to its owner on Windows | High for Windows | The functions fail closed. The state, config, settings, log and token files cannot be written there | [#12][12], [#26][26], [#36][36] | None found |
| `http.Client` has no proxy support | Medium | None. On a network that needs a proxy, the GitHub client cannot connect | [#35][35], [#38][38] | None found |
| `http.Client` connects over IPv4 only | Medium | None | [#10][10] | None found |
| No wait for both pipes of a child process | Medium | Each idle agent task wakes 50 times a second to look for lines to write | [#49][49] | None found |
| A DNS lookup has no deadline and cannot be cancelled | Medium | None. A slow resolver can pass the limit of 10 seconds of a web read | [#10][10] | [#490][u490], open |
| FTS5 of `bsqlite` has no `bm25()`, `snippet()` or `OR`, and no index for prefixes | Medium | Tables, ranking and excerpts written in Blood | [#23][23] | [#4253][u4253] and [#2080][u2080], open, for `OR` and prefixes |
| `bsqlite` has no `secure_delete` and no auto-vacuum | High for private data | `VACUUM` after `clear`. Deleted text can stay in the file until the next one | [#23][23] | [#3270][u3270], open, for auto-vacuum |
| No user database lookup (`getpwuid_r`) | Low | Reads `/etc/passwd`. Accounts of a directory service get the default shell | [#14][14] | [#2299][u2299], open |
| No public Unicode normalization (NFKD) | Low | A table for the common ranges | [#6][6] | None found |

## Language and compiler

| What | Severity | Workaround and its cost | Seen in | Upstream |
| --- | --- | --- | --- | --- |
| `blood check` accepts a workspace package that `deps` does not list | Medium | `port-check architecture` finds it. About 160 lines of Blood check this and the layer rules | [#18][18] | [#3093][u3093], open |
| A generic type that contains itself passes `check` and does not build | Medium | Another design for the type | [#17][17] | [#700][u700], open |
| A test that uses only `MemFs` or another simulated service runs again each time | Medium | None. In `services/core`, 153 tests that name `MemFs` and no real service were never cached | [Measurements](blood.md#the-edit-loop) | [#2345][u2345], open |
| No `include_str!`, no variable at compile time and no way to detect a debug build | Medium | Templates are string constants. Callers pass `debug_build` as a parameter | [#2][2], [#19][19], [#35][35] | None found |
| No trait objects | Medium | An `enum`, or a `service` with a layer for each case. `docs/space-contract.md` and the README of `agent-tools` explain the two designs | [#17][17], [#40][40] | By design |
| `std.sys.Env` and the port's stores are not shareable between tasks | Medium | Each task provides its own layer over a `Shared<Mutex<..>>` | [#38][38], [#45][45] | [#5610][u5610], open, for `with_timeout` |
| `view_escapes` refuses a borrowed part of a value that looks safe | Medium | `.clone()` or `.to_owned()`. See [how agents write Blood](blood.md#how-agents-write-blood) | Session logs | [#2417][u2417], [#1610][u1610], [#2238][u2238], open |
| `std.BTreeMap` and `std.OrderedMap` have no `std.Json` | Low | `Map`, or a list | [#42][42] | None found |
| `let xs = [a, b]` is an array, not a `Vec` | Low | A type on the `let` | [AGENTS.md](../../AGENTS.md#traps-found-in-this-port) | None found |
| `str.trim` cuts ASCII white space only | Low | `core.text.trim`. It caused one failed test | [#6][6] | [#376][u376], open |
| An uncaught failure in `main` prints only the name of its type | Low | Catch it in `main` | [AGENTS.md](../../AGENTS.md#traps-found-in-this-port) | [#2652][u2652], open |
| A bare item is public | Low | Lint rules, and `priv` on each item | [AGENTS.md](../../AGENTS.md#blood-idioms) | None found |

## The `ui` package

| What | Severity | Workaround and its cost | Seen in | Upstream |
| --- | --- | --- | --- | --- |
| `ui` does not build on Linux as a fetched package when the desktop headers are present | High for Linux | A Clang wrapper, a script and a page of set-up. Without `BLOOD_CC`, 78 of 886 tests were refused | [#1][1] | [#229][u229], open |
| One paragraph has one text style. No selection of text outside a field | High for chat | None. It blocks 6 of the 210 source components, one of them the Markdown editor | [#24][24] | [#3273][u3273], open |
| No right-click, dropped files, file dialogs or external textures on Linux | Medium | None. Each blocks one component | [#24][24] | [#171][u171] and [#420][u420], open. None found for right-click and dropped files |
| No screen reader support on Linux | High for a public app | None | [#24][24] | [#173][u173], open |
| No input method on Wayland | High for some languages | None | Report of the UI lead | [#174][u174], open |
| `ui.kit` accepts only its own light and dark palettes | Medium | `dashboard` has its own buttons, rows, toggles and choices | [#17][17] | [#2278][u2278], closed on 23 December. #17 still found the limit in 0.0.23 |
| Tab reaches only controls in view | Medium | A `Reveal` event. `shell.run` uses two functions that Blood documents as internal | [#24][24] | [#3949][u3949], open, for fields |
| No masked text field | Medium | None. It blocks the field for secrets | [#24][24] | None found |

## The cost of being early

- Blood gives no backward compatibility before 1.0. The repository was created on
  12 December 2026. It had five releases from 22 to 25 December, and 1,666 open issues of
  2,446 on 25 December.
- This port stayed on 0.0.23, which came out one hour before the port began. So the cost of
  an update is not known.
- Upstream takes no outside pull requests, so a fix waits for the maintainers.
- One check of a pull request failed because GitHub answered 503 to the download of the
  installer ([#27][27]). It passed on the second try.

[1]: https://github.com/aiconsultancy/subspace-bloodwork/pull/1
[2]: https://github.com/aiconsultancy/subspace-bloodwork/pull/2
[6]: https://github.com/aiconsultancy/subspace-bloodwork/pull/6
[10]: https://github.com/aiconsultancy/subspace-bloodwork/pull/10
[12]: https://github.com/aiconsultancy/subspace-bloodwork/pull/12
[14]: https://github.com/aiconsultancy/subspace-bloodwork/pull/14
[17]: https://github.com/aiconsultancy/subspace-bloodwork/pull/17
[18]: https://github.com/aiconsultancy/subspace-bloodwork/pull/18
[19]: https://github.com/aiconsultancy/subspace-bloodwork/pull/19
[23]: https://github.com/aiconsultancy/subspace-bloodwork/pull/23
[24]: https://github.com/aiconsultancy/subspace-bloodwork/pull/24
[26]: https://github.com/aiconsultancy/subspace-bloodwork/pull/26
[27]: https://github.com/aiconsultancy/subspace-bloodwork/pull/27
[35]: https://github.com/aiconsultancy/subspace-bloodwork/pull/35
[36]: https://github.com/aiconsultancy/subspace-bloodwork/pull/36
[38]: https://github.com/aiconsultancy/subspace-bloodwork/pull/38
[40]: https://github.com/aiconsultancy/subspace-bloodwork/pull/40
[42]: https://github.com/aiconsultancy/subspace-bloodwork/pull/42
[45]: https://github.com/aiconsultancy/subspace-bloodwork/pull/45
[49]: https://github.com/aiconsultancy/subspace-bloodwork/pull/49
[u351]: https://github.com/anomalyco/blood/issues/351
[u1815]: https://github.com/anomalyco/blood/issues/1815
[u177]: https://github.com/anomalyco/blood/issues/177
[u490]: https://github.com/anomalyco/blood/issues/490
[u4253]: https://github.com/anomalyco/blood/issues/4253
[u2080]: https://github.com/anomalyco/blood/issues/2080
[u3270]: https://github.com/anomalyco/blood/issues/3270
[u2299]: https://github.com/anomalyco/blood/issues/2299
[u3093]: https://github.com/anomalyco/blood/issues/3093
[u700]: https://github.com/anomalyco/blood/issues/700
[u2345]: https://github.com/anomalyco/blood/issues/2345
[u5610]: https://github.com/anomalyco/blood/issues/5610
[u2417]: https://github.com/anomalyco/blood/issues/2417
[u1610]: https://github.com/anomalyco/blood/issues/1610
[u2238]: https://github.com/anomalyco/blood/issues/2238
[u376]: https://github.com/anomalyco/blood/issues/376
[u2652]: https://github.com/anomalyco/blood/issues/2652
[u229]: https://github.com/anomalyco/blood/issues/229
[u3273]: https://github.com/anomalyco/blood/issues/3273
[u171]: https://github.com/anomalyco/blood/issues/171
[u420]: https://github.com/anomalyco/blood/issues/420
[u173]: https://github.com/anomalyco/blood/issues/173
[u174]: https://github.com/anomalyco/blood/issues/174
[u2278]: https://github.com/anomalyco/blood/issues/2278
[u3949]: https://github.com/anomalyco/blood/issues/3949
