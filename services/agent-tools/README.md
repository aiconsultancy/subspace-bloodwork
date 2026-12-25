# agent-tools

The agent tools that a board advertises: their specification, their schema, the approval of writes,
and the shared tools for help, search and web pages. Chat and the MCP server list and call the same
tools. Port of the Rust crate `subspace-agent-tools`.

> **Warning.** `web_read` uses TLS from Blood's `pkg/tls`, which is early pre-alpha and unaudited. Do
> not rely on it in production.

## Tools are layers

Blood has no trait objects, so `Tools` is a service. A board adds its tools with a layer that lists
them after the layers below, and passes on each name that is not its own:

```blood
pub layer AgentTools: agent_tools.Tools needs { agent_tools.Tools, agent_tools.CallMonitor, Client } {
    fn specs() -> Vec<agent_tools.ToolSpec> { agent_tools.listed(agent_tools.Tools.specs(), [read_spec()]) }
    fn call(name: str, invocation: agent_tools.Invocation) -> std.json.Value fails { agent_tools.Error } {
        if name != "notes_read" { return agent_tools.Tools.call(name, invocation)? }
        agent_tools.read_call<Request>(invocation, { request => answer(request)? })?
    }
}
```

The program stacks the layers in the order of the list:

```blood
provide { Tools.None, notes.AgentTools, Tools.Only(active), Tools.Help(docs), Tools.Search(active, permitted), Tools.Web } {
    let catalog = Catalog.current()?
}
```

| Layer | Adds |
| --- | --- |
| `Tools.None` | Nothing; the lowest layer |
| `Tools.Only(boards)` | Hides the tools of other boards. They cannot be called either |
| `Tools.Help(docs)` | `board_help`, when a board has a document |
| `Tools.Search(selected, permitted)` | `search_content`, `read_search_result`, `related_items` |
| `Tools.Web` | `web_read`, when a board below has a tool |
| `Tools.WebSearch(configured)` | `web_search`, when `configured` names the supplied provider |

A consumer takes a `Catalog`, and calls tools with `Catalog.call`. It refuses each name that the
catalog does not list.

## Writes

`write_batch` decodes 1 to 20 operations, validates them, reads each target, asks for one approval
with a preview of every body, and runs each operation once in order. It never retries.

- `Catalog.new` refuses a write tool that does not require approval for each call.
- An approval belongs to one call. `Approval.approve_in_app` answers no unless a layer asks in the app.
- A preview with credential-like text is refused before a surface sees it.
- `deny_unknown_fields` on the operation type is what refuses unknown fields. The type of the board
  must have it.

## Differences from Rust

- `Invocation` carries a `CallId` and a `Caller` in place of the approval and the monitor. The services
  `Approval` and `CallMonitor` get them with each question, because a Blood service operation cannot
  take a service.
- `Approval.Unattended` refuses a call from a chat. In Rust it approves every call. A chat has its own
  approval card, so such a call came the wrong way.
- `ToolEnvironment` and `ToolHost` have no counterpart. A layer names what it needs, and a tool that
  only the running app can serve is a layer that only the app provides.
- `ToolSpec.owner` names the board of a tool. In Rust the catalog of each board has that role.
- `WriteTool` and `ReadTool` are the functions `write_batch` and `read_call`.
- Errors are the closed enum `Error`. `message()` gives the Rust text, except for arguments that do not
  decode: the text says the field and the kind of value, and does not repeat the value.
- The name of an unknown search argument is cut to 64 bytes in its error. In Rust it has no limit.
- `Refresher` closes with `close`. It uses `std.sync.SingleFlight`.
- `web_read` reads one page at a time. `WebReader.Live` holds the rate limit, so provide it once.
- A help image is a value with its bytes. Blood has no `include_bytes!`.
- `fixture` replaces the `test-support` feature. Its credentials are gone, because no tool here reads a
  credential.

## Tests

Each of the 46 Rust tests has a test of the same name.

- "catalog check names an action removed from documentation" has a title before the heading `## Tools`. The
  Rust test starts with that heading, which the search for a section does not find, so it compares an
  empty table. As in Rust, a heading on the first line is not found.

- "two concurrent refreshes of the same target share one fetch" and "a failed leader run is shared with
  its followers" wait 100 ms for the second caller to join. Rust counts the callers that wait.
- "unknown inputs cannot supply a database or account scope" checks an app without an index by the
  absence of the search layer.
- "sensitive writes refuse unattended approval but accept manual decisions" counts two previews with one
  recorder for both manual answers. Rust uses one recorder for each.
