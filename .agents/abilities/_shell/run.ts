import { Effect, Stream } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import { CommandFailed } from "suco/commands";

/** The build lock of this machine, and what each build under it can use. */
export const BUILD_LOCK = "/tmp/opencode/blood-build.lock";
const JOBS = "2";

interface Options {
  readonly cwd: string;
  /** What the program reads from its standard input. */
  readonly input?: string;
}

/**
 * Make a function that runs a program in a folder, and gives its exit code and what it
 * prints. There is no shell, so each argument stays as it is. `makeRun` of
 * `suco/commands` cannot set a folder or an input.
 */
export const makeRunIn = Effect.map(
  ChildProcessSpawner.ChildProcessSpawner,
  (spawner) =>
    (
      { cwd, input }: Options,
      command: string,
      ...args: ReadonlyArray<string>
    ) =>
      Effect.gen(function* () {
        const { stdout, stderr, exitCode } = yield* spawner.spawn(
          ChildProcess.make(command, args, {
            cwd,
            env: { BLOOD_JOBS: JOBS },
            extendEnv: true,
            stdin:
              input === undefined
                ? "ignore"
                : Stream.make(new TextEncoder().encode(input)),
          }),
        );
        const [output, problem, code] = yield* Effect.all(
          [
            stdout.pipe(Stream.decodeText, Stream.mkString),
            stderr.pipe(Stream.decodeText, Stream.mkString),
            exitCode,
          ],
          { concurrency: "unbounded" },
        );
        return { output, problem, code };
      }).pipe(
        Effect.scoped,
        Effect.catchTag("PlatformError", ({ message }) =>
          CommandFailed.make({
            command: [command, ...args].join(" "),
            reason: message,
          }),
        ),
      ),
);

/** Like `makeRunIn`, but gives only what it prints. Each other exit code than 0 fails. */
export const makeAsk = Effect.map(
  makeRunIn,
  (runIn) =>
    (options: Options, command: string, ...args: ReadonlyArray<string>) =>
      runIn(options, command, ...args).pipe(
        Effect.flatMap(({ output, problem, code }) =>
          code === 0
            ? Effect.succeed(output.trim())
            : CommandFailed.make({
                command: [command, ...args].join(" "),
                reason:
                  `${problem}\n${output}`.trim().slice(0, 2000) ||
                  `Exit code ${String(code)}`,
              }),
        ),
      ),
);
