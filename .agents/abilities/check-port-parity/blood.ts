/** A test in the text of a Blood file. */
interface Found {
  readonly title: string;
  readonly line: number;
  readonly skipped: boolean;
}

const RAW_STRING = /r(#+)"[\s\S]*?"\1/gu;
const TEST = /^\s*(?:@.*\s)?test\s+"((?:[^"\\]|\\.)*)"/u;

/** Find the tests in Blood source. Each starts on its own line. */
export const readBloodTests = (text: string): ReadonlyArray<Found> => {
  // A raw string can have a line that looks like a test. Keep the line numbers.
  const lines = text
    .replace(RAW_STRING, (raw) => raw.replaceAll(/[^\n]/gu, " "))
    .split("\n");
  const found: Array<Found> = [];
  let attributes = "";
  for (const [index, line] of lines.entries()) {
    const title = TEST.exec(line)?.[1];
    if (title !== undefined) {
      found.push({
        title: title.replaceAll(/\\(.)/gu, "$1"),
        line: index + 1,
        skipped: /@skip\b/u.test(attributes + line.split('"', 1).join("")),
      });
    }
    // The attributes of a test can be on the lines before it.
    attributes =
      /^\s*@/u.test(line) && title === undefined
        ? `${attributes}${line}\n`
        : "";
  }
  return found;
};

/** The words of a name, so that `keeps_one` and `Keeps "one"` are the same. */
const wordsOf = (name: string): string =>
  name
    .toLowerCase()
    .replaceAll(/['’]/gu, "")
    .replaceAll(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/** A name with the last modules around it. The most modules come first. */
const namesWithModule = ({ module, name }: Named): ReadonlyArray<string> => {
  const around = module
    .split("::")
    .filter((part) => part !== "crate" && part !== "tests");
  return around.map((_, index) =>
    wordsOf([name, ...around.slice(index)].join(" ")),
  );
};

interface Named {
  readonly module: string;
  readonly name: string;
}

/**
 * Pair each Rust test with one Blood test that has its name. If two modules use one
 * name, the port adds the module: `round trips (links)`. Those pairs come first, so
 * that they do not take the place of another module's.
 */
export const pair = <
  Rust extends Named,
  Blood extends { readonly title: string },
>(
  rust: ReadonlyArray<Rust>,
  blood: ReadonlyArray<Blood>,
): ReadonlyMap<Rust, Blood> => {
  const pairs = new Map<Rust, Blood>();
  const free = new Set(blood);
  const claim = (
    namesOf: (test: Rust) => ReadonlyArray<string>,
    nameOf: (title: string) => string,
  ) => {
    const byName = Map.groupBy(blood, ({ title }) => wordsOf(nameOf(title)));
    for (const test of rust.filter((one) => !pairs.has(one))) {
      const match = namesOf(test)
        .flatMap((name) => byName.get(name) ?? [])
        .find((one) => free.has(one));
      if (match !== undefined) {
        pairs.set(test, match);
        free.delete(match);
      }
    }
  };
  const plainNames = ({ name }: Rust) => [wordsOf(name)];
  claim(namesWithModule, (title) => title);
  claim(plainNames, (title) => title);
  claim(plainNames, (title) => title.replace(/ \(.*$/u, ""));
  return pairs;
};

/** The names in backticks in a README, without the modules before them. */
export const namesInBackticks = (readme: string): ReadonlySet<string> =>
  new Set(
    [...readme.matchAll(/`(?:\w+::)*(\w+)`/gu)].map(([, name = ""]) => name),
  );
