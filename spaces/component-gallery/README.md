# component-gallery-board

A developer Space that lists each component of the source and says what this
port has for it. Port of the Rust crate `subspace-component-gallery-board`,
module by module. Each sample calls the public function that a Space calls, with
fixture values. The gallery reads no configuration and starts no network work.

```sh
blood run demo.main -- --space component-gallery
blood run demo.main -- --space component-gallery --item secret::secret_field
```

## State of the components

| State | Meaning | Subspace | Shell | GPUI Kit | All |
| --- | --- | --- | --- | --- | --- |
| In ui.kit | `ui.kit` has a widget for it | 18 | 0 | 26 | 44 |
| In ui | A `ui` view function or type does it | 0 | 0 | 9 | 9 |
| Ported | `dashboard` or `shell` has it; the note says what is missing | 12 | 6 | 3 | 21 |
| To port | `ui` has what the port needs | 72 | 4 | 42 | 118 |
| Blocked | `ui` 0.0.23 or this repository does not have what it needs | 9 | 5 | 4 | 18 |
| All | | 111 | 15 | 84 | 210 |

A state is a judgement from the documentation and the source of `ui` 0.0.23, not
a test of each component. The 42 components with a live sample are tested: the
test draws each one.

### What blocks the 18 components

| Missing | Components |
| --- | --- |
| Two styles in one paragraph, and text selection outside a field | `rich::plain_text`, `rich::rich_text`, `TextView`, `markdown_editor::MarkdownField`, `comment_thread::CommentRow`, `shell::help` |
| A crate that is not ported | `shell::chat_panel`, `shell::chat_canvas`, `shell::report_issue`, `shell::search_view` |
| A masked text field | `secret::secret_field` |
| The right mouse button on Linux | `row_menu::RowMenu` |
| Dropped files on Linux | `chat_input::file_drop::target` |
| File dialogs on Linux | `fields::path_input` |
| External textures on Linux | `gpu_view::GpuView` |
| Not used by the source | `SpeechButton`, `TitleBar`, `NativeMenu` |

Change `mapping`, `blood` and `note` in `items.blood` in the pull request that
ports a component, and update the table.

## Differences from Rust

- A card shows the state of the component in this port. The filter by state is
  new.
- Only components with the state *In ui.kit*, *In ui* or *Ported* have a live
  sample, and 32 of those 74 do not have one yet.
- The `used` flags come from the Rust catalogue. This repository does not read the
  Rust source to check them, so the `kit_usage` module is not ported.
- The gallery does not save the section or the "Hide unused" choice.
- A copied name shows a toast. In the source, the button shows a check mark.
- The test "item search finds every card and reveals its section" gives the
  gallery the signal that the shell sends, because the shell is not a dependency
  of a Space.
