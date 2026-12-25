import { Schema } from "effect";
import { Ability } from "suco";
import { CommandFailed } from "suco/commands";
import {
  BloodGate,
  BloodStopped,
  BloodUnavailable,
  GateReport,
  GateTimedOut,
  PathNotFound,
} from "../blood-gate/contract.ts";

const Texts = Schema.Array(Schema.String);

/** Somebody must do something first. Nothing was changed. */
export class NotReadyToLand extends Schema.TaggedError<NotReadyToLand>()(
  "NotReadyToLand",
  { reasons: Texts },
) {}

/** Somebody else pushed to the pull request. Look at that before you land it. */
export class HeadChanged extends Schema.TaggedError<HeadChanged>()(
  "HeadChanged",
  { expected: Schema.String, found: Schema.String },
) {}

/** `main` does not merge into the branch. The worktree is as it was. */
export class MergeConflict extends Schema.TaggedError<MergeConflict>()(
  "MergeConflict",
  { files: Texts },
) {}

/** Nothing was pushed. */
export class GateFailed extends Schema.TaggedError<GateFailed>()("GateFailed", {
  gate: GateReport,
}) {}

const FailedRun = Schema.Struct({
  workflow: Schema.String,
  url: Schema.String,
  conclusion: Schema.String,
  /** The steps that failed. */
  steps: Texts,
});

export class CiFailed extends Schema.TaggedError<CiFailed>()("CiFailed", {
  head: Schema.String,
  runs: Schema.Array(FailedRun),
}) {}

export class CiTimedOut extends Schema.TaggedError<CiTimedOut>()("CiTimedOut", {
  head: Schema.String,
  minutes: Schema.Int,
}) {}

export class LandPr extends Ability("land-pr", {
  description:
    "Land one open pull request of this repository: check the commit addresses, merge main into the branch, run blood-gate on the packages that it changes, push without force, wait for CI on that exact commit, and squash-merge it into main if all of it passed. Runs CI one more time only if it failed before a project check started. The mode `dry-run` changes nothing and gives the plan.",
  // It changes main for everybody, and only a new commit can take that back.
  effect: "destroys",
  input: {
    number: Schema.Int.check(Schema.isGreaterThan(0)).annotate({
      description: "The number of the pull request",
    }),
    worktree: Schema.NonEmptyString.annotate({
      description:
        "The folder with the branch of the pull request, without changes that are not in a commit",
    }),
    // Not a flag that can be left out: Suco ignores a field with a wrong name.
    mode: Schema.Literals(["dry-run", "land"]),
    source: Schema.optionalKey(
      Schema.NonEmptyString.annotate({
        description:
          "The folder of the Rust workspace, so that the gate also compares the numbers in parity.json",
      }),
    ),
    ciMinutes: Schema.optionalKey(
      Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 180 })).annotate(
        { description: "How long to wait for CI. 45 if absent" },
      ),
    ),
    pollSeconds: Schema.optionalKey(
      Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 300 })).annotate(
        { description: "The time between two looks at CI. 15 if absent" },
      ),
    ),
  },
  output: {
    title: Schema.String,
    /** What it did, or what it would do. */
    steps: Texts,
    /** The commit that CI checked. In a dry run, the head as it is now. */
    head: Schema.String,
    gate: Schema.optionalKey(GateReport),
    /** Whether CI ran a second time. */
    ranAgain: Schema.Boolean,
    /** The commit on main. */
    merged: Schema.optionalKey(Schema.String),
  },
  errors: [
    NotReadyToLand,
    HeadChanged,
    MergeConflict,
    GateFailed,
    CiFailed,
    CiTimedOut,
    CommandFailed,
    BloodUnavailable,
    BloodStopped,
    GateTimedOut,
    PathNotFound,
  ],
  uses: [BloodGate],
}) {}
