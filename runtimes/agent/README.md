# agent

Local chat with an agent that speaks the Agent Client Protocol (ACP), such as OpenCode, Claude Code or
Codex. No user interface. Port of a part of the Rust crate `subspace-agent`.

This package has the ACP engine and the interface between it and a chat panel. `host/chat` is the panel.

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
- A panel does not need a timer to look for events: see [Wake a window](#wake-a-window).
- Every text is redacted before it waits. A word that still arrives is held back, so that a token in two
  pieces is not shown.
- `Handle.attach_file` makes a private copy of a text file, and `Handle.read_attachment_image` reads an image.
  Both refuse links, and paths or text that look like credentials.
- A test of the panel uses both ends: `link.with_events { queue => queue.push(..) }` and
  `link.next_command()`.

## Wake a window

`Bell` is a file descriptor that becomes readable when events wait. A window can watch it with `Shell.fd` of `ui.app`:

```blood
let bell = agent.Bell.open()?                   // one for the window; it can serve one engine after another
scope {
    let ringing = fork { link.ring(bell) }      // beside `agent.run`; it ends with the engine or the last handle
    agent.run(link, setup, finder)
    ringing.join_ok()
}
// In the window: `sh.fd(bell.fd(), Msg.Heard)`, and for that message:
bell.hush()                                     // first this, so that a later event rings again
for event in handle.take_events() { .. }
```

It rings one time for all events that wait, and one time when the engine stops. The tests watch the descriptor with
`std.sys.Poll`. `host/chat` uses it in the window of the demo.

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
- An agent asks before a write on an approval card. See [Approvals](#approvals).
- Subspace offers an agent no file and no terminal access. Such a request gets an error.
- Stop waits 3 seconds. An agent that did not stop is replaced, and the chat goes on in the new process.
- An agent has 2 minutes to start.
- `run` masks these credentials in every event: the GitHub token of the config file, the service tokens and
  model provider keys in the environment, and the values in `chat.acp.env` whose name says that they are secret.

## Approvals

`ChatEvent.Approval { request }` puts an `ApprovalRequest` on a card:

| Field | Holds |
| --- | --- |
| `request_id` | The id for the answer |
| `call_id` | The tool call, as in `ToolCall.call_id`. Absent for a tool of the app |
| `summary` | Who asks, and the whole title of the agent, with its line breaks and hidden characters |
| `tool_name`, `tool_kind` | The name and the kind of the tool, such as `shell` and `execute`, when the agent sent them. A claim that nothing checks |
| `parts` | All arguments (compact JSON), file changes with the old and the new text, other text, paths, and content of any other kind as JSON |
| `is_complete` | False when something is missing. Show no way to allow it |
| `is_masked` | True when `[redacted]` stands for a token or a secret in this request |
| `options` | The answers of the agent, with its own names: allow or reject, once or always |

- `tool_name` and `tool_kind` never count for `is_complete`. A request that has nothing else is not complete.
- `ApprovalPart.text()` gives a part as one text, for a panel that has no view of its own for it.
- The text of the agent can imitate a card, change the direction of text or contain line breaks. The panel must make
  hidden characters visible, and must keep the text of the agent apart from its own.
- An ACP request can repeat only the id of a tool call. The card then shows what the agent sent for that call before.
- A request has at most 256 KiB of text, 64 parts and 64 options. Above that the text is cut, and `is_complete` is
  false. It is also false when the agent says nothing at all about the call. With empty `parts` and a title, the
  title is all that the agent sent.
- The runtime checks this too: a yes to a request that is not complete is a no.

`Command.Approve` answers for this one time. When the agent offers no one-time yes, it is a no, and the chat gets an
error. `ApprovalRequest.can_allow_once()` tells the panel before. `Command.Choose { request_id, option }` gives the
answer at that place in `options`. Use it for a standing yes, when the person pressed a button with that name.

A card waits 5 minutes. When it ends without an answer of the person, it was refused, and
`ChatEvent.ApprovalClosed { request_id, reason }` comes: `Expired`, or `Withdrawn` when the turn was stopped or its
agent or chat ended. At most 16 requests of agents and 16 tool calls of the app wait. A request whose title or first
arguments (the line that Rust shows) look like a credential is refused without a card, as in Rust.

`ChatEvent.Ended` says that the runtime dropped a chat, because its agent ended or did not start. An error with the
reason comes before it, and `TurnDone` after it. `Command.OpenChat` with the saved session opens the chat again.

`ChatEvent.Replacing` says that an agent did not stop in time and that the runtime starts another one for the chat.
`Ready` or an `Error` follows. A message that is sent before that waits.

## After a turn

An agent can go on when its turn is over, for example with a background subagent. Requests for permission come through
at any time. Everything else comes as `ChatEvent.Entry`, and never as a `Delta`, so that no turn seems to run:

- Text goes into one new row. The row comes 0.25 seconds after the first piece and grows with later ones, because such
  text has no end mark.
- A tool call that starts now has its own row, and later updates go into it.
- A report about a call of a finished turn does not change the row of that call, and nothing in it reaches a card. It
  gets a new row, `After the turn: <title>`, with the title that the call had. A report that only says that the call
  still runs is left out.
- When the next turn starts, these rows are finished too.

What an agent sends before its chat is ready is lost. An update that comes while a later turn runs still goes into the
row of its call, as in Rust.

## Differences from Rust

- An approval card shows the whole request. Rust cuts the title and the arguments at 120 characters each, and leaves
  out lists, objects, file changes and paths, without a word to the person.
- A yes is only for one time. In Rust a yes becomes `allow_always` when the agent offers no `allow_once`, and the card
  does not say so. A no can still become `reject_always`, as in Rust, because it runs nothing.
- What an agent sends after its turn shows. Rust drops it until the conversation is loaded again.
- `ApprovalClosed`, `Ended` and `Replacing` are new. In Rust the panel is not told.
- The error of an agent that ended without a word says to reconnect. In Rust it says to restart Subspace.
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

- "approval answers pick one time options first" also checks that a yes never picks the lasting option.
- "a command to a stopped runtime repeats the failure that stopped it" names the ACP agent, not Copilot.
- "flooded deltas cannot displace approvals or final events" also fills the queue with separate events. In
  Rust the 1000 pieces join into a few events.
- The ACP tests use a scripted agent in memory and a test clock. Rust runs a shell script. One test here starts
  a real shell script: "an agent process answers and ends with the last handle".

158 of the 245 Rust tests are not here: 119 for Copilot, 30 for Pi and 9 for canvases.

Deferred with Pi, in shared files: `disabled_pi_is_rejected_before_workspace_or_process_startup` and
`pi_gate_guidance_follows_the_feature_lifecycle`.
