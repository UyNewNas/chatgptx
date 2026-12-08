# v2.4.0 — Native Goal composer and reliable initial activation

- Share ChatGPT's native composer between ordinary messages and Goal creation/editing. Replace the separate Goal textarea dialog with a compact target/status bar above the composer, including pause, resume, edit and delete controls.
- In Goal editing mode, Save, native Send or Enter saves the current composer text as the target. Ordinary message sending resumes after editing. Preserve existing drafts when entering editing and preserve user changes on cancellation. Deleting a target does not delete the chat or its draft.
- Pause a pane without discarding its pending response, completion evidence or counters. Resuming and editing a submitted Goal cannot restart its initial-send permission; other panes continue independently.
- Fix the first Goal waiting forever on an already-idle existing chat whose turn, completion and voice markers are all unrecognized. Confirm eight continuous safe idle seconds in the same document, route and composer, then permit one initial submission.
- Consume that initial permission on submission or an uncertain send. Known partial replies still require completion; observing a running reply or recognized turns revokes the unknown-history shortcut. Drafts, attachments, modal state, missing samples and editor replacement interrupt the initial idle interval. A different document or route cannot inherit readiness.
- Keep pending Goal edits waiting for the current reply, preserve context-exhaustion rollover and use the latest saved Goal after confirmed completion.
- Extend diagnostic flags and automated state, scheduler and real Chromium regressions for the shared composer and initial activation. All browser suites gate release publication.

Validation scope: synthetic offline pages and automated regression tests, without logging into ChatGPT or sending real messages. Live ChatGPT DOM variants still require installation checks.

Upgrade: save your Goal text, extract the ZIP, replace the old extension directory and reload it in Chrome, then refresh ChatGPT after active replies finish. Re-enable each pane's Goal after the refresh; Goal text and paused state are held only in page memory. Context rollover carries the latest Goal into a new chat without copying the old transcript.
