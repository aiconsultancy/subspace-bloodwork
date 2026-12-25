# Design of the port

The port keeps the Rust framework's crates and layers. The code inside them changes because Blood handles errors, services and ownership differently.

## Layers

**Services** have no graphical interface: settings, credentials, search, sign-in and contracts between Spaces. **Clients** call the GitHub API. **Board kit** has the shared widgets and the `Dashboard` interface. **Runtimes** run the chat engines. **Spaces** are dashboard views. **Host** is the app around them: windows, Settings, chat, the MCP server and updates.

A dot means the layer in the row can use the layer in the column. These are the rules of the Rust framework.

{{matrix}}

The Rust framework draws its interface with GPUI Kit. The port uses Blood's `ui` package.

## Porting order

A crate can only work when the crates it depends on are ported. This order comes from the Rust `Cargo.toml` files. Crates in the same step do not depend on each other, so agents can port them at the same time.

{{order}}

## From Rust to Blood

These changes affect most crates. The [Blood guide](https://github.com/anomalyco/blood/tree/v0.0.23/docs/guide) for version 0.0.23 has the details.

| Rust | Blood |
| --- | --- |
| `Result<T, E>` return type | A `fails { E }` clause after the return type. `?` still passes the error on. |
| A trait and fake for testing code that uses files or the clock | A `needs { .. }` clause. The caller selects the implementation with `provide`. |
| Lifetimes, such as `&'a str` | `view str`. Blood has no lifetime syntax. |
| `Arc<Mutex<T>>` | `Shared<Mutex<T>>`, which the code must release exactly once. |
| `Drop` | A `linear` type, usually released with `defer`. |
| `dyn Trait` | An enum, or a service with one `layer` for each case. |
| `OnceLock`, `static` | A service with a `layer` that holds the state. |
| `#[derive(Serialize)]` | `@derive(std.Json)` |
| `use` imports | None. Code writes the full name, such as `std.sys.Clock`. |

## Examples from merged code

{{examples}}
