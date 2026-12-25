import { Schema } from "effect";
import { Ability } from "suco";
import {
  CrateNotFound,
  ManifestInvalid,
  SourceUnreadable,
} from "../_rust/errors.ts";
import { ModulePath, RelativePath } from "../_shell/paths.ts";

const Place = Schema.Struct({
  /** Below `source`, because another crate can use it too. */
  file: Schema.String,
  line: Schema.Int,
  /** Whether only tests have this use. */
  testOnly: Schema.Boolean,
});

const FileSize = {
  /** Below the crate. */
  file: Schema.String,
  lines: Schema.Int,
  tests: Schema.Int,
};

const Use = Schema.Struct({
  /** The path of the item, such as `crate::runtime::pi::protocol::command_chat`. */
  item: Schema.String,
  line: Schema.Int,
  /** Code of others that names it. Empty if only `through` leads here. */
  usedBy: Schema.Array(Place),
  /** An item of the feature that others use, and that needs this one. */
  through: Schema.optionalKey(Schema.String),
});

/** The input names nothing in the crate, so an answer would be wrong. */
export class FeatureNotFound extends Schema.TaggedError<FeatureNotFound>()(
  "FeatureNotFound",
  { crate: Schema.String, missing: Schema.String },
) {}

export class TraceFeatureUse extends Ability("trace-feature-use", {
  description:
    "Before you leave out a feature of a Rust crate: list the files, lines and tests that only this feature uses, and the items in its files that other code still needs, with the place of each use. A feature is a Cargo feature, some modules, or both.",
  effect: "reads",
  input: {
    source: Schema.NonEmptyString.annotate({
      description: "The folder of the Rust workspace",
    }),
    crate: RelativePath.annotate({
      description: "The folder of the crate, below `source`",
    }),
    feature: Schema.optionalKey(
      Schema.String.check(
        Schema.isPattern(/^[\w-]+$/u, { expected: "the name of a feature" }),
      ).annotate({ description: "A Cargo feature, such as `copilot`" }),
    ),
    modules: Schema.optionalKey(
      Schema.NonEmptyArray(ModulePath).annotate({
        description:
          "Modules that belong to the feature, with all below them, such as `crate::runtime::pi`",
      }),
    ),
    entries: Schema.optionalKey(
      Schema.NonEmptyArray(ModulePath).annotate({
        description:
          "Items that start the feature, such as `crate::runtime::pi::run`. A use of one does not count, because it goes with the feature",
      }),
    ),
  },
  output: {
    /** Files that you can leave out as a whole. */
    only: Schema.Array(Schema.Struct(FileSize)),
    totals: Schema.Struct({
      files: Schema.Int,
      lines: Schema.Int,
      tests: Schema.Int,
    }),
    /** Files of the feature that other code needs, and what it needs there. */
    shared: Schema.Array(
      Schema.Struct({ ...FileSize, items: Schema.Array(Use) }),
    ),
    /** Code behind the Cargo feature in files that are not of the feature. */
    parts: Schema.Array(
      Schema.Struct({
        file: Schema.String,
        items: Schema.Int,
        tests: Schema.Int,
      }),
    ),
    /** Where the feature starts: the uses of `entries`. */
    starts: Schema.Array(Use),
    /**
     * `impl` blocks in files of the feature for a type from elsewhere. Look at them by
     * hand: code that uses such a type does not name the block.
     */
    elsewhere: Schema.Array(
      Schema.Struct({
        file: Schema.String,
        line: Schema.Int,
        type: Schema.String,
      }),
    ),
  },
  errors: [CrateNotFound, ManifestInvalid, SourceUnreadable, FeatureNotFound],
}) {}
