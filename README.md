# ChatGPT 多会话工作台

[English](README.en.md) · [完整使用手册](docs/guide.zh-CN.md) · [MIT License](LICENSE)

![Version](https://img.shields.io/badge/version-2.3.3-blue) ![Manifest V3](https://img.shields.io/badge/Chrome-Manifest%20V3-green) ![License](https://img.shields.io/badge/license-MIT-blue)

一个面向 Chrome / Chromium 的非官方浏览器扩展：在同一个 ChatGPT 网页内同时操作多个独立会话，保留原生共享侧栏、登录状态和消息编辑器。

## 功能

- **会话多选**：读取侧栏已加载的历史会话，一次选择最多 6 个。
- **统一分屏**：独立同源 iframe，支持横排、纵排、网格、最大化及双窗尺寸调整。
- **共享导航**：点击历史会话切换活动窗，Shift + 点击添加窗；退出后恢复原页面。
- **串行加载**：各窗稳定加载后间隔 15–30 秒；普通临时加载限制最多等待 60 秒后重试一次，之后仍受限则暂停。明确的服务限制以网站提示为准。
- **自动继续 / Goal**：由用户逐窗或批量启用；确认回复结束后通过原生编辑器发送指定文字。可随时全部停止，刷新后默认关闭。
- **上下文续接**：明确的对话长度耗尽时，保留原 Goal 并在该分屏开启新聊天；旧聊天不删除。不会通过新建聊天规避模型用量限制。
- **诊断**：本地查看不含正文、会话 ID、Goal 内容的状态报告，便于排查 DOM 兼容性。

## 安装

1. 下载本仓库源码 ZIP 或 Releases 中的版本 ZIP，解压。
2. 在 Chrome 打开 `chrome://extensions/`，开启开发者模式。
3. 点击「加载已解压的扩展程序」，选择含 `manifest.json` 的目录。升级前禁用旧版本。
4. 等正在生成的回复结束后刷新 `https://chatgpt.com/`，点击「多开」或使用 `Alt+Shift+M`。

本项目尚未发布到 Chrome 网上应用店。无需构建、npm 安装或 API Key。

## 使用边界与隐私

本项目独立于 OpenAI，不是官方产品。只使用原生网页 UI，不使用私有 API，不读取登录令牌，也不修改站点安全响应头。扩展将会话链接、标题及布局保存在浏览器本地存储中，Goal 仅保留在工作区内存中，无额外遥测或外部数据上传。详细说明见 [隐私声明](PRIVACY.md)。

自动发送默认关闭；使用时请遵守 ChatGPT 的适用条款、服务限制和用量限制，注意用量并适时停止。不要在无人监管情况下无限运行。自动化遇到已识别的用量限制或明确错误时会停止，不能解除服务端限制。新聊天仅携带 Goal 文本，不继承完整历史、附件或工具上下文。

插件依赖网页 DOM，可能因网站更新、后台计时器节流或 iframe 限制失效。v2.3.3 的离线测试覆盖了 Stop 消失后消息轮次无法识别的场景；真实登录网页仍需兼容性验证。

## 开发与测试

项目采用 Manifest V3、原生 JavaScript 和 CSS，没有运行时构建步骤或第三方运行时依赖。

| 文件 | 职责 |
| --- | --- |
| `manifest.json` / `background.js` | 扩展入口、快捷键、工作区存储 |
| `core.js` | 链接校验、布局、加载队列 |
| `dom.js` | 页面及侧栏识别 |
| `content.js` / `workspace.css` | 工作区、分屏及调度 |
| `automation.js` | 自动发送和完成判定状态机 |
| `tests/` | Node 回归测试与离线 Chromium 模拟 |

```bash
node --test tests/*.test.cjs
```

可选浏览器测试（需要 Python 和 Playwright）：

```bash
python -m pip install playwright
python -m playwright install chromium
python tests/browser_completion_test.py
python tests/browser_pro_completion_test.py
python tests/browser_native_idle_test.py
```

上述浏览器测试使用本地模拟页面，不登录 ChatGPT，也不提交真实消息。`tests/browser_test.py` 另外包含完整扩展的本地导航测试，需允许本地 Chromium 导航的环境。详情见[完整手册](docs/guide.zh-CN.md)。

欢迎提交 Issue 和 PR。反馈故障时请提供插件版本、浏览器版本及脱敏诊断报告，不要公开会话链接、聊天内容或账号凭据。请参阅 [贡献指南](CONTRIBUTING.md)。
