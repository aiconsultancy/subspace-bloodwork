import { Clock, Effect, FileSystem, Path, Schema, Stream } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import {
  BloodGate,
  BloodStopped,
  BloodUnavailable,
  type Diagnostic,
  type GateStep,
  GateTimedOut,
  PathNotFound,
} from "./contract.ts";

const LOCK = "/tmp/opencode/blood-build.lock";
const PATIENCE_SECONDS = 1800;
const JOBS = "2";
const SHOWN = 5;
const MAX_MESSAGE = 1000;

type Step = typeof GateStep.Type;

/** What each command prints if Blood cannot start on it. */
const Refused = Schema.Struct({
  error: Schema.String,
  message: Schema.String,
});
const Checked = Schema.Struct({ diagnostics: Schema.Array(Schema.String) });
const Linted = Schema.Struct({
  warnings: Schema.Int,
  advice: Schema.Int,
  findings: Schema.Array(
    Schema.Struct({
      rule: Schema.String,
      severity: Schema.String,
      message: Schema.String,
      def_name: Schema.String,
      // A finding about a whole definition has no place.
      span: Schema.optionalKey(
        Schema.Struct({ file: Schema.String, line: Schema.Int }),
      ),
    }),
  ),
});
const Tested = Schema.Struct({
  passed: Schema.Int,
  failed: Schema.Int,
  skipped: Schema.Int,
  refused: Schema.Int,
  choices: Schema.Array(
    Schema.Struct({
      name: Schema.String,
      observation: Schema.NullOr(
        Schema.Struct({ stop: Schema.String, detail: Schema.String }),
      ),
    }),
  ),
  refusals: Schema.Array(
    Schema.Struct({ name: Schema.String, why: Schema.String }),
  ),
});

const decode = <A>(schema: Schema.Codec<A, unknown>) =>
  Schema.decodeUnknownEffect(Schema.fromJsonString(schema));
const decodeCheck = decode(Schema.Union([Refused, Checked]));
// A package that does not compile gives the answer of `check`.
const decodeLint = decode(Schema.Union([Refused, Linted, Checked]));
const decodeTest = decode(Schema.Union([Refused, Tested]));

/** Blood shows the place after an arrow. The text can name others before that. */
const ARROW = /--> ([\w./-]+\.blood):(\d+)/u;
const PLACE = /([\w./-]+\.blood):(\d+)/u;

const diagnosticOf = (text: string): typeof Diagnostic.Type => {
  const [, file, line] = ARROW.exec(text) ?? PLACE.exec(text) ?? [];
  return {
    message: text.trim().slice(0, MAX_MESSAGE),
    ...(file === undefined ? {} : { file, line: Number(line) }),
  };
};

const diagnosticsOf = (texts: ReadonlyArray<string>) =>
  texts.slice(0, SHOWN).map(diagnosticOf);

export const BloodGateLive = BloodGate.live(
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const paths = yield* Path.Path;
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;

    return Effect.fn(function* (input) {
      const workspace = paths.resolve(input.workspace);
      const steps = new Set(
        input.steps ?? (["check", "lint", "test"] as const),
      );
      const patience = input.timeoutSeconds ?? PATIENCE_SECONDS;

      for (const path of [".", ...input.paths]) {
        const full = paths.join(workspace, path);
        const exists = yield* fs
          .exists(full)
          .pipe(Effect.orElseSucceed(() => false));
        if (!exists) {
          return yield* PathNotFound.make({ path: full });
        }
      }

      const lock = input.lock ?? LOCK;
      yield* fs
        .makeDirectory(paths.dirname(lock), { recursive: true })
        .pipe(
          Effect.mapError(({ message }) =>
            BloodUnavailable.make({ reason: message }),
          ),
        );

      /** Run one command, and decode what it prints. */
      const run = Effect.fnUntraced(function* <A, E>(
        step: Step,
        decodeOutput: (text: string) => Effect.Effect<A, E>,
      ) {
        const start = yield* Clock.currentTimeMillis;
        const { stdout, stderr, exitCode } = yield* spawner.spawn(
          ChildProcess.make(
            "flock",
            [
              // Blood takes the place of flock, so a time-out stops Blood.
              "--no-fork",
              lock,
              "blood",
              "--json",
              "--all-errors",
              step,
              ...input.paths,
            ],
            {
              cwd: workspace,
              env: { BLOOD_JOBS: JOBS },
              extendEnv: true,
              stdin: "ignore",
            },
          ),
        );
        const [output, problem, code] = yield* Effect.all(
          [
            stdout.pipe(Stream.decodeText, Stream.mkString),
            stderr.pipe(Stream.decodeText, Stream.mkString),
            exitCode,
          ],
          { concurrency: "unbounded" },
        );
        // Its own mistakes, such as a program that it cannot start.
        if (problem.startsWith("flock:")) {
          return yield* BloodUnavailable.make({ reason: problem.trim() });
        }
        const answer = yield* decodeOutput(output).pipe(
          Effect.mapError(() =>
            BloodStopped.make({
              step,
              exitCode: code,
              output: (problem || output).trim().slice(0, MAX_MESSAGE),
            }),
          ),
        );
        const end = yield* Clock.currentTimeMillis;
        return { answer, ok: code === 0, seconds: (end - start) / 1000 };
      });

      const runStep = <A, E>(
        step: Step,
        decodeOutput: (text: string) => Effect.Effect<A, E>,
      ) =>
        run(step, decodeOutput).pipe(
          Effect.scoped,
          Effect.catchTag("PlatformError", ({ message }) =>
            BloodUnavailable.make({ reason: message }),
          ),
          Effect.timeoutOrElse({
            duration: `${patience} seconds`,
            orElse: () => GateTimedOut.make({ step, seconds: patience }),
          }),
        );

      const check = Effect.gen(function* () {
        const { answer, ...rest } = yield* runStep("check", decodeCheck);
        const texts =
          "error" in answer
            ? [`${answer.error}: ${answer.message}`]
            : answer.diagnostics;
        return {
          ...rest,
          errors: texts.length,
          diagnostics: diagnosticsOf(texts),
        };
      });

      const lint = Effect.gen(function* () {
        const { answer, ...rest } = yield* runStep("lint", decodeLint);
        if ("findings" in answer) {
          return {
            ...rest,
            errors: answer.findings.filter(
              ({ severity }) => severity === "error",
            ).length,
            warnings: answer.warnings,
            advice: answer.advice,
            diagnostics: answer.findings
              .slice(0, SHOWN)
              .map(({ rule, message, def_name, span }) => ({
                message: `${rule}: ${message} (${def_name})`,
                ...(span && { file: span.file, line: span.line }),
              })),
          };
        }
        const texts =
          "error" in answer
            ? [`${answer.error}: ${answer.message}`]
            : answer.diagnostics;
        return {
          ...rest,
          errors: texts.length,
          warnings: 0,
          advice: 0,
          diagnostics: diagnosticsOf(texts),
        };
      });

      const test = Effect.gen(function* () {
        const { answer, ...rest } = yield* runStep("test", decodeTest);
        if ("error" in answer) {
          return {
            ...rest,
            passed: 0,
            failed: 0,
            skipped: 0,
            refused: 1,
            diagnostics: diagnosticsOf([`${answer.error}: ${answer.message}`]),
          };
        }
        const { passed, failed, skipped, refused } = answer;
        const failures = answer.choices.flatMap(({ name, observation }) =>
          observation === null || observation.stop === "Complete"
            ? []
            : [`${name}: ${observation.detail || observation.stop}`],
        );
        const refusals = answer.refusals.map(
          ({ name, why }) => `${name}: ${why}`,
        );
        return {
          ...rest,
          passed,
          failed,
          skipped,
          refused,
          diagnostics: diagnosticsOf([...failures, ...refusals]),
        };
      });

      const checked = steps.has("check") ? { check: yield* check } : {};
      if (checked.check?.ok === false) {
        return { ok: false, ...checked };
      }
      const linted = steps.has("lint") ? { lint: yield* lint } : {};
      const tested = steps.has("test") ? { test: yield* test } : {};
      return {
        ok: (linted.lint?.ok ?? true) && (tested.test?.ok ?? true),
        ...checked,
        ...linted,
        ...tested,
      };
    });
  }),
);
