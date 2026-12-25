import { Effect, FileSystem, Path, Schema } from "effect";
import { BUILD_LOCK, makeAsk } from "../_shell/run.ts";
import {
  CompareTimedOut,
  CompareWithRust,
  ResultsInvalid,
} from "./contract.ts";

const PATIENCE_SECONDS = 1800;
const SHOWN = 5;

const List = Schema.Json.pipe(Schema.Array, Schema.fromJsonString);
const decodeList = Schema.decodeEffect(List);
const encodeList = Schema.encodeEffect(List);

/** The parts of an answer: the fields of an object, or the places of a list. */
const partsOf = (value: Schema.Json | undefined): Map<string, Schema.Json> =>
  new Map(
    typeof value === "object" && value !== null ? Object.entries(value) : [],
  );

/** Whether two answers are the same. The order of the fields does not count. */
const isSame = (
  a: Schema.Json | undefined,
  b: Schema.Json | undefined,
): boolean => {
  if (
    typeof a !== "object" ||
    typeof b !== "object" ||
    a === null ||
    b === null ||
    Array.isArray(a) !== Array.isArray(b)
  ) {
    return a === b;
  }
  const [left, right] = [partsOf(a), partsOf(b)];
  return (
    left.size === right.size &&
    [...left].every(([key, value]) => isSame(value, right.get(key)))
  );
};

export const CompareWithRustLive = CompareWithRust.live(
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const paths = yield* Path.Path;
    const ask = yield* makeAsk;

    return Effect.fn(function* (input) {
      const cwd = paths.resolve(input.folder);
      const seconds = input.timeoutSeconds ?? PATIENCE_SECONDS;
      yield* fs
        .makeDirectory(paths.dirname(BUILD_LOCK), { recursive: true })
        .pipe(Effect.ignore);

      /** Run a program that prints a list of `count` entries. */
      const listFrom = Effect.fnUntraced(function* (
        program: "generate" | "reference" | "port",
        text: string,
        [command, ...args]: readonly [string, ...ReadonlyArray<string>],
      ) {
        const output = yield* ask({ cwd, input: text }, command, ...args).pipe(
          Effect.timeoutOrElse({
            duration: `${seconds} seconds`,
            orElse: () => CompareTimedOut.make({ program, seconds }),
          }),
        );
        const list = yield* decodeList(output).pipe(
          Effect.mapError(({ message }) =>
            ResultsInvalid.make({
              program,
              reason: `${message.slice(0, 500)}\nIt printed: ${output.slice(0, 500)}`,
            }),
          ),
        );
        if (list.length !== input.count) {
          return yield* ResultsInvalid.make({
            program,
            reason: `It gave ${String(list.length)} entries for ${String(input.count)} cases`,
          });
        }
        return list;
      });

      const cases = yield* listFrom("generate", "", [
        ...input.generate,
        String(input.seed),
        String(input.count),
      ]);
      const text = yield* encodeList(cases).pipe(Effect.orDie);
      const locked = ["flock", "--no-fork", BUILD_LOCK] as const;
      const reference = yield* listFrom("reference", text, [
        ...locked,
        ...input.reference,
      ]);
      const port = yield* listFrom("port", text, [...locked, ...input.port]);

      const different = cases.flatMap((one, index) => {
        const answers = {
          reference: reference[index] ?? null,
          port: port[index] ?? null,
        };
        return isSame(answers.reference, answers.port)
          ? []
          : [{ index, case: one, ...answers }];
      });
      const parts: Record<string, number> = {};
      for (const { reference: left, port: right } of different) {
        const [a, b] = [partsOf(left), partsOf(right)];
        for (const key of new Set([...a.keys(), ...b.keys()])) {
          if (!isSame(a.get(key), b.get(key))) {
            parts[key] = (parts[key] ?? 0) + 1;
          }
        }
      }
      return {
        seed: input.seed,
        cases: cases.length,
        different: different.length,
        parts,
        differences: different.slice(0, SHOWN),
      };
    });
  }),
);
