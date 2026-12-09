"""Native failure and no-reply breaker regressions in offline Chromium.

Only generic fixture requests are sent, within a local HTTP server. The real
sampler, pane scheduler, native editors and Goal controls run without production
test hooks. No ChatGPT account, live conversation, or remote message is used.
"""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import os
import shutil
import threading

from playwright.sync_api import sync_playwright

from browser_goal_helpers import goal_bar, native_editor, open_goal_editor, pane_frame, save_goal
from browser_goal_update_test import finish_case
from browser_rollover_test import FIXTURE as BASE_FIXTURE, check, diagnostic_state, expect_submissions, prepare, tick

GOAL = "Continue the native-failure fixture task."
HEALTHY_GOAL = "Continue the independent healthy fixture task."
DRAFT = "My unsent fixture draft"
FAULT_TEXT = "会话异常，需要刷新"
TIMEOUT = "消息传输超时。请重试。"
NO_RESPONSE = "未收到 ChatGPT 的回复。请检查网络连接。"

HELPERS = r'''
function stripFixtureRoles(){
  for(const node of thread.querySelectorAll('*')){
    for(const attr of ['data-turn','data-turn-id','data-message-author-role','data-is-complete','data-is-streaming'])node.removeAttribute(attr);
  }
  voice.removeAttribute('data-testid');voice.hidden=true;
}
window.makeBlind=()=>{window.blindFixture=true;stripFixtureRoles();};
send.addEventListener('click',()=>{if(window.blindFixture)stripFixtureRoles();});
window.finishEmpty=()=>{
  answer?.remove();answer=null;stop.hidden=true;voice.hidden=!!window.blindFixture;
};
function failureCard(text,plain=false){
  const card=document.createElement('section');card.className='fixture-native-error';
  if(!plain)card.setAttribute('role','alert');
  const prose=document.createElement('p');prose.textContent=text;
  const retry=document.createElement('button');retry.type='button';retry.textContent='重试';
  card.append(prose,retry);return card;
}
window.showFailure=({text,plain=false,blind=false})=>{
  window.finishEmpty();
  const current=thread.lastElementChild||addTurn('user','Synthetic pending request');
  current.append(failureCard(text,plain));
  if(blind)stripFixtureRoles();
};
window.addQuotedFailure=kind=>{
  const card=failureCard('消息传输超时。请重试。',true);
  if(kind==='old')thread.firstElementChild.append(card);
  else if(kind==='user')thread.querySelector('[data-message-author-role="user"]').append(card);
  else if(kind==='assistant'){
    const prose=document.createElement('div');prose.className='markdown';
    prose.append(card);thread.querySelector('[data-message-author-role="assistant"]').append(prose);
  }else if(kind==='goal')document.querySelector('[data-cgm-goal-bar]').append(card);
  else if(kind==='hidden'){card.hidden=true;thread.lastElementChild.append(card);}
  else if(kind==='retry'){
    card.querySelector('p').textContent='An ordinary completed fixture reply';
    thread.lastElementChild.append(card);
  }
};
window.finishStatusOnly=()=>{
  const body=answer.querySelector('[data-message-author-role="assistant"]');
  body.replaceChildren();const status=document.createElement('div');status.setAttribute('role','status');status.textContent='Working…';body.append(status);
  answer.removeAttribute('data-is-streaming');answer.dataset.isComplete='true';stop.hidden=true;voice.hidden=false;
};
window.addHealthyHistory=()=>{
  generation++;addTurn('user','Earlier healthy request');
  answer=addTurn('assistant','Earlier healthy reply');answer.dataset.isComplete='true';
};
'''
assert BASE_FIXTURE.count("window.fixtureReady=true;") == 1
FIXTURE = BASE_FIXTURE.replace("window.fixtureReady=true;", HELPERS + "\nwindow.fixtureReady=true;")


def bar_button(page, name, index=0):
    return goal_bar(page, index).get_by_role("button", name=name, exact=True)


def start_goal(page, text=GOAL, index=0):
    save_goal(page, text, index=index)
    tick(page)
    tick(page, 500)
    tick(page, 500)


def assert_blocked(page, index=0):
    snapshot = page.evaluate("""index=>{
      const p=fixtureHarness.state.panes[index];
      return {phase:p.auto.phase,mode:p.auto.mode,fault:p.auto.fault,status:p.auto.status(),count:p.auto.count};
    }""", index)
    assert snapshot["phase"] == "blocked" and snapshot["mode"] == "off", snapshot
    assert FAULT_TEXT in snapshot["status"], snapshot
    assert goal_bar(page, index).get_attribute("data-state") == "blocked", snapshot
    assert FAULT_TEXT in goal_bar(page, index).locator(".cgm-native-goal-hint").inner_text()
    pane = page.locator("#cgm-root .cgm-pane").nth(index)
    assert FAULT_TEXT in pane.locator(".cgm-auto-label").inner_text()
    assert pane.get_by_role("button", name="单会话 Goal 开关", exact=True).is_disabled()
    assert pane.get_by_role("button", name="编辑当前 Goal", exact=True).is_disabled()
    assert pane.get_by_role("button", name="查看本窗口的回复完成判定（不含聊天或 Goal 内容）", exact=True).is_visible()
    # The card may exit editing after a fault, or leave cancellation available;
    # neither save nor edit/resume may restart the blocked submission cycle.
    for name in ("编辑 Goal", "继续 Goal", "暂停 Goal", "保存原生输入框为 Goal"):
        control = bar_button(page, name, index)
        if control.count() and control.is_visible():
            assert control.is_disabled(), (name, snapshot)


def native_errors_block_immediately(browser, origin):
    variants = [(TIMEOUT, False, False), (NO_RESPONSE, False, False),
                (TIMEOUT, True, False), (NO_RESPONSE, True, True)]
    for text, plain, blind in variants:
        page, errors = prepare(browser, origin)
        start_goal(page)
        expected = [{"path": "/c/old", "text": GOAL}]
        expect_submissions(page, expected, "one Goal reached native submission before the failure")
        page.evaluate("args=>fixtureHarness.state.panes[0].frame.contentWindow.showFailure(args)", {"text": text, "plain": plain, "blind": blind})
        tick(page, 500)
        assert_blocked(page)
        check(page, "CGMAuto.sample(fixtureHarness.state.panes[0].doc).blocked==='error'", "native timeout/no-response is classified as an error")
        native_editor(page).fill(DRAFT)
        pane_frame(page).locator(".fixture-native-error").evaluate_all("nodes=>nodes.forEach(n=>n.remove())")
        tick(page, 3600000)
        assert_blocked(page)
        assert native_editor(page).input_value() == DRAFT
        check(page, "!fixtureHarness.state.panes[0].auto.enable('goal','Another generic goal')&&!fixtureHarness.state.panes[0].auto.confirmCompleted()", "a disappeared error and explicit re-enable cannot bypass the refresh latch")
        expect_submissions(page, expected, "error removal or long waiting never automatically retries")
        finish_case(page, errors, f"native {'plain' if plain else 'alert'} {'blind' if blind else 'recognized'} failure blocks immediately and preserves drafts")


def paused_or_editing_errors_remain_visible(browser, origin):
    for editing in (False, True):
        page, errors = prepare(browser, origin)
        start_goal(page)
        if editing:
            open_goal_editor(page, editing=True)
            native_editor(page).fill(DRAFT)
        else:
            bar_button(page, "暂停 Goal").click()
            native_editor(page).fill(DRAFT)
        page.evaluate("text=>fixtureHarness.state.panes[0].frame.contentWindow.showFailure({text,plain:true})", NO_RESPONSE)
        tick(page, 500)
        assert_blocked(page)
        assert native_editor(page).input_value() == DRAFT, "fault detection must preserve the user's current editor text"
        tick(page, 60000)
        expect_submissions(page, [{"path": "/c/old", "text": GOAL}], "paused/editing status cannot hide a fault or send again")
        finish_case(page, errors, ("editing" if editing else "paused") + " Goal shows the blocking refresh-required reason")


def authored_and_historical_errors_are_not_native_failures(browser, origin):
    for kind in ("user", "assistant", "old", "goal", "hidden", "retry"):
        page, errors = prepare(browser, origin)
        # Establish authored/history fixtures before enabling Goal. Mutating a
        # real user turn after activation must correctly invalidate readiness;
        # that lifecycle protection is independent of failure classification.
        if kind != "goal":
            page.evaluate("kind=>fixtureHarness.state.panes[0].frame.contentWindow.addQuotedFailure(kind)", kind)
        save_goal(page, GOAL)
        if kind == "goal":
            page.evaluate("kind=>fixtureHarness.state.panes[0].frame.contentWindow.addQuotedFailure(kind)", kind)
        check(page, "!CGMAuto.sample(fixtureHarness.state.panes[0].doc).blocked", kind + " content is not a current native error")
        tick(page)
        tick(page, 500)
        expect_submissions(page, [{"path": "/c/old", "text": GOAL}], kind + " content cannot falsely block native sending")
        check(page, "!fixtureHarness.state.panes[0].auto.fault", kind + " content does not latch a fault")
        finish_case(page, errors, kind + " prose/control is excluded from native failure detection")


def blind_no_reply_cycles_have_a_hard_bound(browser, origin):
    page, errors = prepare(browser, origin)
    page.evaluate("fixtureHarness.state.panes[0].frame.contentWindow.makeBlind()")
    save_goal(page, GOAL)
    tick(page)
    tick(page, 8000)
    tick(page, 500)
    tick(page, 500)
    expected = [{"path": "/c/old", "text": GOAL}]
    expect_submissions(page, expected, "unknown idle history retains its one-time initial send")
    page.evaluate("fixtureHarness.state.panes[0].frame.contentWindow.finishEmpty()")
    tick(page, 500)
    tick(page, 8000)
    tick(page, 500)
    tick(page, 500)
    expected *= 2
    expect_submissions(page, expected, "one unverified native Stop completion permits only the second submission")
    # Even hours of genuine native busy state must not itself be a fault.
    tick(page, 3600000)
    check(page, "fixtureHarness.state.panes[0].auto.phase==='generating'&&!fixtureHarness.state.panes[0].auto.fault", "long busy replies are not timed out by the no-reply breaker")
    page.evaluate("fixtureHarness.state.panes[0].frame.contentWindow.finishEmpty()")
    tick(page, 500)
    tick(page, 8000)
    assert_blocked(page)
    expect_submissions(page, expected, "second unverified completion is blocked before a third submission")
    check(page, "fixtureHarness.state.panes[0].auto.noReplyCount===2", "diagnostics retain the two unverified submissions")
    destination = os.environ.get("CHATGPTX_SCREENSHOT_DIR")
    if destination:
        directory = Path(destination)
        directory.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=str(directory / "blocked-no-reply.png"), full_page=True)
    tick(page, 3600000)
    expect_submissions(page, expected, "waiting cannot resume a blocked unknown-history cycle")
    finish_case(page, errors, "full pane scheduler blocks two empty native cycles before the third Goal")


def healthy_pane_continues_beside_a_fault(browser, origin):
    page, errors = prepare(browser, origin)
    check(page, """fixtureHarness.applySelection([
      {id:'old',url:location.origin+'/c/old',title:'Failure fixture'},
      {id:'healthy',url:location.origin+'/c/healthy',title:'Healthy fixture'}
    ],'columns')""", "open the independent second pane")
    tick(page, page.evaluate("fixtureHarness.queue.remaining()"))
    page.wait_for_function("fixtureHarness.state.panes[1].frame.contentWindow.fixtureReady===true")
    tick(page)
    tick(page, 2000)
    # The second route starts empty; add completed, recognized fixture history.
    page.evaluate("fixtureHarness.state.panes[1].frame.contentWindow.addHealthyHistory()")
    tick(page)
    start_goal(page, GOAL, index=0)
    page.evaluate("text=>fixtureHarness.state.panes[0].frame.contentWindow.showFailure({text,plain:true})", TIMEOUT)
    tick(page, 500)
    assert_blocked(page, index=0)
    start_goal(page, HEALTHY_GOAL, index=1)
    # A global send gap can defer staging, so advance it before asserting.
    tick(page, 3000)
    tick(page, 500)
    tick(page, 500)
    for _ in range(4):
        page.evaluate("fixtureHarness.state.panes[1].frame.contentWindow.finish()")
        tick(page, 500)
        tick(page, 8000)
        tick(page, 500)
        tick(page, 500)
        assert_blocked(page, index=0)
        check(page, "!fixtureHarness.state.panes[1].auto.fault&&fixtureHarness.state.panes[1].auto.mode==='goal'", "new substantive replies reset only their own pane's no-reply streak")
    expected = [{"path": "/c/old", "text": GOAL}] + [{"path": "/c/healthy", "text": HEALTHY_GOAL}] * 5
    expect_submissions(page, expected, "healthy pane keeps sending once per real completed reply while failure pane remains blocked")
    finish_case(page, errors, "one failed pane cannot stop an independent healthy Goal")


def status_only_reply_is_not_substantive(browser, origin):
    page, errors = prepare(browser, origin)
    start_goal(page)
    page.evaluate("fixtureHarness.state.panes[0].frame.contentWindow.finishStatusOnly()")
    tick(page, 500)
    tick(page, 60000)
    check(page, "CGMAuto.sample(fixtureHarness.state.panes[0].doc).assistantSubstantive===false", "activity-only markup is not a substantive assistant result")
    check(page, "fixtureHarness.state.panes[0].auto.noReplyCount===1", "status text cannot clear the pending-submission streak")
    # Without a substantive completion or blind native fallback, this case can
    # remain waiting; it must never turn progress labels into a repeated send.
    expect_submissions(page, [{"path": "/c/old", "text": GOAL}], "completed status-only wrapper cannot authorize a new Goal")
    finish_case(page, errors, "status-only assistant markup cannot acknowledge a real reply")


def refreshed_document_requires_manual_resume(browser, origin):
    for native_button in (True, False):
        page, errors = prepare(browser, origin)
        start_goal(page)
        page.evaluate("text=>fixtureHarness.state.panes[0].frame.contentWindow.showFailure({text,plain:true})", TIMEOUT)
        tick(page, 500)
        assert_blocked(page)
        expected = [{"path": "/c/old", "text": GOAL}]
        page.evaluate("window.fixtureFaultDoc=fixtureHarness.state.panes[0].frame.contentDocument")
        if native_button:
            # A visible refresh action does not acquire permission to discard
            # an unsent ordinary draft; dismissing the existing prompt preserves it.
            native_editor(page).fill(DRAFT)
            page.once("dialog", lambda dialog: dialog.dismiss())
            bar_button(page, "刷新异常会话").click()
            check(page, "fixtureHarness.state.panes[0].frame.contentDocument===fixtureFaultDoc", "cancelled refresh retains the same document")
            assert native_editor(page).input_value() == DRAFT
            assert_blocked(page)
            native_editor(page).fill("")
            # This fixture keeps its hidden Stop node mounted. The existing
            # navigation guard conservatively confirms that explicit reload.
            page.once("dialog", lambda dialog: dialog.accept())
            bar_button(page, "刷新异常会话").click()
            tick(page, page.evaluate("fixtureHarness.queue.remaining()"))
        else:
            page.evaluate("fixtureHarness.state.panes[0].frame.contentWindow.location.reload()")
        page.wait_for_function("""()=>{
          const p=fixtureHarness.state.panes[0];
          return p.frame.contentDocument!==fixtureFaultDoc&&p.frame.contentWindow.fixtureReady===true;
        }""")
        tick(page)
        tick(page, 2000)
        check(page, "fixtureHarness.state.panes[0].status==='ready'&&!fixtureHarness.state.panes[0].auto.fault&&fixtureHarness.state.panes[0].auto.mode==='off'", "a newly loaded document clears the fault without enabling automation")
        assert page.evaluate("fixtureHarness.state.panes[0].lastGoal") == GOAL, "same-chat refresh retains the saved target"
        tick(page, 60000)
        expect_submissions(page, expected, "reloading cannot automatically replay the saved Goal")
        assert goal_bar(page).get_attribute("data-state") == "off"
        assert bar_button(page, "刷新异常会话").is_hidden()
        assert bar_button(page, "继续 Goal").is_enabled()
        bar_button(page, "继续 Goal").click()
        tick(page)
        tick(page, 500)
        expect_submissions(page, expected * 2, "explicit resume after refreshed history submits the retained Goal once")
        finish_case(page, errors, ("Goal refresh button" if native_button else "native iframe reload") + " clears fault but waits for manual resume")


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
            for scenario in (native_errors_block_immediately, paused_or_editing_errors_remain_visible,
                             authored_and_historical_errors_are_not_native_failures,
                             blind_no_reply_cycles_have_a_hard_bound,
                             healthy_pane_continues_beside_a_fault, status_only_reply_is_not_substantive,
                             refreshed_document_requires_manual_resume):
                scenario(browser, origin)
            browser.close()
    finally:
        server.shutdown()
        server.server_close()


if __name__ == "__main__":
    run()
