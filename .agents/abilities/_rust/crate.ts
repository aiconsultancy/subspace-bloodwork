import { Effect, FileSystem, Path, Schema } from "effect";
import { Toml } from "effect/encoding";
import { CrateNotFound, ManifestInvalid, SourceUnreadable } from "./errors.ts";
import { type RustFile, readRust, type Scope } from "./rust.ts";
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
    members: Schema.String.pipe(Schema.Array, Schema.optionalKey),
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

/** A file that Cargo builds, with what it has. */
export interface CrateFile {
  /** Below the folder of the crate. */
  readonly file: string;
  readonly target: string;
  readonly scope: Scope;
  readonly lines: number;
  readonly rust: RustFile;
}

interface Dependency {
  readonly name: string;
  readonly kind: "normal" | "dev" | "build";
  readonly optional: boolean;
  readonly target?: string;
}

/** A copy of another project in the crate, as `port-check` counts it: apart. */
const VENDORED = /^(?:.*\/)?vendor\/[^/]+/u;

export const moduleOf = (target: string, { path }: Scope) =>
  [target, ...path].join("::");

/** Make a function that reads a crate of a Rust workspace, without a build. */
export const makeReadCrate = Effect.gen(function* () {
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
    const named = (kind: string, targets: ReadonlyArray<typeof Target.Type>) =>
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

  const readText = (path: string) =>
    fs
      .readFileString(path)
      .pipe(
        Effect.mapError(({ reason }) =>
          SourceUnreadable.make({ path, reason: reason._tag }),
        ),
      );

  /** Read the files of the crate, from its targets along its `mod` lines. */
  const readSources = Effect.fnUntraced(function* (
    root: string,
    manifest: typeof CrateManifest.Type,
  ) {
    const files: Array<CrateFile> = [];
    const unresolved: Array<string> = [];
    const seen = new Set<string>();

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
      const { file, target, scope, ownsFolder, from } = source;
      const text = yield* readText(file);
      const rust = readRust(text, scope);
      seen.add(file);
      files.push({
        file: paths.relative(root, file),
        target,
        scope,
        lines: text.split("\n").length - (text.endsWith("\n") ? 1 : 0),
        rust,
      });

      for (const declared of rust.declared) {
        const { name, file: named } = declared;
        const around = declared.parents.slice(scope.path.length);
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
        if (next === undefined || from.includes(next)) {
          unresolved.push(moduleOf(target, declared.scope));
        } else {
          sources.push({
            file: next,
            target,
            scope: declared.scope,
            ownsFolder:
              named !== undefined || paths.basename(next) === "mod.rs",
            from: [...from, file],
          });
        }
      }
    }

    const all = [
      ...(yield* rustFiles(paths.join(root, "src"), true)),
      ...(yield* rustFiles(paths.join(root, "tests"), true)),
    ];
    const copyOf = ({ file }: CrateFile) => VENDORED.exec(file)?.[0];
    const copies = Map.groupBy(
      files.filter((one) => copyOf(one) !== undefined),
      (one) => copyOf(one) ?? "",
    );
    return {
      files: files.filter((one) => copyOf(one) === undefined),
      vendored: [...copies].map(([path, copy]) => ({
        path,
        lines: copy.reduce((sum, { lines }) => sum + lines, 0),
        tests: copy.reduce((sum, { rust }) => sum + rust.tests.length, 0),
      })),
      unresolved,
      unmapped: all
        .filter((file) => !seen.has(file))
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
    const internal: Array<Dependency & { readonly path: string }> = [];
    const external: Array<Dependency> = [];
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

  const readWorkspace = (source: string) =>
    readManifest(paths.join(source, "Cargo.toml"), WorkspaceManifest);

  /** The folders of all crates in the workspace. A member can end with a star. */
  const membersOf = Effect.fnUntraced(function* (folder: string) {
    const source = paths.resolve(folder);
    const { workspace } = yield* readWorkspace(source);
    const found = yield* Effect.forEach(workspace.members ?? [], (member) =>
      member.endsWith("/*")
        ? fs.readDirectory(paths.join(source, member.slice(0, -2))).pipe(
            Effect.orElseSucceed(() => []),
            Effect.map((names) =>
              names.map((name) => `${member.slice(0, -2)}/${name}`),
            ),
          )
        : Effect.succeed([member]),
    );
    return yield* Effect.filter(found.flat().toSorted(), (crate) =>
      isFile(paths.join(source, crate, "Cargo.toml")),
    );
  });

  const readCrate = Effect.fnUntraced(function* (
    folder: string,
    crate: string,
  ) {
    const source = paths.resolve(folder);
    const root = paths.join(source, crate);
    const { workspace } = yield* readWorkspace(source);
    const manifest = yield* readManifest(
      paths.join(root, "Cargo.toml"),
      CrateManifest,
    );
    return {
      name: manifest.package.name,
      ...(yield* readSources(root, manifest)),
      ...dependenciesOf(source, root, manifest, workspace.dependencies ?? {}),
    };
  });

  return { readCrate, membersOf };
});
