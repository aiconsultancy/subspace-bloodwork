/** One word, string or mark of Rust source. A string keeps its quotes. */
interface Token {
  readonly value: string;
  readonly line: number;
}

/** Where an item is: its inline modules, and what they say about it. */
export interface Scope {
  readonly path: ReadonlyArray<string>;
  /** Whether it and all modules around it are `pub`. */
  readonly public: boolean;
  readonly testOnly: boolean;
  /** The conditions of `#[cfg(..)]` around it, without a plain `test`. */
  readonly cfg: ReadonlyArray<string>;
}

interface Item {
  readonly scope: Scope;
  readonly kind: string;
  readonly name: string;
  readonly line: number;
}

interface Test {
  readonly scope: Scope;
  readonly name: string;
  readonly line: number;
  readonly ignored: boolean;
}

/** `mod name;`, which has its source in another file. */
interface Declaration {
  readonly scope: Scope;
  readonly parents: ReadonlyArray<string>;
  readonly name: string;
  /** From `#[path = ".."]`. */
  readonly file: string | undefined;
}

/** A path in code, such as `super::pi::run`, or one name. */
interface Reference {
  readonly path: ReadonlyArray<string>;
  readonly line: number;
}

/** Each item, also a private one, with the paths in its code. */
export interface Definition {
  readonly scope: Scope;
  readonly kind: string;
  readonly name: string;
  readonly line: number;
  readonly uses: ReadonlyArray<Reference>;
}

/** One name that `use` brings into a module. A glob has the name `*`. */
export interface Import extends Reference {
  readonly scope: Scope;
  readonly name: string;
}

/** An `impl` block, with the path of its type. */
export interface Implementation extends Reference {
  readonly scope: Scope;
  readonly uses: ReadonlyArray<Reference>;
}

/** `mod name { .. }`. */
interface InlineModule {
  readonly scope: Scope;
  readonly lines: number;
}

export interface RustFile {
  readonly items: ReadonlyArray<Item>;
  readonly tests: ReadonlyArray<Test>;
  readonly inline: ReadonlyArray<InlineModule>;
  readonly declared: ReadonlyArray<Declaration>;
  readonly definitions: ReadonlyArray<Definition>;
  readonly imports: ReadonlyArray<Import>;
  readonly implementations: ReadonlyArray<Implementation>;
}

interface Attributes {
  readonly cfg: ReadonlyArray<string>;
  readonly names: ReadonlySet<string>;
  readonly file: string | undefined;
}

const TOKEN = new RegExp(
  [
    String.raw`(?<space>\s+|\/\/[^\n]*)`,
    String.raw`[bc]?r(?<hash>#*)"[\s\S]*?"\k<hash>`,
    String.raw`[bc]?"[^"\\]*(?:\\[\s\S][^"\\]*)*"`,
    String.raw`b?'(?:[^'\\]|\\(?:u\{[^}]*\}|x[0-9A-Fa-f]{2}|[^ux]))'`,
    String.raw`'[\p{L}_][\p{L}\p{N}_]*`,
    String.raw`(?:r#)?[\p{L}_][\p{L}\p{N}_]*`,
    String.raw`\d\w*`,
    "->|=>|::",
    String.raw`[\s\S]`,
  ].join("|"),
  "uy",
);

const WORD = /^(?:r#)?[\p{L}_][\p{L}\p{N}_]*$/u;
const OPEN: ReadonlySet<string> = new Set(["(", "[", "{"]);
const CLOSE: ReadonlySet<string> = new Set([")", "]", "}"]);

/** Items that end at their body in braces, or at `;` if they have none. */
const WITH_BODY: ReadonlySet<string> = new Set([
  "struct",
  "enum",
  "union",
  "trait",
]);
const UNTIL_SEMICOLON: ReadonlySet<string> = new Set([
  "type",
  "const",
  "static",
]);
const BEFORE_FN: ReadonlySet<string> = new Set([
  "fn",
  "async",
  "unsafe",
  "extern",
]);

/** The end of the comment that starts at `from`. Rust comments can be nested. */
const endOfComment = (text: string, from: number): number => {
  const edge = /\/\*|\*\//gu;
  edge.lastIndex = from;
  let depth = 0;
  for (let found = edge.exec(text); found !== null; found = edge.exec(text)) {
    depth += found[0] === "/*" ? 1 : -1;
    if (depth === 0) {
      return edge.lastIndex;
    }
  }
  return text.length;
};

const tokensOf = (text: string): ReadonlyArray<Token> => {
  const tokens: Array<Token> = [];
  let at = 0;
  let line = 1;
  while (at < text.length) {
    const start = at;
    if (text.startsWith("/*", at)) {
      at = endOfComment(text, at);
    } else {
      TOKEN.lastIndex = at;
      const found = TOKEN.exec(text);
      const value = found?.[0] ?? text.charAt(at);
      at += value.length;
      if (found?.groups?.["space"] === undefined) {
        tokens.push({ value, line });
      }
    }
    line += text.slice(start, at).split("\n").length - 1;
  }
  return tokens;
};

/** Write tokens as Rust formats them, near enough to read. */
const write = (tokens: ReadonlyArray<Token>): string =>
  tokens
    .map(({ value }, index) => {
      const next = tokens[index + 1]?.value ?? "";
      const isApart =
        value === "," ||
        value === "=" ||
        next === "=" ||
        (WORD.test(value) && WORD.test(next));
      return isApart && next !== "" && next !== "}" ? `${value} ` : value;
    })
    .join("");

const isForTests = (cfg: string): boolean =>
  /^(?:test$|all\((?:.*, )?test[,)])/u.test(cfg);

/** An attribute can name a function in a string: `#[serde(with = "a::b")]`. */
const PATH_IN_TEXT = /^"((?:\w+::)+\w+)"$/u;

/** The paths in code. A field or a method, after a dot, is not one. */
const pathsIn = (tokens: ReadonlyArray<Token>): ReadonlyArray<Reference> => {
  const found: Array<Reference> = [];
  for (let at = 0; at < tokens.length; at += 1) {
    const { value = "", line = 0 } = tokens[at] ?? {};
    const inText = PATH_IN_TEXT.exec(value)?.[1];
    if (inText !== undefined) {
      found.push({ path: inText.split("::"), line });
    } else if (WORD.test(value) && tokens[at - 1]?.value !== ".") {
      const path = [plainName(value)];
      while (
        tokens[at + 1]?.value === "::" &&
        WORD.test(tokens[at + 2]?.value ?? "")
      ) {
        path.push(plainName(tokens[at + 2]?.value ?? ""));
        at += 2;
      }
      found.push({ path, line });
    }
  }
  return found;
};

/** The names that the tree of one `use` brings, each with its full path. */
const importsIn = (
  tokens: ReadonlyArray<Token>,
): ReadonlyArray<Reference & { readonly name: string }> => {
  const found: Array<Reference & { readonly name: string }> = [];
  let at = 0;
  const readTree = (before: ReadonlyArray<string>): void => {
    const path = [...before];
    const { line = 0 } = tokens[at] ?? {};
    while (at < tokens.length) {
      const value = tokens[at]?.value ?? "";
      at += 1;
      if (value === "{") {
        while (at < tokens.length && tokens[at]?.value !== "}") {
          readTree(path);
          at += tokens[at]?.value === "," ? 1 : 0;
        }
        at += 1;
        return;
      }
      if (value === "*") {
        found.push({ path, name: "*", line });
        return;
      }
      if (value !== "::") {
        path.push(plainName(value));
      }
      const next = tokens[at]?.value;
      if (next === "as") {
        found.push({ path, name: tokens[at + 1]?.value ?? "", line });
        at += 2;
        return;
      }
      if (next === undefined || next === "," || next === "}") {
        // `use a::{self}` brings `a`.
        const full = path.at(-1) === "self" ? path.slice(0, -1) : path;
        found.push({ path: full, name: full.at(-1) ?? "", line });
        return;
      }
    }
  };
  readTree([]);
  return found;
};

const plainName = (name: string): string => name.replace(/^r#/u, "");

/**
 * Read the items of one file. This knows only the shape of items, so it does not
 * see what a macro makes.
 */
export const readRust = (text: string, root: Scope): RustFile => {
  const tokens = tokensOf(text);
  const items: Array<Item> = [];
  const tests: Array<Test> = [];
  const inline: Array<InlineModule> = [];
  const declared: Array<Declaration> = [];
  const definitions: Array<Definition> = [];
  const imports: Array<Import> = [];
  const implementations: Array<Implementation> = [];
  let at = 0;

  const peek = (ahead = 0): string => tokens[at + ahead]?.value ?? "";

  /** Move past the brackets that open here, with all that is in them. */
  const skipGroup = (): void => {
    let depth = 0;
    do {
      depth += OPEN.has(peek()) ? 1 : 0;
      depth -= CLOSE.has(peek()) ? 1 : 0;
      at += 1;
    } while (depth > 0 && at < tokens.length);
  };

  /** Move past the rest of an item, and get its tokens. */
  const skipItem = (endsAtBody: boolean): ReadonlyArray<Token> => {
    const start = at;
    while (at < tokens.length) {
      const value = peek();
      if (OPEN.has(value)) {
        skipGroup();
        if (value === "{" && endsAtBody) {
          break;
        }
      } else {
        at += 1;
        if (value === ";") {
          break;
        }
      }
    }
    return tokens.slice(start, at);
  };

  const readAttributes = (): Attributes => {
    const cfg: Array<string> = [];
    const names = new Set<string>();
    let file: string | undefined;
    while (peek() === "#" && (peek(1) === "[" || peek(1) === "!")) {
      at += peek(1) === "!" ? 2 : 1;
      const start = at + 1;
      skipGroup();
      const inside = tokens.slice(start, at - 1);
      const end = inside.findIndex(({ value }) => !/^(?:::|\w+)$/u.test(value));
      const path = end === -1 ? inside : inside.slice(0, end);
      const name = path.at(-1)?.value ?? "";
      names.add(name);
      if (name === "cfg") {
        cfg.push(write(inside.slice(2, -1)));
      } else if (name === "path") {
        file = inside.at(-1)?.value.slice(1, -1);
      }
    }
    return { cfg, names, file };
  };

  /** Move past `pub`. `pub(crate)` and the like are not public. */
  const readVisibility = (): boolean => {
    if (peek() !== "pub") {
      return false;
    }
    at += 1;
    if (peek() === "(") {
      skipGroup();
      return false;
    }
    return true;
  };

  /** Move past the words before `fn`, `impl`, `trait` or `mod`. */
  const skipQualifiers = (): void => {
    for (;;) {
      const isQualifier =
        peek() === "unsafe" ||
        peek() === "async" ||
        (peek() === "default" && WORD.test(peek(1))) ||
        (peek() === "const" && BEFORE_FN.has(peek(1))) ||
        (peek() === "extern" && peek(1) === "fn");
      if (isQualifier) {
        at += 1;
      } else if (peek() === "extern" && peek(2) === "fn") {
        at += 2;
      } else {
        return;
      }
    }
  };

  /** Read `impl Trait for path::Type {` up to the brace. */
  const readImplHeader = () => {
    let depth = 0;
    let path: Array<string> = [];
    let isTrait = false;
    let isBound = false;
    for (at += 1; at < tokens.length && peek() !== "{"; at += 1) {
      const value = peek();
      depth += value === "<" ? 1 : 0;
      depth -= value === ">" ? 1 : 0;
      if (depth === 0 && !isBound) {
        isBound = value === "where";
        isTrait ||= value === "for";
        if (WORD.test(value) && !isBound) {
          const isNext = peek(-1) === "::";
          path = [...(isNext ? path : []), plainName(value)];
        }
      }
    }
    return { path, isTrait };
  };

  const readModule = (
    scope: Scope,
    isPublic: boolean,
    { file }: Attributes,
  ): void => {
    const name = plainName(peek(1));
    const { line = 0 } = tokens[at] ?? {};
    const inner: Scope = {
      ...scope,
      path: [...scope.path, name],
      public: scope.public && isPublic,
    };
    at += 2;
    if (peek() !== "{") {
      declared.push({ scope: inner, parents: scope.path, name, file });
      at += 1;
      return;
    }
    const start = at + 1;
    skipGroup();
    const end = at;
    const last = tokens[end - 1]?.line ?? line;
    inline.push({ scope: inner, lines: last - line + 1 });
    at = start;
    walk(end - 1, inner, undefined);
    at = end;
  };

  const readImpl = (scope: Scope): void => {
    const from = at;
    const { path, isTrait } = readImplHeader();
    const start = at + 1;
    skipGroup();
    const end = at;
    implementations.push({
      scope,
      path,
      line: tokens[from]?.line ?? 0,
      uses: pathsIn(tokens.slice(from, end)),
    });
    if (!isTrait) {
      at = start;
      walk(end - 1, scope, path.at(-1) ?? "");
      at = end;
    }
  };

  /** Read the items up to `end`, in a module or in the `impl` of `owner`. */
  function walk(end: number, around: Scope, owner: string | undefined): void {
    while (at < end) {
      const from = at;
      const attributes = readAttributes();
      const isPublic = readVisibility();
      skipQualifiers();
      const keyword = peek();
      const line = tokens[at]?.line ?? 0;
      const scope: Scope = {
        ...around,
        testOnly: around.testOnly || attributes.cfg.some(isForTests),
        cfg: [
          ...around.cfg,
          ...attributes.cfg.filter((condition) => condition !== "test"),
        ],
      };
      const add = (kind: string, name: string): void => {
        if (isPublic && !scope.testOnly) {
          const full = owner === undefined ? name : `${owner}::${name}`;
          items.push({ scope, kind, name: full, line });
        }
      };

      /** Keep the item that ends here. A method is a part of its `impl`. */
      const define = (kind: string, name: string): void => {
        if (owner === undefined) {
          const uses = pathsIn(tokens.slice(from, at));
          definitions.push({ scope, kind, name, line, uses });
        }
      };

      if (keyword === "fn") {
        const name = plainName(peek(1));
        const isTest = attributes.names.has("test");
        if (isTest) {
          const ignored = attributes.names.has("ignore");
          tests.push({ scope, name, line, ignored });
        } else {
          add(owner === undefined ? "fn" : "method", name);
        }
        skipItem(true);
        define(isTest ? "test" : "fn", name);
      } else if (WITH_BODY.has(keyword) && WORD.test(peek(1))) {
        const name = plainName(peek(1));
        add(keyword, name);
        skipItem(true);
        define(keyword, name);
      } else if (UNTIL_SEMICOLON.has(keyword)) {
        const name = plainName(peek(peek(1) === "mut" ? 2 : 1));
        add(keyword, name);
        skipItem(false);
        define(keyword, name);
      } else if (keyword === "use") {
        const tree = skipItem(false).slice(1, -1);
        add("use", write(tree));
        imports.push(...importsIn(tree).map((one) => ({ ...one, scope })));
      } else if (keyword === "mod" && WORD.test(peek(1))) {
        readModule(scope, isPublic, attributes);
      } else if (keyword === "impl") {
        readImpl(scope);
      } else if (keyword === "macro_rules" && peek(1) === "!") {
        const name = peek(2);
        if (attributes.names.has("macro_export") && !scope.testOnly) {
          items.push({ scope, kind: "macro", name, line });
        }
        at += 3;
        skipGroup();
        define("macro", name);
      } else if (OPEN.has(keyword)) {
        // What a macro gets, such as `thread_local! { .. }`.
        skipGroup();
        define("call", "");
      } else {
        at += 1;
      }
    }
  }

  walk(tokens.length, root, undefined);
  return {
    items,
    tests,
    inline,
    declared,
    definitions,
    imports,
    implementations,
  };
};
