# charts

What a chart shows, and where a chart comes from. Port of the Rust crate
`subspace-charts`. The package needs no host access.

- `charts.ChartModel` is the chart that a board or an agent asks for. The
  gallery file stores it as JSON.
- `charts.chartjs.to_model` turns a Chart.js configuration into a `ChartModel`.
- `charts.GUIDE` is the Flint authoring guidance that an agent tool returns.

## Differences from Rust

- `Series.min` and `max` are one function, `extent`. It returns `.None` for a
  series with no values, where Rust returns infinities.
- `chartjs.to_model` fails with the `Error` enum in place of a `String`. The
  text is the same.
- `chartjs.parse_color` refuses a sign in a hex colour, such as `#+12345`. Rust
  accepts it.
- A number too large for an `f64`, such as `1e400`, is not an error when the
  JSON is parsed. As a value it is a gap; as a label it keeps its text.

## Decision: no script engine

The Rust crate runs the published `flint-chart` 0.5.1 JavaScript bundle in
QuickJS to compile a Flint chart input to a Chart.js configuration, and then
reduces that configuration to a `ChartModel`. Blood has no JavaScript engine, and
a C engine needs an FFI boundary that this package must not have.

This port compiles the Flint input natively, straight to a `ChartModel`, for the
eight chart types that the guide lists. Most of the bundle (themes, tooltips,
tick formats, recommendations) never reaches a `ChartModel`. The input is
bounded data and no script runs, so the memory limit and the deadline of the
Rust version have no counterpart.
