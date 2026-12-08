# ChatGPT Multi-Session Workspace

[简体中文](README.md) · [Detailed guide (Chinese)](docs/guide.zh-CN.md) · [MIT License](LICENSE)

An unofficial Chrome/Chromium Manifest V3 extension for displaying multiple independent ChatGPT conversations inside one page while keeping the native shared navigation sidebar.

## Features

- Select up to six already-loaded conversations from the native sidebar.
- Grid, horizontal and vertical layouts, maximization and a draggable two-pane splitter.
- Independent same-origin iframe viewports, native editors and existing login state.
- Sequential loading with a 15–30 second cooldown between panes; one bounded retry for an ordinary temporary page-loading error. Explicit service restrictions must be respected.
- Opt-in global or per-pane Continue mode and per-pane custom Goal mode; stop all automation at any time. Automation is off by default after reload.
- Start a new chat in the same pane when an explicit context-length exhaustion message is detected, carrying only the Goal text. This does not transfer conversation history or bypass model usage limits.
- Local diagnostic reports without message content, conversation IDs or Goal text.

## Install

1. Download a source or release ZIP and extract it.
2. Visit `chrome://extensions/` and enable Developer mode.
3. Choose **Load unpacked** and select the directory containing `manifest.json`. Disable any old version first.
4. When active replies have finished, reload `https://chatgpt.com/`. Click the workspace button or press `Alt+Shift+M`.

No build step, API key or third-party runtime library is required. The extension is not listed in the Chrome Web Store.

## Responsible use and limitations

This is an independent project, not affiliated with or endorsed by OpenAI. It uses the native web interface rather than private APIs, does not read authentication tokens, and does not modify security response headers. Read the [privacy notice](PRIVACY.md).

Use only in accordance with applicable ChatGPT terms and service limits. Keep automation supervised, monitor usage and stop it when no longer needed. Recognized usage restrictions and explicit reply errors stop automation; the extension cannot override server-side limits. Context rollover is intended only for explicit conversation length exhaustion, not for usage-limit avoidance.

This extension relies on changing web DOM structures, browser scheduling and same-origin embedding. Offline browser fixtures do not establish compatibility with a live authenticated ChatGPT page. The completion detector is best-effort and can misclassify or miss events.

## Testing

```bash
node --test tests/*.test.cjs
```

Optional offline browser fixtures:

```bash
python -m pip install playwright
python -m playwright install chromium
python tests/browser_completion_test.py
python tests/browser_pro_completion_test.py
python tests/browser_native_idle_test.py
```

The fixtures do not log into ChatGPT or send real requests. A separate local-navigation integration test is in `tests/browser_test.py`.

## Contributing

Issues and pull requests are welcome. Please provide sanitized diagnostics and never attach private chats, credentials or real conversation URLs. See [CONTRIBUTING.md](CONTRIBUTING.md).
