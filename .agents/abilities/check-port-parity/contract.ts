import { Schema } from "effect";
import { Ability } from "suco";
import {
  CrateNotFound,
  ManifestInvalid,
  SourceUnreadable,
} from "../_rust/errors.ts";
import { ModulePath, RelativePath } from "../_shell/paths.ts";
import { MapRustCrate, RustTest } from "../map-rust-crate/contract.ts";

export const BloodTest = Schema.Struct({
  title: Schema.String,
  file: Schema.String,
  line: Schema.Int,
  /** Whether it has `@skip`, so that it does not run. */
  skipped: Schema.Boolean,
});

export const MissingTest = Schema.Struct({
  ...RustTest.fields,
  /** A title that this ability matches with the Rust test. */
  title: Schema.String,
});

export class PackageNotFound extends Schema.TaggedError<PackageNotFound>()(
  "PackageNotFound",
  { path: Schema.String },
) {}

export class ModuleNotFound extends Schema.TaggedError<ModuleNotFound>()(
  "ModuleNotFound",
  { crate: Schema.String, module: Schema.String },
) {}

/** `parity.json` of the port says that this crate is not ported now. */
export class CrateDeferred extends Schema.TaggedError<CrateDeferred>()(
  "CrateDeferred",
  { crate: Schema.String, note: Schema.String },
) {}

export class CheckPortParity extends Ability("check-port-parity", {
  description:
    "Compare the tests of a Rust crate with those of its Blood port, by name, and report the tests that are missing, dropped, skipped or only in the port. Does not run them.",
  effect: "reads",
  input: {
    source: Schema.NonEmptyString.annotate({
      description: "The folder of the Rust workspace",
    }),
    crate: RelativePath.annotate({
      description: "The folder of the crate, below `source`",
    }),
    port: Schema.NonEmptyString.annotate({
      description: "The folder of the Blood workspace",
    }),
    package: Schema.optionalKey(
      RelativePath.annotate({
        description:
          "The folder of the package, below `port`. The same as `crate` if absent",
      }),
    ),
    modules: Schema.optionalKey(
      Schema.NonEmptyArray(ModulePath).annotate({
        description:
          "Look only at the Rust tests in these modules and below them, such as `crate::search`",
      }),
    ),
  },
  output: {
    crate: RelativePath,
    package: RelativePath,
    rust: Schema.Int,
    blood: Schema.Int,
    matched: Schema.Int,
    missing: Schema.Array(MissingTest),
    /** Not in the port, but the README.md of the package names them in backticks. */
    dropped: Schema.Array(MissingTest),
    /** Matched, but they do not run in Blood. */
    skipped: Schema.Array(BloodTest),
    /** Only in the port. */
    extra: Schema.Array(BloodTest),
  },
  errors: [
    CrateNotFound,
    ManifestInvalid,
    SourceUnreadable,
    CrateDeferred,
    PackageNotFound,
    ModuleNotFound,
  ],
  uses: [MapRustCrate],
}) {}
