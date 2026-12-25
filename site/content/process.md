# How the work is done

AI agents write this port. A person sets the goal and the limits.

## Agents

Each lead agent owns one part of the repository, such as the workspace, a group of crates or this site. A lead can delegate smaller tasks to other agents. Each lead works in its own Git worktree and branch, so two leads do not edit the same files.

Changes reach `main` through pull requests. The lead runs the checks and then merges its own pull request. A person does not review each one first. Read the code with that in mind.

The agents port the Rust framework at commit `411dc5ea`. Later changes in Subspace are not included.

## Suco

[Suco](https://github.com/aiconsultancy/suco) is a library of abilities for agents. An ability is a task with a contract for its input, output and ways it can fail. An agent calls an ability as a tool or from the command line. One ability can use others.

This port is also a test of Suco. The [evaluation](../evaluation/#suco) shows what works and what does not.

Abilities for this repository go in the `.agents/abilities` folder. The merged ones are:

{{abilities}}

## Sources of the numbers

- The changelog comes from Git history and merged pull requests. Nobody writes entries by hand.
- The crate table comes from `parity.json`.
- The findings on the Evaluation page come from `docs/evaluation/evaluation.json`. Their dates come from Git.
- The Rust line and test counts are for commit `411dc5ea`.
- The build compares each code example with its source file. It leaves out an example that does not match.

## Add proof to the changelog

Put the proof in the pull request body. The site build copies its images, and the changelog shows them.

1. Attach an image when you create the pull request: `gh pr create --attach './settings.png#Settings in the dark theme'`. The text after `#` is the description of the image.
2. For an image in the repository, use a link that contains the full commit hash: `https://github.com/aiconsultancy/subspace-bloodwork/blob/<commit>/<path>`.
3. Use PNG, JPEG, GIF or WebP, up to 10 MB each. The build leaves out images from other hosts.

To add a code example, write a heading `### Idiom: <title>` in the pull request body. Below it, put one `rust` block and one `blood` block, each with its file path:

````text
### Idiom: Errors in the signature

```rust services/product/src/data_name.rs
...
```

```blood services/product/data_name.blood
...
```
````

The path of the Rust file is relative to the `subspace-framework` folder. Write `// ...` on its own line where you leave code out.
