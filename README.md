# Subspace Bloodwork

An experimental port of the Subspace Framework from Rust to
[Blood](https://github.com/anomalyco/blood).

Status: started. `services/product` is ported. The other modules are not.

The source is `subspace-framework` in
[aiconsultancy/subspace](https://github.com/aiconsultancy/subspace), at commit
`411dc5ea`. The graphical interface uses Blood's `ui` package.

## Build

Install Blood 0.0.23 with its
[installer](https://github.com/anomalyco/blood#get-started), then:

```sh
blood check
blood lint
blood test
```

[AGENTS.md](AGENTS.md) has the layout, the layer rules and the port rules.

Licensed under [Apache 2.0](LICENSE). See [NOTICE](NOTICE).
