import { Schema } from "effect";
import { Ability } from "suco";

/** A path below the workspace. It has no `..`, and cannot start with `-` or `/`. */
const BloodPath = Schema.String.check(
  Schema.isMaxLength(512),
  Schema.isPattern(/^(?!-)(?!(?:.*\/)?\.\.(?:\/|$))[\w.-]+(?:\/[\w.-]+)*$/u, {
    expected:
      "a relative path of letters, digits, `.`, `_` and `-`, without `..`",
  }),
);

export const GateStep = Schema.Literals(["check", "lint", "test"]);

export const Diagnostic = Schema.Struct({
  message: Schema.String,
  file: Schema.optionalKey(Schema.String),
  line: Schema.optionalKey(Schema.Int),
});

const result = {
  ok: Schema.Boolean,
  /** With the time that it waited for the lock. */
  seconds: Schema.Number,
  /** The first five. The counts have all. */
  diagnostics: Schema.Array(Diagnostic),
};

export const GateReport = Schema.Struct({
  /** Whether every step that you asked for ran and passed. */
  ok: Schema.Boolean,
  check: Schema.optionalKey(Schema.Struct({ ...result, errors: Schema.Int })),
  lint: Schema.optionalKey(
    Schema.Struct({
      ...result,
      errors: Schema.Int,
      warnings: Schema.Int,
      advice: Schema.Int,
    }),
  ),
  test: Schema.optionalKey(
    Schema.Struct({
      ...result,
      passed: Schema.Int,
      failed: Schema.Int,
      /** Tests with `@skip`. */
      skipped: Schema.Int,
      /** Tests that Blood could not build, or targets that it does not know. */
      refused: Schema.Int,
    }),
  ),
});

/** `flock` or `blood` did not start. */
export class BloodUnavailable extends Schema.TaggedError<BloodUnavailable>()(
  "BloodUnavailable",
  { reason: Schema.String },
) {}

/** Blood stopped without a result, for example because it crashed. */
export class BloodStopped extends Schema.TaggedError<BloodStopped>()(
  "BloodStopped",
  { step: GateStep, exitCode: Schema.Int, output: Schema.String },
) {}

export class GateTimedOut extends Schema.TaggedError<GateTimedOut>()(
  "GateTimedOut",
  { step: GateStep, seconds: Schema.Int },
) {}

export class PathNotFound extends Schema.TaggedError<PathNotFound>()(
  "PathNotFound",
  { path: Schema.String },
) {}

export class BloodGate extends Ability("blood-gate", {
  description:
    "Run blood check, lint and test for paths of a Blood workspace, one at a time under the build lock of this machine. Returns counts and the first diagnostics. A failed check ends the run.",
  // Blood writes its store in the workspace.
  effect: "writes",
  input: {
    workspace: Schema.NonEmptyString.annotate({
      description: "The folder with `workspace.blood` or `package.blood`",
    }),
    paths: Schema.NonEmptyArray(BloodPath).annotate({
      description: "Packages or files below `workspace`",
    }),
    steps: Schema.optionalKey(
      Schema.NonEmptyArray(GateStep).annotate({
        description: "All three if absent",
      }),
    ),
    timeoutSeconds: Schema.optionalKey(
      Schema.Int.check(
        Schema.isBetween({ minimum: 1, maximum: 7200 }),
      ).annotate({
        description:
          "For each step, with its wait for the lock. 1800 if absent",
      }),
    ),
    lock: Schema.optionalKey(
      Schema.String.check(Schema.isPattern(/^\/[^\0]+$/u)).annotate({
        description:
          "The file to lock. /tmp/opencode/blood-build.lock if absent",
      }),
    ),
  },
  output: GateReport.fields,
  errors: [BloodUnavailable, BloodStopped, GateTimedOut, PathNotFound],
}) {}
