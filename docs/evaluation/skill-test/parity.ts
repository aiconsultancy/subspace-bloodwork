// usage: bun parity.ts RUST_WORKSPACE CRATE PORT_WORKSPACE
// Prints the Rust tests of a crate that its Blood package lacks or has dropped, as JSON.
import { existsSync, readFileSync } from "node:fs";

const [source, crate, port] = process.argv.slice(2);
if (!source || !crate || !port) { console.error("usage: bun parity.ts RUST_WORKSPACE CRATE PORT_WORKSPACE"); process.exit(2); }
for (const folder of [`${source}/${crate}/Cargo.toml`, `${port}/${crate}/package.blood`])
  if (!existsSync(folder)) { console.error(`${folder} does not exist`); process.exit(2); }

const words = (text: string) => (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).join(" ");
const files = (root: string, pattern: string) => [...new Bun.Glob(pattern).scanSync(root)].sort();

const rust: { title: string; file: string; line: number; module: string }[] = [];
for (const file of files(`${source}/${crate}`, "{src,tests}/**/*.rs")) {
  if (file.includes("/vendor/")) continue;
  const lines = readFileSync(`${source}/${crate}/${file}`, "utf8").split("\n");
  let marked = false;
  lines.forEach((line, i) => {
    if (/^\s*#\[(\w+::)*test(\(.*\))?\]/.test(line)) marked = true;
    const name = /^\s*(?:pub(?:\([^)]*\))?\s+)?(?:async\s+)?fn\s+(\w+)/.exec(line)?.[1];
    if (name && marked) { rust.push({ title: words(name.replaceAll("_", " ")), file, line: i + 1, module: words(file.replace(/\.rs$/, "").replaceAll("/", " ")) }); marked = false; }
  });
}

const blood = new Map<string, number>();
for (const file of files(`${port}/${crate}`, "**/*.blood")) {
  let skipped = false;
  for (const line of readFileSync(`${port}/${crate}/${file}`, "utf8").split("\n")) {
    if (/^@skip/.test(line)) skipped = true;
    const title = /^test "((?:[^"\\]|\\.)*)"/.exec(line)?.[1];
    if (title === undefined) continue;
    const key = words(title.replace(/ \([^)]*\)$/, ""));
    if (!skipped) blood.set(key, (blood.get(key) ?? 0) + 1);
    skipped = false;
  }
}

const readme = `${port}/${crate}/README.md`;
const named = new Set([...(existsSync(readme) ? readFileSync(readme, "utf8") : "").matchAll(/`([^`\n]+)`/g)].map((m) => words(m[1].split("::").at(-1)!.replaceAll("_", " "))));
const missing = [], dropped = [];
for (const test of rust) {
  const left = blood.get(test.title) ?? 0;
  if (left > 0) blood.set(test.title, left - 1);
  else (named.has(test.title) ? dropped : missing).push({ title: test.title, file: test.file, line: test.line });
}
console.log(JSON.stringify({ rust: rust.length, matched: rust.length - missing.length - dropped.length, missing, dropped }, null, 1));
