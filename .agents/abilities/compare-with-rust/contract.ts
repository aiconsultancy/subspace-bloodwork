import { Schema } from "effect";
import { Ability } from "suco";
import { CommandFailed } from "suco/commands";

const Program = Schema.NonEmptyArray(Schema.NonEmptyString);

/** A program did not give a JSON list with one entry for each case. */
export class ResultsInvalid extends Schema.TaggedError<ResultsInvalid>()(
  "ResultsInvalid",
  {
    program: Schema.Literals(["generate", "reference", "port"]),
    reason: Schema.String,
  },
) {}

export class CompareTimedOut extends Schema.TaggedError<CompareTimedOut>()(
  "CompareTimedOut",
  { program: Schema.String, seconds: Schema.Int },
) {}

export class CompareWithRust extends Ability("compare-with-rust", {
  description:
    "Give the same generated cases to a program with the original code, such as a small Rust program that includes the original files, and to one with the Blood port, and report each case where their answers differ, with the seed that makes it again. You write the three small programs. The two that answer run under the build lock.",
  // It runs the programs that the caller names.
  effect: "writes",
  input: {
    folder: Schema.NonEmptyString.annotate({
      description: "Where the programs run",
    }),
    generate: Program.annotate({
      description:
        'A program and its arguments, such as ["python3","gen.py"]. It gets the seed and the count as two more arguments, and prints a JSON list of cases',
    }),
    reference: Program.annotate({
      description:
        'The original, such as ["cargo","run","--release","--quiet"]. It reads the list of cases from its standard input, and prints a JSON list with one answer for each',
    }),
    port: Program.annotate({
      description:
        'The port, such as ["blood","run","compare.main"]. It reads and prints the same as `reference`',
    }),
    seed: Schema.Int,
    count: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 100_000 })),
    timeoutSeconds: Schema.optionalKey(
      Schema.Int.check(
        Schema.isBetween({ minimum: 1, maximum: 7200 }),
      ).annotate({
        description:
          "For each program, with its wait for the lock. 1800 if absent",
      }),
    ),
  },
  output: {
    seed: Schema.Int,
    cases: Schema.Int,
    different: Schema.Int,
    /** How often each part of an answer differs, if the answers have parts. */
    parts: Schema.Record(Schema.String, Schema.Int),
    /** The first five. */
    differences: Schema.Array(
      Schema.Struct({
        index: Schema.Int,
        case: Schema.Json,
        reference: Schema.Json,
        port: Schema.Json,
      }),
    ),
  },
  errors: [CommandFailed, ResultsInvalid, CompareTimedOut],
}) {}
