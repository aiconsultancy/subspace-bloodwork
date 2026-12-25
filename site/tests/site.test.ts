import { $ } from "bun";
import { describe, expect, test } from "bun:test";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ring, share } from "../src/art.ts";
import {
  changedAreas, findExamples, isExcerpt, makeEntries, parseTitle, portingOrder, readAbilities, readCommits, readParity, statusLabel, type Crate,
} from "../src/data.ts";
import { evaluationParts } from "../src/evaluation-view.ts";
import { changesByFinding, evidenceUrl, parseEvaluation, readEvaluation } from "../src/evaluation.ts";
import { githubImage, imageSources, inspect } from "../src/images.ts";
import { markdown } from "../src/markdown.ts";
import { highlight, renderPages, type Site } from "../src/pages.ts";

const untrusted = (body: string) => markdown(body, { base: "https://github.com/o/r/", image: () => "" }).text;

describe("pull request text", () => {
  test.each([
    "<script>alert(1)</script>",
    "text <img src=x onerror=alert(1)> text",
    "<svg/onload=alert(1)>",
    "<iframe src='https://evil.example'></iframe>",
    "[x](javascript:alert(1))",
    "[x](data:text/html,<script>alert(1)</script>)",
    "[x](https://a.example/\"onmouseover=\"alert(1))",
    "# <b onclick=alert(1)>x</b>",
    "`<script>alert(1)</script>`",
    "```html\n<script>alert(1)</script>\n```",
    "| <script>a</script> |\n|---|\n| <img src=x onerror=a> |",
    "&lt;script&gt;alert(1)&lt;/script&gt;",
    "![x\"onerror=\"alert(1)](https://github.com/a.png)",
  ])("adds no tag or attribute of its own: %s", (body) => {
    const tags = untrusted(body).match(/<[^>]*>/g) ?? [];
    const own = /^<\/?(p|h[1-6]|pre( tabindex="0")?|code|table|thead|tbody|tr|t[hd]|div( class="scroll" tabindex="0" role="region" aria-label="Table")?|a( href="https:[^"<>]*" rel="nofollow ugc")?)>$/;
    expect(tags.filter((tag) => !own.test(tag))).toEqual([]);
  });

  test("keeps normal Markdown", () => {
    const out = untrusted("## Title\n\nUse `a < b` and **this**.\n\n- [x] one\n- [ ] two\n\n[link](https://example.org/)");
    expect(out).toContain("<h2>Title</h2>");
    expect(out).toContain("<code>a &#60; b</code>");
    expect(out).toContain("<li>Done: one</li>");
    expect(out).toContain('<a href="https://example.org/" rel="nofollow ugc">link</a>');
  });

  test("removes comments, but not from code", () => {
    expect(untrusted("a <!-- hidden --> b")).not.toContain("hidden");
    expect(untrusted("```\n<!-- shown -->\n```")).toContain("shown");
  });
});

describe("images", () => {
  test("come only from GitHub hosts", () => {
    expect(githubImage("https://github.com/user-attachments/assets/abc")).toBe("https://github.com/user-attachments/assets/abc");
    expect(githubImage("https://github.com/o/r/blob/abc/a/b.png?raw=true")).toBe("https://raw.githubusercontent.com/o/r/abc/a/b.png");
    expect(githubImage("https://raw.githubusercontent.com/o/r/abc/a.png")).toBeDefined();
    for (const bad of [
      "https://evil.example/a.png", "http://github.com/user-attachments/assets/a", "https://github.com.evil.example/user-attachments/assets/a",
      "https://user@github.com/user-attachments/assets/a", "https://github.com:8443/user-attachments/assets/a", "https://github.com/logout", "a.png",
    ]) expect(githubImage(bad)).toBeUndefined();
  });

  test("are found in Markdown and in <img>, but not in code", () => {
    const body = 'A ![one](https://github.com/1)\n\n<img width="9" alt="two" src="https://github.com/2" />\n\n```\n![three](https://github.com/3)\n```';
    expect(imageSources(body)).toEqual(["https://github.com/1", "https://github.com/2"]);
  });

  test("are checked by content, so SVG and HTML are refused", () => {
    const png = new Uint8Array(24);
    png.set([0x89, 0x50, 0x4e, 0x47], 0);
    png.set([0, 0, 1, 0x86, 0, 0, 3, 0x4c], 16);
    expect(inspect(png)).toEqual({ type: "png", width: 390, height: 844 });
    expect(inspect(new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'></svg>"))).toBeUndefined();
  });
});

describe("changelog entries", () => {
  test("get a type and a title from the conventional commit", () => {
    expect(parseTitle("feat(services): port contracts (#2)")).toEqual({ type: "feat", title: "Port contracts" });
    expect(parseTitle("fix!: stop on error")).toEqual({ type: "fix", title: "Stop on error (breaking)" });
    expect(parseTitle("Update: the readme")).toEqual({ type: "other", title: "Update: the readme" });
  });

  test("get their areas from the changed files", () => {
    expect(changedAreas(["services/core/a.blood", "package.lock", "host/app/b.blood"])).toEqual(["services", "host"]);
    expect(changedAreas(["README.md"])).toEqual(["workspace"]);
    expect(changedAreas([".github/workflows/pages.yml"])).toEqual(["site"]);
  });
});

describe("examples", () => {
  const body = "Text\n\n### Idiom: Errors\n\nWhy.\n\n```rust services/a.rs\nfn a() {}\n// ...\nfn c() {}\n```\n\n```blood services/a.blood\nfn a() { }\n```\n\n## Next\n";

  test("are read from a pull request body", () => {
    expect(findExamples({ body, pr: 4 })).toEqual([
      { title: "Errors", note: "Why.", rust: { path: "services/a.rs", code: "fn a() {}\n// ...\nfn c() {}" }, blood: { path: "services/a.blood", code: "fn a() { }" }, pr: 4 },
    ]);
    expect(findExamples({ body: body.replace("services/a.blood", "../a.blood"), pr: 4 })).toEqual([]);
  });

  test("must be in the source file", () => {
    const source = "mod x;\n\nfn a() {}\nfn b() {}\n  fn c() {}\n";
    expect(isExcerpt("fn a() {}\n// ...\nfn c() {}", source)).toBe(true);
    expect(isExcerpt("fn c() {}\n// ...\nfn a() {}", source)).toBe(false);
    expect(isExcerpt("fn a() {}\nfn c() {}", source)).toBe(false);
    expect(isExcerpt("fn a()", source)).toBe(false);
    expect(isExcerpt("", source)).toBe(false);
  });

  test("escape code when they mark keywords", () => {
    expect(highlight('let a = "<b>" // <i>', "blood").text).toBe("<b>let</b> a = <q>&#34;&#60;b&#62;&#34;</q> <i>// &#60;i&#62;</i>");
  });
});

describe("parity", () => {
  test("counts each crate as not started without parity.json", async () => {
    const { found, crates } = await readParity("/nonexistent");
    expect(found).toBe(false);
    expect(crates.length).toBe(28);
    expect(crates.every((c) => c.status === "todo" && c.ported === 0)).toBe(true);
  });

  test("reads parity.json", async () => {
    const folder = await mkdtemp(join(tmpdir(), "parity-"));
    const row = { name: "subspace-core", source: "services/core", rust_lines: 9, rust_tests: 4, ported_tests: 1, status: "partial", note: "Paths only." };
    const write = (rows: object[]) => Bun.write(join(folder, "parity.json"), JSON.stringify({ crates: rows }));
    await write([{ ...row, name: "subspace-framework", source: "src", status: "dropped" }, row]);
    const { found, crates } = await readParity(folder);
    expect(found).toBe(true);
    expect(crates.map((c) => [c.name, c.layer, c.status, c.ported])).toEqual([
      ["subspace-core", "services", "partial", 1],
      ["subspace-framework", "facade", "dropped", 1],
    ]);
    await Bun.write(join(folder, "services/core/package.blood"), "");
    await write([{ ...row, status: "todo", ported_tests: 0 }]);
    expect((await readParity(folder)).crates[0]).toMatchObject({ status: "partial", ported: undefined });
    await write([{ ...row, rust_tests: "4" }]);
    expect(readParity(folder)).rejects.toThrow("subspace-core");
  });

  test("reads a deferred crate and its reason, and keeps an unknown status", async () => {
    const folder = await mkdtemp(join(tmpdir(), "parity-"));
    const row = { name: "subspace-search-onnx", source: "services/search-onnx", rust_lines: 780, rust_tests: 14, ported_tests: 0 };
    await Bun.write(join(folder, "services/search-onnx/package.blood"), "");
    const read = async (extra: object) => {
      await Bun.write(join(folder, "parity.json"), JSON.stringify({ crates: [{ ...row, ...extra }] }));
      return (await readParity(folder)).crates[0]!;
    };
    expect(await read({ status: "deferred", note: "Off by default." })).toMatchObject({ status: "deferred", ported: 0, note: "Off by default." });
    expect(await read({ status: "deferred", reason: "Off by default." })).toMatchObject({ note: "Off by default." });
    expect(statusLabel((await read({ status: "deferred" })).status)).toBe("Deferred");
    expect(statusLabel((await read({ status: "on hold" })).status)).toBe("on hold");
    expect(statusLabel((await read({ status: "toString" })).status)).toBe("toString");
    expect(read({})).rejects.toThrow("subspace-search-onnx");
  });

  test("draws each status without fluid in its own shape", () => {
    const shape = (status: string) => ring({ status, tests: 10, ported: 0 }).text;
    expect(shape("deferred")).toContain('class="pause"');
    expect(shape("deferred")).not.toContain('class="fluid"');
    for (const other of ["todo", "partial", "ported", "dropped"]) expect(shape(other)).not.toContain('class="pause"');
    expect(shape('x" onload="y')).toContain('class="ring other"');
  });

  test("fills a tube only for merged work", () => {
    expect(share({ status: "todo", tests: 10, ported: 0 })).toBe(0);
    expect(share({ status: "partial", tests: 10, ported: 5 })).toBe(0.5);
    expect(share({ status: "ported", tests: 10, ported: 9 })).toBe(1);
  });

  test("marks only a ported crate with a tick", () => {
    expect(ring({ status: "ported", tests: 10, ported: 10 }).text).toContain('class="tick"');
    expect(ring({ status: "partial", tests: 10, ported: 10 }).text).not.toContain('class="tick"');
  });

  test("puts a crate after the crates that it uses", () => {
    expect(portingOrder([{ name: "c", deps: ["b"] }, { name: "a", deps: [] }, { name: "b", deps: ["a", "outside"] }])).toEqual([["a"], ["b"], ["c"]]);
    expect(() => portingOrder([{ name: "a", deps: ["b"] }, { name: "b", deps: ["a"] }])).toThrow("cycle");
  });
});

describe("pages", () => {
  const crate = (name: string, status: string, tests: number, ported: number, note = ""): Crate => ({
    name: `subspace-${name}`, layer: "services", lines: tests * 100, tests, ported, status, note, deps: [], about: "",
  });
  const render = async (crates: Crate[], parityFound = true) => {
    const dist = await mkdtemp(join(tmpdir(), "site-"));
    const commits = await readCommits();
    const site: Site = {
      crates, parityFound, examples: [], themeScript: "", builtAt: new Date(0), commit: commits[0]!.sha,
      entries: await makeEntries(commits, [], dist), abilities: await readAbilities("/nonexistent"),
    };
    return renderPages(site);
  };

  test("build with no merged pull request, parity.json or ability", async () => {
    const { crates, found } = await readParity("/nonexistent");
    const pages = await render(crates, found);
    expect([...pages.keys()].sort()).toEqual(["changelog/index.html", "design/index.html", "evaluation/index.html", "icon.svg", "index.html", "process/index.html"]);
    expect(pages.get("index.html")).toContain("0 of 28 crates ported");
    for (const page of pages.values()) expect(page).not.toContain("{{");
  });

  const active = [crate("web", "ported", 10, 10), crate("core", "partial", 30, 15), crate("account", "todo", 20, 0)];

  test("count progress against all crates when none is deferred", async () => {
    const page = (await render(active)).get("index.html")!;
    expect(page).toContain("1 of 3 crates ported, 1 in part. 25 of 60 Rust tests are ported.");
    expect(page).toContain("All crates");
    expect(page).not.toContain("In scope");
    expect(page).not.toContain("The scope was cut");
    expect(page).not.toContain("Two bars");
    expect(page).not.toContain('class="reasons"');
  });

  test("count progress against the active scope, beside the full source and the deferred part", async () => {
    const page = (await render([...active, crate("search-onnx", "deferred", 40, 0, "Off <by> default.")])).get("index.html")!;
    expect(page).toContain("In scope: 1 of 3 crates ported, 1 in part. 25 of 60 Rust tests are ported.");
    expect(page).toContain("Full source: 4 crates, 10,000 lines and 100 tests. Deferred: 1 crate, 4,000 lines and 40 tests.");
    expect(page).toContain("The scope was cut");
    expect(page).toContain("1 of 3 ported, 1 deferred");
    expect(page).toContain("Off &#60;by&#62; default.");
    for (const [name, tests] of [["In scope", "25/60"], ["Deferred", "0/40"], ["Full source", "25/100"]]) {
      expect(page).toMatch(new RegExp(`<th scope="row">${name}</th><td class="n">[\\d,]+</td><td class="n">${tests}</td>`));
    }
  });

  test("take the reasons for the smaller scope from parity.json", async () => {
    const page = (await render([
      ...active, crate("chat", "deferred", 1, 0, "Not needed yet."), crate("agent", "deferred", 1, 0, "Not needed yet."), crate("mcp", "deferred", 1, 0),
    ])).get("index.html")!;
    const list = page.match(/<ul class="reasons">.*?<\/ul>/s)![0].replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");
    expect(list).toBe("|chat|, |agent|: Not needed yet.|mcp|: No reason is recorded.|");
  });

  test("show an unknown status by its name and keep the crate in scope", async () => {
    const pages = await render([...active, crate("charts", "on <hold>", 40, 0)]);
    expect(pages.get("index.html")).toContain("1 of 4 crates ported");
    for (const page of ["index.html", "design/index.html"]) expect(pages.get(page)).toContain("on &#60;hold&#62;");
  });
});

describe("evaluation", () => {
  const link = { label: "Proof", url: "https://example.org/proof" };
  const data = (claim: object = {}, extra: object = {}) => ({
    commit: "4d377ae",
    tools: [
      {
        id: "blood", name: "Blood", version: "0.0.23",
        claims: [{ id: "blood-fast", claim: "Checks are `fast` <b>.", verdict: "failed", finding: "Slow.", evidence: [link], source: link, ...claim }],
        cons: [{ text: "No keychain.", evidence: [link] }],
        adoption: [{ id: "blood-app", use_case: "An app", answer: "with-limits", reason: "Small only.", evidence: [link] }],
      },
      { id: "suco", name: "suco", pros: [{ text: "Checked input.", evidence: [link] }] },
    ],
    comparison: {
      columns: [{ id: "suco", name: "suco", basis: "used" }, { id: "alchemy", name: "Alchemy", basis: "documents", sources: [link] }, { id: "scripts", name: "Scripts" }],
      rows: [{ criterion: "Cost", cells: { suco: "Free.", alchemy: "Free too." } }],
    },
    ...extra,
  });
  const page = (value?: unknown, history = new Map()) => {
    const parts = evaluationParts({
      evaluation: value === undefined ? undefined : parseEvaluation(value), history, commit: "abc1234",
      abilities: [{ name: "blood-gate", description: "", path: "" }],
    });
    return Object.fromEntries(Object.entries(parts).map(([name, part]) => [name, part().text]));
  };

  test("shows every part as not tested yet without the file", () => {
    const parts = page();
    for (const part of Object.values(parts)) expect(part).toContain("Not tested yet");
    expect(parts.blood!.match(/Not tested yet/g)!.length).toBe(5);
    expect(parts.suco).toMatch(/<dt>blood-gate<\/dt><dd><span class="verdict">.*Not tested yet/);
  });

  test("shows a missing value as not tested yet", () => {
    const parts = page(data({ verdict: undefined, evidence: undefined }));
    expect(parts.blood).toMatch(/id="blood-fast"><span class="verdict">.*?Not tested yet/);
    expect(parts.suco).toMatch(/<td>Free\.<\/td><td><span class="verdict">.*?Not tested yet/);
  });

  test("shows the conclusion with its date, and refuses a part without a text", () => {
    const conclusion = [{ id: "ready", title: "Ready <now>", text: "Only `small` tools." }];
    const history = new Map([["ready", [{ date: "2026-12-25T12:00:00Z", sha: "abc1234", pr: 7 }]]]);
    const part = page(data({}, { conclusion }), history).conclusion!;
    expect(part).toStartWith('<h3 id="ready">Ready &#60;now&#62;</h3><p>Only <code>small</code> tools.</p>');
    expect(part.replace(/<[^>]+>/g, "")).toEndWith("Added 25 December 2026 in #7.");
    expect(() => parseEvaluation(data({}, { conclusion: [{ id: "ready", title: "Ready" }] }))).toThrow("ready: text: is missing");
  });

  test("puts the conclusion before all other sections", async () => {
    const source = await Bun.file(join(import.meta.dir, "../content/evaluation.md")).text();
    expect(source.match(/^## .+$/gm)![0]).toBe("## Conclusion");
    expect(source.match(/\{\{\w+\}\}/)![0]).toBe("{{conclusion}}");
  });

  test("escapes text and marks code", () => {
    expect(page(data()).blood).toContain("Checks are <code>fast</code> &#60;b&#62;.");
    expect(page(data({ finding: "<script>alert(1)</script>" })).blood).not.toContain("<script>");
  });

  test("gives each verdict the same markup, apart from the shape and the word", () => {
    const mark = (verdict: string) => page(data({ verdict })).blood!.match(/id="blood-fast">(<span class="verdict">.*?<\/span>)/)![1]!;
    const plain = (text: string) => text.replace(/<path[^>]*>/, "").replace(/<\/svg>.*?<\/span>/, "");
    expect(new Set(["held", "partly", "failed", "not-tested"].map((v) => plain(mark(v)))).size).toBe(1);
    expect(new Set(["held", "partly", "failed", "not-tested"].map(mark)).size).toBe(4);
  });

  test("accepts only https links and files of this repository", () => {
    expect(evidenceUrl("https://example.org/a?b#c")).toBe("https://example.org/a?b#c");
    expect(evidenceUrl("docs/suco.md#port-status", "abc")).toEndWith("/blob/abc/docs/suco.md#port-status");
    for (const url of [
      "http://example.org", "javascript:alert(1)", "JavaScript:alert(1)", "data:text/html,x", "//example.org", "/etc/passwd", "../x", "docs/../../x",
      "https://user:secret@example.org", "docs/a b", "", ".",
    ]) {
      expect(evidenceUrl(url)).toBeUndefined();
      expect(() => parseEvaluation(data({ evidence: [{ label: "x", url }] }))).toThrow("blood-fast");
    }
  });

  test("refuses a value that it cannot trust", () => {
    expect(() => parseEvaluation(data({ verdict: "excellent" }))).toThrow('blood-fast: verdict: has the unknown value "excellent"');
    expect(() => parseEvaluation(data({ verdict: "constructor" }))).toThrow("unknown value");
    expect(() => parseEvaluation(data({ id: 'x" onclick="' }))).toThrow("not a valid id");
    expect(() => parseEvaluation(data({ id: "blood-app" }))).toThrow("listed twice");
    expect(() => parseEvaluation(data({ finding: 3 }))).toThrow("must be a text");
    expect(() => parseEvaluation(data({}, { commit: "main" }))).toThrow("not a commit");
    expect(() => parseEvaluation([])).toThrow("must be an object");
  });

  test("dates each finding by the commit that last changed it", () => {
    const version = (day: number, pr: number, claim: object) => ({
      commit: { sha: `${day}`.repeat(7), date: `2026-12-${day}T12:00:00Z`, subject: `docs: x (#${pr})` }, evaluation: parseEvaluation(data(claim)),
    });
    const history = changesByFinding([
      version(20, 1, { verdict: "not-tested" }), version(21, 2, { verdict: "held" }), version(22, 3, { verdict: "held" }), version(23, 4, { verdict: "failed" }),
    ]);
    const text = (part: string) => part.replace(/<[^>]+>/g, "");
    const { blood, suco } = page(data(), history);
    expect(text(blood!)).toContain("Changed 23 December 2026 in #4. Before: not tested yet (20 December 2026, #1), held (21 December 2026, #2).");
    expect(text(blood!)).toContain("No keychain.ProofAdded 20 December 2026 in #1.");
    expect(text(suco!)).toContain("Free.Free too.Added 20 December 2026 in #1.");
  });

  test("reads the versions from Git, and survives one with another format", async () => {
    const folder = await mkdtemp(join(tmpdir(), "evaluation-"));
    const file = join(folder, "docs/evaluation/evaluation.json");
    const git = (...args: string[]) => $`git -c user.name=x -c user.email=x@example.org -c commit.gpgsign=false ${args}`.cwd(folder).quiet().text();
    await git("init", "-q");
    const commits = [];
    for (const [i, content] of [data({ verdict: "held" }), { tools: "old" }, data()].entries()) {
      await Bun.write(file, JSON.stringify(content));
      await git("add", ".");
      await git("commit", "-qm", `docs: x (#${i + 1})`);
      commits.unshift({
        sha: (await git("rev-parse", "HEAD")).trim(), date: `2026-12-2${i}T00:00:00Z`, subject: `docs: x (#${i + 1})`,
        body: "", files: ["docs/evaluation/evaluation.json"], added: 0, removed: 0,
      });
    }
    const { history } = (await readEvaluation(commits, folder))!;
    expect(history.get("blood-fast")!.map((change) => [change.pr, change.verdict])).toEqual([[1, "held"], [3, "failed"]]);
    expect(await readEvaluation([], "/nonexistent")).toBeUndefined();
  });
});