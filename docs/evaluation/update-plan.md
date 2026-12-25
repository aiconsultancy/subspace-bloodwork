# Plan: update the port to the next release of Blood

**State on 25 December 2026, 19:20: ready, not started.** No release after 0.0.23 exists. Blood's
`dev` branch had 407 commits after it. The work starts when a new release exists and the owner says
so, because other work is still merging.

**The question**: what does one update cost, and does it bring something back? This is the largest
unknown for a small internal tool, and part of the answer for each other use.

## Before the update

1. Take one commit of `main` as the base, while nobody merges. Write down the commit.
2. Install the new version beside the old one with `blood toolchain install`. Do not change the default,
   so that the other worktrees keep 0.0.23. The pin in `workspace.blood` selects the version.
3. Measure the base with 0.0.23, on the same day and with the same load on the computer:
   - `measure.py`: check, tests, build, memory and start, with the cache on a disk;
   - the result of all gates, the number of tests, and the sizes of the programs;
   - the load test of the MCP server: tool lists and tool calls with 1 and 64 clients, and 5 minutes at
     2,000 requests each second.
4. Read the release notes, and count the changes that they call breaking.

## The update, in one worktree and one pull request

5. Change only the version: `workspace.blood`, `package.lock`, and the workflows `check.yml`, `capture.yml` and
   `macos.yml`. Then run
   `blood check --all-errors` before any other edit. **Count the refused definitions by code and by
   package.** This is the main number.
6. Correct what the release forces, and nothing else. Keep new features and clean-ups for later.
7. Run every gate, the keyring tests, the scenes of the demo without a window, and the `ui` set-up with
   and without its Clang wrapper. Then start `macos.yml` by hand for macOS 15 and 26, and run
   `scripts/live-github.py`. Compare the numbers of passed and skipped tests with those of the base.

## What to record

| Measure | How |
| --- | --- |
| Refused definitions before any edit | By code and package, from step 5 |
| Tests that compile and then fail | By package. A change of behaviour without a refusal is the worst case |
| Size of the change | Files and lines, split into source, tests and set-up |
| Work of the agent | Steps, compiler refusals and failed tests from the log, and the time without the wait for the lock |
| Changes that the release notes did not name | Count and list |
| Speed, memory and size | Step 3 again, beside the old numbers |
| Friction that is gone | Try each row of [friction.md](friction.md) that has an upstream issue. Start with #700, which was closed after 0.0.23 |
| New friction | New rows in the same file |

## When to stop

Stop and report, without a merge, if the release refuses code that has no other form, if a security check
of the port no longer works, or if a dependency has no version for the new release. That is a result
too.

## What the result changes

- The question "What does an update of Blood cost?" in [evaluation.json](evaluation.json).
- The answer for a small internal tool. If few definitions are refused and no test changes its
  behaviour in silence, "with limits" gets stronger. If each package needs work, it gets weaker.
- One update is one sample. Five releases came out from 22 to 25 December, so a second update
  should follow before anybody trusts the number.
