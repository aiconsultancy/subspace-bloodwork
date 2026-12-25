import { Schema } from "effect";
import { Ability } from "suco";

/** A path below a given folder. It has no `..`, and cannot start with `-` or `/`. */
export const RelativePath = Schema.String.check(
  Schema.isMaxLength(512),
  Schema.isPattern(/^(?!-)(?!(?:.*\/)?\.\.(?:\/|$))[\w.-]+(?:\/[\w.-]+)*$/u, {
    expected:
      "a relative path of letters, digits, `.`, `_` and `-`, without `..`",
  }),
);

const Conditions = Schema.String.pipe(Schema.Array, Schema.optionalKey);

export const RustModule = Schema.Struct({
  module: Schema.String,
  file: Schema.String,
  lines: Schema.Int,
  /** Whether it and all modules around it are `pub`. */
  public: Schema.Boolean,
  testOnly: Schema.Boolean,
  cfg: Conditions,
});

export const RustItem = Schema.Struct({
  module: Schema.String,
  kind: Schema.String,
  name: Schema.String,
  file: Schema.String,
  line: Schema.Int,
  cfg: Conditions,
});

export const RustTest = Schema.Struct({
  module: Schema.String,
  name: Schema.String,
  file: Schema.String,
  line: Schema.Int,
  ignored: Schema.Boolean,
  cfg: Conditions,
});

export const RustDependency = Schema.Struct({
  name: Schema.String,
  kind: Schema.Literals(["normal", "dev", "build"]),
  optional: Schema.Boolean,
  /** The condition or platform of `[target.'..'.dependencies]`. */
  target: Schema.optionalKey(Schema.String),
});

/** A crate of the same workspace. */
export const RustNeighbour = Schema.Struct({
  ...RustDependency.fields,
  path: Schema.String,
});

export class CrateNotFound extends Schema.TaggedError<CrateNotFound>()(
  "CrateNotFound",
  { path: Schema.String, reason: Schema.String },
) {}

export class ManifestInvalid extends Schema.TaggedError<ManifestInvalid>()(
  "ManifestInvalid",
  { path: Schema.String, issue: Schema.String },
) {}

export class SourceUnreadable extends Schema.TaggedError<SourceUnreadable>()(
  "SourceUnreadable",
  { path: Schema.String, reason: Schema.String },
) {}

export class MapRustCrate extends Ability("map-rust-crate", {
  description:
    "Map one crate of a Rust workspace without a build: its modules, public items, tests, and dependencies inside and outside the workspace.",
  effect: "reads",
  input: {
    source: Schema.NonEmptyString.annotate({
      description: "The folder of the Rust workspace",
    }),
    crate: RelativePath.annotate({
      description: "The folder of the crate, below `source`",
    }),
  },
  output: {
    name: Schema.String,
    crate: RelativePath,
    lines: Schema.Int,
    modules: Schema.Array(RustModule),
    /** `pub` items. Those in a module that is not public can be re-exported. */
    items: Schema.Array(RustItem),
    tests: Schema.Array(RustTest),
    internal: Schema.Array(RustNeighbour),
    external: Schema.Array(RustDependency),
    /** `mod` lines without a file, such as one that a build script makes. */
    unresolved: Schema.Array(Schema.String),
    /** Rust files in `src` and `tests` that no module names. */
    unmapped: Schema.Array(Schema.String),
  },
  errors: [CrateNotFound, ManifestInvalid, SourceUnreadable],
}) {}
