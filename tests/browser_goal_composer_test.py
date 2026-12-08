"""Real-browser regressions for Goal controls sharing the native composer.

Every message, route, and historical turn is synthetic. The production content
script owns the inline Goal bar; no test-only Goal UI or state setter is used.
"""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import os
import shutil
import threading

from playwright.sync_api import sync_playwright

from browser_goal_helpers import (
    cancel_goal_edit,
    goal_bar,
    native_editor,
    open_goal_editor,
    pane_frame,
    save_goal,
)
from browser_goal_update_test import FIXTURE, finish_case, no_goal_draft
from browser_rollover_test import (
    check,
    diagnostic_state,
    editor_snapshot,
    expect_submissions,
    prepare,
    tick,
)

FIRST = "Continue this UI fixture task\nKeep its scope."
SECOND = "Use the revised UI fixture task\nKeep its scope."
LATEST = "Continue only the latest UI fixture task\nKeep the agreed scope."
MANUAL = "Run this ordinary fixture request."
ANOTHER_MANUAL = "This is an ordinary message while Goal is active."
DRAFT = "My existing ordinary draft"
CHANGED_DRAFT = "My manually revised unsent draft"


def bar_button(page, label):
    return goal_bar(page).get_by_role("button", name=label, exact=True)


def capture_goal_ui(page, name):
    destination = os.environ.get("CHATGPTX_SCREENSHOT_DIR")
    if not destination:
        return
    directory = Path(destination)
    directory.mkdir(parents=True, exist_ok=True)
    page.screenshot(path=str(directory / (name + ".png")), full_page=True)


def assert_shared_composer(page):
    frame = pane_frame(page)
    assert frame.locator("#prompt-textarea").count() == 1
    assert frame.locator("textarea, [contenteditable='true']").count() == 1
    assert page.get_by_role("dialog", name="设置会话 Goal", exact=True).count() == 0
    assert not goal_bar(page).locator("textarea, [contenteditable='true']").count()
    assert goal_bar(page).evaluate("""bar => {
      const editor=bar.ownerDocument.querySelector('#prompt-textarea');
      return !bar.contains(editor)&&!!(bar.compareDocumentPosition(editor)&Node.DOCUMENT_POSITION_FOLLOWING);
    }"""), "Goal controls appear before the one native composer"
    assert native_editor(page).evaluate("node=>node===window.fixtureOriginalEditor"), "Goal editing must reuse the original native editor"


def ordinary_messages_and_goal_saves(browser, origin, rich=False):
    page, errors = prepare(browser, origin, rich)
    native_editor(page).evaluate("node=>{window.fixtureOriginalEditor=node;}")
    native_editor(page).fill(MANUAL)
    pane_frame(page).get_by_test_id("send-button").click()
    expected = [{"path": "/c/old", "text": MANUAL}]
    tick(page, 500)
    expect_submissions(page, expected, "ordinary native send remains an ordinary message")

    save_goal(page, FIRST)
    assert_shared_composer(page)
    assert goal_bar(page).get_attribute("data-state") == "active"
    if not rich:
        capture_goal_ui(page, "active")
    no_goal_draft(page, expected, "saving Goal consumes its shared-editor text while this reply is running")
    save_goal(page, SECOND, editing=True, via="send")
    no_goal_draft(page, expected, "native Send in Goal editing saves without submitting another user message")
    open_goal_editor(page, editing=True)
    native_editor(page).fill(LATEST)
    if not rich:
        capture_goal_ui(page, "editing")
    native_editor(page).press("Enter")
    tick(page, 500)
    no_goal_draft(page, expected, "Enter saves the latest Goal and still waits for the unfinished reply")
    assert_shared_composer(page)

    page.evaluate("fixtureHarness.state.panes[0].frame.contentWindow.finish()")
    tick(page, 500)
    tick(page, 3999)
    no_goal_draft(page, expected, "shared-composer Goal editing preserves the completion confirmation interval")
    tick(page, 1)
    tick(page, 500)
    expected += [{"path": "/c/old", "text": LATEST}]
    expect_submissions(page, expected, "completion releases only the latest saved Goal")

    # Once editing ends, the same Send control returns to ordinary messaging.
    page.evaluate("fixtureHarness.state.panes[0].frame.contentWindow.finish()")
    native_editor(page).fill(ANOTHER_MANUAL)
    pane_frame(page).get_by_test_id("send-button").click()
    expected += [{"path": "/c/old", "text": ANOTHER_MANUAL}]
    expect_submissions(page, expected, "an active Goal bar does not intercept ordinary native messages")
    check(page, "fixtureHarness.state.panes[0].auto.goal===" + repr(LATEST), "ordinary message leaves the saved Goal unchanged")
    finish_case(page, errors, ("ProseMirror" if rich else "textarea") + " shares one composer for ordinary messages and button/Send/Enter Goal saves")


def replacing_an_unsent_goal(browser, origin):
    page, errors = prepare(browser, origin)
    save_goal(page, FIRST)
    tick(page)
    assert editor_snapshot(page)["logical"] == FIRST, diagnostic_state(page)
    expect_submissions(page, [], "first Goal is only staged")
    open_goal_editor(page, editing=True)
    native_editor(page).fill(LATEST)
    bar_button(page, "保存原生输入框为 Goal").click()
    tick(page)
    tick(page, 500)
    expect_submissions(page, [{"path": "/c/old", "text": LATEST}], "editing an owned unsent Goal submits only its replacement")
    finish_case(page, errors, "editing an owned staged Goal safely replaces it before the native click")


def pause_edit_and_resume_preserve_pending_reply(browser, origin):
    page, errors = prepare(browser, origin)
    save_goal(page, FIRST)
    tick(page)
    page.evaluate("fixtureHarness.state.panes[0].frame.contentWindow.holdAcknowledgement=true")
    tick(page, 500)
    tick(page, 500)
    expected = [{"path": "/c/old", "text": FIRST}]
    expect_submissions(page, expected, "one Goal was submitted while acknowledgement is absent")
    bar_button(page, "暂停 Goal").click()
    assert goal_bar(page).get_attribute("data-state") == "paused"
    capture_goal_ui(page, "paused")
    check(page, "fixtureHarness.state.panes[0].auto.phase==='awaiting'", "pause keeps the pending reply lifecycle")
    tick(page, 60000)
    no_goal_draft(page, expected, "paused Goal does not retry old idle history")
    save_goal(page, LATEST, editing=True)
    assert goal_bar(page).get_attribute("data-state") == "paused", "editing keeps the existing paused choice"
    tick(page, 60000)
    no_goal_draft(page, expected, "editing a paused Goal cannot restart sending")
    bar_button(page, "继续 Goal").click()
    assert goal_bar(page).get_attribute("data-state") == "active"
    tick(page, 60000)
    no_goal_draft(page, expected, "resume preserves pending acknowledgement and cannot replay old history")
    page.evaluate("fixtureHarness.state.panes[0].frame.contentWindow.revealHeldReply()")
    tick(page, 500)
    tick(page, 2000)
    tick(page, 500)
    expect_submissions(page, expected + [{"path": "/c/old", "text": LATEST}], "a genuine completed reply resumes the latest saved Goal")
    finish_case(page, errors, "pause, edit and resume preserve awaiting state without duplicate submissions")


def draft_ownership_cancel_and_delete(browser, origin):
    page, errors = prepare(browser, origin)
    native_editor(page).fill(MANUAL)
    pane_frame(page).get_by_test_id("send-button").click()
    tick(page, 500)
    expected = [{"path": "/c/old", "text": MANUAL}]
    save_goal(page, FIRST)
    native_editor(page).fill(DRAFT)
    open_goal_editor(page, editing=True)
    assert editor_snapshot(page)["logical"] == DRAFT, "entering Goal editing must not overwrite an ordinary draft"
    native_editor(page).fill(CHANGED_DRAFT)
    cancel_goal_edit(page)
    assert editor_snapshot(page)["logical"] == CHANGED_DRAFT, "cancel preserves a user-edited native draft"
    check(page, "fixtureHarness.state.panes[0].auto.goal===" + repr(FIRST), "cancel keeps the previously saved Goal")
    tick(page, 60000)
    expect_submissions(page, expected, "a retained manual draft is never automatically sent")
    bar_button(page, "删除 Goal").click()
    check(page, "fixtureHarness.state.panes[0].auto.mode==='off'&&!fixtureHarness.state.panes[0].auto.goal", "delete removes the Goal lifecycle")
    assert editor_snapshot(page)["logical"] == CHANGED_DRAFT, "deleting Goal must not delete an unrelated draft"
    open_goal_editor(page)
    assert editor_snapshot(page)["logical"] == CHANGED_DRAFT, "starting a new Goal also preserves the ordinary draft"
    native_editor(page).evaluate("""editor => {
      const attachment=editor.ownerDocument.createElement('span');
      attachment.id='fixture-attachment';attachment.dataset.testid='attachment-preview';
      attachment.textContent='Pending fixture attachment';editor.closest('form').append(attachment);
    }""")
    tick(page)
    assert bar_button(page, "保存原生输入框为 Goal").is_disabled(), "attached drafts cannot be consumed as plain-text Goals"
    native_editor(page).press("Enter")
    assert editor_snapshot(page)["logical"] == CHANGED_DRAFT, "refused Goal save preserves the attached draft"
    expect_submissions(page, expected, "Enter cannot accidentally submit an attached Goal edit")
    pane_frame(page).locator("#fixture-attachment").evaluate("node=>node.remove()")
    tick(page)
    cancel_goal_edit(page)
    assert editor_snapshot(page)["logical"] == CHANGED_DRAFT
    check(page, "fixtureHarness.state.panes[0].auto.mode==='off'", "cancelling a new Goal does not enable automation")
    page.evaluate("fixtureHarness.state.panes[0].frame.contentWindow.finish()")
    pane_frame(page).get_by_test_id("send-button").click()
    expect_submissions(page, expected + [{"path": "/c/old", "text": CHANGED_DRAFT}], "the retained draft can still be sent normally by the user")
    finish_case(page, errors, "Goal entry, cancellation and deletion preserve manual native drafts")


def remounted_editor_cannot_submit_goal_edit(browser, origin):
    page, errors = prepare(browser, origin)
    open_goal_editor(page)
    native_editor(page).fill(FIRST)
    native_editor(page).evaluate("""(old,text) => {
      const doc=old.ownerDocument,win=doc.defaultView,replacement=doc.createElement('textarea');
      replacement.id='prompt-textarea';replacement.value=text;old.replaceWith(replacement);
      win.remountNativeEnter=0;
      replacement.addEventListener('keydown',event=>{
        if(event.key==='Enter'&&!event.shiftKey){win.remountNativeEnter++;event.preventDefault();}
      });
      doc.querySelector('#send').hidden=false;
    }""", CHANGED_DRAFT)
    tick(page)
    assert bar_button(page, "保存原生输入框为 Goal").is_disabled(), "a remounted editor must require a new edit session"
    native_editor(page).press("Enter")
    check(page, "fixtureHarness.state.panes[0].frame.contentWindow.remountNativeEnter===0", "Enter on a replacement editor cannot leak to its native handler")
    expect_submissions(page, [], "stale Goal editing cannot turn Enter into an ordinary send")
    assert editor_snapshot(page)["logical"] == CHANGED_DRAFT
    pane_frame(page).get_by_test_id("send-button").click()
    expect_submissions(page, [], "native Send also refuses the stale Goal edit session")
    assert editor_snapshot(page)["logical"] == CHANGED_DRAFT
    cancel_goal_edit(page)
    assert editor_snapshot(page)["logical"] == CHANGED_DRAFT
    open_goal_editor(page)
    bar_button(page, "保存原生输入框为 Goal").click()
    assert not editor_snapshot(page)["logical"], "a new explicit edit session can consume the replacement editor"
    assert page.evaluate("text=>fixtureHarness.state.panes[0].auto.goal===text", CHANGED_DRAFT), diagnostic_state(page)
    expect_submissions(page, [], "saving the replacement editor remains a Goal save")
    finish_case(page, errors, "remounted native editor blocks stale Enter/Send and preserves the draft until a fresh edit session")


def run():
    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.end_headers()
            self.wfile.write(FIXTURE.encode())

        def log_message(self, *args):
            pass

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    origin = f"http://127.0.0.1:{server.server_port}"
    try:
        with sync_playwright() as playwright:
            bundled = Path(playwright.chromium.executable_path)
            browser = playwright.chromium.launch(
                executable_path=str(bundled) if bundled.is_file() else shutil.which("chromium") or shutil.which("google-chrome"),
                headless=True, args=["--no-sandbox", "--disable-dev-shm-usage"],
            )
            for rich in (False, True):
                ordinary_messages_and_goal_saves(browser, origin, rich)
            for scenario in (replacing_an_unsent_goal, pause_edit_and_resume_preserve_pending_reply, draft_ownership_cancel_and_delete, remounted_editor_cannot_submit_goal_edit):
                scenario(browser, origin)
            browser.close()
    finally:
        server.shutdown()
        server.server_close()


if __name__ == "__main__":
    run()
