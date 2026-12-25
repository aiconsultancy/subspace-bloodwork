import { Effect, FileSystem, Path, Schema } from "effect";
import { Toml } from "effect/encoding";
import {
  CrateNotFound,
  ManifestInvalid,
  MapRustCrate,
  type RustDependency,
  type RustItem,
  type RustModule,
  type RustNeighbour,
  type RustTest,
  SourceUnreadable,
} from "./contract.ts";
import { readRust, type Scope } from "./rust.ts";

const DependencyTable = Schema.Record(
  Schema.String,
  Schema.Union([
    Schema.String,
    Schema.Struct({
      path: Schema.optionalKey(Schema.String),
      workspace: Schema.optionalKey(Schema.Boolean),
      optional: Schema.optionalKey(Schema.Boolean),
    }),
  ]),
);
const Dependencies = Schema.Struct({
  dependencies: Schema.optionalKey(DependencyTable),
  "dev-dependencies": Schema.optionalKey(DependencyTable),
  "build-dependencies": Schema.optionalKey(DependencyTable),
});
const Target = Schema.Struct({
  name: Schema.optionalKey(Schema.String),
  path: Schema.optionalKey(Schema.String),
});

const CrateManifest = Schema.Struct({
  package: Schema.Struct({ name: Schema.String }),
  lib: Schema.optionalKey(Target),
  bin: Target.pipe(Schema.Array, Schema.optionalKey),
  test: Target.pipe(Schema.Array, Schema.optionalKey),
  target: Schema.optionalKey(Schema.Record(Schema.String, Dependencies)),
  ...Dependencies.fields,
});
const WorkspaceManifest = Schema.Struct({
  workspace: Schema.Struct({
    dependencies: Schema.optionalKey(DependencyTable),
  }),
});

const KINDS = [
  ["dependencies", "normal"],
  ["dev-dependencies", "dev"],
  ["build-dependencies", "build"],
] as const;

/** A file to read, and the module that it holds. */
interface Source {
  readonly file: string;
  readonly target: string;
  readonly scope: Scope;
  /** Whether its modules are next to it, and not in a folder with its name. */
  readonly ownsFolder: boolean;
  /** The files that led here, so that a wrong `#[path]` cannot go round. */
  readonly from: ReadonlyArray<string>;
}

const moduleOf = (target: string, { path }: Scope) =>
  [target, ...path].join("::");

const cfgOf = ({ cfg }: Scope) => (cfg.length > 0 ? { cfg } : {});

export const MapRustCrateLive = MapRustCrate.live(
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const paths = yield* Path.Path;

    const readManifest = <A>(path: string, schema: Schema.Codec<A, unknown>) =>
      fs.readFileString(path).pipe(
        Effect.mapError(({ reason }) =>
          CrateNotFound.make({ path, reason: reason._tag }),
        ),
        Effect.flatMap((text) =>
          Effect.fromResult(Toml.parse(text)).pipe(
            Effect.flatMap(Schema.decodeUnknownEffect(schema)),
            Effect.mapError((cause) =>
              ManifestInvalid.make({ path, issue: cause.message }),
            ),
          ),
        ),
      );

    const isFile = (path: string) =>
      fs.stat(path).pipe(
        Effect.map(({ type }) => type === "File"),
        Effect.orElseSucceed(() => false),
      );

    /** The Rust files in `folder`, or none if it does not exist. */
    const rustFiles = (folder: string, recursive: boolean) =>
      fs.readDirectory(folder, { recursive }).pipe(
        Effect.orElseSucceed(() => []),
        Effect.map((names) =>
          names
            .filter((name) => name.endsWith(".rs"))
            .toSorted()
            .map((name) => paths.join(folder, name)),
        ),
      );

    /** The library, programs and integration tests that Cargo builds. */
    const targetsOf = Effect.fnUntraced(function* (
      root: string,
      manifest: typeof CrateManifest.Type,
    ) {
      const named = (
        kind: string,
        targets: ReadonlyArray<typeof Target.Type>,
      ) =>
        targets.flatMap(({ name, path }) =>
          path === undefined
            ? []
            : [
                {
                  file: paths.join(root, path),
                  target: `${kind}/${name ?? paths.basename(path, ".rs")}`,
                },
              ],
        );
      const found = (kind: string, files: ReadonlyArray<string>) =>
        files.map((file) => ({
          file,
          target: `${kind}/${paths.basename(file, ".rs")}`,
        }));
      const candidates = [
        {
          file: paths.join(root, manifest.lib?.path ?? "src/lib.rs"),
          target: "crate",
        },
        { file: paths.join(root, "src/main.rs"), target: "bin" },
        ...named("bin", manifest.bin ?? []),
        ...named("tests", manifest.test ?? []),
        ...found("bin", yield* rustFiles(paths.join(root, "src/bin"), false)),
        ...found("tests", yield* rustFiles(paths.join(root, "tests"), false)),
      ];
      const files = new Set<string>();
      return yield* Effect.filter(candidates, ({ file }) => {
        const isNew = !files.has(file);
        files.add(file);
        return isNew ? isFile(file) : Effect.succeed(false);
      });
    });

    /** Read the files of the crate, from its targets along its `mod` lines. */
    const readSources = Effect.fnUntraced(function* (
      root: string,
      manifest: typeof CrateManifest.Type,
    ) {
      const modules: Array<typeof RustModule.Type> = [];
      const items: Array<typeof RustItem.Type> = [];
      const tests: Array<typeof RustTest.Type> = [];
      const unresolved: Array<string> = [];
      const lines = new Map<string, number>();

      const targets = yield* targetsOf(root, manifest);
      const sources = targets.map(({ file, target }): Source => ({
        file,
        target,
        scope: {
          path: [],
          public: target === "crate",
          testOnly: target.startsWith("tests/"),
          cfg: [],
        },
        ownsFolder: true,
        from: [],
      }));
      // This grows while the loop reads it.
      for (const source of sources) {
        const { file, target, ownsFolder } = source;
        const text = yield* fs
          .readFileString(file)
          .pipe(
            Effect.mapError(({ reason }) =>
              SourceUnreadable.make({ path: file, reason: reason._tag }),
            ),
          );
        const shown = paths.relative(root, file);
        const count = text.split("\n").length - (text.endsWith("\n") ? 1 : 0);
        lines.set(file, count);

        const rust = readRust(text, source.scope);
        for (const { scope, lines: size } of [
          { scope: source.scope, lines: count },
          ...rust.inline,
        ]) {
          modules.push({
            module: moduleOf(target, scope),
            file: shown,
            lines: size,
            public: scope.public,
            testOnly: scope.testOnly,
            ...cfgOf(scope),
          });
        }
        if (target === "crate") {
          items.push(
            ...rust.items.map(({ scope, kind, name, line }) => ({
              module: moduleOf(target, scope),
              kind,
              name,
              file: shown,
              line,
              ...cfgOf(scope),
            })),
          );
        }
        tests.push(
          ...rust.tests.map(({ scope, name, line, ignored }) => ({
            module: moduleOf(target, scope),
            name,
            file: shown,
            line,
            ignored,
            ...cfgOf(scope),
          })),
        );

        const depth = source.scope.path.length;
        for (const { scope, parents, name, file: named } of rust.declared) {
          const around = parents.slice(depth);
          const folder = paths.join(
            paths.dirname(file),
            ownsFolder || (named !== undefined && around.length === 0)
              ? "."
              : paths.basename(file, ".rs"),
            ...around,
          );
          const candidates =
            named === undefined
              ? [
                  paths.join(folder, `${name}.rs`),
                  paths.join(folder, name, "mod.rs"),
                ]
              : [paths.join(folder, named)];
          const [next] = yield* Effect.filter(candidates, isFile);
          if (next === undefined || source.from.includes(next)) {
            unresolved.push(moduleOf(target, scope));
          } else {
            sources.push({
              file: next,
              target,
              scope,
              ownsFolder:
                named !== undefined || paths.basename(next) === "mod.rs",
              from: [...source.from, file],
            });
          }
        }
      }

      const all = [
        ...(yield* rustFiles(paths.join(root, "src"), true)),
        ...(yield* rustFiles(paths.join(root, "tests"), true)),
      ];
      return {
        lines: [...lines.values()].reduce((sum, count) => sum + count, 0),
        modules,
        items,
        tests,
        unresolved,
        unmapped: all
          .filter((file) => !lines.has(file))
          .map((file) => paths.relative(root, file)),
      };
    });

    /** Split the dependencies into those of this workspace and all others. */
    const dependenciesOf = (
      source: string,
      root: string,
      manifest: typeof CrateManifest.Type,
      shared: typeof DependencyTable.Type,
    ) => {
      const internal: Array<typeof RustNeighbour.Type> = [];
      const external: Array<typeof RustDependency.Type> = [];
      const pathOf = (name: string) => {
        const entry = shared[name];
        return typeof entry === "object" ? entry.path : undefined;
      };
      const tables = [
        { table: manifest, on: {} },
        ...Object.entries(manifest.target ?? {}).map(([target, table]) => ({
          table,
          on: { target },
        })),
      ];
      for (const { table, on } of tables) {
        for (const [key, kind] of KINDS) {
          for (const [name, entry] of Object.entries(table[key] ?? {})) {
            const own = typeof entry === "object" ? entry : {};
            const path = own.workspace
              ? pathOf(name) && paths.resolve(source, pathOf(name) ?? "")
              : own.path && paths.resolve(root, own.path);
            const dependency = {
              name,
              kind,
              optional: own.optional ?? false,
              ...on,
            };
            if (path) {
              internal.push({
                ...dependency,
                path: paths.relative(source, path),
              });
            } else {
              external.push(dependency);
            }
          }
        }
      }
      return { internal, external };
    };

    return Effect.fn(function* ({ source: folder, crate }) {
      const source = paths.resolve(folder);
      const root = paths.join(source, crate);
      const { workspace } = yield* readManifest(
        paths.join(source, "Cargo.toml"),
        WorkspaceManifest,
      );
      const manifest = yield* readManifest(
        paths.join(root, "Cargo.toml"),
        CrateManifest,
      );
      return {
        name: manifest.package.name,
        crate,
        ...(yield* readSources(root, manifest)),
        ...dependenciesOf(source, root, manifest, workspace.dependencies ?? {}),
      };
    });
  }),
);
