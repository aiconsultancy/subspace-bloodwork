# Chat

The Chat Space of the demo talks to one local agent through the Agent Client Protocol (ACP). It is
experimental and off by default.

![An answer of the scripted agent, then a request that the person allows](images/chat.png)

## Try it without an agent

`demo` contains a scripted agent. It runs no command, reads no file, uses no network, and needs no account.
The app saves no settings in this mode.

```sh
blood build demo.main -o target/demo      # after docs/ui-setup.md
./target/demo --agent scripted --space chat
```

The first word of a message chooses what it does:

| Message | Effect |
| --- | --- |
| `write` | Asks to write a file, with short arguments |
| `long` | Asks to run a script of 62 lines. The last line deletes a folder |
| `nested` | Asks with lists and objects in the arguments, and a file change |
| `masked` | Asks with a made-up GitHub token in the arguments, which the engine masks |
| `title` | Asks with only the title `npm install` |
| `always` | Offers only a standing yes and a no |
| `hidden` | Asks to run a command with a line break and a mark that turns the text around |
| `huge` | Asks with 320 KB of text, which is more than the engine takes. It can only be denied |
| `fail` | A tool call that fails |
| `stream KIB MS SIZE` | Streams so many KiB in pieces of SIZE characters (24 if absent), with a pause between them |
| `wait` | Works until you press Stop |
| `ignore` | Does not react to Stop. The engine then replaces the agent |
| `crash` | The agent ends |
| anything else | A Markdown answer |

## The approval card

![A card with arguments, a file change and three answers](images/chat-card.png)

- The card shows all that the agent sent. A line under the text says if there is more below, and about how much.
- *Deny* works at once. *Allow once* works after 0.7 seconds.
- *Always allow…* gives a standing permission. It first opens a question, and you answer that with a second press.
- The text in quotation marks beside a button is what the agent calls this answer.
- A yellow line tells you what you cannot see: a masked secret, a part that is missing, or an agent that sent only
  a title.
- After five minutes without an answer, the request is refused and the chat says so.

The card shows what the agent *says* that it will do. It cannot check that the agent does only that.

## Use a real agent

> **Warning.** An agent has your rights and its own permission rules. The app shows a request only when the
> agent asks. OpenCode does not ask before most actions unless you configure it: its
> [default rules](https://opencode.ai/docs/permissions) allow them.

These steps check the app with an installed OpenCode 2. They use your account and spend tokens.

1. Sign in, if you did not do that: `opencode auth login`.
2. Make OpenCode ask. The agent works in a folder of its own, and reads its configuration there:

   ```sh
   DIR="${XDG_STATE_HOME:-$HOME/.local/state}/bloodwork-demo/acp-workspace"
   mkdir -p "$DIR" && chmod 700 "$DIR"
   cat > "$DIR/opencode.json" <<'JSON'
   {
     "$schema": "https://opencode.ai/config.json",
     "permissions": [
       { "action": "shell", "resource": "*", "effect": "ask" },
       { "action": "edit", "resource": "*", "effect": "ask" }
     ]
   }
   JSON
   ```

   Rules for one agent in your own configuration come after these and can allow more.
3. Run `./target/demo`. Open Settings with Ctrl+Shift+, and turn on *ACP agent chat* on the page
   *Experiments*. On the page *Chat*, choose *ACP agent (Experimental)* and *OpenCode*. Save.
4. Close the app and run `./target/demo --space chat`. The status line says *OpenCode is starting*, then
   *OpenCode is ready*.
5. Send `Explain in five sentences what a mutex is.` The text must arrive in pieces. Type in the field while it
   does: the letters must appear at once.
6. Send `Run the shell command: date`. A card must show the command as an argument, and three answers with the words
   of OpenCode beside them: *Reject*, *Allow once* and *Always allow*. Press **Deny**. The agent must say that it did
   not run it.
7. Send the same message again and press **Allow once**. The tool row must become *Done*, and its details must show
   the date. Send it one more time: OpenCode must ask again.
8. Press **Always allow…** on that card. A question must open, and nothing may run yet. Press **Back**, then **Deny**.
   Do not confirm a standing yes in this check: OpenCode saves it for the folder.
9. Send `Create the file notes.txt with 60 numbered lines, then change line 30.` Each card must show a file change. The
   first one has more text than fits: the line under the text must say *More below*, and *This is the end of the
   request* when you scrolled down. The second one must show one removed and one added line.
10. Compare the card with what happened. The command, the path and the lines in the tool row must be those of the
    card. If a card says that it is not complete, or that the agent sent only a title, write down for which action.
11. Send `Run the shell command: sleep 60`, allow it once, and press **Stop**. The turn must end in a few seconds.
12. Send `Run the shell command: date`, and close the window while the card is open. Then
    `pgrep -af 'opencode acp'` must show no process of the app. Start the app again: the conversation must come
    back, and the command must not have run.
13. End the agent from another terminal with `pkill -f 'opencode acp'`, if no other program uses it. The status line
    must say *OpenCode is not running*. Press **Reconnect**: it must become ready again.
14. Start the app with an empty path: `env PATH=/nonexistent ./target/demo --space chat`. It must say that
    OpenCode was not found.

To undo the check, choose *Off* on the page *Chat* and remove `opencode.json` from the folder in step 2.

## Does the window stay responsive?

Yes, at any speed that a real agent reaches. While an agent streams 300 KB each second, the window draws 60 frames
each second, and a typed letter is drawn within one or two frames. A flood of megabytes each second slows it down.

Each run types 77 keys, one each 120 ms. *Input delay* is the time from the key that the test program sends to
the next frame that the app gives to the compositor. *Frame time* is the time between two such frames. The load
average of the computer was 6 to 10 on 16 threads.

| Run | Input delay p50 / p95 / max | Frame time p50 / p95 / max |
| --- | --- | --- |
| Nothing streams | 1.0 / 1.1 / 3.9 ms | one frame for each key |
| 24 characters each 5 ms (`stream 100 5`) | 9.5 / 17.2 / 17.6 ms | 16.7 / 16.8 / 17.8 ms |
| 370 characters each millisecond (`stream 8000 1 370`) | 9.3 / 16.8 / 17.2 ms | 16.7 / 16.8 / 18.0 ms |
| 40 MB as fast as the agent can (`stream 40000 0`) | 30 / 87 / 188 ms | 52 / 121 / 193 ms |
| 400 KiB in the transcript, nothing streams | 1.4 / 1.8 / 2.1 ms | one frame for each key |
| 4000 KiB in the transcript, nothing streams | 5.2 / 9.7 / 13.7 ms | one frame for each key |
| A card with 256 KiB of text is open | 10.1 / 14.0 / 16.7 ms | one frame for each key |

`stream 100 5` was done 13 times. One time, a frame came 127 ms after the one before it, and
the reason is not known. In the 12 other runs the longest time was 24 ms.

Four things make this possible:

- The engine runs on its own task. It wakes the window when events wait, and the window has no timer. An idle chat
  uses no processor time that can be measured in five seconds.
- The engine adds each piece of text in place. Before, it copied the whole message for each piece, and 4000 KiB took
  22 to 40 seconds with a full processor core. Now they arrive in about one second.
- The panel takes at most 64 KiB of streamed text in one turn. Without this limit, the faster engine made the window
  wait for up to 1.3 seconds in the run with 40 MB, and the app used 1.5 GB. Now it uses 0.4 GB.
- The window draws only the parts of the transcript, and of a request, near it. `ui` lays out and paints each
  node of a scroll container, also far outside the window. With all parts, a transcript of 400 KiB had an input delay
  of 32.9 / 53.7 / 62.6 ms.

What the numbers do not say:

- They do not include the display, which adds up to one refresh.
- They come from one computer: AMD Ryzen 7 H 255 with its Radeon 780M, and a compositor (Hyprland) without a
  screen, at 1280 by 800 and 60 Hz.
- A frame gets slower with the length of the transcript, because each part that is not drawn is still an empty box.

To measure again, run the app and `wtype` with `WAYLAND_DEBUG=1` in a compositor of its own, and compare the
times of `zwp_virtual_keyboard_v1.key` and the next `wl_surface.commit`.

## Is an answer easy to read?

Mostly. Headings, lists, code blocks, tables and quotes look right. Inside a paragraph there is only one
style, so **bold** and *italic* text is lost, `code` keeps its backticks, and a link shows its address and
cannot be opened. An answer that marks its main points in bold is harder to scan. Text cannot be selected; a
button copies the full answer.

`ui.tokens.layout_rich` can place text with several styles, but no part of `ui` measures or draws its result.
An app would need to do that itself, and also describe the text to a screen reader.
