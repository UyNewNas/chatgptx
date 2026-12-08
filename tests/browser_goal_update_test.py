"""Real Chromium regressions for saving Goal during an unfinished reply.

Reuse the local-page, real-iframe harness from the rollover regression. Goal
changes use the extension's actual dialog and native editor/click handlers.
All text and conversation routes are synthetic; no account or network API is used.
"""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import shutil
import threading

from playwright.sync_api import sync_playwright

from browser_rollover_test import (
    FIXTURE as BASE_FIXTURE,
    check,
    diagnostic_state,
    editor_snapshot,
    expect_submissions,
    prepare,
    tick,
)

FIRST = "Continue the first task\nKeep its scope."
SECOND = "Use the revised goal\nKeep its scope."
LATEST = "Continue only the latest goal\nKeep the agreed scope."
MANUAL = "Finish this current request first."

HELPERS = r'''
// Withhold the acknowledgement of one native click while leaving old history
// visible. The real send handler still records the submitted message first.
send.addEventListener('click',()=>{
  if(window.holdAcknowledgement){window.heldHistory=thread.innerHTML;window.heldGoal=draft();}
},true);
send.addEventListener('click',()=>{
  if(!window.holdAcknowledgement)return;
  window.holdAcknowledgement=false;thread.innerHTML=window.heldHistory;answer=null;
  stop.hidden=true;voice.hidden=false;send.hidden=true;
});
window.revealHeldReply=()=>{
  addTurn('user',window.heldGoal);answer=addTurn('assistant','Confirmed completed response');
  answer.dataset.isComplete='true';stop.hidden=true;voice.hidden=false;
};
window.showPartialReply=()=>{
  generation++;addTurn('user','Current task request');
  answer=addTurn('assistant','Answer text already visible, but still unfinished.');
  // A transient native layout has no Stop/streaming marker and no terminal UI.
  stop.hidden=true;voice.hidden=true;send.hidden=true;
};
window.completeSameText=()=>{
  answer.dataset.isComplete='true';stop.hidden=true;voice.hidden=false;
};
'''
assert BASE_FIXTURE.count("window.fixtureReady=true;") == 1
FIXTURE = BASE_FIXTURE.replace("window.fixtureReady=true;", HELPERS + "\nwindow.fixtureReady=true;")


def save_goal(page, text, editing=False):
    label = "编辑当前 Goal" if editing else "单会话 Goal 开关"
    page.get_by_role("button", name=label, exact=True).click()
    dialog = page.get_by_role("dialog", name="设置会话 Goal", exact=True)
    dialog.get_by_role("textbox", name="Goal 内容", exact=True).fill(text)
    # Save's user-facing wording may change; exercise the actual primary action.
    dialog.locator("button.cgm-primary").click()


def no_goal_draft(page, expected_submissions, message):
    expect_submissions(page, expected_submissions, message + ": no premature native send")
    snapshot = editor_snapshot(page)
    if snapshot["logical"]:
        raise AssertionError((message + ": unfinished reply must not receive a staged Goal", snapshot, diagnostic_state(page)))


def finish_case(page, errors, message):
    page.get_by_role("button", name="停止全部自动继续与 Goal", exact=True).click()
    assert not errors, errors
    print("PASS:", message, flush=True)
    page.close()


def busy_and_settling_edits(browser, origin):
    page, errors = prepare(browser, origin)
    frame = page.frame_locator("#cgm-root iframe")
    frame.locator("#prompt-textarea").fill(MANUAL)
    frame.get_by_test_id("send-button").click()
    expected = [{"path": "/c/old", "text": MANUAL}]
    tick(page, 500)
    save_goal(page, FIRST)
    tick(page, 500)
    no_goal_draft(page, expected, "initial Goal set during generation")
    save_goal(page, SECOND, editing=True)
    tick(page, 500)
    no_goal_draft(page, expected, "Goal edited during generation")

    page.evaluate("fixtureHarness.state.panes[0].frame.contentWindow.finish()")
    tick(page, 500)
    tick(page, 1000)
    save_goal(page, LATEST, editing=True)
    tick(page, 500)
    no_goal_draft(page, expected, "editing during completion confirmation")
    # Keep the original Stop -> terminal-UI evidence and its 4 s interval.
    tick(page, 2499)
    no_goal_draft(page, expected, "completion is still settling at 3999 ms")
    tick(page, 1)
    tick(page, 500)
    expect_submissions(page, expected + [{"path": "/c/old", "text": LATEST}], "only the latest Goal follows the completed reply")
    finish_case(page, errors, "busy and settling Goal edits wait for completion, then submit only the latest Goal")


def awaiting_edits(browser, origin):
    page, errors = prepare(browser, origin)
    save_goal(page, FIRST)
    tick(page)
    page.evaluate("fixtureHarness.state.panes[0].frame.contentWindow.holdAcknowledgement=true")
    tick(page, 500)
    expected = [{"path": "/c/old", "text": FIRST}]
    expect_submissions(page, expected, "first native submission made")
    tick(page, 500)
    save_goal(page, SECOND, editing=True)
    save_goal(page, LATEST, editing=True)
    tick(page, 500)
    no_goal_draft(page, expected, "edited Goal waits while old completed history is still visible")
    tick(page, 60000)
    no_goal_draft(page, expected, "acknowledgement timeout is not permission to resend")
    page.evaluate("fixtureHarness.state.panes[0].frame.contentWindow.revealHeldReply()")
    tick(page, 500)
    tick(page, 8000)
    tick(page, 500)
    expect_submissions(page, expected + [{"path": "/c/old", "text": LATEST}], "new completed response releases exactly the latest Goal")
    finish_case(page, errors, "editing an unacknowledged Goal preserves its pending response and never replays old history")


def initial_partial_reply(browser, origin):
    page, errors = prepare(browser, origin)
    page.evaluate("fixtureHarness.state.panes[0].frame.contentWindow.showPartialReply()")
    save_goal(page, FIRST)
    tick(page, 500)
    no_goal_draft(page, [], "setting Goal with partial text and no native completion signal")
    save_goal(page, LATEST, editing=True)
    tick(page, 500)
    tick(page, 60000)
    no_goal_draft(page, [], "partial text alone and elapsed time cannot complete this reply")
    page.evaluate("fixtureHarness.state.panes[0].frame.contentWindow.completeSameText()")
    tick(page, 500)
    tick(page, 8000)
    tick(page, 500)
    expect_submissions(page, [{"path": "/c/old", "text": LATEST}], "same reply's native completion signal permits the latest Goal")
    finish_case(page, errors, "initial partial reply waits for terminal controls even when its final text is unchanged")


def manual_draft_preserved(browser, origin):
    page, errors = prepare(browser, origin)
    page.evaluate("fixtureHarness.state.panes[0].frame.contentWindow.showPartialReply()")
    editor = page.frame_locator("#cgm-root iframe").locator("#prompt-textarea")
    draft = "My unfinished manual draft"
    editor.fill(draft)
    save_goal(page, FIRST)
    save_goal(page, LATEST, editing=True)
    tick(page, 60000)
    page.evaluate("fixtureHarness.state.panes[0].frame.contentWindow.completeSameText()")
    tick(page, 500)
    tick(page, 8000)
    tick(page, 500)
    expect_submissions(page, [], "manual draft blocks Goal even after reply completion")
    assert editor.input_value() == draft, diagnostic_state(page)
    finish_case(page, errors, "saving a pending Goal preserves an existing manual draft")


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
            for scenario in (busy_and_settling_edits, awaiting_edits, initial_partial_reply, manual_draft_preserved):
                scenario(browser, origin)
            browser.close()
    finally:
        server.shutdown()
        server.server_close()


if __name__ == "__main__":
    run()
