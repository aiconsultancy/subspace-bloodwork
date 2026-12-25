// Page templates. Prose is in site/content/*.md; this file adds the generated parts.
import { join } from "node:path";
import { favicon, mark, ring, tube, wordmark } from "./art.ts";
import {
  areas, layers, portingOrder, repositoryUrl, rustCommit, rustUrl, shortName, statusClass, statusLabel, types,
  type Ability, type Crate, type Entry, type Example, type Layer,
} from "./data.ts";
import { evaluationParts } from "./evaluation-view.ts";
import type { Evaluation, History } from "./evaluation.ts";
import { day, html, number, raw, slug, type Raw, type Value } from "./html.ts";
import { markdown } from "./markdown.ts";

export interface Site {
  crates: Crate[];
  parityFound: boolean;
  entries: Entry[];
  examples: Example[];
  abilities: Ability[];
  evaluation?: { evaluation: Evaluation; history: History };
  commit: string;
  builtAt: Date;
  themeScript: string;
}

const pages = [
  { path: "", nav: "Status", file: "status.md", description: "Progress of the Subspace Framework port from Rust to Blood, by layer and crate." },
  { path: "evaluation/", nav: "Evaluation", file: "evaluation.md", description: "Findings for and against Blood and Suco, with evidence for each." },
  { path: "changelog/", nav: "Changelog", file: "changelog.md", description: "Each change merged into Subspace Bloodwork, with its layer, type and proof." },
  { path: "design/", nav: "Design", file: "design.md", description: "Layers, porting order, and differences between the Rust and Blood code." },
  { path: "process/", nav: "Process", file: "process.md", description: "How agents write the port, how they use Suco, and where the numbers on this site come from." },
];

const plural = (n: number, one: string, many = `${one}s`) => `${number(n)} ${n === 1 ? one : many}`;
const sum = (crates: Crate[], key: "tests" | "ported" | "lines") => crates.reduce((n, c) => n + (c[key] ?? 0), 0);
const portedTests = (c: Crate) => (c.ported === undefined ? "?" : number(c.ported));
const byLayer = (crates: Crate[]) =>
  (Object.keys(layers) as Layer[]).map((layer) => ({ layer, crates: crates.filter((c) => c.layer === layer) })).filter((g) => g.crates.length);

// ---- Status

const isDeferred = (crate: Crate) => crate.status === "deferred";
const size = (crates: Crate[]) =>
  `${plural(crates.length, "crate")}, ${plural(sum(crates, "lines"), "line")} and ${plural(sum(crates, "tests"), "test")}`;

/** Progress counts only the crates in scope. The full source stands beside it, so that a cut in scope cannot pass for progress. */
function summary({ crates: all }: Site) {
  const deferred = all.filter(isDeferred);
  const crates = all.filter((c) => !isDeferred(c));
  const inScope = deferred.length > 0 && "In scope: ";
  // The names and the reasons come from parity.json, so a new scope needs no change here.
  const reasons = [...Map.groupBy(deferred, (c) => c.note || "No reason is recorded.")];
  const scope = deferred.length > 0 && html`<p>Full source: ${size(all)}. Deferred: ${size(deferred)}. The scope was cut for the reasons below, so the smaller total does not mean that more code was ported.</p>
<ul class="reasons">${reasons.map(([note, group]) => html`<li>${group.map((c, i) => html`${i > 0 && ", "}<a href="#${shortName(c.name)}">${shortName(c.name)}</a>`)}: ${note}</li>`)}</ul>`;
  const count = (status: string) => crates.filter((c) => c.status === status).length;
  const ported = count("ported");
  const partial = count("partial");
  if (!ported && !partial) return html`<p class="summary">${inScope}0 of ${plural(crates.length, "crate")} ported. No framework code is merged yet.</p>${scope}`;
  return html`<p class="summary">${inScope}${number(ported)} of ${plural(crates.length, "crate")} ported${partial > 0 && `, ${number(partial)} in part`}. ${crates.some((c) => c.ported === undefined) && "At least "}${number(sum(crates, "ported"))} of ${number(sum(crates, "tests"))} Rust tests are ported.</p>${scope}`;
}

const sentence = (c: Crate) =>
  `${shortName(c.name)}: ${statusLabel(c.status).toLowerCase()}, ${portedTests(c)} of ${plural(c.tests, "test")}, ${plural(c.lines, "Rust line")}`;

function rack({ crates }: Site) {
  const longest = Math.max(...crates.map((c) => c.lines));
  return html`<figure class="rack">
<ul class="bays">${byLayer(crates).map(
    (group) => html`<li class="bay"><p>${layers[group.layer]}</p><ul class="tubes">${group.crates.map(
      (c) => html`<li><a href="#${shortName(c.name)}" title="${sentence(c)}" aria-label="${sentence(c)}">${tube(c, longest)}</a></li>`,
    )}</ul></li>`,
  )}</ul>
<figcaption>Each tube is one Rust crate. Its length shows the lines of Rust, on a square-root scale. A tube fills as its tests are ported. A tick marks a ported crate.${crates.some(isDeferred) && " Two bars mark a deferred crate."} An empty tube means no merged work.</figcaption>
</figure>`;
}

function parity({ crates, parityFound }: Site) {
  const deferred = crates.filter(isDeferred);
  const active = crates.filter((c) => !isDeferred(c));
  const totals: [string, Crate[]][] = deferred.length
    ? [["In scope", active], ["Deferred", deferred], ["Full source", crates]]
    : [["All crates", crates]];
  return html`${!parityFound && html`<p class="notice"><code>parity.json</code> is not merged yet. Until then, a crate with a Blood package counts as partial.</p>`}${crates.some((c) => c.ported === undefined) && html`<p class="notice">A question mark means the crate has merged code, but <code>parity.json</code> does not count its tests yet.</p>`}
<table class="parity"><thead><tr><th scope="col">Crate</th><th scope="col" class="n">Rust lines</th><th scope="col" class="n">Tests ported</th><th scope="col">Status</th></tr></thead>
${byLayer(crates).map(
    ({ layer, crates: group }) => html`<tbody><tr class="layer"><th scope="rowgroup" colspan="4">${layers[layer]} <span>${number(
      group.filter((c) => c.status === "ported").length,
    )} of ${number(group.filter((c) => !isDeferred(c)).length)} ported${group.some(isDeferred) && `, ${number(group.filter(isDeferred).length)} deferred`}</span></th></tr>${group.map(
      (c) => html`<tr id="${shortName(c.name)}"${c.note && raw(' class="noted"')}><th scope="row">${shortName(c.name)}</th><td class="n">${number(c.lines)}</td><td class="n">${portedTests(c)}/${number(c.tests)}</td><td class="status ${statusClass(c.status)}">${ring(c)}${statusLabel(c.status)}</td></tr>${c.note && html`<tr class="note"><td colspan="4">${c.note}</td></tr>`}`,
    )}</tbody>`,
  )}
<tfoot>${totals.map(
    ([name, group]) => html`<tr><th scope="row">${name}</th><td class="n">${number(sum(group, "lines"))}</td><td class="n">${number(sum(group, "ported"))}/${number(sum(group, "tests"))}</td><td></td></tr>`,
  )}</tfoot></table>`;
}

// ---- Changelog

function entryMeta(entry: Entry) {
  const images = [...entry.images.values()].filter(Boolean).length;
  const parts = [entry.areas.map((a) => areas[a]).join(", "), entry.pr && `#${entry.pr}`, images > 0 && plural(images, "image")];
  return html`<span class="meta"><span class="type">${types[entry.type]}</span>${parts.filter(Boolean).map((p) => html`<span>${p}</span>`)}</span>`;
}

function entryItem(entry: Entry, prefix: string) {
  const body = markdown(entry.body, {
    base: `${repositoryUrl}/`,
    top: 4,
    image: (src, alt) => {
      const proof = entry.images.get(src);
      // `alt` is already escaped: the Markdown renderer made it.
      const text = raw(alt || "Image from the pull request");
      if (!proof) return html`<em>Image not shown: ${text}</em>`.text;
      const size = proof.width && html` width="${proof.width}" height="${proof.height}"`;
      return html`<a class="proof" href="${prefix}${proof.file}"><img src="${prefix}${proof.file}" alt="${text}"${size} loading="lazy"></a>`.text;
    },
  });
  return html`<li class="entry" id="${entry.id}" data-type="${entry.type}" data-areas="${entry.areas.join(" ")}"><details><summary><h3>${entry.title}</h3>${entryMeta(entry)}</summary>
<div class="detail">${body.text ? body : html`<p>This change has no description.</p>`}
<p class="links">${entry.pr && html`<a href="${repositoryUrl}/pull/${entry.pr}">Pull request #${entry.pr}</a>`}<a href="${repositoryUrl}/commit/${entry.sha}">Commit <code>${entry.sha.slice(0, 7)}</code></a><span>${plural(entry.files, "file")}, ${number(entry.added)} lines added, ${number(entry.removed)} removed</span></p></div></details></li>`;
}

function log({ entries }: Site, prefix: string) {
  const options = (values: string[], names: Record<string, string>) =>
    Object.keys(names)
      .map((key) => [key, values.filter((v) => v === key).length] as const)
      .filter(([, count]) => count)
      .map(([key, count]) => html`<option value="${key}">${names[key]} (${count})</option>`);
  const days = Map.groupBy(entries, (entry) => day(entry.date));
  return html`<form class="filters" role="search" hidden>
<label class="wide">Search<input type="search" name="q" autocomplete="off" placeholder="Words in a change"></label>
<label>Layer<select name="layer"><option value="">All layers</option>${options(entries.flatMap((e) => e.areas), areas)}</select></label>
<label>Type<select name="type"><option value="">All types</option>${options(entries.map((e) => e.type), types)}</select></label>
<p><output>${plural(entries.length, "change")}</output> <button type="reset">Clear filters</button></p>
</form>
<div class="log">${[...days].map(
    ([date, list]) => html`<section class="day"><h2>${date}</h2><ol class="entries">${list.map((e) => entryItem(e, prefix))}</ol></section>`,
  )}</div>`;
}

const latest = ({ entries }: Site) => html`<ol class="entries short">${entries.slice(0, 4).map(
  (e) => html`<li><a href="changelog/#${e.id}">${e.title}</a>${entryMeta(e)}</li>`,
)}</ol><p><a href="changelog/">All ${plural(entries.length, "change")}</a></p>`;

// ---- Design

// From the "Structure" rules in AGENTS.md of the Rust framework.
const mayUse: Record<string, string[]> = {
  services: ["services"],
  clients: ["services", "clients"],
  "board-kit": ["services", "board-kit"],
  runtimes: ["services", "clients", "board-kit", "runtimes"],
  spaces: ["services", "clients", "board-kit", "runtimes"],
  host: ["services", "clients", "board-kit", "runtimes", "host"],
};

function matrix() {
  const names = Object.keys(mayUse) as Layer[];
  return html`<table class="matrix"><thead><tr><th scope="col">Layer</th>${names.map((n) => html`<th scope="col"><span>${layers[n]}</span></th>`)}</tr></thead><tbody>${names.map(
    (row) => html`<tr><th scope="row">${layers[row]}</th>${names.map((column) =>
      mayUse[row]!.includes(column)
        ? html`<td class="yes"><svg viewBox="0 0 16 16" role="img" aria-label="Yes"><circle cx="8" cy="8" r="5"/></svg></td>`
        : html`<td><span class="hidden">No</span></td>`,
    )}</tr>`,
  )}</tbody></table>`;
}

const order = ({ crates }: Site) => html`<ol class="steps">${portingOrder(crates).map(
  (step) => html`<li><ul>${step.map((name) => {
    const c = crates.find((o) => o.name === name)!;
    return html`<li><strong>${shortName(name)}</strong> <span class="status ${statusClass(c.status)}">${ring(c)}${statusLabel(c.status)}</span><p>${c.about}</p></li>`;
  })}</ul></li>`,
)}</ol>`;

const words = {
  rust: "as|async|await|const|dyn|else|enum|fn|for|if|impl|in|let|loop|match|mod|move|mut|pub|ref|return|self|Self|static|struct|trait|type|use|where|while",
  blood: "assert|break|catch|continue|defer|else|enum|errdefer|fail|fails|fn|for|from|if|impl|in|is|layer|let|linear|loop|match|move|mut|namespace|needs|priv|provide|pub|return|service|struct|test|trait|try|type|view|where|while",
};

/** Marks comments, strings and keywords. */
export function highlight(code: string, language: keyof typeof words): Raw {
  const token = new RegExp(`(//[^\\n]*)|("(?:\\\\.|[^"\\\\])*")|\\b(${words[language]})\\b`, "g");
  const out: Value[] = [];
  let end = 0;
  for (const match of code.matchAll(token)) {
    out.push(code.slice(end, match.index));
    out.push(match[1] ? html`<i>${match[0]}</i>` : match[2] ? html`<q>${match[0]}</q>` : html`<b>${match[0]}</b>`);
    end = match.index + match[0].length;
  }
  return html`${out}${code.slice(end)}`;
}

function examples({ examples: list, commit }: Site) {
  if (!list.length) return html`<p class="notice">No example yet. One appears here when a merged pull request has a Rust excerpt and its Blood version, and both match the source files.</p>`;
  const block = (language: "rust" | "blood", { path, code }: Example["rust"]) => {
    const url = language === "rust" ? `${rustUrl.replace("/tree/", "/blob/")}/${path}` : `${repositoryUrl}/blob/${commit}/${path}`;
    return html`<figure><figcaption>${language === "rust" ? "Rust" : "Blood"} <a href="${url}">${path}</a></figcaption><pre tabindex="0"><code>${highlight(code, language)}</code></pre></figure>`;
  };
  return html`${list.map(
    (e) => html`<article class="example"><h3 id="${slug(e.title)}">${e.title}</h3>${markdown(e.note, { base: `${repositoryUrl}/`, top: 4 })}${block("rust", e.rust)}${block("blood", e.blood)}${e.pr && html`<p>From <a href="${repositoryUrl}/pull/${e.pr}">pull request #${e.pr}</a></p>`}</article>`,
  )}`;
}

// ---- Process

const abilities = ({ abilities: list, commit }: Site) =>
  list.length
    ? html`<dl class="abilities">${list.map((a) => html`<dt><a href="${repositoryUrl}/tree/${commit}/${a.path}">${a.name}</a></dt><dd>${a.description}</dd>`)}</dl>`
    : html`<p class="notice">No ability is merged in this repository yet.</p>`;

// ---- Page

/** Renders a content file. Each level 2 heading starts a section. */
function content(source: string, parts: Record<string, () => Raw>) {
  const [intro = "", ...sections] = source.split(/^(?=## )/m);
  const fill = (text: string) =>
    raw(
      markdown(text, { top: 1 }).text.replace(/<p>\{\{(\w+)\}\}<\/p>/g, (_, name: string) => {
        const part = parts[name];
        if (!part) throw new Error(`Unknown part {{${name}}}`);
        return part().text;
      }),
    );
  return html`<div class="intro">${fill(intro)}</div>${sections.map((text) => {
    const [, heading = "", body = ""] = text.match(/^## (.+)\n([\s\S]*)$/) ?? [];
    return html`<section class="topic" id="${slug(heading)}" aria-labelledby="${slug(heading)}-title"><h2 id="${slug(heading)}-title">${heading}</h2><div>${fill(body)}</div></section>`;
  })}`;
}

function shell(page: (typeof pages)[number], main: Raw, site: Site) {
  const prefix = page.path ? "../" : "./";
  const title = page.path ? `${page.nav} · Subspace Bloodwork` : "Subspace Bloodwork";
  const home = "https://aiconsultancy.github.io/subspace-bloodwork/";
  const hash = new Bun.CryptoHasher("sha256").update(site.themeScript).digest("base64");
  const policy = `default-src 'none'; script-src 'self' 'sha256-${hash}'; style-src 'self'; font-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'`;
  return html`<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${raw(policy)}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="${page.description}">
<meta name="color-scheme" content="light dark">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${page.description}">
<meta property="og:type" content="website">
<meta property="og:url" content="${home}${page.path}">
<meta property="og:image" content="${home}card.png">
<link rel="canonical" href="${home}${page.path}">
<link rel="icon" href="${prefix}icon.svg" type="image/svg+xml">
<link rel="preload" href="${prefix}fonts/atkinson-next.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="${prefix}fonts/saira.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${prefix}style.css">
<script>${raw(site.themeScript)}</script>
<script src="${prefix}app.js" defer></script>
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header><a class="home" href="${prefix}"><span aria-hidden="true">subspace</span>${wordmark}</a>
<nav aria-label="Pages"><ul>${pages.map((p) => html`<li><a href="${prefix}${p.path}"${p === page && raw(' aria-current="page"')}>${p.nav}</a></li>`)}</ul></nav>
<button class="theme" type="button" hidden><svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.2"/><path d="M8 1.8a6.2 6.2 0 0 1 0 12.4Z"/></svg><span class="hidden">Switch colour theme</span></button></header>
<main id="main" tabindex="-1">${main}</main>
<footer>${mark}<div><p>Subspace Bloodwork is an independent experiment. It is not an official release of <a href="https://github.com/aiconsultancy/subspace">Subspace</a> or of <a href="https://github.com/anomalyco/blood">Blood</a>, and the Blood project does not endorse it.</p>
<p>Code and text: <a href="${repositoryUrl}">${repositoryUrl.replace("https://", "")}</a>, Apache 2.0. Rust source: commit <a href="${rustUrl}"><code>${rustCommit.slice(0, 8)}</code></a>.</p>
<p>Built from <a href="${repositoryUrl}/commit/${site.commit}"><code>${site.commit.slice(0, 7)}</code></a> on ${day(site.builtAt)} at ${site.builtAt.toISOString().slice(11, 16)} UTC.</p></div></footer>
</body>
</html>
`;
}

export async function renderPages(site: Site): Promise<Map<string, string>> {
  const out = new Map<string, string>([["icon.svg", favicon]]);
  for (const page of pages) {
    const parts = {
      summary: () => summary(site),
      rack: () => rack(site),
      latest: () => latest(site),
      parity: () => parity(site),
      log: () => log(site, "../"),
      matrix,
      order: () => order(site),
      examples: () => examples(site),
      abilities: () => abilities(site),
      ...evaluationParts({ history: new Map(), ...site.evaluation, abilities: site.abilities, commit: site.commit }),
    };
    const source = await Bun.file(join(import.meta.dir, "../content", page.file)).text();
    out.set(`${page.path}index.html`, shell(page, content(source, parts), site).text);
  }
  return out;
}

