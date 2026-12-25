# charts

What a chart shows, and where a chart comes from. Port of the Rust crate
`subspace-charts`. The package needs no host access.

- `charts.ChartModel` is the chart that a board or an agent asks for. The
  gallery file stores it as JSON.
- `charts.chartjs.to_model` turns a Chart.js configuration into a `ChartModel`.
- `charts.flint.compile` turns a Flint chart input into a `ChartModel`.
- `charts.GUIDE` is the Flint authoring guidance that an agent tool returns.

## Model and Chart.js: differences from Rust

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

`charts.flint.compile` compiles the Flint input natively, straight to a
`ChartModel`. It draws the eight chart types that the guide lists, and Histogram,
Lollipop, Bump, Slope, Combo, Connected Scatter, ECDF, Strip and Waterfall. Most of
the bundle (themes, tooltips, tick formats, recommendations) never reaches a
`ChartModel`.

The compiler was compared with the bundle. An oracle ran the bundle under Node 26
and reduced its answer as `to_model` does. The 58 cases in
`flint_parity_tests.blood` come from that oracle. The Rust app ran the bundle in
QuickJS, which can read unusual date text and sort names differently.

## Flint: differences from Rust

- These inputs fail as `Unsupported`: `column` and `row` facets, a non-empty
  `options`, the saved views `chartType`, `arrange` and `pivot` in
  `chartProperties`, and sorting of categories with non-ASCII names when there are
  too many to draw.
- The guide tells an agent that Subspace draws eight types only. As in Rust, the
  others work too.
- Range Area and Gantt fail. They need the channels `y2` or `x2`, which the app does
  not send. Bubble, Radar and Rose fail in Rust too.
- These also fail as `Unsupported`: the properties `binCount`, `lineField` and
  `totals`, the `order` channel, and a Combo Chart over listed or aggregated fields.
  The app does not send them.
- A Bump Chart leaves out dates that do not parse and sorts the other points. In Flint
  their order depends on the sort of the script engine.
- As in Rust, a Waterfall Chart has only gaps for values, and a Lollipop Chart has a
  series named `__stem__`.
- The compiler is stricter than Flint. An unknown column, a missing field, a cell
  that is not a scalar, a row that is not an object and a member of the wrong type
  are errors. Flint draws an empty chart for an unknown column.
- A date and time without a zone is read as UTC. QuickJS used the zone of the
  machine.
- As in Rust, `title` and `subtitle` are empty, because Flint keeps them outside
  the Chart.js configuration. The caller sets them.
- Two names from Flint reach the reader, as in Rust: a sparse grouped bar chart
  names its series `__lane0`, `__lane1` and so on, and a chart with a list of fields
  on `x` or `y` has the value axis title `__flint_series_value`.

Two Rust tests are dropped:

- `flints_private_keys_go_before_the_conversion`: no Chart.js configuration exists
  from which to remove keys.
- `a_chart_that_never_finishes_is_stopped_at_the_deadline`: no script runs. The work
  is bounded by the input.

The ported test `flint compiles a stacked bar chart into a chart model` lost the
checks of the bundle text, the five second limit and the removed `_transform` key.
`a chart flint rejects reports what it said` lost the check of a module without an
exported assembler.
