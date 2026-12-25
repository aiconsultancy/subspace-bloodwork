# The Space contract

A *Space* is one view in the app's switcher. The *shell* is the part of the app
that holds the Spaces: the window, the switcher, the command palette, Settings
and toasts. This page tells you how a Space and the shell work together, and
why the design is different from the Rust source.

| Package | Path | Contents |
| --- | --- | --- |
| `dashboard` | `board-kit/dashboard` | The contract, the product themes and the shared controls |
| `shell` | `host/app` | The shell |
| `chat` | `host/chat` | A conversation with a local agent, as a Space. See [chat.md](chat.md) |
| `demo` | `apps/demo` | A small app with Spaces of test data, the component gallery and the chat |

## The design

In the source, a `Dashboard` is a GPUI entity. It holds focus handles, emits
events through a context, and gives the shell callbacks that capture the
entity. Blood's `ui` package has no entities. A program is a state value, a
`draw` function and an `on` function that receives messages.

The port uses this model in each part of the contract:

- **A Space is a plain value.** It has its own state type and its own message
  type. It does not know the shell.
- **The shell gives a Space data, and the Space answers with data.** The shell
  sends a `Signal`. The Space puts effects and events in an `Outbox`.
- **A callback becomes a message.** A palette command and a toast action each
  hold a message of the Space. The shell sends it back when the person chooses
  the command.
- **The compiler checks the composition.** Each app has one enum with a
  variant for each Space. A Space cannot receive the message of another Space.

```text
             Signal, Msg                      Msg<M>
  shell ───────────────────▶ Space    ui ────────────────▶ shell
        ◀───────────────────                ◀─────────────
          Outbox: cmds, events                 view, cmds
          Facts, Offers
```

## A Space

Implement `dashboard.Space<Msg>` for the state type.

| Method | Required | Source equivalent |
| --- | --- | --- |
| `info()` | yes | `ID`, `TITLE`, `DESCRIPTION`, `ICON` |
| `view(s, tokens, mut v)` | yes | `Render` |
| `on(mut s, msg, mut out)` | yes | `cx.listener` callbacks and actions |
| `reload(mut s, mut out)` | yes | `reload` |
| `signal(mut s, sig, mut out)` | no | `activate`, `deactivate`, `covered`, `open_search_result` |
| `facts(s)` | no | `badge`, `status`, `busy`, `window_title` |
| `offers(s)` | no | `commands`, `search` |

`info` has no `self` parameter, so the shell reads it without a Space value, as
the source's associated constants allow.

```blood
pub enum CountMsg { Add }
pub struct Counter { n: u64 = 0 }

impl dashboard.Space<CountMsg> for Counter {
    fn info() -> dashboard.Info { dashboard.Info { id: "counter", title: "Counter" } }
    fn view(s: Self, t: dashboard.Tokens, mut v: ui.View<CountMsg>) {
        dashboard.button(mut v, "add", "Add to ${s.n}", .Primary, t, .Add)
    }
    fn on(mut s: Self, move msg: CountMsg, mut out: dashboard.Outbox<CountMsg>) { s.n += 1 }
    fn reload(mut s: Self, mut out: dashboard.Outbox<CountMsg>) { s.n = 0 }
}
```

### Events

A Space asks the shell for something with `out.events`:

| Event | The shell |
| --- | --- |
| `Toast` | shows the text for 4 seconds, or for 8 seconds when it is an error or has an action |
| `OpenPalette` | opens the palette with commands and items, or with items only |
| `Opened` | adds the item to the recent items of the palette |
| `Navigate` | shows another Space and opens an item in it |
| `Copy` | puts the text on the clipboard |
| `Reveal` | scrolls until a control is in view, then gives it the focus |
| `Page` | moves a scroll container by one page |
| `Follow` | keeps the end of a scroll container in view while it grows, until the person scrolls up |

`out.cmds` holds `ui` effects, such as a timer or a focus change. The shell
drops `Quit` and `Fullscreen` from a Space, because the shell owns the window.

Use `dashboard.space_root(id)` to make the view id of a control for a focus
effect.

## Registration

An app lists its Spaces in a struct and implements `dashboard.SpaceSet` for it.
Blood has no trait objects, so the app matches on the index of the Space. Each
arm is one call to a helper: `mount`, `forward`, `tell` or `offers`. See
`apps/demo/main.blood`.

`shell.App.new` takes a `product.Product`, the Spaces and the saved choices. The
product decides which Spaces the app has, their order, and which are on. The
choices can change the order and turn a Space on or off, but cannot add one.
`App.new` refuses an id that is not lower-case letters, digits and hyphens, a
duplicate id, a missing title, and a board of the product that has no Space.

## The shell

`shell.App<S, M>` is the state and `shell.Msg<M>` is the message type. `shell.draw`
and `shell.update` are ordinary functions, so a test can run the full app
without a window. `shell.run` opens the window and serves the files through
`shell.Store`: `Store.system().load()` gives the saved choices for `App.new` and
`App.restore`. `shell.run_attended` also watches a file descriptor and calls the app after each
turn. The app can then give a Space the events of work on another task, as `chat` does.

Settings saves to `config.json` and `state.json` in the folders of the product. When
`config.json` changed after Settings opened, the save is refused, the dialog shows
the reason, and the choices stay in the dialog. `Store.memory()` has no files.

| Key on Linux | Key on macOS | Action |
| --- | --- | --- |
| Ctrl+Shift+K | Cmd+K | Open the palette |
| / | / | Search the items of the Space |
| Ctrl+Shift+R | Cmd+R | Reload the Space |
| Ctrl+Shift+, | Cmd+, | Open Settings |
| Ctrl+1 to 9, F1 to F12 | Cmd+1 to 9, F1 to F12 | Show a Space |
| Page Down, Page Up | Page Down, Page Up | Scroll by one page |
| Esc | Esc | Close the palette or Settings |

On Linux, F11 is full screen. Tab and Shift+Tab move the focus. Enter and Space use the focused control. A
key does not reach a Space while an overlay covers it. A plain key, such as
the slash, does not leave a text field that has the focus.

Tab goes only to the controls that are in view, because `ui` 0.0.23 does not
scroll to the focus. Use Page Down first. A Space uses the event `Reveal` to
show a control that is out of view.

## Themes and tokens

`dashboard.Theme` has two themes. *Serum* is dark and *Plasma* is light. The
colours are new for this project. `dashboard.Tokens` has the same roles as the
source where the shell uses them: background, chrome, surface, line, hover,
selection, text, accent and four service tones. A test checks that text has a
contrast of 4.5:1 or more on each surface.

Each control has a button with its name, and its content is decorative. So a
screen reader reads one name, one role and one state. The id of the button is
`dashboard.action_id(control)`.

`ui.kit` accepts only its own dark and light palettes, so its controls cannot
use the product accent. `dashboard` has its own versions of the controls that
the shell needs. `Theme.kit()` gives the `ui.kit` theme with the same mode for
the other controls.

## Not ported yet

| Source | What it needs |
| --- | --- |
| `Return`, `arrived_from`, `return_to` | A last-view record in the shell |
| `Chat` requests, `agent_context`, `agent_tools` | A Space that has tools, and `mcp_server.ChatTools` |
| `ConfigChanged`, a control for the order of the Spaces | A message to each Space, and dragging in the switcher |
| `contracts` | The broker, on the `contracts` package |
| `settings`, `settings_editor`, `connection_settings` | Settings pages that a Space supplies |
| `prepare_to_leave`, `quit_warnings` | A confirmation dialog in the shell |
| `docks`, `toggle_dock`, `render_toolbar` | The workspace layout |
| `find_documents`, help, notifications, artwork | Their host views |
| Overflow of the switcher | A menu for the tabs that do not fit |

The switcher measures its labels, and shows icons only when they do not fit.
When an overlay closes, the focus goes to the tab of the active Space, not to
the control that had it before. `ui` does not give a program the focused
control.
