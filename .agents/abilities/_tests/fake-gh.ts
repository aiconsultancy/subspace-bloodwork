#!/usr/bin/env bun
/**
 * A `gh` for the tests of `land-pr`. It has only what that ability calls, works on a local
 * bare repository, and fails on each other command. `FAKE_GH` is the folder with
 * `state.json`, what GitHub has, and `calls.log`, what was asked.
 */
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const folder = process.env["FAKE_GH"] ?? "";
const args = process.argv.slice(2);
const command = args.join(" ");
appendFileSync(join(folder, "calls.log"), `${command}\n`);

const file = join(folder, "state.json");
const state = JSON.parse(readFileSync(file, "utf8"));
const save = () => {
  writeFileSync(file, JSON.stringify(state));
};
const git = (...words: ReadonlyArray<string>) => {
  const { stdout, stderr, exitCode } = Bun.spawnSync([
    "git",
    "-C",
    state.bare,
    ...words,
  ]);
  if (exitCode !== 0) {
    throw new Error(String(stderr));
  }
  return String(stdout).trim();
};
const print = (value: unknown) => {
  console.log(JSON.stringify(value));
};
const headOf = () => git("rev-parse", `refs/heads/${state.pull.headRefName}`);
/** Somebody else pushes at the moment that `state.pushAt` names. */
const pushAt = (moment: string) => {
  if (state.pushAt === moment) {
    delete state.pushAt;
    save();
    git("update-ref", `refs/heads/${state.pull.headRefName}`, state.other);
  }
};

if (command.startsWith("pr view ")) {
  state.views = (state.views ?? 0) + 1;
  save();
  pushAt(`view ${String(state.views)}`);
  print({ ...state.pull, headRefOid: headOf() });
} else if (command.includes("/jobs?")) {
  const attempt = state.attempts - 1;
  print({ jobs: state.runs[Math.min(attempt, state.runs.length - 1)].jobs });
} else if (command.includes("/actions/runs?head_sha=")) {
  pushAt("runs");
  const sha = /head_sha=(\w+)/u.exec(command)?.[1];
  const run = state.runs[Math.min(state.attempts, state.runs.length) - 1];
  // GitHub shows a run only for a commit that it has, and not at once.
  state.looks = (state.looks ?? 0) + 1;
  save();
  print({
    workflow_runs:
      run === undefined || sha !== headOf() || state.looks === 1
        ? []
        : [
            {
              id: 7,
              name: "check",
              status: "completed",
              conclusion: run.conclusion,
              run_attempt: state.attempts,
              html_url: "https://example.com/runs/7",
            },
          ],
  });
} else if (command === "run rerun 7 --failed") {
  state.attempts += 1;
  save();
} else if (command.startsWith("pr merge ")) {
  const head = args[args.indexOf("--match-head-commit") + 1];
  if (head !== headOf()) {
    throw new Error("Head branch was modified");
  }
  if (state.queues !== true) {
    const main = git("rev-parse", "refs/heads/main");
    const who = [
      "-c",
      "user.name=GitHub",
      "-c",
      "user.email=noreply@github.com",
    ];
    const oid = git(
      ...who,
      "commit-tree",
      `${String(head)}^{tree}`,
      "-p",
      main,
      "-m",
      state.pull.title,
    );
    git("update-ref", "refs/heads/main", oid, main);
    state.pull.state = "MERGED";
    state.pull.mergeCommit = { oid };
    save();
  }
} else {
  throw new Error(`The test has no answer for: gh ${command}`);
}
