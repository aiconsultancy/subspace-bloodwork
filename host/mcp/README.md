# mcp-server

Serves the tools of the app's boards to other programs over the Model Context Protocol (MCP). Port of the Rust
crate `subspace-mcp`. The package is `mcp-server` with `namespace mcp_server`, because `mcp` is Blood's own
protocol library.

> **Warning.** `web_read` uses TLS from Blood's `pkg/tls`, which is early pre-alpha and unaudited. Do not rely
> on it in production.

This package has the catalog and MCP over standard input and output. The HTTP server, the tools for chat agents
and the options of the command `mcp` are not here yet.

## Use

```blood
provide {
    std.sys.Host, std.tasks.Tasks = std.tasks.PoolTasks,
    mcp_server.CallWatch.Live, agent_tools.Approval.Unattended, agent_tools.WebReader.Live(policy),
    mcp_server.SearchTools.None,                      // or `SearchTools.Indexed`, with an open index
    agent_tools.Tools.None, github.AgentTools,        // the tools of the boards, and nothing else
} {
    let catalog = mcp_server.GroupedCatalog.build(boards, requested, config.mcp)?
    let server = mcp_server.ToolServer.new(catalog.served_catalog(), Identity.of(app, version), .External)
    defer server.close()
    mcp_server.serve_stdio(server)?
}
```

- A tool belongs to the board that its `ToolSpec.owner` names. This package adds the tools that all boards share:
  help, search and `web_read`. Do not provide `Tools.Help`, `Tools.Search` or `Tools.Web` below it.
- `GroupedCatalog.groups` is the list for Settings, with the groups that are off. `served_catalog` is the catalog
  for generated commands. It ignores the MCP switches.
- `replace_catalog` changes what a server serves while clients are connected.
- Provide `CallWatch.Live` one time and below the tools. A tool asks it, as `agent_tools.CallMonitor`, if its call
  is cancelled.

`apps/mcp-fixture` is a small program with made-up tools, to try the server with a real client.

## Calls

- Each call runs on a task of its own, at most 64 for each client. The server reads while tools run, so a client
  can cancel a call. A cancelled write finishes the operation that runs and starts no other.
- When the input ends or the client is gone, all its calls are cancelled in the same way.
- A client outside the app asks its own user before a write. Give the server `Caller.Chat { chat }`, and
  `agent_tools.Approval` asks on the card of that chat.

## Differences from Rust

- A tool that two boards name is refused, also when one of the boards is off. In Rust it is refused only when both
  are served. Blood finds a tool by its name, so the wrong board could answer.
- A message can have 4 MiB, and a client can have 64 calls at the same time. Rust has no limit on standard input.
- An answer without an error leaves out `isError`. Rust writes `"isError":false`. The protocol says that both
  are the same.
- `unknown tool` starts with a small letter in the error for a name that is not served.
- A server that started without a tool tells legacy clients that its list can change, and tells them when it does.
- `ServedCatalog.of` replaces the conversion from `Catalog`. `SearchTools` replaces the optional search service of
  `ToolEnvironment`.
- `agent_prompt` takes one struct with all fields.

As in Rust, the template `subspace://cache/{board}/{account}/{id}` is listed, but a read of such an address is
refused as unknown.

## Tests

| Rust test | Here |
| --- | --- |
| "a modern stdio client discovers lists and calls without initialize" | `isError` is absent, see above |
| "host cancellation reaches the inflight write monitor" | Ends the input while a write runs. In Rust it reads a flag |
| "unmonitored resource calls forward arguments and result" | Calls through the catalog |

Dropped: `the_official_client_works_in_both_lifecycles`. It uses the client of the Rust SDK, and Blood has no
official one. The TypeScript clients `@modelcontextprotocol/sdk` 1.32.3 and `@modelcontextprotocol/client` 2.6.0
were run by hand against `apps/mcp-fixture`, in both lifecycles.
