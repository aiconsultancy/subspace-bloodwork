import { Clock, Effect, FileSystem, Path, Schema } from "effect";
import { CommandFailed } from "suco/commands";
import { makeAsk, makeRunIn } from "../_shell/run.ts";
import { BloodGate } from "../blood-gate/contract.ts";
import {
  CiFailed,
  CiTimedOut,
  GateFailed,
  HeadChanged,
  LandPr,
  MergeConflict,
  NotReadyToLand,
} from "./contract.ts";
import {
  commitsWithPrivateAddress,
  failedInSetUp,
  FIELDS,
  isDone,
  isGood,
  isNoreply,
  Jobs,
  namesOfFailedSteps,
  PullRequest,
  reasonsAgainst,
  type Run,
  Runs,
} from "./state.ts";

const CI_MINUTES = 45;
const POLL_SECONDS = 15;
/** The workflow that has to be there. Others can leave out a change. */
const REQUIRED = "check";
const MAIN = "origin/main";
const API = "repos/{owner}/{repo}/actions/runs";

const linesOf = (text: string) =>
  text.split("\n").filter((line) => line !== "");

export const LandPrLive = LandPr.live(
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const paths = yield* Path.Path;
    const bloodGate = yield* BloodGate;
    const runIn = yield* makeRunIn;
    const ask = yield* makeAsk;

    return Effect.fn(function* (input) {
      const { number, mode } = input;
      const cwd = paths.resolve(input.worktree);
      const id = String(number);
      const git = (...args: ReadonlyArray<string>) =>
        ask({ cwd }, "git", ...args);
      const gh = (...args: ReadonlyArray<string>) =>
        ask({ cwd }, "gh", ...args);
      const ghJson = <A>(
        schema: Schema.Codec<A, unknown>,
        ...args: ReadonlyArray<string>
      ) =>
        gh(...args).pipe(
          Effect.flatMap(
            Schema.decodeUnknownEffect(Schema.fromJsonString(schema)),
          ),
          Effect.catchTag("SchemaError", ({ message }) =>
            CommandFailed.make({
              command: `gh ${args.slice(0, 2).join(" ")}`,
              reason: message,
            }),
          ),
        );
      const readPull = ghJson(PullRequest, "pr", "view", id, "--json", FIELDS);
      const refuse = (...reasons: ReadonlyArray<string>) =>
        NotReadyToLand.make({ reasons });
      const isIn = (commit: string, other: string) =>
        runIn(
          { cwd },
          "git",
          "merge-base",
          "--is-ancestor",
          commit,
          other,
        ).pipe(Effect.map(({ code }) => code === 0));
      const steps: Array<string> = [];

      // Look at everything first. Nothing changes here but what Git knows of GitHub.
      const pull = yield* readPull;
      const { title, headRefName: branch, headRefOid: start } = pull;
      const against = reasonsAgainst(pull);
      if (against.length > 0) {
        return yield* refuse(...against);
      }
      yield* git("fetch", "--quiet", "origin", "main", branch);
      const here = yield* git("branch", "--show-current");
      if (here !== branch) {
        return yield* refuse(
          `The worktree has the branch ${here || "(none)"}, and the pull request has ${branch}`,
        );
      }
      const reasons = [
        ...((yield* git("status", "--porcelain")) === ""
          ? []
          : ["The worktree has changes that are not in a commit"]),
        ...((yield* isIn(start, "HEAD"))
          ? []
          : [
              `The worktree does not have ${start}, the head of the pull request`,
            ]),
        ...commitsWithPrivateAddress(
          yield* git("log", `${MAIN}..HEAD`, "--format=%h %ae %ce"),
        ),
        ...(isNoreply(yield* git("config", "user.email"))
          ? []
          : [
              "Git would make a commit with an address that is not a noreply address",
            ]),
      ];
      if (reasons.length > 0) {
        return yield* refuse(...reasons);
      }

      // Merge main in, and do not rebase: a rebase needs a push with force.
      const isBehind = !(yield* isIn(MAIN, "HEAD"));
      if (isBehind) {
        const { code, output } = yield* runIn(
          { cwd },
          "git",
          "merge-tree",
          "--write-tree",
          "--name-only",
          "--no-messages",
          "HEAD",
          MAIN,
        );
        if (code !== 0) {
          return yield* MergeConflict.make({ files: linesOf(output).slice(1) });
        }
        steps.push(`Merge main into ${branch}`);
        if (mode === "land") {
          yield* git("merge", "--quiet", "--no-edit", MAIN);
        }
      }

      const changed = linesOf(
        yield* git("diff", "--name-only", `${MAIN}...HEAD`),
      );
      /** The nearest folder of a file that has a package. */
      const packageOf = Effect.fnUntraced(
        function* (file: string) {
          let folder = paths.dirname(file);
          while (folder !== ".") {
            if (yield* fs.exists(paths.join(cwd, folder, "package.blood"))) {
              return [folder];
            }
            folder = paths.dirname(folder);
          }
          return [];
        },
        Effect.orElseSucceed(() => []),
      );
      const packages = [
        ...new Set((yield* Effect.forEach(changed, packageOf)).flat()),
      ].toSorted();
      steps.push(
        packages.length === 0
          ? "Run port-check. No Blood package changes"
          : `Run blood-gate on ${packages.join(", ")}`,
        `Push ${branch} without force`,
        "Wait for CI on that commit",
        `Squash-merge #${id} into main`,
      );
      if (mode === "dry-run") {
        return { title, steps, head: start, ranAgain: false };
      }

      const gate = yield* bloodGate({
        workspace: cwd,
        paths: packages,
        ...(packages.length === 0 && { steps: ["port"] as const }),
        ...(input.source !== undefined && { source: input.source }),
      });
      if (!gate.ok) {
        return yield* GateFailed.make({ gate });
      }

      const head = yield* git("rev-parse", "HEAD");
      const { headRefOid: before } = yield* readPull;
      if (before !== start) {
        return yield* HeadChanged.make({ expected: start, found: before });
      }
      if (head !== start) {
        // Git refuses this if somebody pushed after the look above.
        yield* git("push", "--quiet", "origin", `${head}:refs/heads/${branch}`);
      }

      const again = new Set<number>();
      const minutes = input.ciMinutes ?? CI_MINUTES;
      const end = (yield* Clock.currentTimeMillis) + minutes * 60_000;
      /** Wait for all runs of this commit, and give those that failed. */
      const waitForRuns = Effect.gen(function* () {
        for (;;) {
          const { workflow_runs: runs } = yield* ghJson(
            Runs,
            "api",
            `${API}?head_sha=${head}&per_page=100`,
          );
          const isOver = (run: Run) =>
            isDone(run) && (!again.has(run.id) || run.run_attempt > 1);
          if (
            runs.some(({ name }) => name === REQUIRED) &&
            runs.every((run) => isOver(run))
          ) {
            return runs.filter((run) => !isGood(run));
          }
          // GitHub can still show the old head for a moment after the push.
          const { headRefOid: found } = yield* readPull;
          if (found !== head && found !== start) {
            return yield* HeadChanged.make({ expected: head, found });
          }
          if ((yield* Clock.currentTimeMillis) >= end) {
            return yield* CiTimedOut.make({ head, minutes });
          }
          yield* Effect.sleep(`${input.pollSeconds ?? POLL_SECONDS} seconds`);
        }
      });
      for (;;) {
        const failed = yield* Effect.forEach(
          yield* waitForRuns,
          Effect.fnUntraced(function* (run) {
            const jobs = yield* ghJson(
              Jobs,
              "api",
              `${API}/${String(run.id)}/jobs?per_page=100`,
            );
            return { run, jobs };
          }),
        );
        if (failed.length === 0) {
          break;
        }
        const canRunAgain = failed.every(
          ({ run, jobs }) => run.run_attempt === 1 && failedInSetUp(jobs),
        );
        if (!canRunAgain) {
          return yield* CiFailed.make({
            head,
            runs: failed.map(({ run, jobs }) => ({
              workflow: run.name,
              url: run.html_url,
              conclusion: run.conclusion ?? "",
              steps: namesOfFailedSteps(jobs),
            })),
          });
        }
        for (const { run } of failed) {
          again.add(run.id);
          yield* gh("run", "rerun", String(run.id), "--failed");
        }
      }

      const now = yield* readPull;
      if (now.headRefOid !== head) {
        return yield* HeadChanged.make({
          expected: head,
          found: now.headRefOid,
        });
      }
      const late = reasonsAgainst(now);
      if (late.length > 0 || now.mergeable === "CONFLICTING") {
        return yield* refuse(
          ...late,
          ...(now.mergeable === "CONFLICTING"
            ? ["Main changed, and has conflicts with it now"]
            : []),
        );
      }
      // GitHub also refuses if the head is another one at that moment.
      yield* gh("pr", "merge", id, "--squash", "--match-head-commit", head);
      const { state, mergeCommit } = yield* readPull;
      if (state !== "MERGED" || mergeCommit === null) {
        return yield* CommandFailed.make({
          command: "gh pr merge",
          reason: `GitHub took the command, but the pull request is ${state}`,
        });
      }
      return {
        title,
        steps,
        head,
        gate,
        ranAgain: again.size > 0,
        merged: mergeCommit.oid,
      };
    });
  }),
);
