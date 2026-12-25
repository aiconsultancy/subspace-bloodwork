/**
 * Runs the abilities through Suco, as an agent does.
 *
 *   SUCO=/path/to/suco/packages/cli/src/main.ts bun test ./.agents/abilities/_tests
 *
 * `blood` and `flock` must be on the PATH. With SUBSPACE_FRAMEWORK, the folder
 * of the Rust workspace, it also reads all the real crates.
 */
import { beforeAll, expect, test } from "bun:test";
import { readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { FRAMEWORK, setUp } from "./set-up.ts";

const { root, execute, sh, suco, run, fail, write } = setUp();
const source = join(root, "rust");
const port = join(root, "blood");

const RUST = {
  "Cargo.toml": `
[workspace]
members = ["crates/*"]
[workspace.dependencies]
near = { path = "crates/near" }
serde = "1"
`,
  "crates/broken/Cargo.toml": "[package\n",
  "crates/near/Cargo.toml": '[package]\nname = "near"\n',
  "crates/near/src/lib.rs": "pub fn near() {}\n",
  "crates/thing/Cargo.toml": `
[package]
name = "thing"
[dependencies]
near = { workspace = true, optional = true }
serde.workspace = true
[target.'cfg(unix)'.dependencies]
libc = "0.2"
[dev-dependencies]
near.workspace = true
`,
  "crates/thing/src/lib.rs": `//! A crate. #[test] fn in_a_comment() {}
/* outer /* inner */ #[test] fn in_a_nested_comment() {} */
pub mod store;
mod private;
#[path = "elsewhere/odd.rs"]
mod renamed;
#[cfg(windows)]
mod missing_file;
#[path = "../vendor/copy/lib.rs"]
mod copy;
pub use private::Hidden;

pub const TEXT: &str = r#"
#[test]
fn in_a_raw_string() {}
"#;
const QUOTE: char = '"';
pub(crate) fn not_public() {}
pub async fn wait<'a>(text: &'a str) -> &'a str { text }
pub unsafe extern "C" fn raw() {}
#[macro_export]
macro_rules! shout { ($x:expr) => { $x }; }

pub struct Thing<T>(pub T);
impl<T> Thing<T> where T: Clone {
    pub const LIMIT: usize = { 3 };
    pub fn get(&self) -> T { self.0.clone() }
    fn inner(&self) {}
}
impl<F: for<'a> Fn(&'a str) -> u8> From<F> for Thing<u8> {
    fn from(_: F) -> Self { Thing(1) }
}

#[cfg(test)]
mod tests {
    pub fn helper() {}
    #[test]
    fn keeps_order() { assert_eq!(super::QUOTE, '"'); }
    #[tokio::test(flavor = "current_thread")]
    async fn waits_for_all() {}
    #[test]
    #[ignore = "slow"]
    fn is_slow() {}
    #[cfg(target_os = "macos")]
    #[test]
    fn only_on_a_mac() {}
}
`,
  "crates/thing/src/private.rs": "pub struct Hidden;\n",
  "crates/thing/src/elsewhere/odd.rs": "mod deeper;\n",
  "crates/thing/src/elsewhere/deeper.rs": "#[test]\nfn odd() {}\n",
  "crates/thing/src/store.rs": "mod disk;\npub enum Kind { A }\n",
  "crates/thing/src/store/disk.rs":
    "#[cfg(test)]\nmod tests {\n    #[test]\n    fn keeps_order() {}\n}\n",
  "crates/thing/vendor/copy/lib.rs":
    "pub fn copied() {}\n#[test]\nfn of_the_copy() {}\n",
  "crates/thing/src/orphan.rs": "#[test]\nfn never_built() {}\n",
  "crates/thing/tests/whole.rs": "mod common;\n#[test]\nfn works() {}\n",
  "crates/thing/tests/common/mod.rs": "pub fn setup() {}\n",
};

const BLOOD = {
  "workspace.blood": 'Workspace {\n    members: ["crates/*", "other/*"]\n}\n',
  "crates/thing/README.md":
    "Dropped: `tests::only_on_a_mac`. Not an odd thing: is_slow works.\n",
  "crates/thing/package.blood":
    'Package {\n    name: "thing"\n    src: "."\n}\n',
  "crates/thing/thing.blood":
    "namespace thing\n\npub fn one() -> i32 {\n    1\n}\n",
  "crates/thing/thing_tests.blood": `namespace thing

test "Keeps order" {
    assert one() == 1
}

test "keeps order (store disk)" {
    assert one() == 1
}

@skip("no tasks yet")
test "waits for all" {
    assert one() == 1
}

test "only in the port" {
    let text = r#"
test "is slow" {
"#
    assert text.len() > 0
}
`,
  "other/fails/package.blood":
    'Package {\n    name: "fails"\n    src: "."\n}\n',
  "other/fails/fails.blood": `namespace fails

pub fn twice(n: i32) -> i32 {
    let unused: i32 = 3
    n * 2
}

test "is wrong" {
    assert twice(2) == 5
}

test "is right" {
    assert twice(2) == 4
}
`,
};

beforeAll(async () => {
  await write(source, RUST);
  await write(port, BLOOD);
});

test("each ability has the label of what it does", () => {
  const listed = JSON.parse(suco("list").stdout);
  const effects = Object.fromEntries(
    listed.map((one: { name: string; effect: string }) => [
      one.name,
      one.effect,
    ]),
  );
  expect(effects).toMatchObject({
    "blood-gate": "writes",
    "check-port-parity": "reads",
    "compare-with-rust": "writes",
    "land-pr": "destroys",
    "map-rust-crate": "reads",
    "port-status": "writes",
    "trace-feature-use": "reads",
  });
});

test("map-rust-crate finds what Cargo builds, and nothing in text", () => {
  const map = run("map-rust-crate", { source, crate: "crates/thing" });
  const namesOf = (list: ReadonlyArray<{ module: string; name: string }>) =>
    list.map(({ module, name }) => `${module} ${name}`).toSorted();

  expect(map.name).toBe("thing");
  expect(namesOf(map.tests)).toEqual([
    "crate::renamed::deeper odd",
    "crate::store::disk::tests keeps_order",
    "crate::tests is_slow",
    "crate::tests keeps_order",
    "crate::tests only_on_a_mac",
    "crate::tests waits_for_all",
    "tests/whole works",
  ]);
  expect(map.tests).toContainEqual({
    module: "crate::tests",
    name: "only_on_a_mac",
    file: "src/lib.rs",
    line: 46,
    ignored: false,
    cfg: ['target_os = "macos"'],
  });
  expect(
    map.tests.find((one: { name: string }) => one.name === "is_slow").ignored,
  ).toBe(true);
  expect(
    map.items.map(
      (one: { kind: string; name: string }) => `${one.kind} ${one.name}`,
    ),
  ).toEqual([
    "use private::Hidden",
    "const TEXT",
    "fn wait",
    "fn raw",
    "macro shout",
    "struct Thing",
    "const Thing::LIMIT",
    "method Thing::get",
    "enum Kind",
    "struct Hidden",
  ]);
  expect(map.internal).toEqual([
    { name: "near", kind: "normal", optional: true, path: "crates/near" },
    { name: "near", kind: "dev", optional: false, path: "crates/near" },
  ]);
  expect(map.external).toEqual([
    { name: "serde", kind: "normal", optional: false },
    { name: "libc", kind: "normal", optional: false, target: "cfg(unix)" },
  ]);
  expect(map.vendored).toEqual([{ path: "vendor/copy", lines: 3, tests: 1 }]);
  expect(map.unresolved).toEqual(["crate::missing_file"]);
  expect(map.unmapped).toEqual(["src/orphan.rs"]);
});

test("map-rust-crate says what is wrong with its input", () => {
  expect(
    fail("map-rust-crate", { source, crate: "crates/none" }),
  ).toMatchObject({
    error: { _tag: "CrateNotFound", reason: "NotFound" },
  });
  expect(
    fail("map-rust-crate", { source, crate: "crates/broken" }),
  ).toMatchObject({ error: { _tag: "ManifestInvalid" } });
  for (const crate of ["../rust", "/etc", "-x", "crates/../../x", "a b", ""]) {
    expect(fail("map-rust-crate", { source, crate })).toMatchObject({
      _tag: "InvalidAbilityInput",
    });
  }
});

test("check-port-parity pairs tests by name and module", () => {
  const parity = run("check-port-parity", {
    source,
    crate: "crates/thing",
    port,
  });
  expect(parity).toMatchObject({ rust: 7, blood: 4, matched: 3 });
  expect(parity.missing.map((one: { title: string }) => one.title)).toEqual([
    "is slow",
    "works",
    "odd",
  ]);
  expect(parity.dropped).toMatchObject([{ name: "only_on_a_mac" }]);
  expect(parity.skipped).toMatchObject([{ title: "waits for all" }]);
  expect(parity.extra).toEqual([
    {
      title: "only in the port",
      file: "thing_tests.blood",
      line: 16,
      skipped: false,
    },
  ]);

  const input = { source, crate: "crates/thing", port };
  const part = run("check-port-parity", {
    ...input,
    modules: ["crate::store"],
  });
  expect(part).toMatchObject({ rust: 1, matched: 1, missing: [], dropped: [] });
  expect(part.extra).toEqual(parity.extra);
  expect(
    fail("check-port-parity", { ...input, modules: ["crate::stor"] }),
  ).toMatchObject({ error: { _tag: "ModuleNotFound", module: "crate::stor" } });
  expect(
    fail("check-port-parity", { source, crate: "crates/near", port }),
  ).toMatchObject({ error: { _tag: "PackageNotFound" } });
});

test("blood-gate counts results and shows the first diagnostics", async () => {
  const paths = ["other/fails"] as const;
  const failed = run("blood-gate", { workspace: port, paths });
  expect(failed).toMatchObject({
    ok: false,
    check: { ok: true, errors: 0 },
    lint: {
      ok: false,
      warnings: 1,
      diagnostics: [{ file: "other/fails/fails.blood", line: 4 }],
    },
    test: { ok: false, passed: 1, failed: 1, skipped: 0, refused: 0 },
  });
  expect(failed.test.diagnostics[0].message).toContain("fails.is wrong");

  expect(
    run("blood-gate", {
      workspace: port,
      paths: ["crates/thing"],
      steps: ["test"],
    }),
  ).toMatchObject({ ok: true, test: { passed: 3, skipped: 1 } });

  const bad = join(port, "other/fails/bad.blood");
  await Bun.write(
    bad,
    "namespace fails\n\npub fn a() -> i32 { nope() }\n\npub fn b() -> i32 { gone() }\n",
  );
  const stopped = run("blood-gate", { workspace: port, paths });
  rmSync(bad);
  expect(stopped).toMatchObject({ ok: false, check: { ok: false, errors: 2 } });
  expect(Object.keys(stopped)).toEqual(["ok", "check"]);
});

test("blood-gate refuses paths that are not in the workspace", () => {
  expect(
    fail("blood-gate", { workspace: port, paths: ["crates/none"] }),
  ).toMatchObject({ error: { _tag: "PathNotFound" } });
  for (const paths of [["--fix"], ["../rust"], ["a;b"]]) {
    expect(fail("blood-gate", { workspace: port, paths })).toMatchObject({
      _tag: "InvalidAbilityInput",
    });
  }
});

test("blood-gate says when Blood is not there", () => {
  const PATH = `${join(process.execPath, "..")}:/usr/bin:/bin`;
  expect(
    fail("blood-gate", { workspace: port, paths: ["crates/thing"] }, { PATH }),
  ).toMatchObject({ error: { _tag: "BloodUnavailable" } });
});

test("blood-gate stops at its time limit, and leaves nothing that waits", async () => {
  const lock = join(root, "test.lock");
  const holder = Bun.spawn(["flock", "--no-fork", lock, "sleep", "60"]);
  await Bun.sleep(300);
  expect(
    fail("blood-gate", {
      workspace: port,
      paths: ["crates/thing"],
      timeoutSeconds: 1,
      lock,
    }),
  ).toMatchObject({
    error: { _tag: "GateTimedOut", step: "check", seconds: 1 },
  });
  expect(execute(["pgrep", "-f", `flock --no-fork ${lock} blood`]).stdout).toBe(
    "",
  );
  holder.kill();
  await holder.exited;
});

test("port-status gives the state of a crate", async () => {
  const status = (input: object) =>
    run("port-status", { source, port, ...input });

  expect(status({ crate: "crates/near" })).toMatchObject({
    state: "not-started",
    rust: { lines: 1, modules: 1, items: 1, tests: 0 },
  });
  const partial = status({ crate: "crates/thing" });
  expect(partial).toMatchObject({
    state: "partial",
    needs: [
      { path: "crates/near", kind: "normal", ported: false },
      { path: "crates/near", kind: "dev", ported: false },
    ],
    parity: { matched: 3, missing: 3, dropped: 1, skipped: 1, extra: 1 },
    gate: { ok: true },
  });
  expect(
    status({ crate: "crates/thing", modules: ["crate::store"], gate: false }),
  ).toMatchObject({
    state: "not-verified",
    parity: { matched: 1, missing: 0 },
  });
  expect(status({ crate: "crates/thing", package: "other/fails" }).state).toBe(
    "failing",
  );

  await write(port, {
    "crates/near/package.blood":
      'Package {\n    name: "near"\n    src: "."\n}\n',
    "crates/near/near.blood": "namespace near\n\npub fn near() {}\n",
  });
  expect(status({ crate: "crates/near", gate: false }).state).toBe(
    "no-rust-tests",
  );
  await write(source, {
    "crates/near/src/lib.rs": "pub fn near() {}\n#[test]\nfn is_near() {}\n",
  });
  await write(port, {
    "crates/near/near_tests.blood":
      'namespace near\n\ntest "is near" {\n    near()\n}\n',
  });
  expect(status({ crate: "crates/near", gate: false }).state).toBe(
    "not-verified",
  );
  // Blood gives no place for a test without an assert, so the gate looks for it.
  const failing = status({ crate: "crates/near" });
  expect(failing.state).toBe("failing");
  expect(failing.gate.lint).toMatchObject({ ok: false, warnings: 1 });
  expect(failing.gate.lint.diagnostics[0]).toMatchObject({
    message: expect.stringContaining("near.is near"),
    file: "crates/near/near_tests.blood",
    line: 3,
  });

  await write(port, {
    "crates/near/near.blood":
      "namespace near\n\npub fn near() -> bool {\n    true\n}\n",
    "crates/near/near_tests.blood":
      'namespace near\n\ntest "is near" {\n    assert near()\n}\n',
  });
  expect(status({ crate: "crates/near" }).state).toBe("complete");

  await write(port, {
    "parity.json": JSON.stringify({
      crates: [{ source: "crates/near", status: "deferred", note: "Later" }],
    }),
  });
  expect(status({ crate: "crates/near" })).toMatchObject({
    state: "deferred",
    note: "Later",
  });
  expect(
    fail("check-port-parity", { source, port, crate: "crates/near" }),
  ).toMatchObject({ error: { _tag: "CrateDeferred", note: "Later" } });
  await write(port, { "parity.json": "{" });
  expect(
    fail("check-port-parity", { source, port, crate: "crates/near" }),
  ).toMatchObject({ error: { _tag: "ManifestInvalid", path: "parity.json" } });
  rmSync(join(port, "parity.json"));

  const { runs } = run("inspect-runs", { ability: "port-status" });
  // The last five, and the newest at the end: two without the gate, two with it, and
  // the one of the deferred crate, which needs no gate.
  expect(
    runs.map((one: object) => JSON.stringify(one).includes("blood-gate")),
  ).toEqual([false, false, true, true, false]);
});

test.skipIf(FRAMEWORK === "")(
  "map-rust-crate finds each test attribute of the real crates",
  () => {
    const crates = [...new Bun.Glob("*/*/Cargo.toml").scanSync(FRAMEWORK)]
      .filter((path) => !path.startsWith("vendor/"))
      .map((path) => path.replace("/Cargo.toml", ""))
      .toSorted();
    expect(crates.length).toBeGreaterThan(20);
    for (const crate of crates) {
      const map = run("map-rust-crate", { source: FRAMEWORK, crate });
      const files = new Set<string>(
        map.modules.map((one: { file: string }) => one.file),
      );
      const attributes = [...files].flatMap(
        (file) =>
          readFileSync(join(FRAMEWORK, crate, file), "utf8").match(
            /^\s*#\[(?:\w+::)?test[\](]/gmu,
          ) ?? [],
      );
      expect({
        crate,
        tests: map.tests.length,
        unmapped: map.unmapped,
      }).toEqual({
        crate,
        tests: attributes.length,
        unmapped: [],
      });
    }
  },
);

const REPOSITORY = join(import.meta.dir, "../../..");

test("blood-gate runs the port-check commands of CI, in this repository", () => {
  const copy = join(root, "copy");
  sh(root, "mkdir", "copy");
  sh(
    root,
    "sh",
    "-c",
    'git -C "$1" archive HEAD | tar x -C copy',
    "sh",
    REPOSITORY,
  );
  const gate = () =>
    run("blood-gate", { workspace: copy, paths: [], steps: ["port"] });

  const { ok, port: passed } = gate();
  expect(ok).toBe(true);
  expect(passed.commands).toContain("parity");
  expect(passed.commands).toContain("architecture");
  expect(passed.summary.length).toBeGreaterThanOrEqual(passed.commands.length);

  const parity = join(copy, "parity.json");
  const text = readFileSync(parity, "utf8");
  sh(
    root,
    "sh",
    "-c",
    'printf %s "$1" > "$2"',
    "sh",
    text.replace(/"ported_tests": [1-9]\d*/u, '"ported_tests": 99999'),
    parity,
  );
  const failed = gate();
  expect(failed).toMatchObject({ ok: false, port: { ok: false } });
  expect(failed.port.diagnostics[0].message).toMatch(/^parity: /u);
  // The other commands ran too.
  expect(failed.port.summary.join("\n")).toContain("architecture: ");
});

const FEATURE = {
  "Cargo.toml": '[workspace]\nmembers = ["libs/*", "app"]\n',
  "app/Cargo.toml":
    '[package]\nname = "the-app"\n[dependencies]\nengine = { path = "../libs/engine" }\n',
  "app/src/main.rs":
    "use engine::old::Settings as Old;\nfn main() { let _: Old; engine::shown(); }\n",
  "libs/engine/Cargo.toml": '[package]\nname = "engine"\n',
  "libs/engine/src/lib.rs": `pub mod old;
mod fresh;
#[cfg(feature = "cloud")]
mod cloud;
#[cfg(any(unix, feature = "cloud"))]
mod either;
pub use old::extra::shown;
pub fn start() { old::run() }
#[cfg(feature = "cloud")]
pub fn upload() {}
#[cfg(all(test, not(feature = "cloud")))]
mod tests { #[test] fn without() {} }
#[cfg(all(test, feature = "cloud"))]
mod cloud_tests { #[test] fn with() {} }
`,
  "libs/engine/src/cloud.rs": "pub fn send() {}\n#[test]\nfn sends() {}\n",
  "libs/engine/src/either.rs": "pub fn both() {}\n",
  "libs/engine/src/fresh.rs":
    'use super::old::{helper as aid, *};\nfn go() { aid(); glob(); }\nfn text() -> &\'static str { "old::alone::nobody" }\n',
  "libs/engine/src/old.rs": `mod helpers;
mod alone;
pub mod extra;
mod deep;
pub(super) use helpers::{glob, helper};
pub struct Settings;
impl Settings { fn read(&self) { deep::needed() } }
pub fn run() { alone::nobody() }
`,
  "libs/engine/src/old/helpers.rs":
    "pub fn helper() { inner() }\nfn inner() {}\npub fn glob() {}\npub fn unused() {}\n",
  "libs/engine/src/old/alone.rs":
    "pub fn nobody() {}\nimpl crate::fresh::Thing { fn x() {} }\n#[test]\nfn is_alone() {}\n",
  "libs/engine/src/old/extra.rs": "pub fn shown() {}\n",
  "libs/engine/src/old/deep.rs": "pub fn needed() {}\n",
};

test("trace-feature-use follows each way to an item of the feature", async () => {
  const workspace = join(root, "feature");
  await write(workspace, FEATURE);
  const input = { source: workspace, crate: "libs/engine" };
  const old = run("trace-feature-use", {
    ...input,
    modules: ["crate::old"],
    entries: ["crate::old::run"],
  });
  expect(old.only).toEqual([{ file: "src/old/alone.rs", lines: 4, tests: 1 }]);
  expect(old.totals).toEqual({ files: 1, lines: 4, tests: 1 });
  const items = old.shared.flatMap(
    ({ items: found }: { items: ReadonlyArray<object> }) => found,
  );
  const use = (name: string) =>
    items.find(({ item }: { item: string }) => item === `crate::old::${name}`);
  // By another crate, with another name, and through the methods of a type. It gives the
  // line that uses it, and not the one that imports it.
  expect(use("Settings").usedBy).toEqual([
    { file: "app/src/main.rs", line: 2, testOnly: false },
  ]);
  expect(use("deep::needed").through).toBe("crate::old::Settings");
  // Through `pub use`, `as` and `*`.
  expect(
    use("extra::shown").usedBy.map(({ file }: { file: string }) => file),
  ).toEqual(["libs/engine/src/lib.rs", "app/src/main.rs"]);
  expect(use("helpers::helper").usedBy[0].file).toBe(
    "libs/engine/src/fresh.rs",
  );
  expect(use("helpers::glob").usedBy[0].file).toBe("libs/engine/src/fresh.rs");
  expect(use("helpers::inner").through).toBe("crate::old::helpers::helper");
  expect(use("helpers::unused")).toBeUndefined();
  expect(old.starts).toMatchObject([
    { item: "crate::old::run", usedBy: [{ file: "libs/engine/src/lib.rs" }] },
  ]);
  expect(old.elsewhere).toEqual([
    { file: "src/old/alone.rs", line: 2, type: "crate::fresh::Thing" },
  ]);

  const cloud = run("trace-feature-use", { ...input, feature: "cloud" });
  expect(cloud.only).toEqual([{ file: "src/cloud.rs", lines: 3, tests: 1 }]);
  expect(cloud.shared).toEqual([]);
  expect(cloud.parts).toEqual([{ file: "src/lib.rs", items: 1, tests: 1 }]);

  for (const wrong of [
    { feature: "clod" },
    { modules: ["crate::odl"] },
    { modules: ["crate::old"], entries: ["crate::old::runn"] },
    {},
  ]) {
    expect(fail("trace-feature-use", { ...input, ...wrong })).toMatchObject({
      error: { _tag: "FeatureNotFound" },
    });
  }
});

test.skipIf(FRAMEWORK === "")(
  "trace-feature-use gives what a person found by hand",
  () => {
    const input = { source: FRAMEWORK, crate: "runtimes/agent" };
    const copilot = run("trace-feature-use", { ...input, feature: "copilot" });
    expect(copilot.totals).toEqual({ files: 39, lines: 7435, tests: 103 });
    const parts: ReadonlyArray<{ tests: number }> = copilot.parts;
    expect(parts.reduce((sum, { tests }) => sum + tests, 0)).toBe(11);

    const pi = run("trace-feature-use", {
      ...input,
      modules: ["crate::runtime::pi"],
      entries: ["crate::runtime::pi::run"],
    });
    expect(pi.totals).toEqual({ files: 10, lines: 2602, tests: 28 });
    const names = pi.shared.flatMap(
      ({ items }: { items: ReadonlyArray<{ item: string }> }) =>
        items.map(({ item }) => item.replace("crate::runtime::pi::", "")),
    );
    expect(names.toSorted()).toEqual([
      "fixture_tests::write_executable",
      "library::Library",
      "library::LibraryItem",
      "library::load",
      "library::save",
      "protocol::command_chat",
      "protocol::command_error",
      "protocol::restored_active",
    ]);
  },
);

test("compare-with-rust reports where two programs differ, with the seed", async () => {
  const folder = join(root, "compare");
  await write(folder, {
    "gen.js":
      "const [seed, count] = process.argv.slice(2).map(Number); console.log(JSON.stringify(Array.from({ length: count }, (_, i) => ({ n: seed * 100 + i }))));",
    "old.js":
      "const cases = await Bun.stdin.json(); console.log(JSON.stringify(cases.map(({ n }) => ({ twice: n * 2, text: `n${n}` }))));",
    "new.js":
      "const cases = await Bun.stdin.json(); console.log(JSON.stringify(cases.map(({ n }) => ({ text: `n${n}`, twice: n % 10 === 7 ? 0 : n * 2 }))));",
    "bad.js": 'console.log("[1, 2]");',
    "stop.js": 'console.error("no luck"); process.exit(3);',
    "slow.js": "await Bun.sleep(60_000);",
  });
  const js = (file: string) => [process.execPath, file];
  const input = {
    folder,
    generate: js("gen.js"),
    reference: js("old.js"),
    port: js("new.js"),
    seed: 5,
    count: 30,
  };
  expect(run("compare-with-rust", input)).toEqual({
    seed: 5,
    cases: 30,
    different: 3,
    parts: { twice: 3 },
    differences: [507, 517, 527].map((n) => ({
      index: n - 500,
      case: { n },
      reference: { twice: n * 2, text: `n${n}` },
      port: { twice: 0, text: `n${n}` },
    })),
  });
  expect(
    run("compare-with-rust", { ...input, port: js("old.js") }).different,
  ).toBe(0);
  const failed = (more: object) =>
    fail("compare-with-rust", { ...input, ...more }).error;
  expect(failed({ port: js("bad.js") })).toMatchObject({
    _tag: "ResultsInvalid",
    program: "port",
    reason: "It gave 2 entries for 30 cases",
  });
  expect(failed({ reference: js("stop.js") })).toMatchObject({
    _tag: "CommandFailed",
    reason: "no luck",
  });
  expect(failed({ port: js("slow.js"), timeoutSeconds: 3 })).toMatchObject({
    _tag: "CompareTimedOut",
    program: "port",
  });
});
