// The Evaluation page: verdicts, pros and cons, and the comparison.
import { answers, evidenceUrl, verdicts, type Column, type Evaluation, type Finding, type History, type Link, type Tool } from "./evaluation.ts";
import { repositoryUrl, type Ability } from "./data.ts";
import { day, html, raw, type Raw, type Value } from "./html.ts";

export interface EvaluationView {
  evaluation?: Evaluation;
  history: History;
  abilities: Ability[];
  commit: string;
}

/** The marks differ in shape. They share one colour and size, so that no result looks better than another. */
const shapes: Record<string, string> = {
  good: '<path d="M4.9 8.3l2.2 2.2 4-4.8"/>',
  half: '<path class="half" d="M8 3.6a4.4 4.4 0 0 0 0 8.8Z"/>',
  bad: '<path d="M5.6 5.6l4.8 4.8M10.4 5.6l-4.8 4.8"/>',
  none: "",
};
const shapeOf: Record<string, string> = { held: "good", yes: "good", partly: "half", "with-limits": "half", failed: "bad", no: "bad" };

const verdictMark = (verdict: string, names: Record<string, string>) =>
  html`<span class="verdict"><svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.8"/>${raw(shapes[shapeOf[verdict] ?? "none"]!)}</svg>${names[verdict]!}</span>`;
const untested = verdictMark("not-tested", verdicts);

/** Plain text with `code` marks. Everything else is escaped. */
const inline = (text: string): Value => text.split(/`([^`]+)`/).map((part, i) => (i % 2 ? html`<code>${part}</code>` : part));

const anchor = ({ label, url }: Link, commit: string) => html`<a href="${evidenceUrl(url, commit)!}">${inline(label)}</a>`;

export function evaluationParts({ evaluation, history, abilities, commit }: EvaluationView): Record<string, () => Raw> {
  const evidence = (links: Link[]) =>
    links.length > 0 && html`<ul class="evidence" aria-label="Evidence">${links.map((item) => html`<li>${anchor(item, commit)}</li>`)}</ul>`;

  const where = (change: { pr?: number; sha: string }) =>
    change.pr
      ? html`<a href="${repositoryUrl}/pull/${change.pr}">#${change.pr}</a>`
      : html`<a href="${repositoryUrl}/commit/${change.sha}"><code>${change.sha.slice(0, 7)}</code></a>`;
  const when = (date: string) => html`<time datetime="${date.slice(0, 10)}">${day(date)}</time>`;

  /** When a finding last changed, and the verdicts it had before. */
  const changed = (keys: string[], names = verdicts) => {
    const changes = keys.flatMap((key) => history.get(key) ?? []).sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
    const last = changes.at(-1);
    if (!last) return false;
    const earlier = changes.filter((change, i) => change.verdict && change.verdict !== changes[i + 1]?.verdict && i < changes.length - 1);
    return html`<p class="changed">${keys.some((key) => (history.get(key)?.length ?? 0) > 1) ? "Changed" : "Added"} ${when(last.date)} in ${where(last)}.${earlier.length > 0 && html` Before: ${earlier.map((change, i) => html`${i > 0 && ", "}${names[change.verdict!]!.toLowerCase()} (${when(change.date)}, ${where(change)})`)}.`}</p>`;
  };

  const judged = (list: Finding[], names: Record<string, string>) =>
    list.length
      ? html`<ul class="findings">${list.map(
          (f) => html`<li id="${f.key}">${verdictMark(f.verdict!, names)}<div><h4>${inline(f.title)}</h4>${f.text && html`<p>${inline(f.text)}</p>`}${f.changes && html`<p>What would change this: ${inline(f.changes)}</p>`}${
            f.evidence.length ? evidence(f.evidence) : f.verdict !== "not-tested" && html`<p>No linked evidence.</p>`
          }${f.source && html`<p class="changed">Source of the claim: ${anchor(f.source, commit)}.</p>`}${changed([f.key], names)}</div></li>`,
        )}</ul>`
      : html`<p>${untested}</p>`;

  const points = (title: string, list: Finding[]) =>
    html`<div><h4>${title}</h4>${
      list.length ? html`<ul class="points">${list.map((f) => html`<li><p>${inline(f.title)}</p>${evidence(f.evidence)}${changed([f.key])}</li>`)}</ul>` : html`<p>${untested}</p>`
    }</div>`;
  const sides = (tool: Tool | undefined, good: string, bad: string) =>
    html`<div class="sides">${points(good, tool?.pros ?? [])}${points(bad, tool?.cons ?? [])}</div>`;

  const about = (tool: Tool | undefined) =>
    tool
      ? html`<p>Tested version: ${tool.name} ${tool.version}. ${inline(tool.summary)}${tool.document && html` ${anchor({ label: "Read the full text", url: tool.document }, commit)}.`}</p>`
      : html`<p>${untested}</p>`;

  const usage = (tool: Tool | undefined) => {
    const names = [...new Set([...abilities.map((a) => a.name), ...(tool?.usage ?? []).map((f) => f.title)])];
    if (!names.length) return html`<p>${untested}</p>`;
    return html`<dl class="usage">${names.map((name) => {
      const found = tool?.usage.find((f) => f.title === name);
      return html`<dt>${name}</dt><dd>${found?.text ? html`<p>${inline(found.text)}</p>${evidence(found.evidence)}${changed([found.key])}` : untested}</dd>`;
    })}</dl>`;
  };

  const basis = (column: Column) =>
    html`<p>${column.basis === "used" ? "Used in this port or measured for it." : column.basis === "documents" ? "Not used in this port. These facts come from public documents." : untested}</p>${evidence(column.sources)}`;

  const compare = () => {
    const { columns, rows, summary } = evaluation?.comparison ?? { columns: [], rows: [], summary: "" };
    const suco = columns.find((c) => c.id === "suco");
    const others = columns.filter((c) => c.id !== "suco");
    if (!suco || !others.length || !rows.length) return html`<p>${untested}</p>`;
    const cell = (finding: Finding | undefined) => html`<td>${finding ? inline(finding.text) : untested}</td>`;
    return html`${summary && html`<p>${inline(summary)}</p>`}
<form class="filters pick" hidden><label class="wide">Compare Suco with<select name="compare">${others.map((c) => html`<option value="${c.id}">${c.name}</option>`)}<option value="all">All</option></select></label></form>
${others.map(
      (other) => html`<section class="versus" id="compare-${other.id}" aria-labelledby="compare-${other.id}-title"><h4 id="compare-${other.id}-title">${other.name}</h4>${basis(other)}
<table><thead><tr><th scope="col">Suco</th><th scope="col">${other.name}</th></tr></thead>${rows.map(
        (row) => {
          const date = changed([row.cells.suco, row.cells[other.id]].flatMap((f) => (f ? [f.key] : [])));
          return html`<tbody><tr class="criterion"><th scope="rowgroup" colspan="2">${inline(row.criterion)}</th></tr><tr${date && raw(' class="dated"')}>${cell(row.cells.suco)}${cell(row.cells[other.id])}</tr>${date && html`<tr class="note"><td colspan="2">${date}</td></tr>`}</tbody>`;
        },
      )}</table></section>`,
    )}`;
  };

  const blood = evaluation?.tools.blood;
  const suco = evaluation?.tools.suco;
  const conclusion = evaluation?.conclusion ?? [];
  return {
    conclusion: () =>
      conclusion.length
        ? html`${conclusion.map((f) => html`<h3 id="${f.key}">${inline(f.title)}</h3><p>${inline(f.text)}</p>`)}${changed(conclusion.map((f) => f.key))}`
        : html`<p>${untested}</p>`,
    verdicts: () =>
      html`<ul class="key">${["held", "partly", "failed", "not-tested"].map((v) => html`<li>${verdictMark(v, verdicts)}</li>`)}</ul>${
        evaluation?.commit && html`<p>The findings describe the port at commit <a href="${repositoryUrl}/commit/${evaluation.commit}"><code>${evaluation.commit.slice(0, 7)}</code></a>.</p>`
      }`,
    blood: () => html`${about(blood)}
<h3 id="blood-claims">Claims</h3>${judged(blood?.claims ?? [], verdicts)}
<h3 id="blood-friction">Strengths and friction</h3>${sides(blood, "What helped", "Main friction")}
<h3 id="blood-projects">By kind of project</h3><p>Is Blood ready for this today?</p>${judged(blood?.adoption ?? [], answers)}`,
    suco: () => html`${about(suco)}
<h3 id="suco-points">Pros and cons</h3>${sides(suco, "Pros", "Cons")}
<h3 id="suco-claims">Claims</h3>${judged(suco?.claims ?? [], verdicts)}
${suco && suco.adoption.length > 0 && html`<h3 id="suco-projects">By kind of project</h3><p>Is Suco ready for this today?</p>${judged(suco.adoption, answers)}`}
<h3 id="suco-usage">Measured use of its abilities</h3>${usage(suco)}
<h3 id="suco-comparison">Suco compared with other tools</h3>${compare()}`,
    questions: () =>
      evaluation?.questions.length
        ? html`<ul class="findings">${evaluation.questions.map(
            (f) => html`<li id="${f.key}">${untested}<div><h3>${inline(f.title)}</h3>${f.text && html`<p>What would answer it: ${inline(f.text)}</p>`}${changed([f.key])}</div></li>`,
          )}</ul>`
        : html`<p>${untested}</p>`,
  };
}