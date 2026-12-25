# mcp-server

Serves the tools of the app's boards to other programs over the Model Context Protocol (MCP). Port of the Rust
crate `subspace-mcp`. The package is `mcp-server` with `namespace mcp_server`, because `mcp` is Blood's own
protocol library.

> **Warning.** `web_read` uses TLS from Blood's `pkg/tls`, which is early pre-alpha and unaudited. Do not rely
> on it in production.

This package has the catalog, MCP over standard input and output, the HTTP server, the command `mcp` with the relay
`mcp --attach`, and the endpoint that gives chat agents the tools of the app.

## Use

```blood
provide {
    std.sys.Host, std.tasks.Tasks = std.tasks.PoolTasks,
    mcp_server.CallWatch.Live, agent_tools.Approval.Unattended, agent_tools.WebReader.Live(policy),
    mcp_server.SearchTools.None,                      // or `SearchTools.Indexed`, with an open index
    agent_tools.Tools.None, github.AgentTools,        // the tools of the boards, and nothing else
} {
    let catalog = mcp_server.GroupedCatalog.build(boards, requested, config.mcp)?
    let server = mcp_server.ToolServer.new(catalog.served_catalog(), Identity.of(app, version))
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

`apps/mcp-fixture` is a small program with made-up tools, to try the server with a real client. It takes the options
of the command `mcp`.

## The command `mcp`

`run_command(command, args)` runs `<app> mcp [options]` and answers with the exit code: 2 for wrong options, 1 for a
failure while it serves. The flags come from `product.MCP_USAGE`, which help and completion use too.

- Without options it serves standard input and output.
- `--http` serves HTTP until Ctrl+C or `SIGTERM`, by default on `127.0.0.1:7331` or the address in the settings.
- `--attach <URL>` relays standard input and output to the endpoint of one chat, for an agent that cannot speak HTTP.
  The token comes from `SUBSPACE_MCP_TOKEN`, never from an option, because other users can see the options of a
  program.

## The HTTP server

The HTTP server is off until a person turns it on. The app that shows it in Settings binds first, so that it can tell
the person why the address cannot be used:

```blood
let server = mcp_server.HttpServer.bind(HttpOptions { bind: config.mcp.address(), token })?
defer server.close()
scope {
    let serving = fork { mcp_server.serve_http(tools, server) }
    ..                                                // `tools.replace_catalog(..)` changes the groups
    server.stop()
    let failure = serving.join_ok()
}
```

`parse_options` refuses an address that other computers can reach, unless there is a token or `--no-auth`. An app that
makes `HttpOptions` itself must check this with `McpSettings.validate`. A token file must be private to its user. No
error and no `"$options"` shows a token.

## Tools for chat agents

An ACP agent gets the tools of the app from an HTTP endpoint on this computer. The app runs the endpoint on a task
of its own, beside the chat engine:

```blood
let catalog = mcp_server.GroupedCatalog.build(boards, [], config.mcp)?.served_catalog()
let server = mcp_server.ToolServer.new(catalog, identity)
defer server.close()
provide {
    std.sys.Env.Snapshot,                             // `std.sys.Env` of the system cannot go into a task
    mcp_server.ChatLeases.Live, mcp_server.ChatTools(catalog.instructions(identity.title)),
} {
    scope {
        let tools = fork { mcp_server.serve_chat_tools(server) }
        let engine = fork { agent.run(link, setup, finder) }
        ..                                            // the panel
        handle.close()
        engine.join_ok()
        mcp_server.ChatLeases.stop()
        tools.join_ok()
    }
}
```

- Provide `agent.CardApproval` as `agent_tools.Approval` below the tools of the boards. A write then asks on the card
  of the chat whose agent calls it.
- Each chat session gets a random token of 256 bits. The token names the chat. When the chat closes, its token
  opens nothing, its open requests end, and its write starts no other operation.
- A chat that asks for the endpoint before it listens waits for at most 5 seconds.

## HTTP

Each request stands alone, as in Rust: there are no sessions. An answer is a stream of events. The checks come in
this order, before the body is read: the path, the limit of 60 requests each minute, the token, `Host`, `Origin`,
the method, `Accept` and `Content-Type`. Then the headers must agree with the message.

One task runs all connections and answers what needs no tool. A second task starts the tools, on at most 64
workers, and writes their events. A client that ends its request cancels its call. Every 15 seconds without
an end, a client gets a comment, so that it does not give up while a person reads a card.

### Limits under load

- The task of the connections also reads the JSON of each request. Ten requests of 3 MiB at the same time hold up all
  other clients for about 0.2 seconds.
- A client that sends nothing keeps its connection for 60 seconds. With 2048 of them, the server refuses every other
  client in that time, also one with a valid token. Rust has no limit of its own here.
- A client that reads its answer slowly keeps the answer in memory for as long as it reads.

## Calls

- Each call runs on a task of its own, at most 64 for each client. The server reads while tools run, so a client
  can cancel a call. A cancelled write finishes the operation that runs and starts no other.
- When the input ends or the client is gone, all its calls are cancelled in the same way.
- A client outside the app asks its own user before a write.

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
- All chats use one endpoint, and the token names the chat. In Rust each chat session has an endpoint and a port of
  its own. The limit of 60 requests is for each token. Requests without a valid token have a limit of their own.
- A `Host` or `Origin` with a user name, a path or a wrong port is refused. Each `Origin` header is checked, and one
  that is not text is refused. Rust reads only the first.
- A whole request must arrive in 60 seconds, the headers have a limit of 8 KiB and 32 lines, and a server has at most
  2048 connections. Rust has none of these limits.
- A stream of events closes its connection at the end, because `pkg/http` does so. In Rust the connection stays open
  for the next request. An answer that needs no tool keeps it open here too.
- `Mcp-Param-*` headers are not checked. No tool asks for one.
- The relay sends each message on as it is. Progress and cancel reach the app. In Rust the relay is an MCP client and
  server in one, which passes on neither.
- `--attach` reads the whole address. Rust compares only how it begins, so it accepts
  `http://127.0.0.1:1@evil.example/mcp`, and the token goes to another computer.
- An option that can be given one time is refused the second time.
- The help is a list of the flags and their texts. Rust prints it with the crate `usage`.

As in Rust, the template `subspace://cache/{board}/{account}/{id}` is listed, but a read of such an address is
refused as unknown.

## Tests

| Rust test | Here |
| --- | --- |
| "a modern stdio client discovers lists and calls without initialize" | `isError` is absent, see above |
| "host cancellation reaches the inflight write monitor" | Ends the input while a write runs. In Rust it reads a flag |
| "the relay reaches the chat endpoint and its writes ask the chat" | Plays the lines of a client, and checks progress too |
| "unmonitored resource calls forward arguments and result" | Calls through the catalog |

Four tests of `src/http.rs` check the functions that decide, as in Rust. The tests in `tests/http.rs` use a plain
client on a real socket, as in Rust.

Dropped: `the_official_client_works_in_both_lifecycles`. It uses the client of the Rust SDK, and Blood has no
official one. The TypeScript clients `@modelcontextprotocol/sdk` 1.32.3 and `@modelcontextprotocol/client` 2.6.0
were run by hand against `apps/mcp-fixture`, in both lifecycles, over standard input and output, HTTP and the relay.

The chain from the chat engine to a tool was run once by hand: `agent.run` started a scripted ACP agent, which got
the endpoint in `session/new`, connected with `@modelcontextprotocol/client` 2.6.0, and called a write that a card
allowed and one that a card refused.
