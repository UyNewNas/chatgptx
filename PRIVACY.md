# Privacy / 隐私声明

The extension runs in the user's browser and injects its content scripts only into `https://chatgpt.com/*`. It requests Chrome's `storage` permission.

- To implement multi-pane navigation, it reads loaded conversation links/titles from the native sidebar and stores sanitized conversation URLs, titles, layout and related workspace state using `chrome.storage.session` and `chrome.storage.local`.
- To implement opt-in automation, it examines the current webpage's message/controls state and uses the native composer. Goal text and automation state are kept in the active workspace's memory. They are not written to extension storage.
- The extension has no telemetry or extension-controlled external data upload. Native ChatGPT webpages and native message submissions remain subject to the service's own privacy practices. Installing or running other extensions may affect what those extensions can access.
- A diagnostic report is displayed locally or copied at the user's request. It excludes chat body text, Goal content, conversation URLs/IDs and authentication data.
- Removing the extension or clearing its browser storage removes its locally persisted workspace preferences. It does not delete ChatGPT conversations. Closing/reloading the top-level page clears the active Goal state.

本扩展仅在 ChatGPT 网页运行，使用浏览器本地扩展存储保存会话链接、标题与工作区布局。Goal 仅在当前工作区内存保留，不额外上传数据。自动发送通过原生 ChatGPT 输入框执行；网站本身的数据处理遵循其自身政策。请勿将未经脱敏的聊天链接、内容、截图或凭据提交到公开 Issue。
