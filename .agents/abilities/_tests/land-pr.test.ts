/** `land-pr` against a local bare repository and `fake-gh.ts`. See `abilities.test.ts`. */
import { expect, test } from "bun:test";
import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setUp } from "./set-up.ts";

const { root, sh, run, fail, write } = setUp();

const NOREPLY = "1+dev@users.noreply.github.com";
const step = (name: string, conclusion: string) => ({ name, conclusion });
const CI = {
  passed: { conclusion: "success", jobs: [] },
  /** As in pull request 27: the download of Blood failed. */
  noBlood: {
    conclusion: "failure",
    jobs: [
      {
        name: "blood",
        conclusion: "failure",
        steps: [
          step("Set up job", "success"),
          step("Install Blood", "failure"),
          step("Run blood --version && blood pkg fetch", "skipped"),
          step("Run blood check", "skipped"),
          step("Run blood test", "skipped"),
        ],
      },
    ],
  },
  badTest: {
    conclusion: "failure",
    jobs: [
      {
        name: "blood",
        conclusion: "failure",
        steps: [
          step("Install Blood", "success"),
          step("Run blood check", "success"),
          step("Run blood test", "failure"),
          step("Run blood run port_check.main -- parity", "skipped"),
        ],
      },
    ],
  },
  /** No step of this job says that it is a check of the project. */
  unknown: {
    conclusion: "failure",
    jobs: [
      {
        name: "pages",
        conclusion: "failure",
        steps: [step("Set up job", "success"), step("Build", "failure")],
      },
    ],
  },
} as const;

const PACKAGE = {
  "workspace.blood": 'Workspace {\n    members: ["libs/*"]\n}\n',
  "libs/small/package.blood": 'Package {\n    name: "small"\n    src: "."\n}\n',
  "libs/small/small.blood":
    'namespace small\n\npub fn one() -> i32 {\n    1\n}\n\ntest "is one" {\n    assert one() == 1\n}\n',
};

let count = 0;

/** A pull request with one commit. `main` has another commit since then. */
const pullRequest = async (options: {
  readonly files?: Readonly<Record<string, string>>;
  readonly onMain?: Readonly<Record<string, string>>;
  readonly email?: string;
  readonly pull?: object;
  readonly state?: object;
}) => {
  count += 1;
  const folder = join(root, `pull-${String(count)}`);
  const bare = join(folder, "origin.git");
  const worktree = join(folder, "worktree");
  const bin = join(folder, "bin");
  sh(root, "git", "init", "--quiet", "--bare", "--initial-branch=main", bare);
  sh(root, "git", "clone", "--quiet", bare, worktree);
  const git = (...args: ReadonlyArray<string>) => sh(worktree, "git", ...args);
  const commit = async (
    files: Readonly<Record<string, string>>,
    message: string,
  ) => {
    await write(worktree, files);
    git("add", ".");
    git("commit", "--quiet", "-m", message);
    return git("rev-parse", "HEAD");
  };
  git("config", "user.name", "dev");
  git("config", "user.email", NOREPLY);
  git("checkout", "--quiet", "-B", "main");
  await commit({ ...PACKAGE, "notes.md": "one\n" }, "first");
  git("push", "--quiet", "origin", "main");

  git("checkout", "--quiet", "-b", "feature");
  git("config", "user.email", options.email ?? NOREPLY);
  const head = await commit(options.files ?? { "more.md": "two\n" }, "feature");
  git("config", "user.email", NOREPLY);
  git("push", "--quiet", "origin", "feature");
  // What somebody else has for the same branch.
  const other = await commit({ "other.md": "three\n" }, "other");
  git("push", "--quiet", "origin", "HEAD:refs/heads/other");
  git("reset", "--quiet", "--hard", head);

  git("checkout", "--quiet", "main");
  const main = await commit(options.onMain ?? { "main.md": "new\n" }, "second");
  git("push", "--quiet", "origin", "main");
  git("checkout", "--quiet", "feature");

  writeFileSync(
    join(folder, "state.json"),
    JSON.stringify({
      bare,
      other,
      attempts: 1,
      runs: [CI.passed],
      pull: {
        title: "feat: a feature",
        state: "OPEN",
        isDraft: false,
        isCrossRepository: false,
        mergeable: "MERGEABLE",
        headRefName: "feature",
        baseRefName: "main",
        mergeCommit: null,
        ...options.pull,
      },
      ...options.state,
    }),
  );
  sh(root, "mkdir", bin);
  const gh = join(bin, "gh");
  writeFileSync(
    gh,
    `#!/bin/sh\nexec "${process.execPath}" "${join(import.meta.dir, "fake-gh.ts")}" "$@"\n`,
  );
  chmodSync(gh, 0o755);

  const env = {
    FAKE_GH: folder,
    PATH: `${bin}:${process.env["PATH"] ?? ""}`,
  };
  const input = { number: 5, worktree, mode: "land", pollSeconds: 1 };
  const at = (ref: string) => sh(bare, "git", "rev-parse", `refs/heads/${ref}`);
  const log = join(folder, "calls.log");
  return {
    head,
    main,
    other,
    git,
    at,
    bare,
    worktree,
    land: (more: object = {}) => run("land-pr", { ...input, ...more }, env),
    refused: (more: object = {}) => fail("land-pr", { ...input, ...more }, env),
    /** What the ability asked GitHub to change. */
    changes: () =>
      (existsSync(log) ? readFileSync(log, "utf8") : "")
        .split("\n")
        .filter((line) => /^(?:pr merge|run rerun)/u.test(line)),
  };
};
type Pull = Awaited<ReturnType<typeof pullRequest>>;

/** GitHub has what it had, and nobody asked it to change something. */
const expectUntouched = ({ at, head, main, changes }: Pull) => {
  expect({
    feature: at("feature"),
    main: at("main"),
    asked: changes(),
  }).toEqual({
    feature: head,
    main,
    asked: [],
  });
};

test("a dry run gives the plan, and changes nothing", async () => {
  const pull = await pullRequest({
    files: { "libs/small/README.md": "Small.\n" },
  });
  const plan = pull.land({ mode: "dry-run" });
  expect(plan).toEqual({
    title: "feat: a feature",
    head: pull.head,
    ranAgain: false,
    steps: [
      "Merge main into feature",
      "Run blood-gate on libs/small",
      "Push feature without force",
      "Wait for CI on that commit",
      "Squash-merge #5 into main",
    ],
  });
  expectUntouched(pull);
  expect(pull.git("rev-parse", "HEAD")).toBe(pull.head);
  expect(pull.git("status", "--porcelain")).toBe("");
  // Without a mode, it does not guess.
  expect(pull.refused({ mode: undefined })).toMatchObject({
    _tag: "InvalidAbilityInput",
  });
});

test("it lands a pull request with main in it, and never with force", async () => {
  const pull = await pullRequest({
    files: { "libs/small/README.md": "Small.\n" },
  });
  const landed = pull.land();
  expect(landed).toMatchObject({
    ranAgain: false,
    merged: pull.at("main"),
    gate: { ok: true, test: { passed: 1 } },
  });
  expect(landed.head).toBe(pull.at("feature"));
  expect(pull.changes()).toEqual([
    `pr merge 5 --squash --match-head-commit ${landed.head}`,
  ]);
  // Both the old head and main are in it, so the push did not need force.
  for (const parent of [pull.head, pull.main]) {
    pull.git("merge-base", "--is-ancestor", parent, landed.head);
  }
  expect(sh(pull.bare, "git", "show", "main:main.md")).toBe("new");
  expect(sh(pull.bare, "git", "rev-parse", "main^")).toBe(pull.main);
});

test("it refuses what somebody must look at first", async () => {
  const cases = [
    [{ pull: { isDraft: true } }, "It is a draft"],
    [{ pull: { state: "MERGED" } }, "It is MERGED"],
    [{ pull: { isCrossRepository: true } }, "It is from a fork"],
    [{ pull: { baseRefName: "next" } }, "Its base is next, and not main"],
    [{ email: "dev@example.com" }, "that is not a GitHub noreply address"],
  ] as const;
  for (const [options, reason] of cases) {
    const pull = await pullRequest(options);
    const { error } = pull.refused();
    expect(error._tag).toBe("NotReadyToLand");
    expect(error.reasons.join("\n")).toContain(reason);
    // The address itself stays private.
    expect(JSON.stringify(error)).not.toContain("example.com");
    expectUntouched(pull);
  }

  const dirty = await pullRequest({});
  await write(dirty.worktree, { "new.md": "Not in a commit.\n" });
  expect(dirty.refused().error.reasons).toEqual([
    "The worktree has changes that are not in a commit",
  ]);
  dirty.git("clean", "--quiet", "--force");
  dirty.git("config", "user.email", "dev@example.com");
  expect(dirty.refused().error.reasons.join()).toContain("Git would make");
  dirty.git("checkout", "--quiet", "main");
  expect(dirty.refused().error.reasons.join()).toContain("has the branch main");
  expectUntouched(dirty);
});

test("it leaves the worktree as it was if main has conflicts", async () => {
  const pull = await pullRequest({
    files: { "notes.md": "mine\n" },
    onMain: { "notes.md": "theirs\n" },
  });
  expect(pull.refused({ mode: "dry-run" }).error).toEqual({
    _tag: "MergeConflict",
    files: ["notes.md"],
  });
  expect(pull.refused().error._tag).toBe("MergeConflict");
  expect(pull.git("rev-parse", "HEAD")).toBe(pull.head);
  expect(pull.git("status", "--porcelain")).toBe("");
  expectUntouched(pull);
});

test("it pushes nothing if the gate fails", async () => {
  const pull = await pullRequest({
    files: {
      "libs/small/small.blood": PACKAGE["libs/small/small.blood"].replace(
        "== 1",
        "== 2",
      ),
    },
  });
  const { error } = pull.refused();
  expect(error).toMatchObject({
    _tag: "GateFailed",
    gate: { ok: false, test: { failed: 1 } },
  });
  expectUntouched(pull);
});

test("it runs CI again one time, and only if no check of the project started", async () => {
  const lucky = await pullRequest({
    state: { runs: [CI.noBlood, CI.passed] },
  });
  expect(lucky.land()).toMatchObject({ ranAgain: true });
  expect(lucky.changes()).toEqual([
    "run rerun 7 --failed",
    expect.stringMatching(/^pr merge 5 /u),
  ]);

  const unlucky = await pullRequest({
    state: { runs: [CI.noBlood, CI.noBlood, CI.passed] },
  });
  expect(unlucky.refused().error).toMatchObject({
    _tag: "CiFailed",
    runs: [{ workflow: "check", steps: ["blood: Install Blood"] }],
  });
  expect(unlucky.changes()).toEqual(["run rerun 7 --failed"]);

  for (const [run, name] of [
    [CI.badTest, "blood: Run blood test"],
    [CI.unknown, "pages: Build"],
  ] as const) {
    const wrong = await pullRequest({ state: { runs: [run, CI.passed] } });
    expect(wrong.refused().error).toMatchObject({
      _tag: "CiFailed",
      runs: [{ steps: [name], url: "https://example.com/runs/7" }],
    });
    expect(wrong.changes()).toEqual([]);
    expect(wrong.at("main")).toBe(wrong.main);
  }
});

test("it stops if somebody else pushes to the pull request", async () => {
  // Before the push, and while CI runs.
  for (const moment of ["view 2", "runs"]) {
    const pull = await pullRequest({ state: { pushAt: moment } });
    expect(pull.refused().error).toMatchObject({
      _tag: "HeadChanged",
      found: pull.other,
    });
    expect(pull.at("feature")).toBe(pull.other);
    expect(pull.at("main")).toBe(pull.main);
    expect(pull.changes()).toEqual([]);
  }

  // At the same moment as the push. Git refuses it, because it is without force.
  const pull = await pullRequest({});
  const hook = join(pull.worktree, ".git/hooks/pre-push");
  writeFileSync(
    hook,
    `#!/bin/sh\ngit -C "${pull.bare}" update-ref refs/heads/feature ${pull.other}\n`,
  );
  chmodSync(hook, 0o755);
  expect(pull.refused().error).toMatchObject({
    _tag: "CommandFailed",
    command: expect.stringContaining("git push"),
  });
  expect(pull.at("feature")).toBe(pull.other);
  expect(pull.changes()).toEqual([]);
});

test("it does not say that a pull request is merged if it is not", async () => {
  const pull = await pullRequest({ state: { queues: true } });
  expect(pull.refused().error).toMatchObject({
    _tag: "CommandFailed",
    reason: expect.stringContaining("the pull request is OPEN"),
  });
  expect(pull.at("main")).toBe(pull.main);
});
