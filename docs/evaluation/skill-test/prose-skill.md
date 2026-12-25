---
name: port-work
description: Use when asked which Rust tests a Blood package of this port still lacks, or whether the Blood checks of a package pass.
---

# Port work

## Which Rust tests are missing

Compare the tests of a Rust crate with those of the Blood package at the same path.

1. List the Rust tests: each function below a test attribute, such as `#[test]` or `#[tokio::test]`, in `src` and `tests` of the crate. Leave out folders named `vendor`. A name that two modules use counts two times.
2. List the Blood tests: each `test "title"` in the `.blood` files of the package. A test with `@skip` above it does not count.
3. A Blood test matches a Rust test if its title has the same words: `keeps_the_users_order` matches `"keeps the user's order"`. Capitals and punctuation do not count. A title can end in ` (module)` when two modules use one name. Each Blood test matches one Rust test.
4. A Rust test without a match is **dropped** if the `README.md` of the package names it in backticks. Else it is **missing**.

## Do the checks pass

Run `blood check`, `blood lint` and `blood test` for the path of the package, in this order. Stop if `check` fails.

- Only one build may run on this computer at a time. Run each command as `flock /tmp/opencode/blood-build.lock blood ..`, with `BLOOD_JOBS=2` in the environment.
- `blood lint` prints advice too. Advice is not a warning.
- Give the file and line of each warning and each failed test.
