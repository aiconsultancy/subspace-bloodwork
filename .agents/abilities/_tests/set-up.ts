import { afterAll, beforeAll, expect, setDefaultTimeout } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const SUCO = process.env["SUCO"] ?? "";
export const FRAMEWORK = process.env["SUBSPACE_FRAMEWORK"] ?? "";
export const NAMES = [
  "blood-gate",
  "check-port-parity",
  "compare-with-rust",
  "land-pr",
  "map-rust-crate",
  "port-status",
  "trace-feature-use",
];

type Env = Readonly<Record<string, string>>;

/** A temporary folder where Suco has the abilities, added as other people add them. */
export const setUp = () => {
  // Blood waits for the build lock, which other work on this machine can hold. Bun keeps
  // this for one file, so each file has to set it.
  setDefaultTimeout(900_000);
  const root = mkdtempSync(join(tmpdir(), "port-abilities-"));

  const execute = (
    command: ReadonlyArray<string>,
    env: Env = {},
    cwd = root,
  ) => {
    const { stdout, stderr, exitCode } = Bun.spawnSync([...command], {
      cwd,
      env: {
        ...process.env,
        HOME: join(root, "home"),
        SUCO_DATA: join(root, "data"),
        // If it is set, it has the abilities that the user trusts.
        XDG_STATE_HOME: join(root, "state"),
        ...env,
      },
    });
    return { stdout: String(stdout), stderr: String(stderr), exitCode };
  };

  /** Run a program that must work, and get what it prints. */
  const sh = (cwd: string, ...command: ReadonlyArray<string>) => {
    const { stdout, stderr, exitCode } = execute(command, {}, cwd);
    expect({ command, stderr, exitCode }).toMatchObject({ exitCode: 0 });
    return stdout.trim();
  };

  const suco = (...args: ReadonlyArray<string>) => execute([SUCO, ...args]);

  /** Run an ability, and get its output. It must not fail. */
  const run = (ability: string, input: object, env: Env = {}) => {
    const { stdout, stderr, exitCode } = execute(
      [SUCO, "run", ability, "--input", JSON.stringify(input)],
      env,
    );
    expect({ stderr, exitCode }).toEqual({ stderr: "", exitCode: 0 });
    return JSON.parse(stdout);
  };

  /** Run an ability that must fail, and get its error. */
  const fail = (ability: string, input: object, env: Env = {}) => {
    const { stdout, stderr, exitCode } = execute(
      [SUCO, "run", ability, "--input", JSON.stringify(input)],
      env,
    );
    expect({ stdout, exitCode }).toEqual({ stdout: "", exitCode: 1 });
    return JSON.parse(stderr);
  };

  const write = async (
    folder: string,
    files: Readonly<Record<string, string>>,
  ) => {
    for (const [path, text] of Object.entries(files)) {
      await Bun.write(join(folder, path), text);
    }
  };

  beforeAll(() => {
    expect(SUCO, "Set SUCO to the main.ts of a checkout of suco").not.toBe("");
    // A project of its own. In another one, Suco would look for the abilities there.
    sh(root, "git", "init", "--quiet");
    // Suco adds only what is in a commit.
    const repository = join(root, "repository");
    const identity = ["-c", "user.name=t", "-c", "user.email=t@localhost"];
    sh(root, "mkdir", "-p", join(repository, ".agents"), join(root, "home"));
    sh(
      root,
      "cp",
      "-r",
      join(import.meta.dir, ".."),
      join(repository, ".agents/abilities"),
    );
    sh(repository, "git", "init", "--quiet");
    sh(repository, "git", "add", ".");
    sh(repository, "git", ...identity, "commit", "--quiet", "-m", "test");
    const added = suco("add", repository);
    expect(added).toMatchObject({ stderr: "", exitCode: 0 });
    expect(JSON.parse(added.stdout)).toMatchObject({ abilities: NAMES });
  });
  afterAll(() => {
    rmSync(root, { recursive: true, force: true });
  });
  return { root, execute, sh, suco, run, fail, write };
};
