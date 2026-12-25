# chat

One conversation with a local agent, as a Space. Port of the parts of the Rust crate
`subspace-chat` that one tab with an ACP agent needs. [docs/chat.md](../../docs/chat.md) says how to
use it, how fast it is, and how to check it with a real agent.

```blood
chat.with_line(agent.AcpSetup { config, version }) { line =>
    shell.run_attended(app, store) { mut spaces, scene =>
        let (msgs, again_ms) = line.attend(mut spaces.chat, scene)
        shell.Attention { msgs: [SpaceMsg.Chat(m.clone()) for m in msgs], again_ms }
    }
}
```

| File | Holds |
| --- | --- |
| `panel.blood` | The state of the conversation and each rule for it. No effects |
| `transcript.blood` | How streamed text and complete rows become the rows on screen |
| `reply.blood` | Markdown as blocks. A finished block is read one time |
| `sight.blood` | Which parts of a long transcript are drawn |
| `view.blood` | The panel as a `dashboard.Space` |
| `line.blood` | The engine on its own task, and the messages between it and the panel |

`demo.main` puts `provide { std.sys.Env.Snapshot }` around `with_line`, because the engine reads the
environment on its own task.

## Approvals

The engine sends the whole request with a flag that says if it is complete. The panel follows these rules:

- Only a press on **Allow** allows an action. No other message, timer or event does. A window that
  closes, an engine that stops, Stop, and the end of a turn refuse what waits.
- Deny comes first, and a card never takes the focus. Enter in the message field does not answer it.
- Allow works 0.7 seconds after the card appears, so a click that was meant for something else does
  nothing.
- A character that does not show, a line break, and a mark that turns the direction of text appear as
  codes, such as `\u{202e}`. The row of the tool call shows them in the same way.
- A request that is not complete, or whose agent offers no approval for one time, has no Allow.
- After five minutes the engine refuses a request, and the card goes away.

The card shows the parts of a request as plain lines, with arguments as JSON. These parts of the interface of
`runtimes/agent` are not used yet: the choices of the agent besides one yes and one no, the flag for masked text, and
the events for a card and a chat that ended. Allow also works before the person has scrolled to the end of a long
request.

## Differences from Rust

- The panel is a Space in the switcher. In Rust it is a side panel with a width that the person changes.
- There is one chat. When the engine restores several tabs, the panel shows the active one and closes the
  others in the engine. They stay in the library of the engine.
- Reconnect also shows when the engine still runs and the last turn left an error. The engine drops a chat
  whose agent ended, and sends no event that says so.
- A message that the engine refuses goes back to the field.
- A message during a turn is not sent, and the panel says why. In Rust it can steer a Copilot turn.
- A text block has one style, because a text node of `ui` has one. Bold and italic text looks like the text
  around it, inline code keeps its backticks, and a link shows its address and cannot be opened.
- The field has one line. `ui.app` gives no keys to the editor of `ui`.
- The status is a fixed text, not one of 200 phrases.
- An error of the engine shows as text. The panel with its details and Retry is not ported.

## Not ported

Deferred with Copilot and Pi: `sign_in.rs`, `copilot_only.rs` except the message for a saved choice, the
modes, and the parts of the toolbar that only Copilot has.

Left out until the open questions are settled: several tabs and the strip, the list of sessions, renaming,
attachments and context, slash commands, the choice of model and effort, usage, alerts, Retry and the details
of a failure, and native canvases (6 files, 875 lines, 3 tests).

The tools of the app are not connected. `mcp_server.ChatTools` gives them to an agent, but the Spaces
of the demo have none.

## Ported tests

11 of 187 tests have the name of a Rust test. These assertions of theirs do not apply:

| Test | Without |
| --- | --- |
| a row marks a call that never finished | The icon of the state. A word shows it here |
| ready leaves a running turn running | The start time of the turn, which the panel does not keep |
| every end clears the open requests | Whether the end alerts. There are no alerts |
| resolving one callback preserves other pending requests | The second request is an approval. An ACP agent asks no questions here |
| reasoning deltas stream into one thinking row | The duration, which ACP does not send |
| opening chat while off shows setup guidance without starting a runtime | The buttons for a new tab and Reconnect. "chat that is off shows why, and no message field" looks at the window |
| a saved copilot choice follows whether the build includes copilot | The build with Copilot. The test also covers Pi |
| acp chat is named after its agent | The name of the Copilot engine and its capabilities |
