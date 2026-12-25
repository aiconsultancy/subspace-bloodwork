# client-github

The GitHub client: REST and GraphQL reads and writes as one account. Port of the Rust crate
`subspace-client-github`, in parts.

> **Warning.** TLS comes from the `http.Client` layer that the caller provides. Blood's TLS is early
> pre-alpha and unaudited. Do not rely on it in production.

## Use

```blood
let client = client_github.Client.new()
let section = client.section("ann", "review", .None)?
```

A call needs `client_github.Online`: `http.Client`, `client_github.Credentials` and `std.sys.Clock`.
Calls that keep an answer also need `client_github.Cache`; `Cache.Memory` is its layer. The client
itself holds no credential and no answer.

## Modules

| Rust | Blood | State |
| --- | --- | --- |
| `model`, `model::helpers` | `model.blood`, `model/sections.blood` | ported |
| `validate` | `validate.blood` | ported |
| `scope` | `client_github.scope` | ported |
| `queries`, `raw` | `queries.blood`, `raw/` | ported |
| `transport` | `transport.blood`, `transport/` | ported, except the Copilot headers |
| `cache` | `cache.blood` | ported |
| `Client`, `open_pull_requests`, `pull_request_writes`, `rest_pages` | `client.blood`, `client/` | ported |
| `bound` | `bound.blood` | ported, without `bound::packages` |
| `work` | `work.blood` | ported |
| `actions`, `lifecycle` | | not ported |
| `copilot_agents`, `copilot_agent_sessions` | | not ported |
| `issue_report` | | not ported |
| `bound::packages` | | not ported |

`client_github.internal` has no promise of stability. Only this package may use it.

## Credentials

`Credentials` is a service with the three calls that the client needs: the credential of an account,
the list of accounts, and dropping a token that GitHub rejected. `services/core` does not have
credentials yet. When it does, an app provides a layer over them.

A `Credential` has no `Show` and no `Json`. Its value is a `core.Secret`, which prints `***`. No
`Error` holds a credential or an address.

There are three ways to send a request:

| | Credential | After a 401 |
| --- | --- | --- |
| `Client` | of the login, for each batch | gets one again and sends once more |
| `BoundRead` | one, verified to belong to the login | fails |
| `PinnedWork` | one, verified to belong to the work account | fails; the next operation verifies again |

A write to REST is sent once. A GraphQL write that goes through `Client` is sent once more only after
a 401.

## Redirects and links

- Only a GET follows a redirect, at most 10 times. No request after the first one carries the
  credential, not even on the same host. An `https` address never leads to an `http` one.
- A link to the next page must have the origin of the API and a path below it, without user
  information or a fragment. The check uses the parsed address, so `..` and `%2e%2e` do not pass.
- `Client.with_api_url` decides where the credential goes. Never take it from input that a person did
  not choose. The live layers of `http.Client` refuse `http` and private addresses by default.

## Differences from Rust

- Types lose the prefix `Gh`: `GhItem` is `Item`. `check_repo` is `Repo.parse`, `check_key` is
  `ItemRef.parse` and `check_section` is `SectionDef.find`. The JSON names and the error texts are the
  same.
- `Error` belongs to this package. In Rust it is `subspace_core::http::Error`.
- `IssueState` is not ported. Nothing in the Rust workspace uses it.
- `SUBSPACE_GITHUB_API_URL` is not read. Rust reads it in debug builds only, and Blood has no
  equivalent. An app that needs it calls `with_api_url`.
- `Repo.parse` refuses `.` and `..` as an owner or a name. Rust accepts `../..`, which changes the
  path of the request.
- Parallel requests are a batch of `http.Client.execute_all`, not threads. `sections` sends the rows
  of all sections in one batch, and what they still need in a second one.
- A GraphQL call and a REST write never follow a redirect. In Rust, only a bound read refuses it.
- Rust takes a proxy from the environment and the certificates from the platform verifier. Here the
  layer of `http.Client` decides. Blood 0.0.23 has no proxy support in its client.
- Caches are in the service `Cache`, not in the client.
- `Client.file` and `Client.image` take the repository, commit and path as one `FileAt`.
- A check without a name or a status, and a requested reviewer without a login, is read as an empty
  text. Rust refuses the whole answer. GitHub's schema says that these fields are never missing.
- The tests answer in memory. They do not cover sockets, HTTP framing, TLS or certificates.