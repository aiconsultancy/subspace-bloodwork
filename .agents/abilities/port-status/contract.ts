import { Schema } from "effect";
import { Ability } from "suco";
import {
  CrateNotFound,
  ManifestInvalid,
  SourceUnreadable,
} from "../_rust/errors.ts";
import { ModulePath, RelativePath } from "../_shell/paths.ts";
import {
  BloodGate,
  BloodStopped,
  BloodUnavailable,
  GateReport,
  GateTimedOut,
  PathNotFound,
} from "../blood-gate/contract.ts";
import {
  CheckPortParity,
  ModuleNotFound,
} from "../check-port-parity/contract.ts";
import { MapRustCrate, RustNeighbour } from "../map-rust-crate/contract.ts";

/**
 * - `deferred`: `parity.json` says that it is not ported now, by choice.
 * - `not-started`: the port has no package for the crate.
 * - `failing`: the gate ran, and did not pass.
 * - `partial`: a Rust test is missing in the port, or skipped there.
 * - `no-rust-tests`: there is nothing to compare, so read the public items.
 * - `not-verified`: like `complete`, but the gate did not run.
 * - `complete`: each Rust test has a match, or the README.md of the package
 *   names it as dropped, and the gate passed. With `modules`, this is only about
 *   those modules.
 */
export const PortState = Schema.Literals([
  "deferred",
  "not-started",
  "failing",
  "partial",
  "no-rust-tests",
  "not-verified",
  "complete",
]);

export class PortStatus extends Ability("port-status", {
  description:
    "Show how far the Blood port of one Rust crate is: its size, which crates it needs that have a package, its test parity, and the result of blood check, lint, test and port-check.",
  effect: "writes",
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
        description: "Compare only the Rust tests in these modules",
      }),
    ),
    gate: Schema.optionalKey(
      Schema.Boolean.annotate({
        description: "Whether to run blood-gate. True if absent",
      }),
    ),
  },
  output: {
    state: PortState,
    /** Why it is deferred. */
    note: Schema.optionalKey(Schema.String),
    crate: RelativePath,
    package: RelativePath,
    rust: Schema.Struct({
      lines: Schema.Int,
      modules: Schema.Int,
      items: Schema.Int,
      tests: Schema.Int,
    }),
    /** The crates that this one needs, and whether the port has them. */
    needs: Schema.Array(
      Schema.Struct({
        path: Schema.String,
        kind: RustNeighbour.fields.kind,
        ported: Schema.Boolean,
      }),
    ),
    parity: Schema.optionalKey(
      Schema.Struct({
        blood: Schema.Int,
        matched: Schema.Int,
        missing: Schema.Int,
        /** Named in the README.md of the package, so they are not missing. */
        dropped: Schema.Int,
        skipped: Schema.Int,
        extra: Schema.Int,
        /** Titles for the first five tests that are missing. */
        next: Schema.Array(Schema.String),
      }),
    ),
    gate: Schema.optionalKey(GateReport),
  },
  errors: [
    CrateNotFound,
    ManifestInvalid,
    SourceUnreadable,
    ModuleNotFound,
    BloodUnavailable,
    BloodStopped,
    GateTimedOut,
    PathNotFound,
  ],
  uses: [MapRustCrate, CheckPortParity, BloodGate],
}) {}
