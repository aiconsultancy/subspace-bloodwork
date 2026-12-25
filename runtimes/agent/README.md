# agent

Local chat with an agent that speaks the Agent Client Protocol (ACP), such as OpenCode, Claude Code or
Codex. No user interface. Port of a part of the Rust crate `subspace-agent`.

This package has the ACP engine and the interface between it and a chat panel. No app in this repository starts
it yet.

## Use

```blood
agent.check_engine(config)?                     // refuses an engine that this build does not have
let (handle, link) = agent.connect(.Acp)        // the panel's end and the engine's end
scope {
    let engine = fork { agent.run(link, agent.AcpSetup { config, version }, finder) }
    // The engine opens the saved tabs, or tab 1. `Event.Restore` names them.
    let sent = try handle.send(.Chat { chat: ChatId { raw: 1 }, command: .Send { text: "Hello", context: [], images: [] } })
    for event in handle.take_events() { .. }    // call it on each frame or timer tick
    handle.close()                              // the last handle ends the engine
    engine.join_ok()
}
link.close()
```

The host provides `AgentProcesses.Live` and `ChatApprovals.Live`, and `CardApproval` as the
`agent_tools.Approval` of its tools. With `mcp_server.ChatTools` of `host/mcp` as the
`agent_tools.ChatToolServer`, agents can use the app's tools; without it they start without tools.

The environment of the system, `std.sys.SystemEnv` in `std.sys.Host`, cannot go into a task. Put
`provide { std.sys.Env.Snapshot }` around the `scope`.

- The panel numbers its tabs with `ChatId`. The runtime only answers for those ids, and for the ids in
  `Event.Restore`.
- `send` does not wait. It fails when the runtime stopped, and says why, or when 64 commands wait.
- `take_events` returns what waits, in order. At most 256 events wait. Streamed text (`ChatEvent.Delta`)
  can be lost when the queue is full; the complete row follows as `ChatEvent.Entry`.
- A row replaces the earlier row with the same `id`.
- Every text is redacted before it waits. A word that still arrives is held back, so that a token in two
  pieces is not shown.
- `Handle.attach_file` makes a private copy of a text file, and `Handle.read_attachment_image` reads an image.
  Both refuse links, and paths or text that look like credentials.
- A test of the panel uses both ends: `link.with_events { queue => queue.push(..) }` and
  `link.next_command()`.

## Only ACP

Copilot, Pi and native canvases are deferred. The interface has only what ACP and the panel need, so these
parts of the Rust interface are not here:

| Not here | Why |
| --- | --- |
| `SetAgent`, `SetMode`, `SetYolo` and their events | ACP refuses them: the agent has its own modes and rules |
| `OpenRemote`, `Answer`, `Question`, `SignInRequired`, `Failure` | Only Copilot has them |
| `CanvasOpened`, `CanvasRemembered`, `CanvasClosed` | Only Copilot opens a canvas |
| `Usage.nano_aiu`, `steering`, `seconds` of a thought, `default_effort` | ACP does not report them |

`OpenCanvas` and `CloseCanvas` stay as commands with an id. The runtime refuses them.

A config file that selects Copilot or Pi keeps its choice. `check_engine` refuses it, starts nothing, and says
that this build does not include that engine.

## The engine

`acp/engine.blood` is a plain value. Commands, records of the agents and the time go in; events and calls to
services come out. `acp/run.blood` is its one task, and each agent process has a task of its own.

- Each tab has one agent process, which works in `acp-workspace` beside the state file. At most 8 tabs are open.
- An agent asks before a write on an approval card. A card waits 5 minutes; no answer is a refusal. At most 16
  requests of agents and 16 tool calls of the app wait. One with credential-like text is refused without a card.
- Subspace offers an agent no file and no terminal access. Such a request gets an error.
- Stop waits 3 seconds. An agent that did not stop is replaced, and the chat goes on in the new process.
- An agent has 2 minutes to start.
- `run` masks these credentials in every event: the GitHub token of the config file, the service tokens and
  model provider keys in the environment, and the values in `chat.acp.env` whose name says that they are secret.

## Differences from Rust

- An agent also does not inherit `SUBSPACE_MCP_TOKEN`. Rust removes only the three GitHub tokens.
- Each agent runs in a process group of its own, and the group is killed. Rust kills only the process that it
  started, so an adapter behind `npx` can stay.
- Requests of agents and tool calls of the app have a limit of 16 each. In Rust they share one limit of 16.
- The host starts the engine in a scope of its own. In Rust `AgentHandle::start` starts a thread.
- `Handle` is given back with `close`. In Rust the last clone that is dropped stops the runtime.
- `ChatPreferences.model` replaces the model of each engine.
- An engine that this build does not have is refused by one message for both engines. The Rust messages
  that say how to turn Pi on are not here.
- A push that waits for space ends when no handle is left or its scope is cancelled, and that event is lost.
- `contains_secret` is `agent_tools.secrets.looks_like_credential`. The two Rust lists are the same.

## Tests

These Rust tests lost an assertion or changed:

- "a command to a stopped runtime repeats the failure that stopped it" names the ACP agent, not Copilot.
- "flooded deltas cannot displace approvals or final events" also fills the queue with separate events. In
  Rust the 1000 pieces join into a few events.
- The ACP tests use a scripted agent in memory and a test clock. Rust runs a shell script. One test here starts
  a real shell script: "an agent process answers and ends with the last handle".

158 of the 245 Rust tests are not here: 119 for Copilot, 30 for Pi and 9 for canvases.

Deferred with Pi, in shared files: `disabled_pi_is_rejected_before_workspace_or_process_startup` and
`pi_gate_guidance_follows_the_feature_lifecycle`.
