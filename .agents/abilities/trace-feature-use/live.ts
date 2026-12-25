import { Effect } from "effect";
import { needsFeature } from "../_rust/cfg.ts";
import { type CrateFile, makeReadCrate, moduleOf } from "../_rust/crate.ts";
import { type Item, makeResolve } from "../_rust/names.ts";
import type { Definition, Scope } from "../_rust/rust.ts";
import { FeatureNotFound, TraceFeatureUse } from "./contract.ts";

interface Place {
  readonly file: string;
  readonly line: number;
  readonly testOnly: boolean;
}

interface Reached {
  readonly item: Item;
  readonly usedBy: Array<Place>;
  readonly through: string | undefined;
}

const nameOf = ({ module, name }: Item) => `${module}::${name}`;

/** All paths in a file, with where they are. An import counts too, after all others. */
const usesIn = ({ target, rust }: CrateFile) => [
  ...rust.definitions.flatMap(({ scope, uses }) =>
    uses.map((use) => ({ ...use, scope, module: moduleOf(target, scope) })),
  ),
  ...rust.implementations.flatMap(({ scope, uses }) =>
    uses.map((use) => ({ ...use, scope, module: moduleOf(target, scope) })),
  ),
  ...rust.imports.map(({ path, line, scope }) => ({
    path,
    line,
    scope,
    module: moduleOf(target, scope),
  })),
];

export const TraceFeatureUseLive = TraceFeatureUse.live(
  Effect.map(makeReadCrate, ({ readCrate, membersOf }) =>
    Effect.fn(function* (input) {
      const { source, crate, feature, modules = [], entries = [] } = input;
      const { files, name } = yield* readCrate(source, crate);
      const resolve = makeResolve(files);

      const isBehind = ({ cfg }: Pick<Scope, "cfg">) =>
        feature !== undefined && needsFeature(cfg, feature);
      const isOwn = (module: string, scope: Scope) =>
        isBehind(scope) ||
        modules.some((one) => module === one || module.startsWith(`${one}::`));
      const isOwnFile = ({ target, scope }: CrateFile) =>
        isOwn(moduleOf(target, scope), scope);
      const isOwnItem = ({ module, scope }: Item) => isOwn(module, scope);

      const allModules = new Set(
        files.flatMap(({ target, scope, rust }) =>
          [scope, ...rust.inline.map((one) => one.scope)].map((one) =>
            moduleOf(target, one),
          ),
        ),
      );
      const unknown = modules.find((one) => !allModules.has(one));
      const isKnown =
        feature === undefined
          ? modules.length > 0
          : files.some(({ scope, rust }) =>
              [scope, ...rust.definitions.map((one) => one.scope)].some(
                isBehind,
              ),
            );
      if (unknown !== undefined || !isKnown) {
        return yield* FeatureNotFound.make({
          crate,
          missing: unknown ?? feature ?? "",
        });
      }
      const starts = new Map<string, Reached>();
      const entryItems = new Set<Item>();
      for (const entry of entries) {
        const found = resolve("crate", entry.split("::")).filter(isOwnItem);
        if (found.length === 0) {
          return yield* FeatureNotFound.make({ crate, missing: entry });
        }
        found.forEach((item) => entryItems.add(item));
      }

      const reached = new Map<Item, Reached>();
      const reach = (item: Item, place: Place) => {
        // The compiler lets no other code name it. What looks like a use has its own
        // condition inside a function, which this does not read.
        if (isBehind(item.scope)) {
          return;
        }
        if (entryItems.has(item)) {
          const start = starts.get(nameOf(item)) ?? {
            item,
            usedBy: [],
            through: undefined,
          };
          start.usedBy.push(place);
          starts.set(nameOf(item), start);
          return;
        }
        const known = reached.get(item) ?? {
          item,
          usedBy: [],
          through: undefined,
        };
        // One place for each file is enough to find the others.
        if (!known.usedBy.some(({ file }) => file === place.file)) {
          known.usedBy.push(place);
        }
        reached.set(item, known);
      };

      // Code of this crate that is not of the feature.
      for (const file of files) {
        for (const { path, line, scope, module } of usesIn(file)) {
          if (!isOwn(module, scope)) {
            for (const item of resolve(module, path).filter(isOwnItem)) {
              const { testOnly } = scope;
              reach(item, { file: `${crate}/${file.file}`, line, testOnly });
            }
          }
        }
      }
      // Other crates name it with the name of the crate first.
      const crateName = name.replaceAll("-", "_");
      for (const other of yield* membersOf(source)) {
        if (other !== crate) {
          const neighbour = yield* readCrate(source, other);
          const resolveThere = makeResolve(neighbour.files);
          for (const file of neighbour.files) {
            const aliases = new Map(
              file.rust.imports
                .filter(({ path }) => path[0] === crateName)
                .map((one) => [one.name, one.path.slice(1)]),
            );
            for (const { path, line, scope, module } of usesIn(file)) {
              const [first = "", ...rest] = path;
              const isLocal = resolveThere(module, [first]).length > 0;
              const alias = first === crateName ? [] : aliases.get(first);
              const inner =
                alias === undefined || isLocal ? [] : [...alias, ...rest];
              for (const item of resolve("crate", ["crate", ...inner]).filter(
                isOwnItem,
              )) {
                const { testOnly } = scope;
                reach(item, { file: `${other}/${file.file}`, line, testOnly });
              }
            }
          }
        }
      }

      // What those items need in turn, with the methods of their types.
      const blocks = files.flatMap((file) =>
        file.rust.implementations.map((block) => {
          const module = moduleOf(file.target, block.scope);
          return {
            file,
            block,
            module,
            types: resolve(module, block.path),
          };
        }),
      );
      const ownBlocks = blocks.filter(({ block, module }) =>
        isOwn(module, block.scope),
      );
      const queue = [...reached.values()];
      // This grows while the loop reads it.
      for (const { item } of queue) {
        const needs: Array<{
          readonly module: string;
          readonly uses: Definition["uses"];
        }> = [
          item,
          ...ownBlocks
            .filter(({ types }) => types.includes(item))
            .map(({ block, module }) => ({ module, uses: block.uses })),
        ];
        for (const { module, uses } of needs) {
          for (const { path } of uses) {
            for (const next of resolve(module, path).filter(isOwnItem)) {
              if (!reached.has(next) && next !== item) {
                const found = { item: next, usedBy: [], through: nameOf(item) };
                reached.set(next, found);
                queue.push(found);
              }
            }
          }
        }
      }

      const show = ({ item, usedBy, through }: Reached) => ({
        item: nameOf(item),
        line: item.line,
        usedBy,
        ...(through !== undefined && { through }),
      });
      const sizeOf = ({ file, lines, rust }: CrateFile) => ({
        file,
        lines,
        tests: rust.tests.length,
      });
      const own = files.filter(isOwnFile);
      const neededIn = (file: CrateFile) =>
        [...reached.values()].filter(({ item }) => item.file === file.file);
      const only = own
        .filter((file) => neededIn(file).length === 0)
        .map(sizeOf);
      return {
        only,
        totals: {
          files: only.length,
          lines: only.reduce((sum, { lines }) => sum + lines, 0),
          tests: only.reduce((sum, { tests }) => sum + tests, 0),
        },
        shared: own
          .filter((file) => neededIn(file).length > 0)
          .map((file) => ({
            ...sizeOf(file),
            items: neededIn(file).map(show),
          })),
        parts: files
          .filter((file) => !isOwnFile(file))
          .map(({ file, rust }) => ({
            file,
            items: rust.definitions.filter(
              ({ scope, kind }) => kind !== "test" && isBehind(scope),
            ).length,
            tests: rust.tests.filter(({ scope }) => isBehind(scope)).length,
          }))
          .filter(({ items, tests }) => items + tests > 0),
        starts: [...starts.values()].map(show),
        elsewhere: ownBlocks
          .filter(
            ({ file, types }) => isOwnFile(file) && !types.some(isOwnItem),
          )
          .map(({ file, block }) => ({
            file: file.file,
            line: block.line,
            type: block.path.join("::"),
          })),
      };
    }),
  ),
);
