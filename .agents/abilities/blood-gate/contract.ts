import { Schema } from "effect";
import { Ability } from "suco";
import { RelativePath } from "../_shell/paths.ts";

export const GateStep = Schema.Literals(["check", "lint", "test", "port"]);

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
  port: Schema.optionalKey(
    Schema.Struct({
      ...result,
      /** The commands of `port-check` that ran. */
      commands: Schema.Array(Schema.String),
      /** What they say about the whole port, to quote in a pull request. */
      summary: Schema.Array(Schema.String),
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
    "Run blood check, lint and test for paths of a Blood workspace, and the port-check commands that CI runs, one at a time under the build lock of this machine. Returns counts and the first diagnostics with file and line. A failed check ends the run.",
  // Blood writes its store in the workspace.
  effect: "writes",
  input: {
    workspace: Schema.NonEmptyString.annotate({
      description: "The folder with `workspace.blood` or `package.blood`",
    }),
    paths: Schema.Array(RelativePath).annotate({
      description:
        "Packages or files below `workspace`. An empty list means all of it",
    }),
    steps: Schema.optionalKey(
      Schema.NonEmptyArray(GateStep).annotate({
        description:
          "All four if absent. `port` runs port-check, which looks at the whole workspace",
      }),
    ),
    source: Schema.optionalKey(
      Schema.NonEmptyString.annotate({
        description:
          "The folder of the Rust workspace. With it, `port-check parity` also compares the numbers in parity.json",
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
      Schema.String.check(
        Schema.isPattern(/^\/[^\0]+$/u, { expected: "an absolute path" }),
      ).annotate({
        description:
          "The file to lock. /tmp/opencode/blood-build.lock if absent",
      }),
    ),
  },
  output: GateReport.fields,
  errors: [BloodUnavailable, BloodStopped, GateTimedOut, PathNotFound],
}) {}
