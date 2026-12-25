import { Schema } from "effect";

const PRIVATE = /@users\.noreply\.github\.com$/u;
/** GitHub commits a squash or an edit on its site with this address. */
const GITHUB = "noreply@github.com";
/** Not a failure: for example, a job that does not apply to the change. */
const GOOD = new Set(["success", "skipped", "neutral"]);
/** The checks of this project in CI. All steps before them only set up the machine. */
const PROJECT_CHECK = /^Run blood (?:check|lint|test|run)\b/u;

export const PullRequest = Schema.Struct({
  title: Schema.String,
  state: Schema.String,
  isDraft: Schema.Boolean,
  isCrossRepository: Schema.Boolean,
  mergeable: Schema.String,
  headRefName: Schema.String,
  headRefOid: Schema.String,
  baseRefName: Schema.String,
  mergeCommit: Schema.NullOr(Schema.Struct({ oid: Schema.String })),
});
export const FIELDS = Object.keys(PullRequest.fields).join(",");

export const Runs = Schema.Struct({
  workflow_runs: Schema.Array(
    Schema.Struct({
      id: Schema.Int,
      name: Schema.String,
      status: Schema.String,
      conclusion: Schema.NullOr(Schema.String),
      run_attempt: Schema.Int,
      html_url: Schema.String,
    }),
  ),
});
export type Run = (typeof Runs.Type)["workflow_runs"][number];

export const Jobs = Schema.Struct({
  jobs: Schema.Array(
    Schema.Struct({
      name: Schema.String,
      conclusion: Schema.NullOr(Schema.String),
      steps: Schema.Array(
        Schema.Struct({
          name: Schema.String,
          conclusion: Schema.NullOr(Schema.String),
        }),
      ),
    }),
  ),
});

/** What somebody must do before this pull request can land. */
export const reasonsAgainst = (
  pull: typeof PullRequest.Type,
): ReadonlyArray<string> => [
  ...(pull.state === "OPEN" ? [] : [`It is ${pull.state}`]),
  ...(pull.isDraft ? ["It is a draft"] : []),
  ...(pull.isCrossRepository ? ["It is from a fork"] : []),
  ...(pull.baseRefName === "main"
    ? []
    : [`Its base is ${pull.baseRefName}, and not main`]),
  ...(pull.headRefName === "main" ? ["Its branch is main"] : []),
];

/** Read `git log --format=%h %ae %ce`. An address itself is not shown. */
export const commitsWithPrivateAddress = (log: string): ReadonlyArray<string> =>
  log
    .split("\n")
    .filter((line) => line !== "")
    .flatMap((line) => {
      const [hash = "", author = "", committer = ""] = line.split(" ");
      return PRIVATE.test(author) &&
        (PRIVATE.test(committer) || committer === GITHUB)
        ? []
        : [
            `Commit ${hash} has an address that is not a GitHub noreply address`,
          ];
    });

export const isNoreply = (address: string) => PRIVATE.test(address);

export const isDone = ({ status }: Run) => status === "completed";
export const isGood = ({ conclusion }: Run) => GOOD.has(conclusion ?? "");

const failedSteps = ({ jobs }: typeof Jobs.Type) =>
  jobs
    .filter(({ conclusion }) => !GOOD.has(conclusion ?? ""))
    .map(({ steps, name }) => ({
      name,
      steps,
      failed: steps
        .filter(({ conclusion }) => conclusion === "failure")
        .map((step) => step.name),
    }));

export const namesOfFailedSteps = (jobs: typeof Jobs.Type) =>
  failedSteps(jobs).flatMap(({ name, failed }) =>
    failed.length === 0 ? [name] : failed.map((step) => `${name}: ${step}`),
  );

/**
 * Whether each failed job stopped before a check of this project started, such as when
 * the download of Blood fails. Without such a check in the job, nobody can say.
 */
export const failedInSetUp = (jobs: typeof Jobs.Type) => {
  const failed = failedSteps(jobs);
  return (
    failed.length > 0 &&
    failed.every(({ steps, failed: names }) => {
      const checks = steps.filter(({ name }) => PROJECT_CHECK.test(name));
      return (
        names.length > 0 &&
        checks.length > 0 &&
        checks.every(({ conclusion }) => conclusion === "skipped")
      );
    })
  );
};
