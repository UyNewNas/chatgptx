"""Real Chromium regressions for the first Goal on unrecognized history.

The local fixture deliberately has rendered history but no recognizable author,
completion, streaming, or idle-voice attributes. The editor, Stop and Send remain
real DOM controls. All messages and conversation routes are synthetic.
"""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import shutil
import threading

from playwright.sync_api import sync_playwright

from browser_goal_helpers import save_goal
from browser_goal_update_test import finish_case, no_goal_draft
from browser_rollover_test import (
    FIXTURE as BASE_FIXTURE,
    check,
    diagnostic_state,
    expect_submissions,
    prepare,
    tick,
)

FIRST = "Continue this fixture task\nKeep the agreed scope."
SECOND = "Use the revised fixture task\nKeep the agreed scope."
LATEST = "Continue the latest fixture task\nKeep the agreed scope."
BUSY_GOAL = "Continue the independent running task."
DRAFT_GOAL = "Continue the task with a manual draft."
MANUAL = "Run an independent fixture task."
DRAFT = "My unfinished manual draft"

HELPERS = r'''
// Existing chats contain prose, but this native layout exposes none of the
// extension's recognized turn or completion attributes.
if(!thread.children.length&&location.pathname.startsWith('/c/')){
  addTurn('user','Earlier fixture request');
  answer=addTurn('assistant','Earlier completed fixture response');
}
function removeHistoryMarkers(){
  for(const node of thread.querySelectorAll('*')){
    for(const name of ['data-turn','data-turn-id','data-message-author-role',
                       'data-is-complete','data-is-streaming'])node.removeAttribute(name);
  }
  voice.hidden=true;
}
voice.removeAttribute('data-testid');
removeHistoryMarkers();
editor.addEventListener('input',()=>{voice.hidden=true;});

// Preserve the real native submission handler. Only delay the fixture's
// acknowledgement, so a successful click can leave exactly the old idle DOM.
send.addEventListener('click',()=>{
  if(window.holdAcknowledgement){window.heldHistory=thread.innerHTML;window.heldGoal=draft();}
},true);
send.addEventListener('click',()=>{
  if(window.holdAcknowledgement){
    window.holdAcknowledgement=false;thread.innerHTML=window.heldHistory;answer=null;
    stop.hidden=true;send.hidden=true;
  }
  removeHistoryMarkers();
});
window.beginBlindReply=()=>{
  generation++;addTurn('user',window.heldGoal||'Delayed fixture request');
  answer=addTurn('assistant','Delayed fixture response in progress');
  removeHistoryMarkers();stop.hidden=false;send.hidden=true;
};
window.finishBlindReply=()=>{
  if(answer)answer.querySelector('div').textContent='Completed fixture response '+generation;
  removeHistoryMarkers();stop.hidden=true;send.hidden=!draft();
};
'''
assert BASE_FIXTURE.count("window.fixtureReady=true;") == 1
FIXTURE = BASE_FIXTURE.replace("window.fixtureReady=true;", HELPERS + "\nwindow.fixtureReady=true;")


def pane_snapshot(page, index):
    return page.evaluate("""index => {
      const p=fixtureHarness.state.panes[index],s=CGMAuto.sample(p.frame.contentDocument);
      return {path:s.pagePath,phase:p.auto.phase,mode:p.auto.mode,reason:p.auto.reason,
        userCount:s.userCount,assistantCount:s.assistantCount,finalAction:s.finalAction,
        voiceIdle:s.voiceIdle,nativeStop:s.nativeStop,streaming:s.streaming,running:s.running,
        idleSafe:s.idleSafe,contextSafe:s.contextSafe,draft:s.draft,
        attachments:s.composer.attachments,observedRunning:p.auto.observedRunning};
    }""", index)


def assert_unknown_idle(page, index=0, never_running=False):
    snapshot = pane_snapshot(page, index)
    assert snapshot["userCount"] == snapshot["assistantCount"] == 0, snapshot
    assert not any(snapshot[key] for key in (
        "finalAction", "voiceIdle", "nativeStop", "streaming", "running", "draft", "attachments"
    )), snapshot
    assert snapshot["idleSafe"] and snapshot["contextSafe"], snapshot
    if never_running:
        assert not snapshot["observedRunning"], snapshot


def initial_goal_without_acknowledgement(browser, origin):
    page, errors = prepare(browser, origin)
    assert_unknown_idle(page, never_running=True)
    save_goal(page, FIRST)
    tick(page)
    no_goal_draft(page, [], "initial unknown history starts an idle confirmation interval")
    tick(page, 7999)
    no_goal_draft(page, [], "first Goal must not be staged before 8 s of continuous idle")
    page.evaluate("fixtureHarness.state.panes[0].frame.contentWindow.holdAcknowledgement=true")
    tick(page, 1)
    check(page, "CGMAuto.readEditor(fixtureHarness.state.panes[0].frame.contentDocument.querySelector('#prompt-textarea'))===fixtureHarness.state.panes[0].auto.goal", "first Goal is staged after its 8 s idle confirmation")
    expect_submissions(page, [], "staging still uses the separate native-send confirmation step")
    tick(page, 500)
    expected = [{"path": "/c/old", "text": FIRST}]
    expect_submissions(page, expected, "first Goal reaches the native send handler exactly once")
    tick(page, 500)
    assert_unknown_idle(page, never_running=True)

    # Every edit goes through the shared native composer. Old idle history and ACK
    # timeout must never grant a second initial-send allowance.
    for text in (SECOND, LATEST, LATEST):
        save_goal(page, text, editing=True)
        tick(page, 20000)
        no_goal_draft(page, expected, "edited Goal cannot replay unchanged idle history")
    assert_unknown_idle(page, never_running=True)

    # A later real native Stop is new evidence. Its disappearance still needs
    # the full, pane-local 8 s interval before the latest Goal can be sent.
    page.evaluate("fixtureHarness.state.panes[0].frame.contentWindow.beginBlindReply()")
    tick(page, 500)
    snapshot = pane_snapshot(page, 0)
    assert snapshot["nativeStop"] and snapshot["running"] and snapshot["observedRunning"], snapshot
    page.evaluate("fixtureHarness.state.panes[0].frame.contentWindow.finishBlindReply()")
    tick(page, 500)
    tick(page, 7999)
    no_goal_draft(page, expected, "native Stop completion must settle for its own full 8 s")
    tick(page, 1)
    tick(page, 500)
    expect_submissions(page, expected + [{"path": "/c/old", "text": LATEST}], "a later completed native generation releases only the latest Goal")
    finish_case(page, errors, "unrecognized idle history allows one initial Goal; edits and ACK timeout cannot replay it")


def prepare_three_panes(browser, origin):
    page, errors = prepare(browser, origin)
    page.set_viewport_size({"width": 1600, "height": 950})
    check(page, """fixtureHarness.applySelection([
      {id:'old',url:location.origin+'/c/old',title:'Idle fixture'},
      {id:'busy',url:location.origin+'/c/busy',title:'Running fixture'},
      {id:'draft',url:location.origin+'/c/draft',title:'Draft fixture'}
    ],'columns')""", "open three independent fixture panes")
    for index in (1, 2):
        tick(page, page.evaluate("fixtureHarness.queue.remaining()"))
        page.wait_for_function("index=>fixtureHarness.state.panes[index].frame.contentWindow.fixtureReady===true", arg=index)
        tick(page)
        tick(page, 2000)
        check(page, f"fixtureHarness.state.panes[{index}].status==='ready'", "additional fixture pane loaded")
    return page, errors


def independent_initial_goals(browser, origin):
    page, errors = prepare_three_panes(browser, origin)
    for index in range(3):
        assert_unknown_idle(page, index, never_running=True)
    busy = page.frame_locator("#cgm-root iframe").nth(1)
    busy.locator("#prompt-textarea").fill(MANUAL)
    busy.get_by_test_id("send-button").click()
    draft_editor = page.frame_locator("#cgm-root iframe").nth(2).locator("#prompt-textarea")
    save_goal(page, FIRST, index=0)
    save_goal(page, BUSY_GOAL, index=1)
    save_goal(page, DRAFT_GOAL, index=2)
    draft_editor.fill(DRAFT)
    expected = [{"path": "/c/busy", "text": MANUAL}]
    tick(page)
    tick(page, 7999)
    no_goal_draft(page, expected, "another pane's Stop cannot shorten initial idle confirmation")
    assert not pane_snapshot(page, 1)["draft"], pane_snapshot(page, 1)
    assert draft_editor.input_value() == DRAFT, diagnostic_state(page)
    tick(page, 1)
    tick(page, 500)
    expected += [{"path": "/c/old", "text": FIRST}]
    expect_submissions(page, expected, "only the idle pane starts its Goal after 8 s")
    assert pane_snapshot(page, 1)["nativeStop"], pane_snapshot(page, 1)
    assert not pane_snapshot(page, 1)["draft"], pane_snapshot(page, 1)
    assert draft_editor.input_value() == DRAFT, diagnostic_state(page)

    page.evaluate("fixtureHarness.state.panes[1].frame.contentWindow.finishBlindReply()")
    tick(page, 500)
    tick(page, 7999)
    expect_submissions(page, expected, "running pane still waits for its own completed generation")
    assert not pane_snapshot(page, 1)["draft"], pane_snapshot(page, 1)
    tick(page, 1)
    tick(page, 500)
    expected += [{"path": "/c/busy", "text": BUSY_GOAL}]
    expect_submissions(page, expected, "running pane sends its Goal only after its own 8 s completion interval")
    tick(page, 60000)
    expect_submissions(page, expected, "a manual draft still blocks the third pane after 60 s")
    assert draft_editor.input_value() == DRAFT, diagnostic_state(page)
    check(page, "fixtureHarness.state.panes.every(p=>p.auto.mode==='goal')", "independent waiting keeps every Goal enabled")
    finish_case(page, errors, "three panes independently handle initial idle, running reply, and a preserved manual draft")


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
            for scenario in (initial_goal_without_acknowledgement, independent_initial_goals):
                scenario(browser, origin)
            browser.close()
    finally:
        server.shutdown()
        server.server_close()


if __name__ == "__main__":
    run()
