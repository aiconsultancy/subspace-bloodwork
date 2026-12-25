// Facts for the pages: Git history, merged pull requests, parity and abilities.
import { $, Glob } from "bun";
import { join } from "node:path";
import crateFacts from "../content/crates.json";
import { imageSources, saveImage, type Proof } from "./images.ts";

export const repository = process.env.GITHUB_REPOSITORY ?? "aiconsultancy/subspace-bloodwork";
export const repositoryUrl = `https://github.com/${repository}`;
export const rustCommit = "411dc5eac94bacddb12123d39e78334ba831b34c";
export const rustUrl = `https://github.com/aiconsultancy/subspace/tree/${rustCommit}/subspace-framework`;
export const root = join(import.meta.dir, "../..");

export const layers = {
  services: "Services",
  clients: "Clients",
  "board-kit": "Board kit",
  runtimes: "Runtimes",
  spaces: "Spaces",
  host: "Host",
  facade: "Facade",
} as const;
export type Layer = keyof typeof layers;

/** Areas a change can touch: the layers, and the parts of the repository that are not Blood code. */
export const areas: Record<string, string> = { ...layers, apps: "Apps", abilities: "Abilities", site: "Site", workspace: "Workspace" };

export const types: Record<string, string> = {
  feat: "Feature",
  fix: "Fix",
  perf: "Performance",
  refactor: "Refactor",
  test: "Tests",
  docs: "Docs",
  build: "Build",
  ci: "CI",
  chore: "Chore",
  other: "Other",
};

const statuses = new Map([
  ["todo", "Not started"],
  ["partial", "Partial"],
  ["ported", "Ported"],
  ["replaced", "Replaced"],
  ["dropped", "Dropped"],
  ["deferred", "Deferred"],
]);
/** The label of a status. A status that this site does not know shows as its own name. */
export const statusLabel = (status: string) => statuses.get(status) ?? status;
/** The CSS class of a status. */
export const statusClass = (status: string) => (statuses.has(status) ? status : "other");

// ---- Parity

export interface Crate {
  name: string;
  layer: Layer;
  lines: number;
  tests: number;
  /** Ported tests. Undefined if nobody has counted them. */
  ported?: number;
  /** A key of `statuses`, or a newer status that parity.json has and this site does not know. */
  status: string;
  note: string;
  deps: string[];
  about: string;
}

interface ParityRow {
  name: string;
  source: string;
  rust_lines: number;
  rust_tests: number;
  ported_tests: number;
  status: string;
  note?: string;
  reason?: string;
}

export const shortName = (name: string) => name.replace(/^subspace-/, "");

/**
 * Reads parity.json. A pull request can merge code before parity.json counts it. So a crate that
 * has a Blood package but no entry, or a "todo" entry, is partial, and its test count is unknown.
 */
export async function readParity(folder = root): Promise<{ crates: Crate[]; found: boolean }> {
  const facts = crateFacts as (Omit<Crate, "ported" | "status" | "note"> & { path: string })[];
  const file = Bun.file(join(folder, "parity.json"));
  const recount = async (crate: Crate, path: string): Promise<Crate> => {
    const started = crate.status === "todo" && (await Bun.file(join(folder, path, "package.blood")).exists());
    return started ? { ...crate, status: "partial", ported: undefined } : crate;
  };
  if (!(await file.exists())) {
    const crates = facts.map((fact) => recount({ ...fact, ported: 0, status: "todo", note: "" }, fact.path));
    return { found: false, crates: await Promise.all(crates) };
  }
  const data = (await file.json()) as { crates: ParityRow[] };
  const rows = data.crates.map((row) => {
    const folder = row.source.split("/")[0]!;
    const layer = folder === "src" ? "facade" : folder;
    const counts = [row.rust_lines, row.rust_tests, row.ported_tests];
    if (!(layer in layers) || typeof row.status !== "string" || !counts.every(Number.isInteger)) {
      throw new Error(`parity.json: the site cannot read the entry for ${row.name}`);
    }
    const fact = facts.find((f) => f.name === row.name);
    const crate: Crate = {
      name: row.name,
      layer: layer as Layer,
      lines: row.rust_lines,
      tests: row.rust_tests,
      ported: row.ported_tests,
      status: row.status,
      note: row.note ?? row.reason ?? "",
      deps: fact?.deps ?? [],
      about: fact?.about ?? "",
    };
    return recount(crate, row.source);
  });
  const crates = await Promise.all(rows);
  const order = Object.keys(layers);
  return { found: true, crates: crates.sort((x, y) => order.indexOf(x.layer) - order.indexOf(y.layer)) };
}

/** Groups crates so that each group needs only crates from the groups before it. */
export function portingOrder(crates: Pick<Crate, "name" | "deps">[]): string[][] {
  const left = new Map(crates.map((c) => [c.name, c.deps.filter((d) => crates.some((o) => o.name === d))]));
  const steps: string[][] = [];
  while (left.size) {
    const ready = [...left].filter(([, deps]) => deps.every((d) => !left.has(d))).map(([name]) => name);
    if (!ready.length) throw new Error(`Dependency cycle: ${[...left.keys()].join(", ")}`);
    for (const name of ready) left.delete(name);
    steps.push(ready);
  }
  return steps;
}

// ---- Changelog

export interface Commit {
  sha: string;
  date: string;
  subject: string;
  body: string;
  files: string[];
  added: number;
  removed: number;
}

export interface PullRequest {
  number: number;
  title: string;
  body: string | null;
  merged_at: string | null;
  merge_commit_sha: string | null;
}

export interface Entry {
  id: string;
  title: string;
  type: string;
  areas: string[];
  date: string;
  body: string;
  sha: string;
  pr?: number;
  files: number;
  added: number;
  removed: number;
  images: Map<string, Proof | undefined>;
}

export async function readCommits(ref = "HEAD"): Promise<Commit[]> {
  const log = await $`git log --first-parent -m --no-renames --numstat --format=%x1e%H%x1f%cI%x1f%s%x1f%b%x1f ${ref}`
    .cwd(root)
    .text();
  return log.split("\x1e").slice(1).map((record) => {
    const [sha, date, subject, body, stats] = record.split("\x1f") as [string, string, string, string, string];
    const rows = stats.trim().split("\n").filter(Boolean).map((line) => line.split("\t") as [string, string, string]);
    const total = (column: 0 | 1) => rows.reduce((sum, row) => sum + (Number(row[column]) || 0), 0);
    return { sha, date, subject, body, files: rows.map((row) => row[2]), added: total(0), removed: total(1) };
  });
}

async function github<T>(path: string): Promise<T> {
  const token = process.env.GITHUB_TOKEN;
  const response = await fetch(`https://api.github.com/repos/${repository}/${path}`, {
    headers: { Accept: "application/vnd.github+json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  });
  if (!response.ok) throw new Error(`GitHub API: HTTP ${response.status} for ${path}`);
  return response.json() as Promise<T>;
}

export async function readPullRequests(commits: Commit[]): Promise<PullRequest[]> {
  const pulls: PullRequest[] = [];
  for (let page = 1; ; page++) {
    const batch = await github<PullRequest[]>(`pulls?state=closed&base=main&per_page=100&page=${page}`);
    pulls.push(...batch);
    if (batch.length < 100) break;
  }
  // The list can lag behind the merge that started this build.
  for (const number of commits.map((c) => pullNumber(c.subject))) {
    if (number && !pulls.some((p) => p.number === number)) pulls.push(await github<PullRequest>(`pulls/${number}`));
  }
  return pulls.filter((p) => p.merged_at);
}

export const pullNumber = (subject: string) => Number(subject.match(/\(#(\d+)\)$/)?.[1]) || undefined;

export function changedAreas(files: string[]): string[] {
  const found = new Set(
    files.map((file) => {
      const [first = ""] = file.split("/");
      if (file === ".github/workflows/pages.yml") return "site";
      if (file.startsWith(".agents/abilities/")) return "abilities";
      return first in areas ? first : "workspace";
    }),
  );
  // Most changes also touch a file such as package.lock. That is not news.
  if (found.size > 1) found.delete("workspace");
  return Object.keys(areas).filter((area) => found.has(area));
}

export function parseTitle(title: string): { type: string; title: string } {
  const [, prefix, breaking, rest] = title.match(/^(\w+)(?:\([^)]*\))?(!?):\s*(.+)$/) ?? [];
  const known = prefix && prefix.toLowerCase() in types && prefix !== "other";
  const text = (known ? rest! : title).replace(/\s*\(#\d+\)$/, "");
  return {
    type: known ? prefix.toLowerCase() : "other",
    title: text.charAt(0).toUpperCase() + text.slice(1) + (known && breaking ? " (breaking)" : ""),
  };
}

export async function makeEntries(commits: Commit[], pulls: PullRequest[], dist: string): Promise<Entry[]> {
  return Promise.all(
    commits.map(async (commit) => {
      const pull = pulls.find((p) => p.merge_commit_sha === commit.sha) ?? pulls.find((p) => p.number === pullNumber(commit.subject));
      const body = pull ? (pull.body ?? "") : commit.body;
      const sources = pull ? imageSources(body) : [];
      const images = await Promise.all(sources.map(async (src) => [src, await saveImage(src, dist)] as const));
      return {
        ...parseTitle(pull?.title ?? commit.subject),
        id: pull ? `pr-${pull.number}` : `commit-${commit.sha.slice(0, 7)}`,
        areas: changedAreas(commit.files),
        date: pull?.merged_at ?? commit.date,
        body,
        sha: commit.sha,
        pr: pull?.number,
        files: commit.files.length,
        added: commit.added,
        removed: commit.removed,
        images: new Map(images),
      };
    }),
  );
}

// ---- Examples

export interface Example {
  title: string;
  note: string;
  rust: { path: string; code: string };
  blood: { path: string; code: string };
  pr?: number;
}

/** True if each run of lines in `excerpt` is in `source`. A line `// ...` marks a cut. */
export function isExcerpt(excerpt: string, source: string): boolean {
  const lines = (text: string) => text.split("\n").map((line) => line.trim()).filter(Boolean);
  const all = `\n${lines(source).join("\n")}\n`;
  let from = 0;
  const parts = lines(excerpt).join("\n").split(/^\/\/ (?:\.\.\.|…)$/m).map((part) => part.trim()).filter(Boolean);
  return parts.length > 0 && parts.every((part) => {
    const at = all.indexOf(`\n${part}\n`, from);
    from = at + part.length;
    return at >= 0;
  });
}

/** Finds `### Idiom: title` sections that hold a `rust` block and a `blood` block, each with a path. */
export function findExamples(entry: Pick<Entry, "body" | "pr">): Example[] {
  const sections = entry.body.replaceAll("\r\n", "\n").split(/^#{2,4}[ \t]+Idiom:[ \t]*/m).slice(1);
  return sections.flatMap((section) => {
    const block = (language: string) => {
      const found = section.match(new RegExp(`^\`\`\`${language}[ \\t]+([\\w./-]+)[ \\t]*\\n([\\s\\S]*?)^\`\`\`[ \\t]*$`, "m"));
      return found && !found[1]!.includes("..") ? { path: found[1]!, code: found[2]!.trimEnd() } : undefined;
    };
    const [title = ""] = section.split("\n", 1);
    const note = section.slice(title.length).split(/^(?:```|#)/m, 1)[0]!.trim();
    const rust = block("rust");
    const blood = block("blood");
    return rust && blood ? [{ title: title.trim(), note, rust, blood, pr: entry.pr }] : [];
  });
}

/** Keeps only the examples whose two excerpts are in the real files. */
export async function verifiedExamples(entries: Entry[]): Promise<Example[]> {
  const checked = await Promise.all(
    entries.flatMap(findExamples).map(async (example) => {
      const rust = await fetch(`https://raw.githubusercontent.com/aiconsultancy/subspace/${rustCommit}/subspace-framework/${example.rust.path}`);
      const blood = Bun.file(join(root, example.blood.path));
      const ok =
        rust.ok && isExcerpt(example.rust.code, await rust.text()) &&
        example.blood.path.endsWith(".blood") && (await blood.exists()) && isExcerpt(example.blood.code, await blood.text());
      if (!ok) console.warn(`::warning::Example left out, it differs from the source: ${JSON.stringify(example.title)}`);
      return ok ? [example] : [];
    }),
  );
  return checked.flat();
}

// ---- Suco abilities in this repository

export interface Ability {
  name: string;
  description: string;
  path: string;
}

export async function readAbilities(folder = join(root, ".agents/abilities")): Promise<Ability[]> {
  const files = await Array.fromAsync(new Glob("*/contract.ts").scan({ cwd: folder, dot: true })).catch(() => []);
  return Promise.all(
    files.sort().map(async (file) => {
      const text = await Bun.file(join(folder, file)).text();
      const description = text.match(/description:\s*(["'`])((?:\\.|(?!\1)[\s\S])*)\1/)?.[2] ?? "";
      return {
        name: file.split("/")[0]!,
        description: description.replace(/\\(.)/g, "$1").replace(/\s+/g, " "),
        path: `.agents/abilities/${file.split("/")[0]}`,
      };
    }),
  );
}
