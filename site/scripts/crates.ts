// Writes site/content/crates.json from a checkout of the Rust framework.
// Usage: bun site/scripts/crates.ts /path/to/subspace-framework
import { Glob } from "bun";
import { join } from "node:path";

const root = process.argv[2];
if (!root) throw new Error("Give the path of the subspace-framework folder.");

const layers = ["services", "clients", "board-kit", "runtimes", "spaces", "host"];
const testAttribute = /^\s*#\[(?:\w+::)*test\b/;

async function crate(layer: string, dir: string, files = "**/*.rs") {
  const manifest = await Bun.file(join(root, dir, "Cargo.toml")).text();
  const { package: pkg, dependencies = {} } = Bun.TOML.parse(manifest) as {
    package: { name: string; description: string };
    dependencies?: Record<string, unknown>;
  };
  let lines = 0;
  let tests = 0;
  for await (const file of new Glob(files).scan(join(root, dir))) {
    if (file.startsWith("vendor/")) continue;
    const text = (await Bun.file(join(root, dir, file)).text()).split("\n");
    lines += text.length - 1;
    tests += text.filter((line) => testAttribute.test(line)).length;
  }
  const about = pkg.description
    .replace(/^(The )?Subspace Framework[^:]*: /, "")
    .replace(/ Internal crate;.*$/, "")
    .replace(/^./, (c) => c.toUpperCase())
    .replace(/\.?$/, ".");
  const deps = Object.keys(dependencies).filter((d) => d.startsWith("subspace-")).sort();
  return { name: pkg.name, layer, path: dir, lines, tests, deps, about };
}

const crates = [];
for (const layer of layers) {
  const dirs = [...new Glob(`${layer}/*/Cargo.toml`).scanSync(root)].sort();
  for (const file of dirs) crates.push(await crate(layer, file.replace("/Cargo.toml", "")));
}
crates.push(await crate("facade", ".", "src/**/*.rs"));

await Bun.write(join(import.meta.dir, "../content/crates.json"), `${JSON.stringify(crates, null, 1)}\n`);
console.log(`${crates.length} crates`);
