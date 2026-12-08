# Contributing / 贡献指南

1. Fork the repository and create a feature branch.
2. Keep changes focused. Do not introduce private API calls, token collection, security-header modifications or attempts to bypass service restrictions.
3. Run `node --test tests/*.test.cjs`. For completion-detection changes, also run the offline Chromium fixtures listed in the README.
4. Add a regression test for each bug fix. Synthetic fixtures must not contain real account information, private conversation identifiers, credentials or personal chat content.
5. Describe the observed issue, browser and extension versions, test results and remaining compatibility limitations in the pull request.

Please share only redacted diagnostics in public issues. Do not publish private screenshots or conversation histories.

提交前运行测试；修改完成判定时应增加离线 DOM 回归测试。禁止引入收集认证信息、修改安全响应头或绕过服务限制的实现。请在 Issue/PR 中明确实际验证范围，不将离线测试视为真实网页验收。
