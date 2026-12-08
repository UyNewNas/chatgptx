# v2.3.5 — Apply Goal updates after the current reply completes

- Save a new or edited Goal without interrupting an unfinished reply. Keep the active pending-submission state, native completion evidence, settling interval and send count; only the latest saved Goal is used for the next send.
- Require a completed reply or a known blank new chat before the first Goal send. Visible partial answer text, an unavailable document or an unrecognized existing conversation is not proof of completion. A native completion control can finish the same reply even when its text does not change.
- Replace an already staged, unsent Goal only while the extension still owns its exact unchanged draft, editor and document. Preserve manual edits, replacement editors and another pane's pending send.
- Preserve queued or loading context rollover when editing Goal, and use the updated Goal in the new chat. Keep the v2.3.4 context-warning detection and automatic new-chat continuation fixes.
- Rename the Goal dialog action to “保存并启用” and explain when the saved Goal will be sent.
- Add state-machine and scheduler regressions plus a real Chromium fixture covering edits during generation, completion confirmation and unacknowledged submission, unchanged partial answer text, and manual-draft protection. Include the new browser fixture in CI and the release gate.

Validation scope: synthetic offline pages and automated regression tests, without logging into ChatGPT or sending real messages. Live ChatGPT DOM variants still require installation checks.

Upgrade: save your Goal text, extract the ZIP, replace the old extension directory and reload it in Chrome, then refresh ChatGPT after active replies finish. Re-enable each pane's Goal after the refresh; Goal text is held only in page memory. Context rollover carries the latest Goal into a new chat without copying the old transcript.
