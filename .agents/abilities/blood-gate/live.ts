import { Clock, Effect, FileSystem, Path, Schema } from "effect";
import { BUILD_LOCK, makeRunIn } from "../_shell/run.ts";
import {
  BloodGate,
  BloodStopped,
  BloodUnavailable,
  type Diagnostic,
  type GateStep,
  GateTimedOut,
  PathNotFound,
} from "./contract.ts";

const PATIENCE_SECONDS = 1800;
const SHOWN = 5;
const MAX_MESSAGE = 1000;
/** CI is the one list of what `port-check` has to pass. */
const CI = ".github/workflows/check.yml";
const PORT_CHECK = /^\s*- run: blood run port_check\.main -- (\w+)\s*$/gmu;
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
      span: Schema.Struct({ file: Schema.String, line: Schema.Int }).pipe(
        Schema.NullOr,
        Schema.optionalKey,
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

/** What stops the compiler, as one text for each problem. */
const textsOf = (
  answer: typeof Refused.Type | typeof Checked.Type,
): ReadonlyArray<string> =>
  "error" in answer
    ? [`${answer.error}: ${answer.message}`]
    : answer.diagnostics;

const diagnosticsOf = (texts: ReadonlyArray<string>) =>
  texts.slice(0, SHOWN).map(diagnosticOf);

const Shown = Schema.Struct({
  items: Schema.Array(
    Schema.Struct({
      name: Schema.String,
      file: Schema.String,
      text: Schema.String,
    }),
  ),
});
const decodeShown = Schema.decodeEffect(Schema.fromJsonString(Shown));

export const BloodGateLive = BloodGate.live(
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const paths = yield* Path.Path;
    const runIn = yield* makeRunIn;

    return Effect.fn(function* (input) {
      const workspace = paths.resolve(input.workspace);
      const steps = new Set(
        input.steps ?? (["check", "lint", "test", "port"] as const),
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

      const lock = input.lock ?? BUILD_LOCK;
      yield* fs
        .makeDirectory(paths.dirname(lock), { recursive: true })
        .pipe(
          Effect.mapError(({ message }) =>
            BloodUnavailable.make({ reason: message }),
          ),
        );

      /** Run Blood when nothing else builds. */
      const blood = Effect.fnUntraced(function* (
        step: Step,
        ...args: ReadonlyArray<string>
      ) {
        const start = yield* Clock.currentTimeMillis;
        // Blood takes the place of flock, so a time-out stops Blood.
        const under = ["--no-fork", lock, "blood", ...args];
        const { output, problem, code } = yield* runIn(
          { cwd: workspace },
          "flock",
          ...under,
        ).pipe(
          Effect.catchTag("CommandFailed", ({ reason }) =>
            BloodUnavailable.make({ reason }),
          ),
          Effect.timeoutOrElse({
            duration: `${patience} seconds`,
            orElse: () => GateTimedOut.make({ step, seconds: patience }),
          }),
        );
        // Its own mistakes, such as a program that it cannot start.
        if (problem.startsWith("flock:")) {
          return yield* BloodUnavailable.make({ reason: problem.trim() });
        }
        const end = yield* Clock.currentTimeMillis;
        return { output, problem, code, seconds: (end - start) / 1000 };
      });

      /** Run one step, and decode what it prints. */
      const runStep = Effect.fnUntraced(function* <A, E>(
        step: Step,
        decodeOutput: (text: string) => Effect.Effect<A, E>,
      ) {
        const { output, problem, code, seconds } = yield* blood(
          step,
          "--json",
          "--all-errors",
          step,
          ...input.paths,
        );
        const answer = yield* decodeOutput(output).pipe(
          Effect.mapError(() =>
            BloodStopped.make({
              step,
              exitCode: code,
              output: (problem || output).trim().slice(0, MAX_MESSAGE),
            }),
          ),
        );
        return { answer, ok: code === 0, seconds };
      });

      const check = Effect.gen(function* () {
        const { answer, ...rest } = yield* runStep("check", decodeCheck);
        const texts = textsOf(answer);
        return {
          ...rest,
          errors: texts.length,
          diagnostics: diagnosticsOf(texts),
        };
      });

      /**
       * Where definitions are. Blood gives no place for a finding about a whole one,
       * such as a test without an assert.
       */
      const placesOf = Effect.fnUntraced(
        function* (names: ReadonlyArray<string>) {
          // For one name, Blood leaves out the file. It gives it for a list, also if
          // that has the same name two times.
          const list = [...names, ...names.slice(0, 1)];
          const { output } = yield* blood("lint", "--json", "show", ...list);
          const { items } = yield* decodeShown(output);
          return yield* Effect.forEach(items, ({ name, file, text }) =>
            fs.readFileString(paths.join(workspace, file)).pipe(
              Effect.map((source) => {
                // The first line that it shows is the namespace.
                const first = text.split("\n")[1]?.trim() ?? "";
                const at = source
                  .split("\n")
                  .findIndex((line) => line.trim() === first);
                return { name, file, ...(at === -1 ? {} : { line: at + 1 }) };
              }),
            ),
          );
        },
        // The finding is still correct without its place.
        Effect.orElseSucceed(() => []),
      );

      const lint = Effect.gen(function* () {
        const { answer, ...rest } = yield* runStep("lint", decodeLint);
        if (!("findings" in answer)) {
          const texts = textsOf(answer);
          return {
            ...rest,
            errors: texts.length,
            warnings: 0,
            advice: 0,
            diagnostics: diagnosticsOf(texts),
          };
        }
        const { findings, warnings, advice } = answer;
        const first = findings.slice(0, SHOWN);
        const lost = first.filter(({ span }) => !span);
        const places =
          lost.length === 0
            ? []
            : yield* placesOf([...new Set(lost.map((one) => one.def_name))]);
        return {
          ...rest,
          errors: findings.filter(({ severity }) => severity === "error")
            .length,
          warnings,
          advice,
          diagnostics: first.map(({ rule, message, def_name, span }) => {
            const { file, line } =
              span ?? places.find(({ name }) => name === def_name) ?? {};
            return {
              message: `${rule}: ${message} (${def_name})`,
              ...(file !== undefined && { file }),
              ...(line !== undefined && { line }),
            };
          }),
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

      const port = Effect.gen(function* () {
        const ci = yield* fs
          .readFileString(paths.join(workspace, CI))
          .pipe(Effect.orElseSucceed(() => ""));
        const commands = [...ci.matchAll(PORT_CHECK)].map(
          ([, command = ""]) => command,
        );
        const answers = yield* Effect.forEach(
          commands,
          Effect.fnUntraced(function* (command) {
            const compare =
              command === "parity" && input.source !== undefined
                ? ["--source", paths.resolve(input.source)]
                : [];
            const { output, problem, code, seconds } = yield* blood(
              "port",
              "run",
              "port_check.main",
              "--",
              command,
              ...compare,
            );
            const lines = output
              .split("\n")
              .filter((line) => line.startsWith(`${command}: `));
            // It did not run, for example because it does not compile.
            if (lines.length === 0) {
              return yield* BloodStopped.make({
                step: "port",
                exitCode: code,
                output: `${problem}\n${output}`.trim().slice(0, MAX_MESSAGE),
              });
            }
            return { ok: code === 0, seconds, lines };
          }),
        );
        return {
          ok: answers.every(({ ok }) => ok),
          seconds: answers.reduce((sum, { seconds }) => sum + seconds, 0),
          commands,
          summary: answers.flatMap(({ ok, lines }) => (ok ? lines : [])),
          diagnostics: answers
            .filter(({ ok }) => !ok)
            .flatMap(({ lines }) => diagnosticsOf(lines)),
        };
      });

      const checked = steps.has("check") ? { check: yield* check } : {};
      if (checked.check?.ok === false) {
        return { ok: false, ...checked };
      }
      const linted = steps.has("lint") ? { lint: yield* lint } : {};
      const tested = steps.has("test") ? { test: yield* test } : {};
      const ported = steps.has("port") ? { port: yield* port } : {};
      return {
        ok:
          (linted.lint?.ok ?? true) &&
          (tested.test?.ok ?? true) &&
          (ported.port?.ok ?? true),
        ...checked,
        ...linted,
        ...tested,
        ...ported,
      };
    });
  }),
);
