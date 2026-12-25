# Agent instructions for Subspace Bloodwork

This repository is a port of the Rust workspace `subspace-framework` to Blood.
The source is commit `411dc5ea`, under Apache-2.0. Never read or copy from
`subspace-internal` or `subspace-archive`.

**Before you script a step that could come up again, look for a suco ability:**
`.agents/suco list`, then `.agents/suco run <name> --input '<json>'`. If none fits,
ask the suco lead for one. [docs/suco.md](docs/suco.md) has commands to copy.

## Layout

One Blood package replaces one Rust crate, at the same path. The package name is
the crate name without `subspace-`. The namespace is the same with `_` for `-`:
`subspace-agent-tools` in `services/agent-tools` is the package `agent-tools` in
`services/agent-tools`, with `namespace agent_tools`.

| Folder | Holds |
| --- | --- |
| `services/` | Domain logic with no user interface |
| `clients/` | Clients for remote services |
| `board-kit/` | Shared interface components for Spaces |
| `runtimes/` | Agent runtimes |
| `host/` | The app shell |
| `spaces/` | Spaces, one folder each |
| `apps/` | Programs and repository tools |
| `.agents/abilities/` | Abilities for suco; not Blood packages |
| `site/`, `docs/` | GitHub Pages source; documentation |

`workspace.blood` finds each package by folder. Do not edit it to add one.

Vendored `gpui-base` and `markdown` are not ported. Use Blood's `ui` and `md`.

## Scope

The owner deferred some framework features that are off by default, on 25 December
2026. Do not start them. Work that is already merged stays. Chat supports ACP only.

| Deferred | Extent |
| --- | --- |
| `host/report-issue` | The whole crate, an off-by-default build feature, and its hooks in `host/app` |
| `services/search-onnx` | The whole crate, an off-by-default build feature |
| The Copilot engine and its SDK | A part of `runtimes/agent`, `host/chat` and the Settings in `host/app`; an off-by-default build feature. The notes in `parity.json` say which files |
| The Pi engine | A part of the same three packages. Pi can come later through an ACP shim |
| More samples in `spaces/component-gallery` | An off-by-default build feature |
| New work that serves only the Copilot Agents Space | The Copilot task modules in `services/core` are merged and stay |

Everything else is active, also where it is off by default: `runtimes/agent` and
`host/chat` with the ACP engine, the chat panel in `host/app`, all of
`host/mcp`, `gpu_view` in `board-kit/dashboard`, and `capture` in `host/app`.

Port `runtimes/agent` and `host/chat` as the Rust build without the `copilot`
feature, and without Pi. Do not skip all of `runtimes/agent/src/runtime/pi`: ACP uses
`library.rs`; `command_chat`, `command_error` and `restored_active` in `protocol.rs`;
and `write_executable` in `fixture_tests.rs`.

`copilot_only.rs` in `host/chat` is active in spite of its name: it has the messages
that a build without Copilot shows.

`host/board-command` needs `Board`, `served_catalog`, `GroupedCatalog` and
`GroupKind` from `host/mcp`. One of its tests also needs `ToolServer` and `Identity`.

## Layer rules

These come from the Rust `AGENTS.md`. They cover `deps` and `test_deps`, and
`port-check architecture` enforces them.

- List each package that your source uses in `deps`, or in `test_deps` when only
  tests use it. Blood 0.0.23 does not refuse an undeclared package of the same
  workspace, so `blood check` passes without the entry; `port-check` fails.
- Each file starts with the namespace of its package.

- `services` may depend only on `services`.
- `clients` may depend on `clients` and `services`.
- `board-kit` may depend on `board-kit` and `services`.
- `runtimes` may depend on `runtimes`, `board-kit`, `services` and `clients`.
- `host` may depend on `host`, `board-kit`, `services`, `runtimes` and `clients`.
- `spaces` may depend on `board-kit`, `services`, `runtimes`, `clients` and
  their own packages, not on `host` or another Space.
- `clients/test-support` is a test dependency only.
- `apps` may depend on any package except another app. Nothing depends on an app.
- `account`, `agent-model`, `agent-tools`, `contracts`, `core`, `search` and `web` do
  not depend on `ui`.
- `agent` stays in `runtimes/agent`, and `search-ui` in `host/search-ui`.
- No path dependency leaves this repository.

## Interface rules

`port-check architecture` enforces these too. Test files are exempt from the first
three.

- Only `board-kit/dashboard` builds a switch. Others use `dashboard.toggle_row`, not
  `ui.kit.switch`, `v.toggle` or `v.describe_switch`.
- Only `board-kit/dashboard` builds a button that shows just an icon. Others use
  `dashboard.icon_button`, which needs a label. A character such as `×` in a button
  label is an icon too.
- `host` does not test for a Space by its id. The Space declares what differs.
- `host` holds no copy of a Space's artwork, as a file or as SVG text in source.
- The search view stays in `host/search-ui`; the board kit does not define one.

## Commands

```sh
export PATH="$HOME/.blood/bin:$PATH"
blood test services/product   # inner loop
blood check                   # this and the next five are what CI runs
blood lint
blood test
blood run port_check.main -- parity
blood run port_check.main -- architecture
blood run port_check.main -- evaluation
```

`blood lint` exits 1 on a warning. Fix the code; do not add an `allow` entry.

`package.lock` is one file for the workspace. After you add an external
dependency, run `blood pkg lock`. On a merge conflict in the lock, take either
side and run `blood pkg lock` again. Commit the result.

## parity.json

`parity.json` records how far the port of each crate is. The site and the
documentation read it. Change the crate's entry in the same pull request as its
package:

- `status` is `todo`, `partial`, `ported`, `replaced`, `dropped` or `deferred`.
- `deferred` means not ported by choice, for now. It is no claim of parity: the crate
  has no package. `port-check` gives the full total and the active total, which
  leaves deferred crates out. Quote both, so a smaller scope does not look like
  progress. For a deferred part of a crate, use the note; its counts stay.
- `rust_tests` is the number of test functions in the crate, also those behind a
  build feature or for another platform. Tests in `examples/` do not count, because
  Cargo builds them and does not run them.
- `ported_tests` is the number of Rust tests that have a Blood test with the same
  name. Extra Blood tests do not count. A name does not show that the assertions
  are the same: compare them in review, and say this where you use the number.
- `note` gives the reason. Each status except `todo` and a complete `ported`
  needs one.
- `vendored` holds copies of other projects: `vendor/*`, and each folder in a
  `vendor` folder of a crate. Neither the totals nor the crate that holds a copy
  count it. A copy is `replaced` only when its note names a confirmed Blood
  replacement; until then it is `todo`.

`port-check parity` fails when a claim and the packages disagree. With a checkout
of the Rust source it also checks the numbers and lists the tests still to port:

```sh
blood run port_check.main -- parity --source /path/to/subspace-framework
```

## Port rules

1. Read the Rust module and its tests before you write Blood.
2. Do not invent behaviour. Port what the Rust code does, with the same error
   text, JSON names, file names and limits.
3. Title a ported test with the Rust test name, `_` replaced by a space:
   `fn stable_names_are_unchanged` becomes `test "stable names are unchanged"`.
   `port-check` matches the two lists. When two modules of a crate use one name,
   add the module: `test "round trips (links)"`. Extra tests may have any other
   title.
4. Keep every assertion of a ported test. If one cannot apply, say why in the
   package README.
5. Record each deliberate difference from Rust in the package README.
6. Never report a test as ported when it is skipped or has no assertion.
7. Use fictional values in tests, such as `example-org/example-app`.
8. Never commit a secret, a token or a copied API response.

## From Rust to Blood

| Rust | Blood |
| --- | --- |
| `ProductError` in `subspace-product` | `product.Error`: drop the crate name |
| `parse_identity(s) -> Result<Identity, E>` | `Identity.parse(s) -> Identity fails { Error }` |
| `thiserror` messages | `impl std.Show for Error` |
| `OnceLock`, `static`, thread locals | a `service` with a `layer` that holds the state |
| A trait object | an `enum`, or a `service` with one `layer` for each case |
| Reads of the environment, clock, files | `needs { std.sys.Env }`, `Clock`, `Fs` |
| `Arc<Mutex<T>>` | `Shared<Mutex<T>>`, which is linear |
| `PathBuf` | `std.path.OsPath` |
| `BTreeMap` / insertion-ordered map | `std.BTreeMap` / `std.OrderedMap` |
| A map with keys from outside | `std.SecureMap` or `std.BTreeMap`; `Map` can be flooded |
| `serde` derive | `@derive(std.Json)`, `@std.Json(..)` |
| `serde_json::Value` | `std.json.Value`, only when the shape is open |
| `test-support` feature | a `<package>.fixture` namespace in the same package |
| `option_env!`, `cfg!(debug_assertions)` | no equivalent; take the value as a parameter |

Before you write a helper, look for it: `blood guide std`,
`blood map --sig 'std.text.*'`, `blood guide packages`.

## Blood idioms

- Follow `blood guide style` and `blood guide naming`. `blood-lint.json` turns
  the naming rules on.
- Write `pub` or `priv` on every item. A bare item is public today.
- Keep logic pure. Put `provide` only in `main` and in tests.
- Set `caps` in every `package.blood`. Pure packages use `caps: []`. A function
  can still declare `needs`; its caller provides the service.
- Give external dependencies `source: .Blood` and their own `caps`. Name a
  workspace member with `Dep { name: "product" }`.
- Put tests in `<file>_tests.blood` beside the file they test.
- Add a `///` comment only for a contract the signature does not show.
- Mark a deliberate simplification with `greybeard:` and state its limit.

## Traps found in this port

- `str.trim` cuts ASCII white space only. Rust's `trim` is Unicode; use
  `std.text.is_whitespace` when input can hold other text.
- `let xs = [a, b]` is an array. Write `let xs: Vec<T> = [a, b]` to pass it as a
  `Vec<T>`.
- A `view str` from a method, given straight to a `std.text` function that
  returns `str`, can fail with `view_escapes`. Add `.to_owned()` to the
  argument.
- A `let` step in a `layer` refuses a struct literal inside its call
  (`layer_step`). Build the state in a helper function.
- `@target(os: "linux")` skips a test on macOS without a failure. To leave out only
  Windows, write `@target(os: "linux", os: "macos")`.
- An uncaught failure in `main` prints only the type name. Catch it and print
  `$e` in a program people run.
- An enum variant's default is `@std.Default(default)`.

## Git

- Use one worktree for each branch, beside this folder. Never commit on `main`.
- Use conventional commits. The author must be a GitHub noreply address.
- A pull request states what changed, the exact commands run with their results,
  and the known gaps. Add an image when the change is visible. Never invent
  output.
- Squash-merge when the checks pass.
