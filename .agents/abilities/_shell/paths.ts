import { Schema } from "effect";

/** A path below a given folder. It has no `..`, and cannot start with `-` or `/`. */
export const RelativePath = Schema.String.check(
  Schema.isMaxLength(512),
  Schema.isPattern(/^(?!-)(?!(?:.*\/)?\.\.(?:\/|$))[\w.-]+(?:\/[\w.-]+)*$/u, {
    expected:
      "a relative path of letters, digits, `.`, `_` and `-`, without `..`",
  }),
);

/** The path of a Rust module, such as `crate::search` or `tests/engine`. */
export const ModulePath = Schema.String.check(
  Schema.isPattern(/^[\w./-]+(?:::\w+)*$/u, {
    expected: "a module, such as `crate::search`",
  }),
);
