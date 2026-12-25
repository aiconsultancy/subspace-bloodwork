# product

Product identity, command-alias validation and the configuration path contract.
Port of the Rust crate `subspace-product`. It stores no credentials and has no
user interface.

```blood
/// Prints the configuration folders of `app`, in the order it searches them.
fn print_config_roots(
    app: product.Descriptor,
) needs { product.Naming, std.sys.Env, std.sys.Stdio } fails { product.Error, product.DataNameError, std.sys.IoError } {
    product.Naming.configure_data_name("example-app")?
    let context = product.Context.new(app.validate()?, product.PlatformEnv.from_process()?)
    for root in context.config_roots().in_order() { std.sys.Stdio.write_out("$root\n")? }
}
```

`main` provides `std.sys.Host` and `product.Naming.Live(channel)`. On the nightly
channel with `HOME=/home/me`, Linux prints `/home/me/.config/example-app-nightly`.

## Names

| Rust | Blood |
| --- | --- |
| `ProductError` | `product.Error` |
| `ProductDescriptor`, `validate_product` | `product.Descriptor`, `Descriptor.validate` |
| `validate_known_products` | `Descriptor.validate_all` |
| `apply_default_theme_override` | `Descriptor.override_default_theme` |
| `ValidatedProduct`, `ValidatedBoard` | `product.Product`, `product.Board` |
| `ProductContext`, `product_roots` | `product.Context`, `Context.config_roots` |
| `parse_identity` | `Identity.parse` |
| `validate_update_source` | `UpdateSource.validate` |
| `product_metadata` | `Descriptor.metadata`, which returns `product.Metadata` |
| `product_config_roots`, `ConfigRoots::product_roots` | `PlatformEnv.config_roots`, `ConfigRoots.in_order` |
| `Channel::current`, `configure_channel` | `Naming.channel`, `Naming.configure_channel` |
| `data_name`, `configure_data_name` | `Naming.data_name`, `Naming.configure_data_name` |
| `product_data_name` | `product.data_directory_name` |
| `fixture::descriptor_for(channel)` | `product.fixture.descriptor(channel)` |

## Differences from Rust

- The channel and the data directory name were process globals. They are now the
  service `product.Naming`, which `main` provides once. The first write or read
  still decides each name.
- `release_channel!` read a variable when the app was compiled. Blood has no
  such macro. An app passes its channel to `Naming.Live`; `Channel.parse` turns
  text into a channel. Two Rust tests of the macro have no counterpart:
  `an_app_variable_that_is_unset_means_stable` and
  `the_macro_names_what_it_uses_by_path`.
- `PlatformEnv.from_process` finds the home directory in `HOME`, or
  `USERPROFILE` on Windows. The Rust crate also asks the system when the
  variable is not set.
- The path tests do not check that fixture folders are absent from the disk.
  The functions declare no file-system service, so they cannot create one.
- The fixture always enables its development boards. Rust does so in debug
  builds only.
