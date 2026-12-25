// Reads docs/evaluation/evaluation.json and finds out from Git when each finding changed.
import { $ } from "bun";
import { join } from "node:path";
import { pullNumber, repositoryUrl, root, type Commit } from "./data.ts";

const path = "docs/evaluation/evaluation.json";
const untested = "not-tested";

export const verdicts: Record<string, string> = { held: "Held", partly: "Partly", failed: "Failed", [untested]: "Not tested yet" };
export const answers: Record<string, string> = { yes: "Yes", "with-limits": "With limits", no: "No", [untested]: "Not tested yet" };

export interface Link { label: string; url: string }

/** One statement on the page. `key` stays the same while its text or verdict changes. */
export interface Finding {
  key: string;
  title: string;
  /** A key of `verdicts` or `answers`. */
  verdict?: string;
  text: string;
  /** What would change the answer. */
  changes?: string;
  source?: Link;
  evidence: Link[];
}

export interface Tool {
  name: string;
  version: string;
  document?: string;
  summary: string;
  claims: Finding[];
  pros: Finding[];
  cons: Finding[];
  adoption: Finding[];
  usage: Finding[];
}

export interface Column { id: string; name: string; basis?: string; sources: Link[] }
export interface Row { criterion: string; cells: Record<string, Finding | undefined> }

export interface Evaluation {
  commit?: string;
  conclusion: Finding[];
  tools: Record<string, Tool | undefined>;
  comparison: { summary: string; columns: Column[]; rows: Row[] };
  questions: Finding[];
}

/** One version of a finding in Git. */
export interface Change { date: string; sha: string; pr?: number; verdict?: string }
export type History = Map<string, Change[]>;

/** An https address, or the https address of a file in this repository. */
export function evidenceUrl(url: string, ref = "main"): string | undefined {
  if (/^[\w.-]+(\/[\w.-]+)*(#[\w.-]+)?$/.test(url) && !/(^|\/)\.\.?(\/|#|$)/.test(url)) return `${repositoryUrl}/blob/${ref}/${url}`;
  if (!URL.canParse(url)) return undefined;
  const parsed = new URL(url);
  return parsed.protocol === "https:" && !parsed.username && !parsed.password ? parsed.href : undefined;
}

/** Checks the file. A missing value is allowed and shows as not tested; a wrong value is an error. */
export function parseEvaluation(data: unknown): Evaluation {
  const ids = new Set<string>();
  const fail = (where: string, problem: string): never => {
    throw new Error(`${path}: ${where}: ${problem}`);
  };
  const object = (value: unknown, where: string): Record<string, unknown> =>
    value === undefined ? {} : value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : fail(where, "must be an object");
  const list = (value: unknown, where: string): Record<string, unknown>[] =>
    value === undefined ? [] : Array.isArray(value) ? value.map((item) => object(item ?? null, where)) : fail(where, "must be a list");
  const text = (value: unknown, where: string): string =>
    value === undefined ? "" : typeof value === "string" ? value.trim() : fail(where, "must be a text");
  const need = (value: unknown, where: string) => text(value, where) || fail(where, "is missing");
  const oneOf = (value: unknown, names: Record<string, string>, where: string) => {
    const name = text(value, where) || untested;
    return Object.hasOwn(names, name) ? name : fail(where, `has the unknown value "${name}"`);
  };
  const id = (value: unknown, where: string) => {
    const name = need(value, `${where}: id`);
    if (!/^[a-z][a-z0-9-]*$/.test(name)) fail(name, "is not a valid id");
    if (ids.has(name)) fail(name, "is listed twice");
    ids.add(name);
    return name;
  };
  const link = (value: Record<string, unknown>, where: string): Link => {
    const url = need(value.url, `${where}: url`);
    if (!evidenceUrl(url)) fail(where, `the address "${url}" is not https and not a path in this repository`);
    return { label: text(value.label, where) || url, url };
  };
  const links = (value: unknown, where: string) => list(value, where).map((item) => link(item, where));
  const point = (kind: string) => (item: Record<string, unknown>): Finding => {
    const title = need(item.text, kind);
    return { key: `${kind}: ${title}`, title, text: "", evidence: links(item.evidence, title) };
  };

  const file = object(data ?? null, "file");
  const tools: Evaluation["tools"] = {};
  for (const item of list(file.tools, "tools")) {
    const tool = id(item.id, "tools");
    const document = text(item.document, tool);
    if (document && !evidenceUrl(document)) fail(tool, `the document "${document}" is not a path in this repository`);
    tools[tool] = {
      name: need(item.name, `${tool}: name`),
      version: text(item.version, tool),
      document: document || undefined,
      summary: text(item.summary, tool),
      claims: list(item.claims, `${tool}: claims`).map((claim) => {
        const key = id(claim.id, `${tool}: claims`);
        return {
          key,
          title: need(claim.claim, `${key}: claim`),
          verdict: oneOf(claim.verdict, verdicts, `${key}: verdict`),
          text: text(claim.finding, key),
          source: claim.source === undefined ? undefined : link(object(claim.source, key), key),
          evidence: links(claim.evidence, key),
        };
      }),
      pros: list(item.pros, `${tool}: pros`).map(point(`${tool} pro`)),
      cons: list(item.cons, `${tool}: cons`).map(point(`${tool} con`)),
      adoption: list(item.adoption, `${tool}: adoption`).map((use) => {
        const key = id(use.id, `${tool}: adoption`);
        return {
          key,
          title: need(use.use_case, `${key}: use_case`),
          verdict: oneOf(use.answer, answers, `${key}: answer`),
          text: text(use.reason, key),
          changes: text(use.changes, key),
          evidence: links(use.evidence, key),
        };
      }),
      usage: list(item.usage, `${tool}: usage`).map((use) => {
        const title = need(use.ability, `${tool}: usage: ability`);
        return { key: `usage: ${title}`, title, text: text(use.finding, title), evidence: links(use.evidence, title) };
      }),
    };
  }

  const conclusion = list(file.conclusion, "conclusion").map((item): Finding => {
    const key = id(item.id, "conclusion");
    return { key, title: need(item.title, `${key}: title`), text: need(item.text, `${key}: text`), evidence: [] };
  });

  const comparison = object(file.comparison, "comparison");
  const columns = list(comparison.columns, "columns").map((item): Column => {
    const name = need(item.id, "columns: id");
    if (!/^[a-z][a-z0-9-]*$/.test(name)) fail(name, "is not a valid id");
    const basis = text(item.basis, name);
    if (basis && !["used", "documents"].includes(basis)) fail(name, `has the unknown basis "${basis}"`);
    return { id: name, name: need(item.name, `${name}: name`), basis: basis || undefined, sources: links(item.sources, name) };
  });
  if (new Set(columns.map((c) => c.id)).size < columns.length) fail("columns", "two columns have the same id");
  const rows = list(comparison.rows, "rows").map((item): Row => {
    const criterion = need(item.criterion, "rows: criterion");
    const cells = object(item.cells, criterion);
    return {
      criterion,
      cells: Object.fromEntries(columns.map((column) => {
        const value = text(cells[column.id], `${criterion}: ${column.id}`);
        return [column.id, value ? { key: `cell: ${criterion}: ${column.id}`, title: "", text: value, evidence: [] } : undefined];
      })),
    };
  });

  const commit = text(file.commit, "commit");
  if (commit && !/^[0-9a-f]{7,40}$/.test(commit)) fail("commit", "is not a commit");
  return {
    commit: commit || undefined,
    conclusion,
    tools,
    comparison: { summary: text(comparison.summary, "comparison"), columns, rows },
    questions: list(file.questions, "questions").map((item) => ({
      key: id(item.id, "questions"),
      title: need(item.question, "question"),
      text: text(item.settled_by, "question"),
      evidence: [],
    })),
  };
}

const findings = ({ conclusion, tools, comparison, questions }: Evaluation): Finding[] => [
  ...conclusion,
  ...Object.values(tools).flatMap((tool) => (tool ? [tool.claims, tool.pros, tool.cons, tool.adoption, tool.usage].flat() : [])),
  ...comparison.rows.flatMap((row) => Object.values(row.cells).filter((cell) => cell !== undefined)),
  ...questions,
];

/** The versions of each finding, oldest first. A version counts only if the finding is different. */
export function changesByFinding(versions: { commit: Pick<Commit, "sha" | "date" | "subject">; evaluation: Evaluation }[]): History {
  const history: History = new Map();
  let before = new Map<string, string>();
  for (const { commit, evaluation } of versions) {
    const now = new Map<string, string>();
    for (const finding of findings(evaluation)) {
      const content = JSON.stringify(finding);
      now.set(finding.key, content);
      if (before.get(finding.key) === content) continue;
      const change = { date: commit.date, sha: commit.sha, pr: pullNumber(commit.subject), verdict: finding.verdict };
      history.set(finding.key, [...(history.get(finding.key) ?? []), change]);
    }
    before = now;
  }
  return history;
}

/** Reads the file and its history. Undefined if the file does not exist yet. */
export async function readEvaluation(commits: Commit[], folder = root): Promise<{ evaluation: Evaluation; history: History } | undefined> {
  const file = Bun.file(join(folder, path));
  if (!(await file.exists())) return undefined;
  const evaluation = parseEvaluation(await file.json());
  const versions = [];
  for (const commit of commits.filter((c) => c.files.includes(path)).reverse()) {
    try {
      versions.push({ commit, evaluation: parseEvaluation(await $`git show ${commit.sha}:${path}`.cwd(folder).quiet().json()) });
    } catch (error) {
      // An old version can have an old format, or a commit can delete the file.
      console.warn(`::warning::${path} at ${commit.sha.slice(0, 7)} left out of the history: ${error instanceof Error ? error.message : error}`);
    }
  }
  return { evaluation, history: changesByFinding(versions) };
}