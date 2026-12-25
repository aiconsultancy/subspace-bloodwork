# core

Configuration, credentials, state, logs, paths and search for a Subspace app.
Port of the Rust crate `subspace-core`, module by module: `core::text` in Rust is
the namespace `core.text` here. The package has no user interface and sends no
request by itself.

All modules are ported. `executable_tests` is a helper for tests and is part of
`core.path`.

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
- `private_file.read` is an addition. It checks and reads through one descriptor.
- `private_file.create` is an addition. It restricts a new file before the caller
  writes to it.
- Dropped: `only_unsupported_file_id_info_uses_the_legacy_index` and
  `formats_never_compare_equal`. On Windows the standard library of Blood reads
  `FileIdInfo` only and has no legacy file index, so there is no second format. If
  `FileIdInfo` is not available, `file_id.of` fails.

### path

The host calls `path.apply(Startup)` one time and keeps the returned `Applied`
value, which has `resolved` and `finder`.

- The environment of the process does not change. The host gives
  `resolved.env_patch()` to child processes. Code in this process that reads proxy
  or certificate variables must use the patch too.
- `Finder` holds the fallback folders, the cache file and the tools it has
  logged. In Rust these are process globals.
- Paths are `str`. An inherited `PATH` that is not UTF-8 is not replaced, and
  lookups do not search it.
- The output of the login shell is limited to 4 MiB. Rust has no limit. After the
  limit, the whole process group is stopped.
- Blood has no `getpwuid_r`. Without an absolute `SHELL`, the shell comes from
  `/proc/self/status` and `/etc/passwd`. An account that only a directory service
  knows, and each macOS account, gets the platform default.
- On Windows the path cache is not written, because Blood cannot limit the file to
  its owner. `reg.exe` starts without `CREATE_NO_WINDOW`, so a console window can
  show for a moment. No Windows code of this module was run on Windows.
- `CachedPath` and `CachedTool` have no JSON form.

These tests are dropped because they test the `getpwuid_r` call:
`range_errors_grow_the_owned_buffer_and_preserve_the_uid`,
`repeated_range_errors_stop_at_one_mebibyte_and_use_the_default` and
`reentrant_native_queries_return_owned_results_across_threads`.

Four ported tests lost the assertions that have no counterpart:

- `silent shell times out and its group is killed`: the state of the reader thread.
- `absolute environment shell skips account lookup`: a shell path that is not UTF-8.
- `missing or relative environment shell uses the requested account`: the user ID
  passed to the query.
- `missing invalid or failed account queries use the platform default`: `errno`
  values.

### keychain

- On Linux, the package [`core-secret-service`](../core-secret-service/README.md) keeps secrets in the
  Secret Service, in the form of the Rust version. A program adds it, because it has native code.
- **The macOS Keychain and Windows Credential Manager have no layer.** A program uses
  `Keychain.Unavailable` there, which fails every operation. There is no file or environment
  fallback, so a release build cannot save or load a secret on these systems.
- `core.Keychain` is the store, a service. `keychain.Secrets` splits long secrets
  for Windows, and takes the platform as a value. The stored format is that of the
  Rust version, byte for byte.
- `keychain.Error` has eight cases in place of one. A missing library, no keyring, a locked
  keyring and a cancelled prompt have a text of their own, also in the errors of `credentials`.
  The others show the Rust text.
- `Keychain.find` takes a prefix and a service in place of a regular expression.
- Account names are compared with the simple case mapping of each character. This
  refuses some names that Rust accepts, such as one with `İ` in the marker.
- The process has no lock around split operations. The service is not shareable. A
  layer for more than one thread needs such a lock.
- The buffers of split secrets are zeroed. A `str` and a `core.Secret` are not.

Two tests are dropped:

- `a_found_credential_is_named_by_its_target_or_left_out`: it tests attributes of
  the Rust crate `keyring`.
- `a_long_secret_round_trips_through_credential_manager`: it needs the Windows API.

The ported tests "store errors never expose provider details" and "bytes the store
cannot read as text are an item of bytes" run against the Blood layers. In Rust they
test the conversion of `keyring` errors.

### vault

- `Vault` is a struct whose `home` is the keychain, a file or memory.
  `Vault.system` takes `debug_build` and the file path, because Blood has no debug
  flag.
- The file vault refuses a file that is a link, that others can read, or that it
  cannot read. Rust reads such a file, or treats it as empty.
- The file vault cannot save on Windows, because Blood cannot limit a file to its
  owner there.

### former_ids, state and config

- The installed former IDs and the default chat engine are the services
  `former_ids.Installed` and `config.ChatDefault`. In Rust they are process
  globals. `main` provides the `Live` layer of each, and `product.Naming.Live`.
- `state.read_versioned_json` returns `.None` for a missing file, where Rust returns
  the default value. It fails with `VersionError` for bad content or an unknown
  version.
- A state value that is nested deeper than 127 levels makes the file unusable. The
  file is copied aside before the next save.
- A state save and `write_atomic` also sync the directory.
- On Windows `write_atomic`, `write_private_json` and `lock_private_json` fail,
  because Blood cannot set an access control list.
- The copy of an unusable state file needs hard links. Without them the save fails.
- The state and config paths are `.None` when `HOME` (`USERPROFILE` on Windows) is not
  set, or when the path is not UTF-8.
- In `config.json`, an escape of half a surrogate pair becomes U+FFFD, and a number
  such as `1e999` is accepted. Rust refuses the whole file.
- The detail in `invalid JSON (...)` differs from Rust, and a notice repeats a number
  as the file has it.
- `McpSettings` has no JSON codec.

### run_day_log

- `Writer` opens the lock, dated and live files for each append. Rust keeps them
  open. Two assertions have no counterpart: the state of the open handles, and the
  inode of the held lock file.
- `Error` holds the refusals of the log. A failed file operation is a
  `std.sys.IoError`.
- On Windows `Writer.open` fails, because Blood cannot limit a file to its owner.

### log

- `log.Sink` is a layer of `std.Log`, and `log.Control` sets the level and reads the
  recent records. They replace `Logger`, `init` and the process globals. Code logs
  with `std.Log.log(level, target, message, fields)`.
- `Setup.open` replaces `init`. After an `OpenError`, the caller can use
  `Setup.memory`, which keeps records in memory only.
- The redaction patterns are those of the Rust version. Targets and field names are
  redacted too. If a pattern does not compile, all text is masked; Rust leaves that
  pattern out.
- As in Rust, each value is redacted on its own. A plain value under a field name such
  as `password` is not masked.
- Spans are not recorded.
- The assertion about the capacity of a line buffer has no counterpart.

### settings

- `SettingsFile`, `ServiceSettings` and `SettingsError` are `settings.File`,
  `settings.Values` and `settings.Error`. JSON objects are `std.json.Value`.
- A save keeps the order of keys as Rust does with the `preserve_order` feature of
  `serde_json`, which the app builds turn on: a new key goes last, and the last key
  takes the place of a removed one.
- A save writes numbers as the file has them. Rust rewrites some forms, and refuses a
  file with a number such as `1e999`.
- A file that is not UTF-8 gives `Error.Io` with a different detail text.
- A save also syncs the directory.
- On Windows every save fails, because Blood cannot set an access control list.

### copilot_agent_tasks

- The service `SubjectKinds` holds the subject kinds of the app, in place of a process
  global. `main` provides `SubjectKinds.Live`.
- `Submission` is linear: `share` replaces `clone`, and each handle is closed. Its
  deadline is a `std.sys.Clock.now` reading in nanoseconds.
- A task file whose `version` is missing or not a number is refused as an unknown
  version. Rust reports a parse error.
- A default on the field `monitor` replaces the function `monitored_by_default`, so the
  assertion on that function has no counterpart.

### copilot_task_queue

- `QueueClaim.release` and `QueueClaim.confirm` take the claim. As in Rust, a claim that
  is dropped keeps its prompts held.
- `queuedAt` ends in `+00:00`, as in Rust. The number of fraction digits can differ.
- The test of the lock between processes uses a second thread with its own file
  descriptor in place of a child process. An `flock` conflicts in the same way.

### diagnostics

- Builders are records: `ErrorDetails`, `RuntimeDetails`, `BuildIdentity`,
  `IssueDiagnostics` and `LocalDiagnostics` have public fields. The caller adds to
  `private_values`, and they are sorted when used. The fields of `IssuePaths` and
  `RedactionContext` stay private.
- `LocalDiagnostics.unavailable` replaces `Default`, and `log_error` takes the log
  target in place of a `Logger`.
- If a redaction pattern or the pattern for the home folder does not compile, all text
  is masked. Rust panics for the first, and leaves the home folder in the text for the
  second.
- The rules for letters, white space and case come from the Unicode tables of Blood,
  which can have a different version from those of the Rust crates.

### mcp_token

- `read` returns `mcp_token.Error`. It refuses a file larger than 64 KiB, and checks and
  reads the file through one descriptor.
- On Windows a token cannot be written, because Blood cannot limit a file to its owner.

### http

- This package sends nothing. It has the limits, the error type, the statuses, the
  retry after HTTP 401 and `RequestLine`, the log record of a request.
- Rust shares one `ureq` agent. A client here sends through `http.Client` of Blood's
  `http` package, and `main` provides its layer. A dependency on that package would make
  every package that uses `core` ask for network access. The parts of the agent are
  therefore the task of `main`:
  - No layer writes a `RequestLine` for each request yet.
  - `HTTPS_PROXY` and `NO_PROXY` have no replacement yet.
- `RequestLine.new` keeps the host and the path of a URL only.
- Dropped: `the_shared_agent_builds_once` checks that the `ureq` agent is one object.

### credentials

- `Credentials` has the public fields `signed_in` and `sign_in_offered` in place of the
  `with_*` methods. `Credentials.system` takes `debug_build`, because Blood has no debug
  flag.
- The environment is `std.sys.Env`, and the command-line runner is the service
  `credentials.Runner`.
- `Credentials` and `SignedInAccounts` have no lock, so one owner holds each value. An
  app that shares one keeps it in a `Shared<Mutex<Credentials>>` in a layer.
- `Runner.System` does not save the path of a tool that it finds.
- A child process does not get environment variables that are not UTF-8. A tool is
  stopped with its process group.
- `GhSignIn` stops `gh` after 20 minutes. `cancel` is an addition.
- The config folder of `gh` needs `HOME` (`USERPROFILE` on Windows) when no other
  variable names it. Rust also asks the user database.
- `CredentialError` is `credentials.Error`.
- The tests run small scripts in place of `gh`. The real `gh` was not run.
- Dropped: `request_and_output_debug_never_expose_arguments_or_output`. There is no type
  for the request, and `Captured` has no `Show`, so neither can be printed.
