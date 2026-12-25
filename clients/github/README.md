# client-github

The GitHub client: REST and GraphQL reads and writes as one account. Port of the Rust crate
`subspace-client-github`, in parts.

> **Warning.** TLS comes from the `http.Client` layer that the caller provides. Blood's TLS is early
> pre-alpha and unaudited. Do not rely on it in production.

## Modules

| Rust | Blood | State |
| --- | --- | --- |
| `model`, `model::helpers` | `model.blood`, `model/sections.blood` | ported |
| `validate` | `validate.blood` | ported |
| `scope` | `client_github.scope` | ported |
| `queries` | `queries.blood` | ported |
| `raw` | `raw/` | ported |
| `transport::mapping`, GraphQL errors | `transport/mapping.blood` | ported |
| `transport`, `cache`, `Client`, `work`, `bound`, `rest_pages`, `lifecycle`, `open_pull_requests`, `pull_request_writes` | | not ported |
| `actions` | | not ported |
| `copilot_agents`, `copilot_agent_sessions` | | not ported |
| `issue_report` | | not ported |
| `bound::packages` | | not ported |

`client_github.internal` has no promise of stability. Only this package may use it.

## Credentials

`Credentials` is a service with the three calls that the client needs: the credential of an account,
the list of accounts, and dropping a token that GitHub rejected. `services/core` does not have
credentials yet. When it does, an app provides a layer over them.

A `Credential` has no `Show` and no `Json`. Its value is a `core.Secret`, which prints `***`. No
`Error` holds a credential.

## Differences from Rust

- Types lose the prefix `Gh`: `GhItem` is `Item`. `check_repo` is `Repo.parse`, `check_key` is
  `ItemRef.parse` and `check_section` is `SectionDef.find`. The JSON names and the error texts are the
  same.
- `Error` belongs to this package. In Rust it is `subspace_core::http::Error`.
- `IssueState` is not ported. Nothing in the Rust workspace uses it.
- A check without a name or a status, and a requested reviewer without a login, is read as an empty
  text. Rust refuses the whole answer. GitHub's schema says that these fields are never missing.