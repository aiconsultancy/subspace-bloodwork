# Suco abilities for this port

[Suco](https://github.com/aiconsultancy/suco) is a library of abilities for
agents. An ability is a function with a checked input, output and list of errors.
`.agents/abilities/` in this repository has seven of them, for the work that each crate
or pull request of the port repeats.

| Ability | Answers | Effect |
| --- | --- | --- |
| [`map-rust-crate`](#map-rust-crate) | What is in this Rust crate? | `reads` |
| [`check-port-parity`](#check-port-parity) | Which Rust tests does the port not have? | `reads` |
| [`trace-feature-use`](#trace-feature-use) | What can we leave out with this feature? | `reads` |
| [`blood-gate`](#blood-gate) | Do the checks of CI pass for these paths? | `writes` |
| [`port-status`](#port-status) | How far is the port of this crate? | `writes` |
| [`compare-with-rust`](#compare-with-rust) | Does the port give the same answers as the original? | `writes` |
| [`land-pr`](#land-pr) | Merge this pull request, if all checks pass | `destroys` |

`port-status` uses the first two and `blood-gate`. `land-pr` uses `blood-gate`.

## Use

`.agents/suco` starts suco without its plugin. Run these at the top of your worktree. A
relative path starts there.

```sh
export RUST=/tmp/opencode/subspace/subspace-framework   # commit 411dc5ea

# Land a pull request: first look, then do it.
.agents/suco run land-pr --input '{"number":50,"worktree":".","mode":"dry-run"}'
.agents/suco run land-pr --input '{"number":50,"worktree":".","mode":"land","source":"'$RUST'"}'

# While you work: the titles of the tests that are still to port.
.agents/suco run check-port-parity \
  --input '{"source":"'$RUST'","crate":"clients/github","port":"."}' |
  jq -r '.missing[] | "\(.file):\(.line) \(.title)"'

# Only your modules, when several people port one crate.
.agents/suco run check-port-parity \
  --input '{"source":"'$RUST'","crate":"services/core","port":".","modules":["crate::search"]}'

# Before a commit. An empty list of paths means the whole workspace.
.agents/suco run blood-gate --input '{"workspace":".","paths":["services/web"]}' | jq -e .ok

# For the text of a pull request.
.agents/suco run port-status --input '{"source":"'$RUST'","crate":"services/web","port":"."}'

# Before you leave out a feature.
.agents/suco run trace-feature-use \
  --input '{"source":"'$RUST'","crate":"runtimes/agent","feature":"copilot"}'

# What is in a crate, and which crates does it need?
.agents/suco run map-rust-crate --input '{"source":"'$RUST'","crate":"services/web"}' |
  jq '{lines, tests: (.tests | length), internal, external}'
```

If an ability answers, the exit code is 0, also when the answer is "the tests fail".
In a script, look at the answer, as with `jq -e .ok` above. If an ability cannot
answer, its error is JSON on stderr and the exit code is 1. Check the names of the fields:
suco ignores one that it does not know.

`.agents/suco show <ability>` prints the full contract.

## Set up

This is done on the machine of the port. For another one, do it one time. It needs Bun 1.5
or later:

```sh
export SUCO_PORT=/tmp/opencode/suco-bloodwork
mkdir -p "$SUCO_PORT/home" "$SUCO_PORT/data"
git clone https://github.com/aiconsultancy/suco "$SUCO_PORT/suco"
git -C "$SUCO_PORT/suco" checkout 6ba1b8b
(cd "$SUCO_PORT/suco" && bun install --frozen-lockfile --production)
```

Then add the abilities of `main`, and again after each change to them:

```sh
git fetch origin main
.agents/suco add "$(git rev-parse --path-format=absolute --git-common-dir)#refs/remotes/origin/main"
```

Suco loads abilities from the home folder, so `.agents/suco` gives it one of its own. Your
own agents do not change. `git`, `gh`, `cargo` and Blood keep your settings.

### In your own agents

With the plugin or the command of suco, an agent also finds the abilities in this
repository, but suco **does not run one before you trust it**. A trusted ability has your
rights. Read its files, then run this in the folder of the repository:

```sh
suco trust map-rust-crate check-port-parity trace-feature-use   # these only read
suco trust blood-gate port-status compare-with-rust             # these run programs
suco trust land-pr                                              # this changes main
```

| Ability | What its code does |
| --- | --- |
| `map-rust-crate` | Reads the `Cargo.toml` and Rust files of one crate |
| `check-port-parity` | Reads those, and the Blood files, `README.md` and `parity.json` of the port |
| `trace-feature-use` | Reads the Rust files of all crates in the workspace |
| `blood-gate` | Runs `flock` and `blood` in the folder that you give, which also runs the tests there |
| `port-status` | Calls the first two and `blood-gate`, and does nothing else |
| `compare-with-rust` | Runs the three programs that its input names, with your rights |
| `land-pr` | Runs `git` and `gh` with your GitHub account: merges `main` into the branch, pushes it, can run CI again, and squash-merges the pull request |

`suco trust` also trusts what an ability uses, and the shared code in `_rust` and `_shell`.
After each change to one of these files you must trust it again.

Other people can add them with `suco add aiconsultancy/subspace-bloodwork`. Their names
then start with the owner: `aiconsultancy/map-rust-crate`.

### The plugin in OpenCode

Tested on 25 December 2026 with OpenCode 2.3.0 and 2.6.7 and suco 8b258cc, in a sandbox with
its own home folder, network and processes. `opencode plugin add` does not accept a folder, so
add the folder to the configuration. This keeps a copy of the file:

```sh
suco=/path/to/suco                       # a clone, after `bun install --production`
f=~/.config/opencode/opencode.json
cp -p "$f" "$f.before-suco"
jq --arg p "$suco" '.plugins += [$p]' "$f.before-suco" > "$f.new" &&
  chmod 600 "$f.new" && mv "$f.new" "$f"
opencode mcp list                        # in the folder of a project: "suco  connected"
```

To go back:

```sh
cp -p "$f.before-suco" "$f.new" && mv "$f.new" "$f"
```

OpenCode reads the file at once. In both directions the service kept its process, and a
command, a call to another MCP server, an answer, a subagent and a command in the background
all finished. An open question to the user stayed open when the plugin was added. Not tested:
an open question when you go back, and an open request for permission.

Two other actions do stop work:

- **`opencode reload` drops an open question.** The rest of the work goes on.
- **A terminal with another version of OpenCode replaces the service.** Opening 2.6.7 while
  the service was 2.3.0 ended a session at work. `opencode run`, `mcp list` and `reload` of
  2.6.7 did not. Compare `opencode --version` with
  `jq -r .version ~/.local/state/opencode/service.json` first.

**When a change works.** Suco reads its source and its abilities when it starts, and there is
one suco for each open project.

| Change | A project that you open after it | A project that is open |
| --- | --- | --- |
| Source of suco, or its skill | New at once | Old, also in a new session, until `opencode reload` |
| An ability, after `suco add` | Not tested | Old until `opencode reload` |
| Half of an edit, which does not parse | No suco tools. The rest of OpenCode works | No effect until `opencode reload`, then no suco tools |

In a project that you open after a change, 2.6.7 can show the old descriptions of the tools in
the first step, but it runs the new code. After you correct the half edit, 2.6.7 connects again at the next call. 2.3.0 needs another
`opencode reload`.

Nothing tells you that a project still has the old version. The compiled copy in
`node_modules/.suco` was never old: its name is a hash of the sources, the lock file and the
version of Bun, and suco runs from source until the new copy is ready. Only a change by hand
in `node_modules` goes unseen. So point the plugin at a clone that you do not edit.

**What it costs.** Tokens are from the token counter of the API.

| | OpenCode 2.3.0 | OpenCode 2.6.7 |
| --- | --- | --- |
| Added to the first request of each session | 1,938 | 364 |
| The same, if there is another MCP server | 1,699 | 364 |

The skill adds 1,226 when an agent loads it. One search for a tool can add much more: 8,352
tokens in one run with the abilities of this repository, because each result has its full
contract. Each open project has a suco process with 29 MB of its own memory, or 52 MB when it
runs from source. The compiled copy is 171 MB on disk.

**With two repositories.** One small ability was used from two repositories, and then its rule
changed. A script that was copied into both was right in the repository with the edit, and
wrong in the other without a message. The ability was right in both after a commit, `suco add`
and `opencode reload`. A skill with the same script in `~/.agents/skills` was right in both at
once. So for several repositories of one person on one computer, that skill is the smaller
solution.

## The abilities

### land-pr

Input: `number`, `worktree` and `mode`, which is `dry-run` or `land`. Optional: `source`,
the Rust workspace, for the numbers in `parity.json`; `ciMinutes`, 45 if absent; and
`pollSeconds`, 15 if absent.

Output: `title`, `steps`, `head`, `gate`, `ranAgain` and `merged`, the commit on `main`.

Errors: `NotReadyToLand`, `HeadChanged`, `MergeConflict`, `GateFailed`, `CiFailed`,
`CiTimedOut`, `CommandFailed`, and those of `blood-gate`.

It does this, and stops at the first problem:

1. Refuse a draft, a fork, another base than `main`, a worktree with another branch or with
   changes that are not in a commit, and a commit with an address that is not a GitHub
   noreply address. The error does not show the address.
2. Merge `main` into the branch. If there are conflicts, it names the files and leaves the
   worktree as it was. It does not rebase, because that needs a push with force.
3. Run `blood-gate` on the packages that the pull request changes, and `port-check`.
4. Push the branch, never with force and never to `main`.
5. Wait for all workflows of that exact commit.
6. Squash-merge, with `--match-head-commit`.

If somebody else pushes at any moment, it stops with `HeadChanged`, or Git or GitHub refuses
the last step. It runs CI again one time, and only if the job failed before a check of this
project started, as when GitHub gave a 503 for the installer of Blood in #27. A check that
failed is never run again.

If the gate or CI fails, the merge of `main` stays in your worktree. Correct the problem,
commit, and run it again.

The mode has no default. Suco ignores a field with a wrong name, so `"dryRun": true` must not
start a merge. The effect is `destroys`, because only a new commit can take back a change of
`main`. So an agent with the plugin can ask you before each call, and a program in the tool
`code` cannot call it.

It does not write the text of the pull request, and does not decide if the change is good.

### blood-gate

Input: `workspace` and `paths`; an empty list means the whole workspace. Optional: `steps`,
any of `check`, `lint`, `test` and `port`; `source`, the Rust workspace; `timeoutSeconds` for
each step, 1800 if absent; and `lock`, `/tmp/opencode/blood-build.lock` if absent.

Output: `ok`, and one object for each step that ran, with `ok`, `seconds`, counts and
the first five `diagnostics`, each with its file and line if there is one.

Errors: `BloodUnavailable`, `BloodStopped`, `GateTimedOut`, `PathNotFound`.

It runs `flock --no-fork <lock> blood --json --all-errors <step> <paths>` with
`BLOOD_JOBS=2`. Other programs that lock the same file take turns with it. A failed
`check` ends the run, because the other steps would report the same mistakes. `seconds`
includes the wait for the lock. If a step takes too long, Blood stops and the lock is free.
This needs `flock`, which macOS does not have.

The step `port` runs each `port-check` command that `.github/workflows/check.yml` has, so it
follows CI. It always looks at the whole workspace.

Blood gives no place for a finding about a whole definition, such as a test without an
assert. The gate then looks for the definition, and gives its first line.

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

Errors: those of the other three, without `PackageNotFound` and `CrateDeferred`.

| `state` | Meaning |
| --- | --- |
| `deferred` | `parity.json` says that it is not ported now, by choice. `note` says why |
| `not-started` | The port has no package for the crate |
| `failing` | `blood-gate` did not pass |
| `partial` | A Rust test is missing, or the Blood test has `@skip` |
| `no-rust-tests` | There is nothing to compare. Read the public items |
| `not-verified` | Like `complete`, but with `gate` set to `false` |
| `complete` | Each Rust test has a match or is dropped, and the gate passed |

### check-port-parity

Input: `source`, `crate`, `port`, the Blood workspace, and two optional fields:
`package`, if its folder is not the same as `crate`, and `modules`, to look at a part
of the crate.

Output: `crate`, `package`, the counts `rust`, `blood` and `matched`, and the lists
`missing`, `dropped`, `skipped` and `extra`.

Errors: those of `map-rust-crate`, `PackageNotFound`, `ModuleNotFound` and `CrateDeferred`.

It counts as `port-check` does: not the tests in a `vendor` folder or in `examples/`, and
not a crate that `parity.json` defers. A part of a crate that only its note defers still
counts. Use `modules` to leave it out.

A Blood test matches a Rust test if its title has the same words. Capitals and
punctuation do not count: `keeps_the_users_order` matches `"keeps the user's order"`.
If two modules use one name, add the module, as `AGENTS.md` says:
`"keeps order (store disk)"` matches `keeps_order` in `crate::store::disk::tests`.

A test is `dropped`, and not `missing`, if the `README.md` of the package names it in
backticks. `AGENTS.md` asks for the reason there.

A match shows that a test with this name exists. It does not show that the test has
the same assertions. A person or an agent must still compare them.

### trace-feature-use

Input: `source`, `crate`, and `feature`, a Cargo feature, or `modules`, or both. Optional:
`entries`, the items that start the feature. A use of an entry does not count, because it
goes with the feature.

Output: `only`, the files that nothing else needs, with their lines and tests; `totals`;
`shared`, the files of the feature that other code needs, with each item and where it is
used; `parts`, files that are only partly behind the feature; `starts`; and `elsewhere`.

Errors: `FeatureNotFound`, and those of `map-rust-crate`.

It reads the names in the code. It follows `use` with `as`, `*` and `pub use`, in all crates
of the workspace, and what each shared item needs in turn. The Pi engine shows why this
matters:

```sh
.agents/suco run trace-feature-use --input '{"source":"'$RUST'","crate":"runtimes/agent",
  "modules":["crate::runtime::pi"],"entries":["crate::runtime::pi::run"]}'
```

It gives 10 files with 2,602 lines and 28 tests that you can leave out. It also gives the
three files in the same folder that ACP needs, with the eight items in them and the line of
each use. For `"feature":"copilot"` it gives 39 files with 7,435 lines and 103 tests, and 11
tests in other files. Both are what the foundation lead found by hand in #32.

Limits: it does not know types, so a method that is called on a value does not count as a use
of its type. `elsewhere` lists the `impl` blocks where this matters; look at them. It does
not read a condition inside a function or what a macro makes. If a name can mean two things,
it counts both, so it says "shared" too often rather than too rarely.

### compare-with-rust

Input: `folder`, the programs `generate`, `reference` and `port`, each as a list with its
arguments, `seed` and `count`. Optional: `timeoutSeconds`.

Output: `seed`, `cases`, `different`, `parts`, how often each part of an answer differs, and
the first five `differences`, with the case and both answers.

Errors: `CommandFailed`, `ResultsInvalid`, `CompareTimedOut`.

You write three small programs. `generate` gets the seed and the count, and prints a JSON
list of cases. The other two read that list and print a JSON list with one answer for each
case. The original can be a Rust program that includes the original files with `#[path]`, or
the JavaScript bundle that a crate embeds. The two that answer run under the build lock.

This is the comparison of the redaction from #34, done again. A copy of the workspace holds
only `services/core` and `services/product`, with a `main` in the namespace of the private
functions. The Rust program includes `diagnostics/redact.rs`, `diagnostics/home.rs` and
`log/redact.rs` with `#[path]`. `mise` needs the version of Rust outside of a Rust project.

```sh
.agents/suco run compare-with-rust --input '{
  "folder": "/path/to/copy",
  "generate": ["python3", "../gen.py"],
  "reference": ["mise", "exec", "rust@1.99.0", "--", "cargo", "run", "--release", "--quiet",
    "--manifest-path", "../rust/Cargo.toml"],
  "port": ["blood", "run", "core.diagnostics.main"],
  "seed": 7, "count": 3000}'
```

```json
{ "seed": 7, "cases": 3000, "different": 0, "parts": {}, "differences": [] }
```

Each answer has the results of six functions. To see that it finds a mistake, one limit in the
copy was changed from 3 to 4. It then gave `"different": 6` and `"parts": { "3": 6 }`: only the
fourth function, the one for paths, uses that limit.

### map-rust-crate

Input: `source`, the Rust workspace, and `crate`, a folder in it.

Output: `name`, `crate`, `lines`, `modules`, `items`, `tests`, `vendored`, `internal`,
`external`, `unresolved` and `unmapped`.

Errors: `CrateNotFound`, `ManifestInvalid`, `SourceUnreadable`.

It reads the source and does not build it. It starts at the library, the programs and
the integration tests, and follows `mod` and `#[path]`. So it finds only the files
that Cargo builds. `items` has the `pub` items of the library, with methods as
`Type::method`. `cfg` shows the conditions around a test or an item. `vendored` has the size
of each copy of another project, and nothing else counts it.

Limits: it does not see items or tests that a macro makes. It does not count documentation
tests, or tests in `examples/`, because `cargo test` does not run them. It does not follow
`pub use` to find the public path of an item.

## Measured use

From the run history of suco on 25 December 2026, 10:09 to 12:31. It does not have the runs
that the suco lead made to try them. "Alone" means that an agent called it, and "inside"
that another ability did.

| Ability | Alone | Inside | Who and what for |
| --- | --- | --- | --- |
| `check-port-parity` | 60 | 14 | Porters, for the list of tests to do. 14 of the 60 are one cross-check of `parity.json` |
| `map-rust-crate` | 57 | 88 | 55 of the 57 are that same cross-check. Almost nobody calls it alone |
| `blood-gate` | 34 | 14 | Porters, before they report |
| `port-status` | 14 | | All from one script of one lead, one time for each of 14 pull requests |
| `trace-feature-use`, `compare-with-rust`, `land-pr` | 0 | | New |

The clients and shell leads wrote `blood check`, `lint` and `test` by hand in their pull
requests. The reasons that we know: the gate did not run `port-check`, and gave no line for
some findings. Both are corrected.

The three new abilities replace work that was done by hand:

| Work | How often | Ability |
| --- | --- | --- |
| Bring a branch up to date, run the checks, push, wait for CI, squash-merge | Each of the 49 merged pull requests. One lead had a script of 60 lines for it | `land-pr` |
| Generate inputs, run them through the original and the port, compare | Three times: charts in #15 and #27, redaction in #34 | `compare-with-rust` |
| Find what only one feature uses, and what else needs it | Three features in #32: Copilot, Pi and canvases | `trace-feature-use` |

`find-repeated-work` of suco reads the history of all agents on this computer and gives only
names of commands and counts. For one day, over all projects, it had 6,074 commands. These of
its series are parts of `land-pr`: `gh pr checks` → `gh pr view` 45 times,
`git commit` → `git push` → `gh pr create` 21 times, and `git commit` → `git fetch` →
`git merge` 9 times. It misses most work in this port; see
[what got in the way](#what-got-in-the-way).

No ability was made for these, because each was done one time or is one command: the
`parity.json` row of a crate, the table of case folding, and the capture of images, which has
`scripts/capture.sh`.

## Checks of the abilities themselves

- `map-rust-crate` reads all 27 crates below the root crate, and reaches each Rust file in
  `src` and `tests`. Its number of tests is that of `parity.json` for each crate.
- `check-port-parity` and `port-check parity --source` give the same tests to port.
  `port-check` counts dropped tests too.
- The Blood tests that it finds were compared with `blood test --list` for eight packages of
  Blood itself: `csv`, `toml`, `verify`, `watch`, `xml`, `xz`, `yaml` and `zip`. All 686
  titles are the same.

Use `port-check` for the numbers in `parity.json`. Use the abilities for one crate or some of
its modules, for the file and line of each test, and for the gate.

## Do agents find them?

Suco has a skill that tells an agent when to look for an ability, and `suco remind`, from
[suco #37](https://github.com/aiconsultancy/suco/pull/37), puts two lines in `AGENTS.md`. A
small model, `claude-haiku-latest`, answered one question in each new session. It got only the
text and the request of a user, not the tools.

**The skill.** The model chose from nine skills, with the description of the suco skill as it
is, and with the one proposed below.

| Request | Now | Proposed |
| --- | --- | --- |
| Land a pull request | no | yes |
| Find the tests that the port lacks | no | yes |
| Compare two versions on random inputs | no | yes |
| Find what one feature uses | no | yes |
| Run the check, the lint and the tests | yes | yes |
| Publish a package, find unused settings, restore a database | 3 of 3 | 2 of 3 |
| Rename a variable, explain a function | 0 of 2 | 0 of 2 |

So the description now would not trigger for a merge, a parity check or a comparison. In the
first four rows the model chose skills such as `rust-testing` and
`verification-before-completion`. The three requests in the sixth row were chosen after the
new text was written. There is one answer for each request, so this shows a direction and not
a rate.

Proposed description for suco:

> Use first when a task takes several commands, also if you know them, such as to check,
> compare, report, merge or release: Suco can have an ability that does it in one call with a
> checked result. Also use when asked to find, run, combine or create a suco ability, or to
> make something that other agents can reuse. Not for a small edit or a question.

The text now says "before you write a script". An agent that already knows the commands does
not think that it writes a script.

**The lines in `AGENTS.md`.** Without the plugin, 0 of 8 plans looked for an ability without
the lines, and 12 of 13 with them. With the instructions of the plugin it was 4 of 5 without
and 5 of 5 with them, so they help only where the plugin is not installed.

## What suco made easier

- **One command for a check that each pull request reports.** Pull requests 2 and 3 give
  the number of Rust tests with a Blood test of the same name. `check-port-parity` gives
  the same numbers, and the place of each test that is missing.
- **Checked output.** Each answer must match its Schema. `blood lint` leaves out the
  place of some findings. The first version of `blood-gate` did not expect that. Suco showed
  the full output of Blood in a `BloodStopped` error, and did not give a wrong count.
- **Checked input.** `../x`, `/etc` and `--fix` are refused before any code of the
  ability runs. The contracts share one rule for this.
- **Composition.** `port-status` has no code for processes or for Rust, and `land-pr` has
  none for Blood. The typecheck makes them declare each error that they pass on.
- **Labels for safety.** `land-pr` has the effect `destroys`. A program in the tool `code`
  cannot call it: suco answers "Call land-pr as its own tool so the user can approve it".
- **Run history.** The table of use above comes from it. `inspect-runs` shows each step of the
  last five runs of an ability.

## What got in the way

Tried again with suco 6ba1b8b, which is after 0.3.0. It corrected four points of the first
version of this list, which was for 1de2fb1: `inspect-runs` describes itself correctly,
`create-ability` works in each project, `suco trust` runs an ability that is not in a commit,
and abilities can share code in a folder such as `_rust`.

Defects:

1. **Wrong field names are accepted.** An optional field with a mistake in its name has no
   effect and gives no message. So an ability that can do harm must not have a default that
   starts it.
2. **Trust does not fit worktrees with different versions.** Trust is for the repository, but
   suco compares the trusted copy with the files of the worktree that it runs in. Trust a
   change in one worktree, and the ability is gone in each other worktree until it has the same
   files. With 12 worktrees this happens after each change, so `.agents/suco` uses `suco add`.
3. **`find-repeated-work` does not see all commands.** In the code mode of OpenCode it finds
   `tools.shell({ command: "git push" })`, but not `tools.shell({ command: script })`. The
   same six calls counted as 6 in the first form and as 0 in the second.

Missing features:

1. **No setting for the folder of abilities.** It is always `~/.agents/abilities`. To keep
   abilities apart from your own you must change `HOME`, and then give each program that an
   ability starts its settings back: those of Git, `gh`, Cargo and Blood. If `XDG_STATE_HOME`
   is set, `suco trust` still writes to your own state.
2. **No types and no check for abilities in another repository.** `suco trust` accepts an
   ability with a mistake in its types, and the mistake shows when it runs. To typecheck and
   lint these, we copy them into a checkout of suco.
3. **`makeRun` of `suco/commands` is too small for a gate.** It cannot set the folder or the
   standard input, and gives no exit code. `_shell/run.ts` does this here.
4. **No sign of life from a long run.** `blood-gate` can wait minutes for the lock, and
   `land-pr` for CI. The command prints nothing until it ends.

Also good to know when you write one:

- `suco show` and MCP clients see `.annotate({ description })` on a field. They do not
  see its comment.
- Give `Schema.isPattern` an `expected` text. Without it, the error shows only the regular
  expression.

## Test the abilities

```sh
SUCO=/path/to/suco/packages/cli/src/main.ts SUBSPACE_FRAMEWORK=$RUST \
  bun test ./.agents/abilities/_tests
```

The tests make a Git repository with the abilities, add it with `suco add` to a
temporary home folder, and run each ability through suco with a temporary `SUCO_DATA`.
`land-pr` works on a local bare repository, with a `gh` of the tests that fails on each
command that it does not know. They need `blood`, `flock`, `git` and `pgrep`. Without
`SUBSPACE_FRAMEWORK` they do not read the real crates. Set `TMPDIR` to a folder on a disk if
`/tmp` is small.
