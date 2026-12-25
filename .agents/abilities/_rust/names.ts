import { type CrateFile, moduleOf } from "./crate.ts";
import type { Definition, Import } from "./rust.ts";

/** An item of a crate, and where it is. */
export interface Item extends Definition {
  readonly file: string;
  readonly module: string;
}

interface Module {
  readonly items: Map<string, Array<Item>>;
  readonly imports: Array<Import>;
}

/** Each `use` can lead to another one. A longer way than this goes round. */
const LONGEST = 24;

const parentOf = (module: string) => module.split("::").slice(0, -1).join("::");

/**
 * Make a function that finds the items that a path in a module of the crate names. It
 * follows `use`, also with `*`, so it finds an item behind a name that another module
 * gives it. It cannot know the type of a value, so it finds no method.
 */
export const makeResolve = (files: ReadonlyArray<CrateFile>) => {
  const modules = new Map<string, Module>();
  const at = (name: string): Module => {
    const known = modules.get(name);
    if (known !== undefined) {
      return known;
    }
    const made: Module = { items: new Map(), imports: [] };
    modules.set(name, made);
    return made;
  };
  for (const { file, target, scope: own, rust } of files) {
    for (const scope of [own, ...rust.inline.map((one) => one.scope)]) {
      at(moduleOf(target, scope));
    }
    for (const one of rust.imports) {
      at(moduleOf(target, one.scope)).imports.push(one);
    }
    for (const one of rust.definitions) {
      const module = moduleOf(target, one.scope);
      const { items } = at(module);
      items.set(one.name, [
        ...(items.get(one.name) ?? []),
        { ...one, file, module },
      ]);
    }
  }

  /** What `path` names, seen from inside `module`. */
  const lookIn = (
    module: string,
    path: ReadonlyArray<string>,
    left: number,
  ): ReadonlyArray<Item> => {
    const [name = "", ...rest] = path;
    const here = modules.get(module);
    if (here === undefined || left === 0 || name === "") {
      return [];
    }
    // A module and a function can have the same name.
    const found = [...(here.items.get(name) ?? [])];
    if (rest.length > 0) {
      found.push(...lookIn(`${module}::${name}`, rest, left - 1));
    }
    if (found.length > 0) {
      return found;
    }
    const named = here.imports.filter((one) => one.name === name);
    const others = here.imports.filter((one) => one.name === "*");
    return (named.length > 0 ? named : others).flatMap((one) =>
      resolve(
        module,
        [...one.path, ...(one.name === "*" ? path : rest)],
        left - 1,
      ),
    );
  };

  /** Like `lookIn`, for a path that can start with `crate`, `self` or `super`. */
  function resolve(
    module: string,
    path: ReadonlyArray<string>,
    left = LONGEST,
  ): ReadonlyArray<Item> {
    const [first = "", ...rest] = path;
    if (first === "crate") {
      return lookIn(module.split("::")[0] ?? "", rest, left);
    }
    if (first === "self") {
      return lookIn(module, rest, left);
    }
    if (first === "super") {
      const parent = parentOf(module);
      return rest[0] === "super"
        ? resolve(parent, rest, left)
        : lookIn(parent, rest, left);
    }
    return lookIn(module, path, left);
  }
  return resolve;
};
