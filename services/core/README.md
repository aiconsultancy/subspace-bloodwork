# core

Configuration, credentials, state, logs, paths and search for a Subspace app.
Port of the Rust crate `subspace-core`, module by module: `core::text` in Rust is
the namespace `core.text` here. The package has no user interface and sends no
request by itself.

Ported so far: `Secret`, `text`, `features`, `keyed_request`, `task_state`,
`search`, `palette`, `file_id`, `private_file`.

## Differences from Rust

### Secret

- `Show` prints `***`, as `Debug` and `Display` do in Rust. An `Option` of a
  secret shows as `Some(***)`.
- `Secret` does not read JSON. A caller that reads one decodes a `str` and gives
  it to `Secret.new`.

### text

- `text.trim` is an addition: `str.trim` cuts ASCII white space only.

### features

- `FeatureSpec` holds strings, so it moves in place of a bitwise copy.

### keyed_request

- A request has a process-wide unique ID in place of a counter for each lane, so
  requests of two lanes never look the same.

### task_state

- A state is the enum `TaskState`, which `TaskState.from_wire` reads. A name that
  this build does not know becomes `.Unknown`. The lists `ACTIVE_STATES` and
  `FINISHED_STATES` are the methods `is_active` and `is_finished`.

### search and palette

- `Document` is a record with default values, not a builder.
- Blood's standard library has no public NFKD. `search.fold` uses a table for
  U+00A0 to U+024F, U+0370 to U+04FF, U+1E00 to U+209F, U+FB00 to U+FB06 and
  U+FF01 to U+FF5E. It changes other characters to lower case only:

  | Input | Rust | Blood |
  | --- | --- | --- |
  | `™`, `①`, `㎏` | `tm`, `1`, `kg` | unchanged |
  | `𝐀` (mathematical bold) | `a` | `𝐀` |
  | `ｱ` (half-width kana) | `ア` | `ｱ` |
  | `が`, `한` | decomposed | unchanged |

- `command_score` and `natural_cmp` use the simple lower case of each character.
  The label `İzmir` matches the query `izmir` as a prefix; in Rust it matches as
  a subsequence only.

### file_id and private_file

- `file_id.of` returns `std.sys.FileId`. It fails when the file system reports no
  identity.
- `std.sys.Stat` has no owner. `is_owner_only` sets the mode that the file
  already has, which only the owner may do. Root passes for every file.
- On Windows the permission functions fail closed: Blood cannot set an access
  control list.
- `private_file.create` is an addition. It restricts a new file before the caller
  writes to it.
