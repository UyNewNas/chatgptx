# ChatGPTX

**让 ChatGPT 网页版拥有 Codex 式持续工作体验。**

[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md)

[![版本](https://img.shields.io/github/v/release/UyNewNas/chatgptx)](https://github.com/UyNewNas/chatgptx/releases/latest) ![Chrome Manifest V3](https://img.shields.io/badge/Chrome-Manifest%20V3-green) [![MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

设定目标，让任务持续推进；一个页面，多条工作线并行。不必在一堆浏览器标签页之间来回切换。

ChatGPTX 是一款受 Codex 目标驱动、迭代式工作模式启发的非官方 Chrome / Chromium 扩展。它把熟悉的 ChatGPT 网页变成多会话工作台：为不同会话分配独立任务，每轮回复结束后自动开启下一轮，在同一个页面中同时关注最多六个聊天的进度。

无需 API Key、额外后端或构建步骤。

**[下载最新版本](https://github.com/UyNewNas/chatgptx/releases/latest)** · [完整使用手册](docs/guide.zh-CN.md)

## 为什么选择 ChatGPTX？

- **Goal 目标循环：** 输入一段可重复使用的任务指令，开启循环，每轮回复完成后自动发送同一 Goal。适合长期研究、代码审查和多轮迭代任务。
- **自动继续：** 每轮回复结束后自动发送「继续」，支持全局及单会话开关。
- **多会话并行：** 单页面最多六个独立会话，支持网格、横排、纵排、最大化和双窗尺寸调整。
- **告别标签页堆积：** 共享原生侧栏和现有登录状态。分屏错峰加载，有助于减少同时打开许多完整标签页造成的不必要的集中加载请求；不会增加服务额度。
- **上下文续接：** 当 ChatGPT 明确提示当前对话达到长度上限时，在原分屏开启新聊天并携带原 Goal，旧会话保留。
- **随时掌控：** 独立运行模式、可编辑的 Goal、草稿与附件保护、全部停止按钮及本地诊断。

## 典型使用方式

1. 从 ChatGPT 原生侧栏选择最多六个会话。
2. 为每个分屏分配不同任务，或开启自动继续。
3. 打开 Goal 模式，输入例如「继续当前实现，运行相关测试并报告剩余阻塞」，然后启动循环。
4. 在同一页面查看各会话的进展，随时独立修改或停止 Goal。

Goal 与普通消息共用 ChatGPT 原生输入框。进入 Goal 编辑后，在同一个输入框编写目标并保存；输入框上方显示目标摘要、运行状态及暂停、继续、编辑、删除操作。退出 Goal 编辑后，原生发送仍用于普通消息。

本轮回复尚未结束时，保存 Goal 等待完成确认后再发送，连续编辑以最后保存的内容为准。对于轮次和完成控件均无法识别的既有空闲会话，首次 Goal 在连续安全空闲 8 秒后启动；首发后必须等待新的回复完成信号，不会因为页面继续空闲而重复发送。

原生页面出现消息超时或未收到回复等错误时，该窗格立即显示「会话异常，需要刷新」并阻塞自动发送。连续两次自动提交后仍无法确认有效助手回复时，也会阻止第三次提交；正常长时间生成不按耗时判错。暂停、继续、编辑和模式切换都不能解除异常。点击 Goal 状态条的「刷新」，该窗格重载后保留目标并等待手动继续，其他窗格独立运行。

Goal 模式重复发送你指定的指令，不会自行判断目标是否已经达成。请监督任务进度，并在完成后停止循环。

## 安装

1. 从 [Releases](https://github.com/UyNewNas/chatgptx/releases/latest) 下载插件 ZIP 并解压。
2. 在 Chrome 或 Chromium 打开 `chrome://extensions/`，开启开发者模式。
3. 点击「加载已解压的扩展程序」，选择含有 `manifest.json` 的目录。升级前请禁用旧版本。
4. 等正在生成的回复结束后刷新 [ChatGPT](https://chatgpt.com/)，点击多开工作台按钮或按 `Alt+Shift+M`。

需要 Chrome / Chromium 120 或以上版本。暂未上架 Chrome 网上应用店。

## 工作机制

- 读取原生侧栏已加载的历史会话；点击历史会话切换活动分屏，Shift + 点击添加分屏。退出工作台恢复原页面。
- 各分屏使用独立同源 iframe 和原生消息编辑器。
- 分屏依次加载，间隔 15–30 秒。普通临时加载错误最多等待 60 秒后重试一次。
- Continue 与 Goal 根据观察到的回复完成信号通过原生编辑器发送，单分屏两种模式互斥，刷新后默认关闭。
- 本地诊断不包含聊天正文、会话 ID 或 Goal 内容。

## 隐私与使用边界

ChatGPTX 是独立项目，与 OpenAI 无官方隶属或背书关系。它还原部分工作模式，而非 Codex 智能体或其执行环境。

扩展只使用原生网页 UI，不使用私有 API、不读取登录令牌、不修改站点安全响应头，也无额外遥测或外部数据上传。会话链接、标题及布局保存在浏览器本地，运行中的 Goal 仅保存在工作区内存。详见[隐私声明](PRIVACY.md)。

请遵守 ChatGPT 的适用条款与服务限制。检测到明确的用量限制或错误时，自动化会停止。单页面布局和错峰加载不能绕过服务端限流、安全检查、账号限制或模型用量额度。上下文续接仅携带 Goal 文本，不继承完整历史、附件或工具上下文。

扩展依赖网页 DOM、浏览器调度及同源嵌入能力，完成检测属于尽力判定；离线模拟测试不代表真实登录网页已经验收。请监督自动化运行并注意用量。

## 开发与测试

Manifest V3、原生 JavaScript 和 CSS，无第三方运行时依赖或构建步骤。

| 文件 | 职责 |
| --- | --- |
| `manifest.json`、`background.js` | 扩展入口、快捷键、工作区存储 |
| `core.js` | 链接校验、布局、加载队列 |
| `dom.js` | 页面及侧栏识别 |
| `content.js`、`workspace.css` | 工作区、分屏及调度 |
| `automation.js` | Goal / Continue 状态机及完成判定 |
| `tests/` | Node 回归测试与离线 Chromium 模拟 |

```bash
node --test tests/*.test.cjs
```

可选离线浏览器测试：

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

这些测试不登录 ChatGPT，也不发送真实消息。完整扩展的本地导航测试位于 `tests/browser_test.py`，需要允许本地 Chromium 导航的环境。

## 参与贡献

欢迎 Issue 和 PR。请提供插件版本、浏览器版本及脱敏诊断，不要公开私有聊天、凭据或真实会话链接。参阅[贡献指南](CONTRIBUTING.md)。

采用 [MIT 开源许可证](LICENSE)。
