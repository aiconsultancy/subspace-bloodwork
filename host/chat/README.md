# chat

One conversation with a local agent, as a Space. Port of the parts of the Rust crate
`subspace-chat` that one tab with an ACP agent needs. [docs/chat.md](../../docs/chat.md) says how to
use it, how fast it is, and how to check it with a real agent.

```blood
chat.with_line(agent.AcpSetup { config, version }) { line =>
    shell.run_attended(app, store, .Some(line.news())) { mut spaces, scene =>
        let msgs = line.attend(mut spaces.chat, scene)
        [SpaceMsg.Chat(m.clone()) for m in msgs]
    }
}?
```

| File | Holds |
| --- | --- |
| `panel.blood` | The state of the conversation and each rule for it. No effects |
| `transcript.blood` | How streamed text and complete rows become the rows on screen |
| `reply.blood` | Markdown as blocks. A finished block is read one time |
| `sight.blood` | Which parts of a long text are drawn, and how much of a request is out of view |
| `request.blood` | An approval request as pieces to draw |
| `view.blood` | The panel as a `dashboard.Space` |
| `card_view.blood` | The approval card |
| `line.blood` | The engine on its own task, and the messages between it and the panel |

`demo.main` puts `provide { std.sys.Env.Snapshot }` around `with_line`, because the engine reads the
environment on its own task.

There is no timer. `line.news()` is a file descriptor that becomes readable when the engine has events; the window
watches it. One `agent.Bell` serves the window for its whole life, also after Reconnect.

## Approvals

The card shows all that the engine passes on: the title, file changes line by line, each argument with nested lists and
objects, other text, and paths. A read, a write and a delete of one file can have the same text. So the card also shows
the first title of the call, which is the name of the tool in OpenCode, and the name and the kind of the tool that the
agent sent with the request. All three are claims of the agent. They never make a request possible that is not complete.
When there is none of them, the card says that the tool is not known.

The row of the call keeps the request and the answer. The engine cuts the arguments of a row at 120 characters, so only
the kept request shows later what ran. A request without a call gets a row of its own, and so does a request that comes
after the turn for a call of that turn.

What the person can trust:

- Only a press on an answer of the card allows an action. No other message, timer or event does. A window that
  closes, an engine that stops, Stop, and the end of a turn refuse what waits.
- A no comes first and works at once. A card never takes the focus. Enter in the message field does not answer it.
- **Allow once** works 0.7 seconds after the card comes on screen. A card that waits behind another one starts its
  wait when it is the visible one.
- **Always allow…** looks different, says that it is not only for this time, and does nothing by itself. It opens a
  question with *Back* and *Yes, always allow*, which again waits 0.7 seconds.
- Each answer shows the words of the agent beside the words of the app. The words of the app come from the kind of
  the answer, so an agent cannot present a standing yes as "Allow once".
- A request that is not complete can only be denied. The engine checks this too.
- A request that is still open when the turn ends is refused, and the chat says so.
- A call that an agent did although nobody allowed it says *Done without your permission*, in red.

What the text shows:

- The words of the app and the text of the agent have different places. A name, a value or a line of a file cannot
  leave its place, also not with spaces or line breaks.
- A line under the text always says if there is more, and about how many lines. Before the panel measured the text, the
  line says that there can be more.
- A character that does not show, white space that is not a plain space, and a mark that turns the direction of text
  appear as codes, such as `\u{202e}`. A tab is an arrow. Line breaks of a value stay line breaks.
- A note says what a text cannot show: an empty text, white space at its end, a text that reads like a number, a
  missing line break at the end of a file, one line that goes on in the next piece.
- A run of more than eight unchanged lines is folded, with its length on the button that shows it.
- When a secret is masked, the card says so. In a file change, a masked line that looks the same before and after is
  marked *Can differ*.
- When the agent sent only a title, the card says that there are no details.

The card cannot know if the agent does only what it says. Allow also works before the person scrolled to the end; the
line about the rest is then yellow.

## Differences from Rust

- The panel is a Space in the switcher. In Rust it is a side panel with a width that the person changes.
- There is one chat. When the engine restores several tabs, the panel shows the active one and closes the
  others in the engine. They stay in the library of the engine.
- The panel says when a request expired or was withdrawn, when a yes came too late, and when the engine dropped the
  chat because its agent ended. Rust has no such events.
- The status line says when the engine replaces an agent that did not stop. Rust has no such event.
- A call that was denied, refused or stopped says that. In Rust it is a failure.
- Reconnect opens the conversation of an agent that ended again. In Rust it is gone from the tabs. When the session does
  not open, the next Reconnect starts a new chat.
- The panel sends `Activate` when a chat is ready, so that the engine saves its tabs. Without it, a start without a
  message loses the chat, as in Rust.
- `row_detail` shows the arguments of a row also when they only contain the word of the title, as `edited` contains
  `edit`. `ToolCall.shown_detail`, as in Rust, hides them.
- A message that the engine refuses goes back to the field.
- A tool call finds its row by the id of the row, not by its `call_id`. An agent that replaced another one can use the
  same `call_id` again, and would then change an old row.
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
