# Porting the Subspace Framework from Rust to Blood

This port has two purposes: a real-world test of [Suco](https://github.com/aiconsultancy/suco) and an experiment to see whether [Blood](https://github.com/anomalyco/blood) is something to build with for real later. The [evaluation](evaluation/) shows the findings so far.

{{summary}}

The [Subspace Framework](https://github.com/aiconsultancy/subspace/tree/main/subspace-framework) is a set of Rust crates for desktop dashboard apps. This project rewrites the crates in Blood, a systems language in early pre-alpha. It is an experiment. Do not build a product on it.

{{rack}}

## Latest changes

{{latest}}

## Parity by crate

The table comes from `parity.json`, which changes in the same pull request as the code. **Ported** means the Blood code does the work of the Rust crate. **Partial** means some of the crate is merged. **Replaced** means a package that comes with Blood, such as `ui`, does the work. **Dropped** means the port leaves the crate out. **Deferred** means the crate is out of scope for now, and the row gives the reason.

A ported test is a Rust test that has a Blood test with the same name. A name does not show that the assertions are the same, or that the whole crate behaves the same.

{{parity}}

## Known gaps

- Blood can change without backward compatibility before version 1.0. A new compiler can break merged code.
- Blood's authors say its ownership checker has [known gaps](https://github.com/anomalyco/blood/blob/v0.0.23/.github/SECURITY.md). Code that passes `blood check` can still have memory errors.
- Blood's cryptography and TLS have had no audit. The framework signs in to GitHub, Microsoft Entra and WorkOS, and stores the credentials. Do not use the ported sign-in code with a real account.
- Blood 0.0.23 has no package for ONNX models, which the Rust `search-onnx` crate uses. It also has no JavaScript engine, which the Rust `charts` crate uses to run the Flint chart compiler. The [`charts` port](https://github.com/aiconsultancy/subspace-bloodwork/blob/main/services/charts/README.md) records what it does instead.
- Blood lists its Windows targets as experimental.
