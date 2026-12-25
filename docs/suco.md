# Suco abilities for this port

[Suco](https://github.com/aiconsultancy/suco) is a library of abilities for
agents. An ability is a function with a checked input, output and list of errors.
`abilities/` in this repository has four of them. They do the work that each crate
of the port repeats: read the Rust crate, compare its tests with the Blood tests,
and run the Blood checks without two builds at the same time.

| Ability | Answers | Effect |
| --- | --- | --- |
| [`map-rust-crate`](#map-rust-crate) | What is in this Rust crate? | `reads` |
| [`check-port-parity`](#check-port-parity) | Which Rust tests does the port not have? | `reads` |
| [`blood-gate`](#blood-gate) | Do `check`, `lint` and `test` pass for these paths? | `writes` |
| [`port-status`](#port-status) | How far is the port of this crate? | `writes` |

`port-status` is a composite: it calls the other three. Only `blood-gate` starts
programs. It writes because Blood keeps its store in the workspace.

## Set up

Suco loads each ability in `~/.agents/abilities` when it starts, and **runs that
code with your rights**. These commands use a separate home folder, so your own
agents do not change:

```sh
export SUCO_PORT=/tmp/opencode/suco-port
export PATH="$HOME/.blood/bin:$PATH"
export RUST=/tmp/opencode/subspace/subspace-framework   # commit 411dc5ea
suco() {
  XDG_CACHE_HOME="${XDG_CACHE_HOME:-$HOME/.cache}" \
    SUCO_DATA="$SUCO_PORT/data" \
    HOME="$SUCO_PORT/home" \
    "$SUCO_PORT/suco/src/main.ts" "$@"
}
```

After the next step, `.agents/suco` does the same as this function, from the top of the
repository. You can write it in place of `suco` in each command below.

Do this one time for each machine. It needs Bun 1.5 or later:

```sh
mkdir -p "$SUCO_PORT/home" "$SUCO_PORT/data"
git clone https://github.com/aiconsultancy/suco "$SUCO_PORT/suco"
git -C "$SUCO_PORT/suco" checkout 1de2fb1
(cd "$SUCO_PORT/suco" && bun install --frozen-lockfile)
suco add aiconsultancy/subspace-bloodwork
```

Run the last line again to get a newer version of the abilities.

To give the abilities to all your agents, read the code in `abilities/`, then run
the same command with your own Suco and your own home folder:

```sh
/path/to/suco/src/main.ts add aiconsultancy/subspace-bloodwork
```

To remove one, delete its folder in `~/.agents/abilities`.

## Use

Run these in your worktree. A relative path starts at the current folder.

```sh
# Before you start: what is in the crate, and which crates does it need?
suco run map-rust-crate --input '{"source":"'$RUST'","crate":"services/web"}' |
  jq '{lines, tests: (.tests | length), internal, external}'

# While you work: the titles of the tests that are still to port.
suco run check-port-parity \
  --input '{"source":"'$RUST'","crate":"services/web","port":"."}' |
  jq -r '.missing[] | "\(.file):\(.line) \(.title)"'

# Only your modules, when several people port one crate.
suco run check-port-parity \
  --input '{"source":"'$RUST'","crate":"services/core","port":".","modules":["crate::search"]}'

# Before a commit.
suco run blood-gate --input '{"workspace":".","paths":["services/web"]}'

# For the pull request.
suco run port-status --input '{"source":"'$RUST'","crate":"services/web","port":"."}'
```

If an ability answers, the exit code is 0, also when the answer is "the tests
fail". In a script, look at the answer: `suco run blood-gate --input '..' | jq -e .ok`.
If an ability cannot answer, its error is JSON on stderr and the exit code is 1.

`suco show <ability>` prints the full contract.

## The abilities

### map-rust-crate

Input: `source`, the Rust workspace, and `crate`, a folder in it.

Output: `name`, `crate`, `lines`, `modules`, `items`, `tests`, `internal`,
`external`, `unresolved` and `unmapped`.

Errors: `CrateNotFound`, `ManifestInvalid`, `SourceUnreadable`.

It reads the source and does not build it. It starts at the library, the programs and
the integration tests, and follows `mod` and `#[path]`. So it finds only the files
that Cargo builds. `items` has the `pub` items of the library, with methods as
`Type::method`. `cfg` shows the conditions around a test or an item, so you can see
which tests are for one platform.

```json
{
  "module": "crate::tests",
  "name": "ssrf_address_table_is_blocked",
  "file": "src/tests.rs",
  "line": 42,
  "ignored": false
}
```

Limits:

- It does not see items or tests that a macro makes.
- It does not count tests in `examples/`, because `cargo test` does not run them.
- It does not count documentation tests.
- It says which modules are public. It does not follow `pub use` to find the public
  path of an item.

### check-port-parity

Input: `source`, `crate`, `port`, the Blood workspace, and two optional fields:
`package`, if its folder is not the same as `crate`, and `modules`, to look at a part
of the crate.

Output: `crate`, `package`, the counts `rust`, `blood` and `matched`, and the lists
`missing`, `dropped`, `skipped` and `extra`.

Errors: those of `map-rust-crate`, `PackageNotFound`, `ModuleNotFound`.

A Blood test matches a Rust test if its title has the same words. Capitals and
punctuation do not count: `keeps_the_users_order` matches `"keeps the user's order"`.
If two modules use one name, add the module, as `AGENTS.md` says:
`"keeps order (store disk)"` matches `keeps_order` in `crate::store::disk::tests`.

A test is `dropped`, and not `missing`, if the `README.md` of the package names it in
backticks. `AGENTS.md` asks for the reason there.

A match shows that a test with this name exists. It does not show that the test has
the same assertions. A person or an agent must still compare them.

### blood-gate

Input: `workspace` and `paths`. Optional: `steps`, any of `check`, `lint` and `test`;
`timeoutSeconds` for each step, 1800 if absent; and `lock`,
`/tmp/opencode/blood-build.lock` if absent.

Output: `ok`, and one object for each step that ran, with `ok`, `seconds`, counts and
the first five `diagnostics`.

Errors: `BloodUnavailable`, `BloodStopped`, `GateTimedOut`, `PathNotFound`.

It runs `flock --no-fork <lock> blood --json --all-errors <step> <paths>` with
`BLOOD_JOBS=2`. Other programs that lock the same file take turns with it. A failed
`check` ends the run, because `lint` and `test` would report the same mistakes.
`seconds` includes the wait for the lock. If a step takes too long, Blood stops and the
lock is free. This needs `flock`, which macOS does not have.

For a package with an unused variable and a test that fails, it gives:

```json
{
  "ok": false,
  "check": {
    "ok": true,
    "seconds": 2.062,
    "diagnostics": [],
    "errors": 0
  },
  "lint": {
    "ok": false,
    "seconds": 2.328,
    "diagnostics": [
      {
        "message": "unused_local: local binding `unused` is never read (bad.twice)",
        "file": "pkg/bad/lib.blood",
        "line": 4
      }
    ],
    "errors": 0,
    "warnings": 1,
    "advice": 0
  },
  "test": {
    "ok": false,
    "seconds": 13.438,
    "diagnostics": [
      {
        "message": "bad.is wrong: blood failure: assert failed in bad:bad.is wrong#9b6bdc88a0ab (pkg/bad/lib.blood:9)\n4 != 5",
        "file": "pkg/bad/lib.blood",
        "line": 9
      }
    ],
    "passed": 0,
    "failed": 1,
    "skipped": 0,
    "refused": 0
  }
}
```

### port-status

Input: that of `check-port-parity`, and `gate`. Set `gate` to `false` to get an answer
at once, without the lock.

Output: `state`, `crate`, `package`, the size of the Rust crate, the crates that it
`needs` and whether the port has them, the counts of `parity`, and the output of
`blood-gate`.

Errors: those of the other three, without `PackageNotFound`.

| `state` | Meaning |
| --- | --- |
| `not-started` | The port has no package for the crate |
| `failing` | `blood-gate` did not pass |
| `partial` | A Rust test is missing, or the Blood test has `@skip` |
| `no-rust-tests` | There is nothing to compare. Read the public items |
| `not-verified` | Like `complete`, but with `gate` set to `false` |
| `complete` | Each Rust test has a match or is dropped, and the gate passed |

This is `services/charts` at e383da8:

```json
{
  "state": "partial",
  "crate": "services/charts",
  "package": "services/charts",
  "rust": {
    "lines": 1247,
    "modules": 8,
    "items": 28,
    "tests": 20
  },
  "needs": [],
  "parity": {
    "blood": 19,
    "matched": 15,
    "missing": 5,
    "dropped": 0,
    "skipped": 0,
    "extra": 4,
    "next": [
      "flint compiles a stacked bar chart into a chart model",
      "quickjs and node compile the same chart",
      "flints private keys go before the conversion",
      "a chart that never finishes is stopped at the deadline",
      "a chart flint rejects reports what it said"
    ]
  },
  "gate": {
    "ok": true,
    "check": {
      "ok": true,
      "seconds": 2.56,
      "diagnostics": [],
      "errors": 0
    },
    "lint": {
      "ok": true,
      "seconds": 2.042,
      "diagnostics": [],
      "errors": 0,
      "warnings": 0,
      "advice": 0
    },
    "test": {
      "ok": true,
      "seconds": 10.53,
      "diagnostics": [],
      "passed": 19,
      "failed": 0,
      "skipped": 0,
      "refused": 0
    }
  }
}
```

## Results in this port

`port-status` on `main` at e383da8, 2026-12-25:

| Crate | State | Rust tests | Matched | Missing | Dropped | Only in Blood |
| --- | --- | --- | --- | --- | --- | --- |
| `services/product` | `complete` | 63 | 61 | 0 | 2 | 4 |
| `services/contracts` | `complete` | 36 | 36 | 0 | 0 | 5 |
| `services/auth-return` | `complete` | 1 | 1 | 0 | 0 | 2 |
| `services/agent-model` | `no-rust-tests` | 0 | 0 | 0 | 0 | 2 |
| `services/charts` | `partial` | 20 | 15 | 5 | 0 | 4 |
| `services/core` | `partial` | 392 | 24 | 368 | 0 | 4 |
| `services/web` | `not-started` | 7 | | | | |

The gate passed for each crate that has a package.

`port-check parity --source` is a separate program in Blood that reads `parity.json`.
It lists the same number of tests to port: 5 for charts, 368 for core, and 2 for
product, where it counts dropped tests too. Use `port-check` for the numbers in
`parity.json`. Use the abilities for one crate or some of its modules, for the file
and line of each test, and for the gate.

`map-rust-crate` read all 27 crates below the root crate. Its number of tests is the
number of test attributes in the files that it reached, and it reached each Rust file in
`src` and `tests`. `parity.json` has the same number for each crate except
`board-kit/dashboard`: 876 here and 619 there. The other 257 are those of the vendored
Markdown editor, which `parity.json` lists on its own.

Neither counts the 11 tests in `examples/`: 3 in `board-kit/dashboard`, 5 in
`host/report-issue` and 3 in `runtimes/agent`. The Rust project runs
`cargo test --workspace`, which builds examples but does not run their tests.

The list of Blood tests was compared with `blood test --list` for eight packages of
Blood itself: `csv`, `toml`, `verify`, `watch`, `xml`, `xz`, `yaml` and `zip`. All
686 titles are the same.

## What suco made easier

- **One command for a check that each pull request reports.** Pull requests 2 and 3 give
  the number of Rust tests with a Blood test of the same name. `check-port-parity` gives
  the same numbers, and the place of each test that is missing.
- **Checked output.** Each answer must match its Schema. `blood lint` leaves out the
  place of some findings, for example `assertless_test`. The first version of
  `blood-gate` did not expect that. Suco showed the full output of Blood in a
  `BloodStopped` error, and did not give a wrong count.
- **Checked input.** `../x`, `/etc` and `--fix` are refused before any code of the
  ability runs. The contract has one rule for this.
- **Composition.** `port-status` has no code for processes or for Rust. The typecheck
  makes it declare each error that it passes on.
- **Run history.** `suco run inspect-runs --input '{"ability":"port-status"}'` shows
  each step of the last five runs, with its start time and result.
- **Two ways to call.** The same ability works on the command line and as an MCP tool.
  A call of `port-status` over `suco mcp` gave the same answer.

## What got in the way

Found with suco 1de2fb1. Nothing here was reported or changed in the suco repository.

Defects:

1. **Wrong field names are accepted.** `{"source":"..","crate":"..","crat":"typo"}`
   runs without a message, and the MCP schema has `"additionalProperties": true`. A
   misspelt optional field has no effect: `port-status` with `"gates":false` runs the gate.
2. **`inspect-runs` describes itself wrongly.** Its description says "History covers this
   process only". It shows the runs of other processes, as the README says.

Missing features:

1. **No setting for the folder of abilities.** It is always `~/.agents/abilities`. To
   try abilities apart from your own, you must change `HOME`. All child processes then
   also get another home. Without `XDG_CACHE_HOME`, Blood starts with an empty
   cache in that home.
2. **No help to write abilities in another repository.** `create-ability` writes only in
   a checkout of suco. There are no published types and no `suco check`. To typecheck and
   lint these abilities, we copied them into a checkout of suco and added a
   `tsconfig.json` with `paths` for `suco`.
3. **No way to run an ability that is not in a commit.** `suco add` reads commits. During
   the work, `~/.agents/abilities` was a link to the worktree.
4. **No place for shared code.** Two abilities can share a file only if one imports it
   from the folder of the other. `suco add` then installs both. `blood-gate` has its own
   copy of the rule for paths, so that you can add it alone.
5. **No sign of life from a long run.** `blood-gate` can wait minutes for the lock. The
   command prints nothing until it ends, so a wait looks like a hang.

Also good to know when you write one:

- `suco show` and MCP clients see `.annotate({ description })` on a field. They do not
  see its comment.
- Give `Schema.isPattern` an `expected` text. Without it, the error shows only the regular
  expression.

## Test the abilities

```sh
SUCO=/path/to/suco/src/main.ts SUBSPACE_FRAMEWORK=$RUST bun test abilities/_tests
```

The tests make a Git repository with the abilities, add it with `suco add` to a
temporary home folder, and run each ability through suco with a temporary `SUCO_DATA`.
They need `blood`, `flock`, `git` and `pgrep`. Without `SUBSPACE_FRAMEWORK` they do not read the
real crates. `suco add` ignores `_tests`, because it is not the name of an ability.