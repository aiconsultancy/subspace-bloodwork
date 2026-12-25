import { Effect } from "effect";
import { makeReadCrate, moduleOf } from "../_rust/crate.ts";
import type { Scope } from "../_rust/rust.ts";
import { MapRustCrate } from "./contract.ts";

const cfgOf = ({ cfg }: Scope) => (cfg.length > 0 ? { cfg } : {});

export const MapRustCrateLive = MapRustCrate.live(
  Effect.map(makeReadCrate, ({ readCrate }) =>
    Effect.fn(function* ({ source, crate }) {
      const { files, ...rest } = yield* readCrate(source, crate);
      return {
        ...rest,
        crate,
        lines: files.reduce((sum, { lines }) => sum + lines, 0),
        modules: files.flatMap(({ file, target, scope: own, lines, rust }) =>
          [{ scope: own, lines }, ...rust.inline].map(
            ({ scope, lines: size }) => ({
              module: moduleOf(target, scope),
              file,
              lines: size,
              public: scope.public,
              testOnly: scope.testOnly,
              ...cfgOf(scope),
            }),
          ),
        ),
        items: files
          .filter(({ target }) => target === "crate")
          .flatMap(({ file, target, rust }) =>
            rust.items.map(({ scope, ...item }) => ({
              module: moduleOf(target, scope),
              ...item,
              file,
              ...cfgOf(scope),
            })),
          ),
        tests: files.flatMap(({ file, target, rust }) =>
          rust.tests.map(({ scope, ...test }) => ({
            module: moduleOf(target, scope),
            ...test,
            file,
            ...cfgOf(scope),
          })),
        ),
      };
    }),
  ),
);
