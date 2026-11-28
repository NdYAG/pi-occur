<h1 align="center">pi-occur 🔍</h1>

Emacs `occur` for the [pi](https://pi.dev) transcript. Type a query and get a list of matching paragraphs labelled by message number and kind. Move through the list to preview, press enter to jump to the selected paragraph, or press `alt+w` to copy its raw Markdown source (both in the list and while marked after jumping).

![pi-occur listing matches for a query, with the selected paragraph marked in the transcript](https://ndyag.github.io/pi-occur/screenshot.png)

By default it searches the conversation, the text you wrote and read: your messages and the assistant's replies, without thinking, tool calls or tool output.

```
── 2/3 matches ───────────────────────────────────────────────────────
Occur: iterm
  #2 user        …iterm search also finds the shell output above pi…
▶ #29 assistant  …iTerm's Cmd+F scrolls you past the top of pi's TUI…
  #305 assistant …so iterm search can't jump to a message in pi.

── ctrl+o (scope: conversation) · alt+w (copy) · esc (back) ──────────
```

## Install

```sh
pi install npm:pi-occur
# or try it for one run
pi -e npm:pi-occur
# or from a local checkout
pi install ./pi-occur
```

## Use

| Action | Key |
|---|---|
| Open | `/occur [query]` or `alt+o`, the `occur.open` keybinding (reopens with the last query) |
| Move, preview | `up` / `down`, `pageUp` / `pageDown` |
| Jump | `enter` |
| Copy selected paragraph (raw Markdown) | `alt+w`, the `occur.copy` keybinding (in the list or after jumping while marked) |
| Conversation or all messages | `ctrl+o` (pi's `app.tools.expand` binding) |
| Close, restore scroll position | `esc` (pi's `tui.select.cancel` binding) |

### Change the key

Bind `occur.open` and `occur.copy` in pi's [`keybindings.json`](https://pi.dev/docs/keybindings) (`~/.pi/agent/keybindings.json`), like pi's own actions, then run `/reload`:

```json
{
  "occur.open": "ctrl+alt+o",
  "occur.copy": "alt+w"
}
```

A list binds several keys, and `[]` binds none, leaving `/occur`. Without the entries the keys are `alt+o` and `alt+w`. A value pi cannot read as a key, such as `"alt+m o"` (key sequences are not supported), keeps the default and shows a warning at startup. `/hotkeys` lists the active open key.

### Window

The window has a fixed height (12 result rows, at most 40% of the screen), so it does not move while you type; `pageUp` / `pageDown` page through longer lists.

The scope is remembered for the next occur, like the query.

Matching is a literal substring, case-insensitive unless the query has an uppercase letter.

The selected paragraph is marked in the transcript itself: a `▌` in the left margin of each of its lines and the matches in reverse video. The mark follows the selection while the list is open, stays after `enter` while you scroll (wheel, page and line scrolling keys), and clears on the next other key or on `esc`.

## How it works

- Searches what pi has rendered, so the text matches the screen: Markdown is rendered, and collapsed tool output is not searchable until expanded with `ctrl+o`.
- A unit is a paragraph: a run of non-blank rendered lines inside one message. Soft-wrapped lines are joined, so a query that crosses a wrap still matches. Lists, tables and code blocks have no blank lines between rows and become one paragraph. Jumping shows a paragraph from its first row when it fits on screen; a paragraph taller than the screen is shown from the row of its first match instead.
- Scopes: **conversation** searches user messages and assistant replies, including their error notices; assistant thinking is left out whether it is expanded or collapsed. **all messages** adds thinking, tool and bash executions, custom messages, skill blocks, compaction and branch summaries, and status notices.
- `#N` counts the chat components that are messages (user, assistant, each tool call, bash, custom, summaries). Notices such as status lines have no number. It does not match `/tree` entry numbering.
- Jumping needs `tuiMode: "fullscreen"` (pi's default). In regular mode the terminal owns the scrollback; the list still works and enter reports the message number.

## Compatibility

Built against pi 1.5.0. It reads pi internals that are not public API:

- the transcript is the first child of the TUI, a container holding header, loaded resources and chat;
- message kinds are recognised by `instanceof` on pi's exported message components;
- assistant thinking is found as the `MouseRegion` children of the message's single content container; if that structure does not add up, the whole message counts as reply;
- the transcript content width is the terminal width, minus one column when `fullscreenScrollbar` is `"always"`;
- `occur.open` is read from `keybindings.json` by occur itself, since pi gives extensions no keybindings reader at load time (the same approach as pi-mcp-adapter's `mcp.panel.open`); pi's keybindings schema allows extension ids;
- the mark is drawn by shadowing `render` on the one marked component instance, which relies on pi re-rendering transcript components each frame.

If the layout check fails, `/occur` reports "unsupported pi layout" instead of jumping to wrong rows.

## Develop

```bash
npm install --ignore-scripts
npm run check
npm test
```
