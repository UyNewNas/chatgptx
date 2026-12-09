# ChatGPTX

**Bring Codex-style workflows to ChatGPT on the web.**

[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md)

[![Release](https://img.shields.io/github/v/release/UyNewNas/chatgptx)](https://github.com/UyNewNas/chatgptx/releases/latest) ![Chrome Manifest V3](https://img.shields.io/badge/Chrome-Manifest%20V3-green) [![MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

Set a goal. Keep the work moving. Run several conversations side by side — without juggling browser tabs.

ChatGPTX is an unofficial Chrome/Chromium extension inspired by Codex's goal-driven, iterative workflows. It turns the familiar ChatGPT web interface into a multi-session workspace: give each conversation its own task, let completed replies trigger the next turn, and follow progress across up to six chats in a single page.

No API key, separate backend, or build step required.

**[Download the latest release](https://github.com/UyNewNas/chatgptx/releases/latest)** · [Detailed guide (Chinese)](docs/guide.zh-CN.md)

## Why ChatGPTX?

- **Goal mode:** enter a reusable instruction, start the loop, and let each completed response trigger the next Goal message. Ideal for iterative research, coding reviews, and multi-step projects.
- **Auto Continue:** automatically send a simple "continue" prompt after a completed reply. Enable it globally or per conversation.
- **Parallel workspace:** run up to six independent conversations in one page, with grid, horizontal, and vertical layouts, maximization, and a resizable two-pane split.
- **Less tab juggling:** share the native sidebar and existing login state. Staggered pane loading helps reduce unnecessary simultaneous page-load bursts compared with opening many full tabs at once; it does not increase service quotas.
- **Context rollover:** when ChatGPT explicitly reports that a conversation has reached its length limit, open a new chat in the same pane and carry over its Goal. The old conversation remains available.
- **Stay in control:** independent modes, editable Goals, draft and attachment protection, a global stop button, and local diagnostics.

## A typical workflow

1. Select up to six conversations from the native ChatGPT sidebar.
2. Give each pane a different task, or turn on Auto Continue.
3. Enable Goal mode, enter an instruction such as "Continue the current implementation, run the relevant tests, and report any remaining blockers," then start the loop.
4. Monitor the panes as their replies complete and the next messages are submitted. Stop or edit each Goal independently.

Goals and ordinary messages share the native ChatGPT composer. Use Goal mode to create or edit a target; its bar above the composer shows the saved target and provides pause, resume, edit and delete controls. Outside Goal editing, the composer sends ordinary messages as usual.

Saving a Goal during an unfinished reply waits for that reply to complete. On an existing idle chat whose turn/completion controls are unrecognized, the first Goal can start after eight continuous safe idle seconds. This initial permission is consumed on submission; an unchanged idle page cannot trigger another send.

Native timeout or missing-response errors immediately block that pane with a refresh-required message. If two consecutive automatic submissions have no verified substantive reply, a third submission is blocked. Long-running generation alone is not an error. Pause/resume, edits and mode switches cannot clear the block. Use the Goal bar's refresh action, then manually resume the retained Goal after the pane reloads; other panes continue independently.

Goal mode repeats your instruction; it does not independently determine whether the task has been achieved. Supervise the loops and stop them when the work is done.

## Install

1. Download the extension ZIP from [Releases](https://github.com/UyNewNas/chatgptx/releases/latest) and extract it.
2. Open `chrome://extensions/` in Chrome or Chromium and enable Developer mode.
3. Choose **Load unpacked** and select the folder containing `manifest.json`. Disable any older installation first.
4. Let active replies finish, then reload [ChatGPT](https://chatgpt.com/). Click the workspace button or press `Alt+Shift+M`.

Requires Chrome/Chromium 120 or later. Not currently listed in the Chrome Web Store.

## How it works

- Select already-loaded conversations from the native sidebar; click a history entry to switch the active pane or Shift-click to add one. Exit the workspace to restore the normal page.
- Each pane uses an independent same-origin iframe and the native message editor.
- Pane loading is staggered by 15–30 seconds. Ordinary temporary loading errors allow one bounded retry after a wait of up to 60 seconds.
- Continue and Goal use observed completion signals and the native editor. The modes are mutually exclusive per pane, and automation is off by default after reload.
- Diagnostics omit message text, conversation IDs, and Goal text.

## Privacy and limitations

ChatGPTX is an independent project, not affiliated with or endorsed by OpenAI. It reproduces selected workflow patterns, not the Codex agent or its execution environment.

The extension uses the native web UI, not private APIs. It does not read authentication tokens, modify security response headers, or add external telemetry. Conversation links, titles, and layout preferences are stored locally; active Goals are kept in workspace memory. See [Privacy](PRIVACY.md).

Use the extension within applicable ChatGPT terms and service limits. Recognized usage restrictions and explicit errors stop automation. Single-page layout and staggered loading do not bypass rate limits, security checks, account restrictions, or model usage quotas. A new chat inherits only the Goal text, not the complete history, attachments, or tool context.

The extension depends on changing web DOM structures, browser scheduling, and same-origin embedding. Completion detection is best-effort; live-site compatibility is not established by offline fixtures. Keep automation supervised and monitor usage.

## Development and testing

Manifest V3, vanilla JavaScript and CSS, with no runtime dependencies or build step.

| File | Role |
| --- | --- |
| `manifest.json`, `background.js` | Extension entry points, shortcut and workspace storage |
| `core.js` | URL validation, layout and loading queue |
| `dom.js` | Page and sidebar detection |
| `content.js`, `workspace.css` | Workspace UI, panes and scheduling |
| `automation.js` | Goal/Continue state machine and completion detection |
| `tests/` | Node regression tests and offline Chromium fixtures |

```bash
node --test tests/*.test.cjs
```

Optional offline browser tests:

```bash
python -m pip install playwright
python -m playwright install chromium
python tests/browser_completion_test.py
python tests/browser_pro_completion_test.py
python tests/browser_native_idle_test.py
python tests/browser_rollover_test.py
python tests/browser_goal_update_test.py
python tests/browser_initial_goal_test.py
python tests/browser_goal_composer_test.py
```

These fixtures do not log into ChatGPT or send real messages. The full-extension local-navigation test is in `tests/browser_test.py` and requires an environment that permits local Chromium navigation.

## Contributing

Issues and pull requests are welcome! Include the extension version, browser version, and sanitized diagnostics. Never publish private chats, credentials, or real conversation URLs. See [CONTRIBUTING.md](CONTRIBUTING.md).

Released under the [MIT License](LICENSE).
