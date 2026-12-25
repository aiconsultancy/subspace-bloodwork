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
| `transport` | `transport.blood`, `transport/` | ported, without the Copilot headers |
| `cache` | `cache.blood` | ported |
| `Client`, `open_pull_requests`, `pull_request_writes`, `rest_pages` | `client.blood`, `client/` | ported |
| `bound` | `bound.blood` | ported |
| `work` | `work.blood` | ported |
| `actions` | `client_github.actions` | ported |
| `lifecycle` | `client_github.lifecycle` | ported |
| `bound::packages` | `client_github.packages` | ported |
| `copilot_agents`, `copilot_agent_sessions` | | deferred: only the Copilot Agents Space and the Copilot engine use them |
| `issue_report` | | not ported: only `host/report-issue` uses it, and that crate is deferred |

`client_github.internal` has no promise of stability. Only this package may use it.

## Credentials

`Credentials` is a service with the three calls that the client needs: the credential of an account,
the list of accounts, and dropping a token that GitHub rejected. `Credentials.Live` answers them from
`core.credentials`:

```blood
let held = Shared.new_mutex(core.credentials.Credentials.system(config, false))
provide { client_github.Credentials.Live(held) } { .. }
```

The service is not shareable, because the stores below it are not. Tasks share `held`, and each
provides its own layer over it. `Credentials.Live` needs `core.credentials.Store` and `Runner`,
`product.Naming` and `std.sys.Env`.

A release build cannot keep a sign-in through the app: Blood has no binding for a system keychain, and
nothing weaker takes its place. The environment, the config file and gh still work there.

The value of a credential is a `core.Secret`, which prints `***`. No error holds a credential or an
address.

There are three ways to send a request:

| | Credential | After a 401 |
| --- | --- | --- |
| `Client` | of the login, for each batch | gets one again and sends once more |
| `BoundRead` | one, verified to belong to the login | fails |
| `PinnedWork` | one, verified to belong to the work account | fails; the next operation verifies again |

A write to REST is sent once. A GraphQL write that goes through `Client`, and the writes of
`actions`, are sent once more only after a 401.

## The request log

`RequestLog` is a layer over `http.Client`. It writes one record for each request to `std.Log`: the
method, the host, the path, the status and the time. It writes no header, query, body or error text. A
request without a credential is often the target of a redirect, whose address can be signed, so its
record leaves the path out.

```blood
provide { http.Client.Host, client_github.RequestLog } { .. }
```

## Proxies

> **Gap.** Blood 0.0.23 has no proxy support in `http.Client`. `HTTPS_PROXY` and `NO_PROXY` have no
> effect on it, and on a network that needs a proxy the client cannot reach GitHub. Rust reads both.
> Only the Git of `packages.checkout_folder` gets them. Some messages still say "Check your proxy
> settings", because they are the texts of Rust.

## Redirects and links

- Only a GET follows a redirect, at most 10 times. No request after the first one carries the
  credential, not even on the same host. An `https` address never leads to an `http` one.
- A link to the next page, also in `actions`, must have the origin of the API and a path below it,
  without user information or a fragment. The check uses the parsed address, so `..` and `%2e%2e` do not pass.
- `Client.with_api_url` decides where the credential goes. Never take it from input that a person did
  not choose. The live layers of `http.Client` refuse `http` and private addresses by default.

## Packages

`client_github.packages` reads releases and archives of an organisation's repositories with the one
credential of a `BoundRead`:

```blood
let bound = client.bind_read("ann")?
let found = client_github.packages.resolve(bound, "acme/board", .DefaultBranch)?
let zip = client_github.packages.download_repository(bound, "acme/board", found.commit)?
```

- Each operation checks again that the account is an active member of the organisation and can read the
  repository. That a repository is public is not enough.
- A download follows at most five redirects, over `https` and only to the API or to the hosts that
  GitHub uses for downloads. No redirect carries the credential.
- An archive has at most 300 MiB, unless the caller passes another `DownloadLimit`, up to 1,024 MiB.
- No error repeats a text of GitHub, an address or the cause of a failed connection.

`checkout_folder` fetches one folder at a commit with the Git of this computer, without the rest of
the repository. It answers `.NoGit` when there is no Git, and then the caller can download the archive.

- The credential reaches Git only through the environment of each child process, and Git sends it only
  to github.com. It is in no argument, file, error or log record. Other processes of the same user can
  read that environment while Git runs.
- GitHub's list of the folder is read and checked before Git fetches anything. It may hold only
  ordinary files with portable names: 32 MiB for a file, 256 MiB in total and 10,000 entries. Git's own
  lists, and the files that it wrote, must match that list.
- Git reads no settings of the computer or the user. Hooks, filters, credential helpers, submodules,
  redirects and every protocol but `https` are off.
- A checkout has 180 seconds. After that, or after a failure, Git and its helpers are stopped. The
  caller removes the destination, also after a failure.
- An API at another address is refused, because Git would still read from github.com.

## Workflow files

`actions.parse_workflow_definition` reads text that anyone with write access to a repository can
change. It refuses a file above 1 MB, more than one document, a key twice in one mapping, an unknown
or recursive alias, nesting above 128, and a tree of more than 500,000 nodes or 16 MiB after aliases
are expanded.

## Differences from Rust

- Types lose the prefix `Gh`: `GhItem` is `Item`. `check_repo` is `Repo.parse`, `check_key` is
  `ItemRef.parse` and `check_section` is `SectionDef.find`. The JSON names and the error texts are the
  same.
- `Credentials` is a service. In Rust the client holds an `Arc<Credentials>`.
- In Rust the shared agent logs each request, but not the redirects that it follows. Here they have a
  record of their own, without a path.
- `IssueState` is not ported. Nothing in the Rust workspace uses it.
- `SUBSPACE_GITHUB_API_URL` is not read. Rust reads it in debug builds only, and Blood has no
  equivalent. An app that needs it calls `with_api_url`.
- `Repo.parse` refuses `.` and `..` as an owner or a name. Rust accepts `../..`, which changes the
  path of the request.
- Parallel requests are a batch of `http.Client.execute_all`, not threads. `sections` sends the rows
  of all sections in one batch, and what they still need in a second one.
- A GraphQL call and a REST write never follow a redirect. In Rust, only a bound read refuses it.
- Rust checks certificates with the platform verifier. Here the layer of `http.Client` decides.
- Caches are in the service `Cache`, not in the client.
- `Client.file` and `Client.image` take the repository, commit and path as one `FileAt`.
- A check without a name or a status, and a requested reviewer without a login, is read as an empty
  text. Rust refuses the whole answer. GitHub's schema says that these fields are never missing.
- The trait `ActionsApi` is the service `actions.Actions`, without the prefix `actions_`. Its layer is
  `Actions.Live(client)`.
- A page link of `actions` must stay below the path of the API. Rust checks only its origin there.
- An integer beyond 64 bits in a workflow file makes it unreadable. Rust reads one beyond 128 bits as a
  float. The text after `invalid workflow YAML:` comes from Blood's parser.
- The operations of `packages` are functions that take the `BoundRead` first. The download limit is an
  argument, not a setting of the binding. `checkout_repository_folder` is `checkout_folder`, and its
  answer is `Checkout.Ready` or `.NoGit`, not a boolean.
- Only the owner can read the destination of a checkout. In Rust its mode follows the umask.
- `std.sys.spawn_io` stops the process group, or the job object on Windows. The four Rust tests of its
  own Windows job object have no counterpart.
- GitHub answers from the test repository itself in the checkout tests, so they run the whole checkout.
  In Rust most of them skip GitHub's list.
- Rust writes no log record for a package request. `RequestLog` writes one, without the path of a
  redirect.
- The functions of `lifecycle` take the client as their first argument. `merged_at` covers the years
  1677 to 2262. A date outside them makes the answer unreadable.
- Two tests of the pinned credential read through Copilot calls in Rust. Here they use plain REST reads
  and count the same requests. Their one check of a Copilot answer, that a task has one session, does
  not apply.
- The tests answer in memory. They do not cover sockets, HTTP framing, TLS or certificates.
  [`apps/github-read`](../../apps/github-read/README.md) does, against GitHub and a local server. Run it by
  hand after a change to `transport.blood` or `packages/git`.