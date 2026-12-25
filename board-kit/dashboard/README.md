# dashboard

The Space contract, the product themes and the shared controls. Port of the Rust
crate `subspace-dashboard`, module by module.
[docs/space-contract.md](../../docs/space-contract.md) explains the design.

Ported so far: the `Dashboard` trait as `Space`, the events and palette
commands, `contrast`, and parts of `tokens`, `action`, `icon_button`, `fields`,
`segmented`, `toggle` and `workspace`.

## Names

| Rust | Blood |
| --- | --- |
| `Dashboard` | `dashboard.Space` |
| `DashboardHandle` | `dashboard.SpaceSet`, which each app implements |
| `DashboardEvent`, `cx.emit` | `dashboard.Event`, `Outbox.events` |
| `PaletteCommand`, `Search` | `dashboard.Command`, `dashboard.Offers` |
| `contrast::ratio`, `ratio_on`, `ratio_over` | the same names in `dashboard.contrast` |
| `action::action_button`, `icon_button::IconButton` | `dashboard.button`, `dashboard.icon_button` |
| `segmented::control`, `toggle::toggle_row` | `dashboard.choice`, `dashboard.toggle_row` |
| `workspace::Navigator`, `NavRow` | `dashboard.navigator`, `dashboard.nav_row` |

## Differences from Rust

- A Space is a value with its own message type, not an entity. A callback in the
  source is a message here.
- The themes *Serum* and *Plasma* and their colours are new. The One Dark
  palette is not in this port, because this project has its own identity.
- `contrast.parse` reads `#` colours, `black` and `white`, with an opacity in
  percent. It does not read the Tailwind colour names of GPUI Kit.
- `Density` has two values, not the table of density tokens.
- `Event.Page` is new, for a button that moves a scroll container.
- `Intent.Danger` is new, for an action with a lasting effect.
- `Event.Follow` is new. A Space here cannot hold a scroll handle, so the shell keeps
  the end of a growing container in view.
- `button_off` is new: a button that does nothing yet, which `ui` cannot draw.
- The icons are canvas strokes made for this project. `board-kit/lucide` is not
  ported.
- The key contexts of GPUI do not exist in `ui`. A focused text field takes a
  plain key before the shell does, and a modal overlay hides the keys below it.
  So `view_keys` and `app_keys` have no equivalent.
