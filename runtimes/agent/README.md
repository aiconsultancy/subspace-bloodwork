# agent

Local chat with an agent that speaks the Agent Client Protocol (ACP), such as OpenCode, Claude Code or
Codex. No user interface. Port of a part of the Rust crate `subspace-agent`.

This package has the interface between a chat panel and the engine. The ACP engine itself is not here yet.

## Use

```blood
agent.check_engine(config)?                     // refuses an engine that this build does not have
let (handle, link) = agent.connect(.Acp)        // the panel's end and the engine's end
handle.send(.OpenChat { chat: ChatId { raw: 1 }, session: .None, preferences: .None })?
for event in handle.take_events() { .. }        // call it on each frame or timer tick
handle.close()                                  // the last handle ends the engine
```

- The panel numbers its tabs with `ChatId`. The runtime only answers for those ids, and for the ids in
  `Event.Restore`.
- `send` does not wait. It fails when the runtime stopped, and says why, or when 64 commands wait.
- `take_events` returns what waits, in order. At most 256 events wait. Streamed text (`ChatEvent.Delta`)
  can be lost when the queue is full; the complete row follows as `ChatEvent.Entry`.
- A row replaces the earlier row with the same `id`.
- Every text is redacted before it waits. A word that still arrives is held back, so that a token in two
  pieces is not shown.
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

## Differences from Rust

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

Deferred with Pi: `disabled_pi_is_rejected_before_workspace_or_process_startup` and
`pi_gate_guidance_follows_the_feature_lifecycle`.
