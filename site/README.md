# Site

This folder builds <https://aiconsultancy.github.io/subspace-bloodwork/>. The output is static HTML with one style sheet and one small script. The build needs [Bun](https://bun.sh) 1.5 and no packages.

```sh
bun test site                                     # from the repository root
GITHUB_TOKEN=$(gh auth token) bun site/build.ts   # writes site/dist
```

`.github/workflows/pages.yml` builds and publishes the site after each push to `main`. For a pull request that changes the site or `parity.json`, it only tests and builds.

## Where the content comes from

| Part | Source |
| --- | --- |
| Prose | `content/*.md` |
| Changelog | Git history and merged pull requests |
| Crate table and tubes | `parity.json`; a crate with a `package.blood` and no entry, or a `todo` entry, shows as partial. A `deferred` crate does not count in the scope, and the page takes the reason for the smaller scope from its `note`. A status that the site does not know shows as its name |
| Evaluation page | `docs/evaluation/evaluation.json`; the date of each finding comes from Git |
| Porting order | `content/crates.json` |
| Code examples | `### Idiom:` sections in merged pull requests |
| Suco abilities | `.agents/abilities/*/contract.ts` |

`content/crates.json` holds facts about the Rust crates. To write it again, run `bun site/scripts/crates.ts <path of subspace-framework>`.

## Add images to the changelog

The build reads images from the body of a merged pull request.

```sh
gh pr create --attach './settings.png#Settings in the dark theme'
```

- The text after `#` is the description of the image. Always write one.
- For an image in the repository, link to it with the full commit: `https://github.com/aiconsultancy/subspace-bloodwork/blob/<commit>/<path>`. The link still works after the branch is deleted.
- PNG, JPEG, GIF and WebP work, up to 10 MB each and 12 for each pull request. SVG does not.
- Images from other hosts are left out.
- If you edit a pull request after the merge, run the workflow again: `gh workflow run pages.yml`.

The title gives the type (`feat`, `fix`, `docs` and so on). The changed folders give the layer.

## Add a code example

Put this in the pull request body:

````md
### Idiom: Errors in the signature

One or two sentences that say what changes.

```rust services/product/src/data_name.rs
the Rust lines
```

```blood services/product/data_name.blood
the Blood lines
```
````

The Rust path starts at `subspace-framework` in the source commit. Copy whole lines. A line `// ...` marks lines that you left out. The build compares both blocks with the files. If one differs, the build leaves the example out and adds a warning to the workflow run.

## Change the Evaluation page

Edit `docs/evaluation/evaluation.json`. [Its README](../docs/evaluation/README.md) explains the values. The page changes after the merge, and the site needs no edit.

- `conclusion` comes first on the page: a list of `{ "id": "..", "title": "..", "text": ".." }`. The same text is at the top of `docs/evaluation/README.md`.
- A missing value shows as "Not tested yet". A wrong value, such as an unknown verdict or an `http` address, fails the build.
- A claim keeps its history while its `id` stays the same. Pros, cons and comparison rows have no `id`, so a new text starts a new history. A row keeps its history while its `criterion` stays the same.
- The site also reads an optional list `usage` in a tool: `{ "ability": "blood-gate", "finding": "..", "evidence": [..] }`. Without it, each ability in `.agents/abilities/` shows as not tested yet.

## Security

Anyone can write a pull request body, so the build treats it as hostile. `src/markdown.ts` escapes all text and writes only its own tags. `src/images.ts` downloads images only from GitHub and checks their first bytes. `src/evaluation.ts` allows only `https` addresses and files of this repository. The pages have a content security policy that allows only files from the site.

## Fonts

Saira and Atkinson Hyperlegible Next are under the SIL Open Font License. The licences are in `assets/fonts`. The files are subsets for Latin text.
