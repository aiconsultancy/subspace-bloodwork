---
name: port-work
description: Use when asked which Rust tests a Blood package of this port still lacks, or whether the Blood checks of a package pass.
---

# Port work

The scripts are in the folder `scripts` beside this file.

## Which Rust tests are missing

```sh
bun scripts/parity.ts RUST_WORKSPACE CRATE PORT_WORKSPACE
```

`CRATE` is a path in both workspaces, such as `services/web`. It prints JSON: the number of `rust` tests, how many are `matched`, and the lists `missing` and `dropped`.

## Do the checks pass

```sh
scripts/gate.sh PATH...
```

It runs `blood check`, `lint` and `test` under the shared build lock, and prints the exit code, the warnings and the failed tests of each step.
