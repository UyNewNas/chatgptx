"""Offline Chromium regression for context exhaustion and Goal continuation.

Run the real DOM detector and full pane orchestration against a local fixture.
Only the permitted origin, heartbeat scheduling and extension storage transport
are adapted in memory; navigation, editor events and native submit clicks are
real browser operations. The observed warning uses public UI wording; all
conversation content and DOM fixtures are synthetic, not live-site acceptance.
"""
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
import shutil
import threading

from playwright.sync_api import sync_playwright

from browser_goal_helpers import save_goal

ROOT = Path(__file__).resolve().parents[1]
SOURCE = Path(os.environ.get("CHATGPTX_SOURCE_DIR", str(ROOT)))
GOAL = "Continue the same task\nKeep the agreed scope."
FIXTURE = r'''<!doctype html><html><head><title>Fixture - ChatGPT</title>
<style>
html,body{margin:0;height:100%;font:16px sans-serif}body{display:flex}
nav{width:180px;flex:none}main{flex:1;min-width:0;height:100%;display:flex;flex-direction:column}
header{padding:12px}#thread{flex:1;overflow:auto;padding:12px}form{padding:15px;display:flex}
#prompt-textarea{flex:1;height:55px;border:1px solid}button{padding:8px}#notice{padding:12px}
</style></head><body><nav id="sidebar"><a href="/c/old">Old chat</a></nav>
<main id="main"><header>Native conversation fixture</header><div id="thread"></div>
<form><textarea id="prompt-textarea"></textarea><button type="button" id="voice" data-testid="voice-mode-button">Voice</button>
<button type="button" id="stop" data-testid="stop-button" hidden>Stop</button>
<button type="button" id="send" data-testid="send-button" hidden>Send</button></form></main>
<script>
let editor=document.querySelector('#prompt-textarea');
if(parent.fixtureRichEditor){
 const rich=document.createElement('div');rich.id='prompt-textarea';rich.contentEditable='true';rich.className='ProseMirror';rich.setAttribute('role','textbox');editor.replaceWith(rich);editor=rich;
}
const send=document.querySelector('#send'),stop=document.querySelector('#stop'),voice=document.querySelector('#voice'),thread=document.querySelector('#thread');
const draft=()=>typeof editor.value==='string'?editor.value:editor.innerText.replace(/\n\n/g,'\n').trim();
window.submissions=[];window.draftInputs=[];let generation=0,answer;
function addTurn(role,text){
 const n=document.createElement('article');n.dataset.turn=role;n.dataset.turnId=role+'-'+generation;
 const body=document.createElement('div');body.dataset.messageAuthorRole=role;body.textContent=text;n.append(body);thread.append(n);return n;
}
if(location.pathname==='/c/old'){addTurn('user','Earlier task');answer=addTurn('assistant','Earlier completed answer');answer.dataset.isComplete='true';}
window.showNotice=kind=>{
 document.querySelector('#notice')?.remove();const n=document.createElement('section');n.id='notice';
 if(kind==='split')n.innerHTML='<div role="alert">已达到此对话的长度上限。</div><button type="button">开始新聊天</button>';
 else if(kind.startsWith('observed-')||kind==='quoted-user'){
   if(!['observed-user-plain','observed-user-long-tail'].includes(kind))n.setAttribute('role','alert');
   n.innerHTML='<p>你已达到此对话的长度上限，你可以开始新聊天以继续对话。</p><button type="button">开始新聊天</button>';
 }
 else{n.setAttribute('role','alert');n.textContent=kind==='chinese'?'此对话的长度已达上限，你可以开始新的聊天以继续对话。':"You've reached the maximum length for this conversation, but you can keep talking by starting a new chat.";}
 if(kind.startsWith('observed-user-')||kind==='quoted-user'){
   generation++;const user=addTurn('user','Most recent task request');
   // Native failure UI belongs to the outer turn but is a sibling of message
   // content. The negative fixture puts the same card inside user-authored text.
   (kind==='quoted-user'?user.querySelector('[data-message-author-role]'):user).append(n);
 }else document.querySelector('main').insertBefore(n,document.querySelector('form'));
 if(kind==='observed-user-long-tail'){
   const extra=document.createElement('div');extra.setAttribute('aria-hidden','true');extra.style.display='none';
   for(let i=0;i<360;i++)extra.append(document.createElement('span'));
   document.querySelector('main').append(extra);
 }
 if(kind==='observed-user-blind')for(const node of thread.querySelectorAll('[data-turn], [data-message-author-role]')){
   node.removeAttribute('data-turn');node.removeAttribute('data-turn-id');node.removeAttribute('data-message-author-role');
 }
};
editor.addEventListener('input',()=>{
 const text=draft();window.draftInputs.push(text);send.hidden=!text.trim();voice.hidden=!!text.trim();
 if(window.contextOnInput&&text){window.contextOnInput=false;window.showNotice('english');}
});
send.addEventListener('click',()=>{
 const text=draft();if(!text.trim()||send.disabled||!stop.hidden)return;
 window.submissions.push(text);parent.fixtureSubmissions.push({path:location.pathname,text});
 if(location.pathname==='/')history.pushState({},'','/c/generated-fixture');
 generation++;addTurn('user',text);answer=addTurn('assistant','Working');answer.dataset.isStreaming='true';
 if(typeof editor.value==='string')editor.value='';else editor.replaceChildren();send.hidden=true;voice.hidden=true;stop.hidden=false;
});
window.finish=()=>{answer.removeAttribute('data-is-streaming');answer.dataset.isComplete='true';answer.querySelector('div').textContent='Completed response '+generation;stop.hidden=true;voice.hidden=false;};
window.fixtureReady=true;
</script></body></html>'''


def tick(page, milliseconds=0):
    page.evaluate("ms=>{window.fixtureNow+=ms;window.fixtureHarness.heartbeat();}", milliseconds)


def diagnostic_state(page):
    return page.evaluate("""() => {
      const p=window.fixtureHarness?.state.panes[0];
      if(!p)return null;
      const s=CGMAuto.sample(p.frame.contentDocument);
      return {status:p.status,mode:p.auto.mode,phase:p.auto.phase,
        blocked:s?.blocked,reason:p.auto.reason,path:s?.pagePath,
        sample:s&&{userCount:s.userCount,assistantCount:s.assistantCount,
          running:s.running,nativeStop:s.nativeStop,streaming:s.streaming,
          finalAction:s.finalAction,voiceIdle:s.voiceIdle,idleSafe:s.idleSafe,
          migrationSafe:s.migrationSafe,hasDraft:!!s.draft},
        diagnostics:p.auto.diagnostics(),submissions:fixtureSubmissions};
    }""")


def check(page, expression, message):
    if not page.evaluate(expression):
        raise AssertionError((message, diagnostic_state(page)))


def expect_submissions(page, expected, message):
    actual = page.evaluate("fixtureSubmissions")
    if actual != expected:
        raise AssertionError((message, {"expected": expected, "actual": actual}, diagnostic_state(page)))


def editor_snapshot(page):
    return page.evaluate("""() => {
      const n=fixtureHarness.state.panes[0].frame.contentDocument.querySelector('#prompt-textarea');
      return {logical:CGMAuto.readEditor(n),html:n.innerHTML,rendered:n.innerText,
        textContent:n.textContent,value:typeof n.value==='string'?n.value:null};
    }""")


def prepare(browser, origin, rich=False):
    page = browser.new_page(viewport={"width": 1200, "height": 850})
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    # Match manifest all_frames CSS injection in each new iframe document,
    # including later pane navigation or Goal rollover. Keep the native page's
    # own markup and editor handlers intact.
    child_css = json.dumps((SOURCE / "workspace.css").read_text())
    page.add_init_script("""(() => {
      if(window===window.top)return;
      const css=""" + child_css + """;
      const install=()=>{
        if(!document.head||document.querySelector('style[data-cgm-fixture-style]'))return;
        const style=document.createElement('style');style.setAttribute('data-cgm-fixture-style','');
        style.textContent=css;document.head.append(style);
      };
      if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',install,{once:true});
      else install();
    })();""")
    page.goto(origin + "/c/host")
    page.evaluate("""() => {
      window.fixtureNow=100000;Date.now=()=>window.fixtureNow;
      window.fixtureSubmissions=[];
      window.chrome={runtime:{sendMessage:async()=>({}),onMessage:{addListener(){}}}};
    }""")
    page.evaluate("rich=>window.fixtureRichEditor=rich", rich)
    page.add_style_tag(content=(SOURCE / "workspace.css").read_text())
    for name in ("core.js", "dom.js", "automation.js"):
        source = (SOURCE / name).read_text()
        if name == "core.js":
            source = source.replace("https://chatgpt.com", origin)
        page.add_script_tag(content=source)
    source = (SOURCE / "content.js").read_text()
    source = source.replace("setInterval(heartbeat,500)", "void 0")
    source = source.replace(
        "  bootPromise=boot();",
        "  window.fixtureHarness={state,queue,heartbeat,applySelection};\n  bootPromise=boot();",
    )
    page.add_script_tag(content=source)
    page.wait_for_selector("#cgm-root .cgm-toggle")
    check(page, "fixtureHarness.applySelection([{id:'old',url:location.origin+'/c/old',title:'Old chat'}],'grid')", "open one real pane")
    page.wait_for_function("fixtureHarness.state.panes[0].frame.contentWindow.fixtureReady===true")
    tick(page)
    tick(page, 2000)
    check(page, "fixtureHarness.state.panes[0].status==='ready'", "old chat loaded")
    page.evaluate("window.fixtureOldFrame=fixtureHarness.state.panes[0].frame")
    return page, errors


def enable_goal(page):
    save_goal(page, GOAL)


def finish_rollover(page, errors, case):
    tick(page, 2000)
    check(page, "fixtureHarness.state.panes[0].status==='queued' && fixtureHarness.state.panes[0].auto.mode==='goal'", case + ": context notice queues Goal migration")
    check(page, "fixtureSubmissions.length===0", case + ": nothing sent into exhausted chat")
    remaining = page.evaluate("fixtureHarness.queue.remaining()")
    assert 15000 <= remaining <= 30000, (case, remaining)
    tick(page, remaining - 1)
    check(page, "fixtureHarness.state.panes[0].frame===fixtureOldFrame", case + ": cooldown honored")
    tick(page, 1)
    page.wait_for_function("fixtureHarness.state.panes[0].frame!==fixtureOldFrame && fixtureHarness.state.panes[0].frame.contentWindow.fixtureReady===true")
    check(page, "fixtureHarness.state.panes.length===1 && fixtureHarness.state.panes[0].previousChat===location.origin+'/c/old'", case + ": same pane retains old chat link")
    check(page, "fixtureHarness.state.panes[0].frame.contentWindow.location.pathname==='/'", case + ": actual blank route loaded")
    tick(page)
    tick(page, 2000)
    tick(page, 500)
    expect_submissions(page, [{"path": "/", "text": GOAL}], case + ": original Goal submitted exactly once on new chat")
    check(page, "fixtureHarness.state.panes[0].auto.mode==='goal' && fixtureHarness.state.panes[0].auto.rollovers===1", case + ": Goal remains enabled")
    tick(page, 500)
    page.evaluate("fixtureHarness.state.panes[0].frame.contentWindow.finish()")
    tick(page, 500)
    # The witnessed native Stop -> final toolbar + voice transition selects
    # native-completion, whose stability requirement is 4 s (not paired's 2 s).
    tick(page, 3999)
    check(page, "fixtureHarness.state.panes[0].auto.phase==='settling'", case + ": native completion still settling before 4 s")
    expect_submissions(page, [{"path": "/", "text": GOAL}], case + ": no send before native completion has settled")
    tick(page, 1)
    check(page, "fixtureHarness.state.panes[0].auto.phase==='claimed'", case + ": Goal becomes staged at 4 s")
    tick(page, 500)
    expect_submissions(page, [{"path": "/", "text": GOAL}, {"path": "/c/generated-fixture", "text": GOAL}], case + ": Goal continues after next completed response")
    page.get_by_role("button", name="停止全部自动继续与 Goal", exact=True).click()
    page.evaluate("fixtureHarness.state.panes[0].frame.contentWindow.finish()")
    tick(page, 60000)
    check(page, "fixtureSubmissions.length===2", case + ": all-stop prevents further sends")
    assert not errors, errors
    print("PASS:", case, "— real DOM, cooldown, new iframe, identical Goal and continued response", flush=True)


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
            for kind in ("chinese", "observed-chinese", "split", "observed-user-alert", "observed-user-plain", "observed-user-blind", "observed-user-long-tail"):
                page, errors = prepare(browser, origin)
                page.evaluate("kind=>fixtureHarness.state.panes[0].frame.contentWindow.showNotice(kind)", kind)
                if kind == "observed-user-blind":
                    check(page, "(()=>{const s=CGMAuto.sample(fixtureHarness.state.panes[0].frame.contentDocument);return s.userCount===0&&s.assistantCount===0;})()", "native warning fixture has no recognizable user/assistant roles")
                enable_goal(page)
                tick(page)
                finish_rollover(page, errors, kind + " native warning")
                page.close()

            page, errors = prepare(browser, origin)
            page.evaluate("fixtureHarness.state.panes[0].frame.contentWindow.showNotice('quoted-user')")
            enable_goal(page)
            tick(page)
            tick(page, 60000)
            check(page, "CGMAuto.sample(fixtureHarness.state.panes[0].frame.contentDocument).blocked===''", "quoted warning inside user message is not native context exhaustion")
            check(page, "fixtureHarness.state.panes[0].frame===fixtureOldFrame && fixtureSubmissions.length===0", "user-authored warning cannot create a new chat")
            assert not errors, errors
            print("PASS: matching warning inside user-authored content never initiates migration", flush=True)
            page.close()

            for rich in (False, True):
                page, errors = prepare(browser, origin, rich)
                enable_goal(page)
                # The user has already saved Goal from the shared composer.
                # Raise the notice only when the scheduler stages its own draft.
                page.evaluate("(()=>{const w=fixtureHarness.state.panes[0].frame.contentWindow;w.contextOnInput=true;w.draftInputs=[];})()")
                tick(page)
                check(page, "CGMAuto.readEditor(fixtureHarness.state.panes[0].frame.contentDocument.querySelector('#prompt-textarea')).length>0", "Goal draft was staged")
                tick(page, 500)
                check(page, "CGMAuto.readEditor(fixtureHarness.state.panes[0].frame.contentDocument.querySelector('#prompt-textarea'))===''", "context warning retracts exactly the extension's unsent draft")
                assert page.evaluate("fixtureHarness.state.panes[0].frame.contentWindow.draftInputs") == [GOAL, ""], "retracting the owned draft dispatches native input"
                finish_rollover(page, errors, "warning during " + ("ProseMirror" if rich else "textarea") + " Goal staging")
                page.close()

            for rich, text in ((False, "My edited draft"), (True, GOAL)):
                page, errors = prepare(browser, origin, rich)
                enable_goal(page)
                tick(page)
                editor = page.frame_locator("#cgm-root iframe").locator("#prompt-textarea")
                # Real trusted interaction cancels extension ownership, even if
                # the user's final text happens to equal the staged Goal.
                editor.click()
                # In the rich-editor case the staged Goal already has native
                # paragraph structure. Clicking takes ownership without using
                # Playwright fill to rewrite that structure.
                if not rich:
                    editor.fill(text)
                before = editor_snapshot(page)
                if before["logical"] != text:
                    raise AssertionError(("manual draft starts with the expected literal text", {"expected": text, "before": before}, diagnostic_state(page)))
                page.evaluate("fixtureHarness.state.panes[0].frame.contentWindow.showNotice('english')")
                tick(page, 500)
                tick(page, 60000)
                check(page, "fixtureHarness.state.panes[0].frame===fixtureOldFrame && fixtureSubmissions.length===0", "manual interaction blocks navigation and automatic send")
                after = editor_snapshot(page)
                if after["logical"] != text or after["html"] != before["html"] or after["value"] != before["value"]:
                    raise AssertionError(("manual draft text and DOM are preserved exactly", {"expected": text, "before": before, "after": after}, diagnostic_state(page)))
                assert not errors, errors
                print("PASS: a manually owned draft is preserved, including unchanged Goal text; no navigation or send", flush=True)
                page.close()
            browser.close()
    finally:
        server.shutdown()
        server.server_close()


if __name__ == "__main__":
    run()
