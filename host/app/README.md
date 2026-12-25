# shell

The app shell: the Space switcher, the active Space, the command palette,
Settings and toasts. Port of the Rust crate `subspace-shell`, module by module.
[docs/space-contract.md](../../docs/space-contract.md) explains the design and
lists the keys. [apps/demo](../../apps/demo) is a complete app.

```sh
blood run demo.main -- --open palette
```

Ported so far: the selection rules of `registry`, the section rules of
`palette`, the window title, the toasts, the app keys, `capture` and a first
Settings dialog. [docs/capture.md](../../docs/capture.md) explains the capture.

## Differences from Rust

- `shell.Choices` holds the saved order and the enabled Spaces, because the
  configuration of `core` is not ported. The app does not save it.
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
