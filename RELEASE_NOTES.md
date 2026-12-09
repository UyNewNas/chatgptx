# v2.4.1 — Block Goal loops without substantive replies

- Immediately block a pane when its current native UI reports a message timeout, missing ChatGPT response, network failure or generation error. Recognize both semantic alerts and plain failure cards with a Retry action; exclude authored Markdown, old notices and the extension's own Goal bar.
- Limit consecutive automatic submissions without a verified substantive assistant reply to two. Native Stop-to-idle transitions alone cannot clear this budget; block a third submission. A newly completed substantive answer resets the count. Long-running generation is not treated as a timeout.
- Keep the fault latched with “会话异常，需要刷新” in both the pane header and the native Goal bar. Pause/resume, editing, mode changes, manual completion and stopping/re-enabling cannot bypass it. Other panes remain independent.
- Add an explicit Refresh action to the blocked Goal bar. A fresh document clears the fault, retains the same chat's saved Goal and leaves automation off until manually resumed. Existing draft/generation confirmation protects a cancelled reload; there is no automatic refresh or native Retry click.
- Retract an exact still-owned staged Goal on failure, while preserving edited drafts and replacement editors. Keep diagnostics available after a fault, including substantive-reply and consecutive-unverified-submission flags without message text.
- Add state, DOM, scheduler and Chromium regressions for immediate failures, bounded empty cycles, progress-only replies, pause/edit behavior, independent panes and refresh recovery. All eight browser suites gate release publication.

Validation scope: synthetic offline pages and automated regression tests, without logging into ChatGPT or sending real messages. Live ChatGPT DOM variants still require installation checks; unreadable reply markup is handled conservatively by the two-submission bound.

Upgrade: save your Goal text, extract the ZIP, replace the old extension directory and reload it in Chrome, then refresh ChatGPT after active replies finish. Re-enable each pane's Goal after the top-level refresh; Goals remain in page memory only. The new per-pane fault Refresh action retains that pane's target until the workspace itself is closed or refreshed.
