import { Effect, FileSystem, Path } from "effect";
import { BloodGate } from "../blood-gate/contract.ts";
import { CheckPortParity } from "../check-port-parity/contract.ts";
import { MapRustCrate } from "../map-rust-crate/contract.ts";
import { type PortState, PortStatus } from "./contract.ts";

const SHOWN = 5;

const stateOf = (facts: {
  readonly rust: number;
  /** Rust tests that do not run in the port. */
  readonly open: number;
  readonly passed: boolean | undefined;
}): typeof PortState.Type => {
  if (facts.passed === false) {
    return "failing";
  }
  if (facts.open > 0) {
    return "partial";
  }
  if (facts.rust === 0) {
    return "no-rust-tests";
  }
  return facts.passed === undefined ? "not-verified" : "complete";
};

export const PortStatusLive = PortStatus.live(
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const paths = yield* Path.Path;
    const mapRustCrate = yield* MapRustCrate;
    const checkPortParity = yield* CheckPortParity;
    const bloodGate = yield* BloodGate;

    return Effect.fn(function* (input) {
      const { source, crate, port } = input;
      const name = input.package ?? crate;
      const map = yield* mapRustCrate({ source, crate });

      const neighbours = new Map(
        map.internal.map(({ path, kind }) => [
          `${kind} ${path}`,
          { path, kind },
        ]),
      );
      const needs = yield* Effect.forEach(neighbours.values(), (neighbour) =>
        fs.exists(paths.join(port, neighbour.path, "package.blood")).pipe(
          Effect.orElseSucceed(() => false),
          Effect.map((ported) => ({ ...neighbour, ported })),
        ),
      );
      const about = {
        crate,
        package: name,
        rust: {
          lines: map.lines,
          modules: map.modules.length,
          items: map.items.length,
          tests: map.tests.length,
        },
        needs,
      };

      const parity = yield* checkPortParity({
        source,
        crate,
        port,
        package: name,
        ...(input.modules && { modules: input.modules }),
      }).pipe(
        Effect.catchTags({
          PackageNotFound: () =>
            Effect.succeed({ state: "not-started" as const }),
          CrateDeferred: ({ note }) =>
            Effect.succeed({ state: "deferred" as const, note }),
        }),
      );
      if ("state" in parity) {
        return { ...parity, ...about };
      }

      const gate =
        input.gate === false
          ? undefined
          : yield* bloodGate({ workspace: port, paths: [name], source });
      return {
        state: stateOf({
          rust: parity.rust,
          open: parity.missing.length + parity.skipped.length,
          passed: gate?.ok,
        }),
        ...about,
        parity: {
          blood: parity.blood,
          matched: parity.matched,
          missing: parity.missing.length,
          dropped: parity.dropped.length,
          skipped: parity.skipped.length,
          extra: parity.extra.length,
          next: parity.missing.slice(0, SHOWN).map(({ title }) => title),
        },
        ...(gate === undefined ? {} : { gate }),
      };
    });
  }),
);
