// Builds the site into site/dist. Usage: bun site/build.ts
// SITE_REF sets the Git ref for the changelog (default: HEAD).
import { $ } from "bun";
import { cp, rm } from "node:fs/promises";
import { join } from "node:path";
import { makeEntries, readAbilities, readCommits, readParity, readPullRequests, root, verifiedExamples } from "./src/data.ts";
import { readEvaluation } from "./src/evaluation.ts";
import { renderPages } from "./src/pages.ts";

const dist = join(import.meta.dir, "dist");
const assets = join(import.meta.dir, "assets");
const ref = process.env.SITE_REF ?? "HEAD";

await rm(dist, { recursive: true, force: true });
await cp(assets, dist, { recursive: true, filter: (path) => !path.endsWith("theme.js") });

const commits = await readCommits(ref);
const entries = await makeEntries(commits, await readPullRequests(commits), dist);
const parity = await readParity();
const pages = await renderPages({
  crates: parity.crates,
  parityFound: parity.found,
  entries,
  examples: await verifiedExamples(entries),
  abilities: await readAbilities(),
  evaluation: await readEvaluation(commits),
  commit: (await $`git rev-parse ${ref}`.cwd(root).text()).trim(),
  builtAt: new Date(),
  themeScript: (await Bun.file(join(assets, "theme.js")).text()).trim(),
});
for (const [path, text] of pages) await Bun.write(join(dist, path), text);
console.log(`Built ${pages.size} files with ${entries.length} changes and ${parity.crates.length} crates.`);
