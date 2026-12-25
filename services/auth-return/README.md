# auth_return

The browser page that a loopback sign-in returns to, for all identity
providers. Port of the Rust crate `subspace-auth-return`.

`page(state)` returns the complete HTML page. `completion_script(state)` returns
the script that changes a streamed page to its final state.

## Differences from Rust

- Blood cannot embed a file, so the page and the logo are string constants in
  `auth_return.blood` and `logo.blood`.
