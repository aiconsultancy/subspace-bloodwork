# shell

The app shell: the Space switcher, the active Space, the command palette,
Settings and toasts. Port of the Rust crate `subspace-shell`, module by module.
[docs/space-contract.md](../../docs/space-contract.md) explains the design and
lists the keys. [apps/demo](../../apps/demo) is a complete app.

```sh
blood run demo.main -- --open palette
```

Ported so far: the selection rules of `registry`, the section rules of
`palette`, the window title, the toasts, the app keys, `capture`, and a Settings
dialog that saves the appearance, the choice of Spaces and the chat engine. [docs/capture.md](../../docs/capture.md) explains the capture.

## Differences from Rust

- `update` cannot reach a file. It puts a `Request` in `App.requests`, and `run`
  gives it to `Store` and sends the `Reply` back. The open `config.json` can hold a
  token, so it stays in `Store`. No token is shown, and no secret is written.
- Settings saves the choice of Spaces and the chat engine in `config.json`, and the
  theme and the row spacing in `state.json`. It writes `config.json` only when one of
  the first two changed. Without a change to chat, it changes only the `boards` object. The order of the Spaces is read, but there
  is no control to change it.
- The theme uses the key of the source, `appearance.theme`. The row spacing uses the
  new key `appearance.row-spacing`, because `board.jig` holds density tokens that
  this port does not have.
- The appearance save reads `state.json` again and sets two keys. The source writes
  the values that it read at the start, which can undo a change of another process.
- The question about unsaved choices is in the foot of the dialog, not in a second
  dialog.
- A change of Spaces applies at once, so no message asks for a restart. The message
  for a partial save has no "and need a restart".
- The ported Settings tests use the switch of a Space and the theme, because the
  switches for automatic refresh and for the question before quitting are not
  ported. "board choices resolve product defaults and preserve untouched overrides"
  has no assertions on `initial_enabled` and `initial_explicit`: a `SpaceChoice` holds
  only a choice that changed.
- The page *Chat* offers Off and ACP. A saved Copilot or Pi choice shows as Off, with a
  message, and stays in the file until the person chooses ACP. The source does this for
  Copilot only, because its build always has Pi. The page *Experiments* has only ACP
  chat. "unchanged chat engine does not block saving other settings" has no assertion
  for a change to Pi, which this page cannot make.
- `App.new` fails when every Space is off. In the source, Settings refuses such a
  choice, and Settings here keeps the last Space on.
- F11 does not show the eleventh Space on Linux. The Linux host of `ui` uses it
  for full screen.
- After an overlay closes, the focus goes to the tab of the active Space. `ui`
  does not tell a program which control had the focus.
- `capture` does the work of the capture build in another way. It draws offscreen
  through `ui` and counts time in frames, where the source draws real windows, on
  a private X server on Linux. The step names are the same for keys, text,
  points, the wheel, resizing, waiting and shots. `film` is new. The steps for
  actions, links, the right button, drags, dropped files and the updater are not
  ported.
- The palette has no second list, such as the sprint picker, and no wrap command.
