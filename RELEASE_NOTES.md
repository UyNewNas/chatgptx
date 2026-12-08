# v2.3.4 — Resume Goal after the new-chat prompt

- Detect native context-warning cards inside the latest user/assistant turn but outside authored message content, including layouts with no recognizable author roles. Stop sending into the exhausted chat and start the existing Goal rollover flow. Ignore quoted warnings, stale cards and plain message prose.
- Recognize Simplified and Traditional Chinese context-length warnings using “已达上限” / “已達上限”.
- Keep context exhaustion classified correctly when the warning and “Start a new chat” action are separate elements, including section banners.
- Retract only the extension-owned, unchanged, unsent Goal draft when a context warning arrives during staging, so that draft cannot block migration. Preserve manual drafts, edits, attachments and uncertain editor ownership.
- Preserve Goal across document replacement while the authorized blank new chat is loading; verify the fresh route and empty, ready composer before sending the original Goal once.
- Continue the Goal cycle after the next completed reply, retain the previous-chat link, and keep serial loading cooldowns, all-stop and real usage-limit handling.
- Add Node regressions and an offline Chromium fixture for real iframe navigation, textarea/ProseMirror input events, continued Goal submission and manual-draft protection. Release publication now requires the browser fixtures as well as Node tests.

Validation scope: synthetic offline pages and automated regression tests, without logging into ChatGPT or sending real messages. Live ChatGPT DOM variants still require installation checks.

Upgrade: extract the ZIP, replace the old extension directory and reload it in Chrome, then refresh ChatGPT after active replies finish. Re-enable each pane’s Goal after the refresh; Goal text is held only in page memory. Only the original Goal is carried into the new chat, not the old conversation transcript.
