import { Effect, FileSystem, Path, Schema } from "effect";
import { ManifestInvalid, SourceUnreadable } from "../_rust/errors.ts";
import { MapRustCrate } from "../map-rust-crate/contract.ts";
import { namesInBackticks, pair, readBloodTests } from "./blood.ts";
import {
  type BloodTest,
  CheckPortParity,
  CrateDeferred,
  ModuleNotFound,
  PackageNotFound,
} from "./contract.ts";

const MANIFEST = "package.blood";
const README = "README.md";

/** What this needs of `parity.json`. A port without that file has no deferred crates. */
const decodeParity = Schema.decodeEffect(
  Schema.fromJsonString(
    Schema.Struct({
      crates: Schema.Array(
        Schema.Struct({
          source: Schema.String,
          status: Schema.String,
          note: Schema.optionalKey(Schema.String),
        }),
      ),
    }),
  ),
);

export const CheckPortParityLive = CheckPortParity.live(
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const paths = yield* Path.Path;
    const mapRustCrate = yield* MapRustCrate;

    /** The Blood files of the package in `root`, without packages below it. */
    const bloodFiles = Effect.fnUntraced(function* (root: string) {
      const files: Array<string> = [];
      // This grows while the loop reads it.
      const folders = [root];
      for (const folder of folders) {
        const names = yield* fs.readDirectory(folder);
        if (folder !== root && names.includes(MANIFEST)) {
          continue;
        }
        for (const name of names.toSorted()) {
          const path = paths.join(folder, name);
          if (name.endsWith(".blood") && name !== MANIFEST) {
            files.push(path);
          } else if (
            !name.startsWith(".") &&
            (yield* fs.stat(path)).type === "Directory"
          ) {
            folders.push(path);
          }
        }
      }
      return files;
    });

    const readTests = Effect.fnUntraced(function* (root: string) {
      const tests: Array<typeof BloodTest.Type> = [];
      for (const path of yield* bloodFiles(root)) {
        const file = paths.relative(root, path);
        const text = yield* fs.readFileString(path);
        tests.push(...readBloodTests(text).map((test) => ({ ...test, file })));
      }
      return tests;
    });

    return Effect.fn(function* ({
      source,
      crate,
      port,
      package: named,
      modules,
    }) {
      const { crates } = yield* fs
        .readFileString(paths.resolve(port, "parity.json"))
        .pipe(
          Effect.orElseSucceed(() => '{"crates":[]}'),
          Effect.flatMap(decodeParity),
          Effect.mapError(({ message }) =>
            ManifestInvalid.make({ path: "parity.json", issue: message }),
          ),
        );
      const row = crates.find((one) => one.source === crate);
      if (row?.status === "deferred") {
        return yield* CrateDeferred.make({ crate, note: row.note ?? "" });
      }
      const root = paths.resolve(port, named ?? crate);
      const isPackage = yield* fs
        .exists(paths.join(root, MANIFEST))
        .pipe(Effect.orElseSucceed(() => false));
      if (!isPackage) {
        return yield* PackageNotFound.make({ path: root });
      }
      const map = yield* mapRustCrate({ source, crate });
      for (const module of modules ?? []) {
        if (!map.modules.some((one) => one.module === module)) {
          return yield* ModuleNotFound.make({ crate, module });
        }
      }
      const rust = map.tests.filter(
        ({ module }) =>
          modules?.some(
            (one) => module === one || module.startsWith(`${one}::`),
          ) ?? true,
      );
      const blood = yield* readTests(root).pipe(
        Effect.mapError(({ reason }) =>
          SourceUnreadable.make({ path: root, reason: reason._tag }),
        ),
      );
      const dropped = yield* fs.readFileString(paths.join(root, README)).pipe(
        Effect.orElseSucceed(() => ""),
        Effect.map(namesInBackticks),
      );

      // Pair all tests, so that those of other modules are not extra.
      const pairs = pair(map.tests, blood);
      const taken = new Set(pairs.values());
      const matched = rust.flatMap((test) => pairs.get(test) ?? []);
      const absent = rust
        .filter((test) => !pairs.has(test))
        .map((test) => ({ ...test, title: test.name.replaceAll("_", " ") }));
      return {
        crate,
        package: named ?? crate,
        rust: rust.length,
        blood: blood.length,
        matched: matched.length,
        missing: absent.filter(({ name }) => !dropped.has(name)),
        dropped: absent.filter(({ name }) => dropped.has(name)),
        skipped: matched.filter(({ skipped }) => skipped),
        extra: blood.filter((test) => !taken.has(test)),
      };
    });
  }),
);
