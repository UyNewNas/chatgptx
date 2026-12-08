"""Offline Chromium smoke test. Route chatgpt.com to a simulated SPA; no real chat data."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import tempfile, shutil, threading, time
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
EXT = str(Path(__file__).resolve().parents[1])
MOCK = '''<!doctype html><html><head><title>ChatGPT</title><style>
*{box-sizing:border-box}html,body{height:100%;margin:0;font-family:sans-serif}#app{display:flex;height:100vh;width:100vw;overflow:hidden}#app-rail{width:48px;flex:none;height:100%;background:#ccc}#chat-holder{display:flex;flex:1;min-width:0;height:100%;position:relative;transform:translateX(0)}#stage-slideover-sidebar{flex:0 0 230px;background:#eee;height:100%;padding:10px}#stage-slideover-sidebar a{display:block;margin:16px 0}#chat-region{flex:1;min-width:0;height:100%;display:flex;flex-direction:column}main{flex:1;display:flex;flex-direction:column;height:100%;min-width:0}header{padding:15px;border-bottom:1px solid #ddd}#thread{flex:1;overflow:auto;padding:15px}form{display:flex;margin:20px}textarea{flex:1;min-width:0}button{cursor:pointer} </style></head><body>
<div id="app"><div id="app-rail"><button>Rail</button></div><div id="stage-slideover-sidebar"><a href="/" data-testid="create-new-chat-button">新会话</a><a href="/c/one">任务 A</a><a href="/c/two">任务 B</a><a href="/c/three">任务 C</a><a href="/g/g-p-abc/c/four">项目 D</a></div><div id="chat-holder"><div id="chat-region"><main id="main"><header id="page-header">原生 ChatGPT 模拟页面</header><div id="thread"></div><form><textarea id="prompt-textarea"></textarea><button id="send" data-testid="send-button">发送</button></form></main></div></div></div>
<script>window.generation=0;function render(){document.title=location.pathname==='/'?'ChatGPT':location.pathname.split('/').pop()+' - ChatGPT';document.querySelector('#thread').textContent=location.pathname;if(location.pathname!=='/'){addRole('user','Earlier fixture request');addRole('assistant','Earlier completed fixture response').dataset.isComplete='true';}}render();document.querySelectorAll('a').forEach(a=>a.addEventListener('click',e=>{if(!e.shiftKey&&!e.ctrlKey&&!e.metaKey){e.preventDefault();history.pushState({},'',a.href);render();}}));window.submissions=[];let timer;const form=document.querySelector('form'),editor=document.querySelector('textarea'),send=document.querySelector('#send');function addRole(role,text){const n=document.createElement('div');n.dataset.messageAuthorRole=role;n.dataset.messageId=role+'-'+window.generation;n.textContent=text;document.querySelector('#thread').append(n);return n;}form.addEventListener('submit',e=>{e.preventDefault();if(send.disabled||!editor.value.trim())return;const text=editor.value;if(location.pathname==='/'){history.pushState({},'','/c/generated-'+Math.random().toString(36).slice(2));render();}window.generation++;window.submissions.push(text);addRole('user',text);editor.value='';send.disabled=true;send.hidden=true;const stop=document.createElement('button');stop.type='button';stop.dataset.testid='stop-button';stop.textContent='停止生成';form.append(stop);const finish=()=>{stop.remove();send.hidden=false;send.disabled=false;addRole('assistant','已完成第 '+window.generation+' 轮').dataset.isComplete='true';};stop.addEventListener('click',()=>{clearTimeout(timer);finish();});timer=setTimeout(finish,1500);});</script></body></html>'''

def run():
  requests=[]
  class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
      previous=sum(1 for path,_ in requests if path==self.path);requests.append((self.path,time.monotonic()))
      body=MOCK
      if self.path=='/c/three' and previous==0:
        body=body.replace('<div id="thread"></div>', '<div id="thread"></div><div role="alert">由于受到临时限制，此聊天暂时无法加载。请稍后重试。</div>')
      self.send_response(200);self.send_header('Content-Type','text/html; charset=utf-8');self.send_header('Content-Security-Policy',"frame-ancestors 'self'");self.send_header('X-Frame-Options','SAMEORIGIN');self.end_headers();self.wfile.write(body.encode())
    def log_message(self,*args):pass
  server=ThreadingHTTPServer(('127.0.0.1',0),Handler);threading.Thread(target=server.serve_forever,daemon=True).start()
  origin=f'http://127.0.0.1:{server.server_port}'
  with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
    # A separate test-only extension copy changes the allowed origin to a local test server.
    # No production permission or security header is changed.
    testext=Path(tmp)/'extension';shutil.copytree(EXT,testext,ignore=shutil.ignore_patterns('tests'))
    for file in ['manifest.json','core.js','background.js']:
      p=testext/file;s=p.read_text();s=s.replace('https://chatgpt.com/*','http://127.0.0.1/*') if file=='manifest.json' else s.replace('https://chatgpt.com',origin);
      if file=='core.js': s=s.replace('MIN_GAP=15000, MAX_GAP=30000, LIMIT_WAIT=60000','MIN_GAP=150, MAX_GAP=300, LIMIT_WAIT=1600')
      p.write_text(s)
    chromium=shutil.which('chromium') or shutil.which('google-chrome')
    ctx=pw.chromium.launch_persistent_context(str(Path(tmp)/'profile'), executable_path=chromium, headless=True,
      args=['--no-sandbox',f'--disable-extensions-except={testext}',f'--load-extension={testext}'], viewport={'width':1600,'height':950})
    page=ctx.pages[0];errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto(origin+'/c/one');page.locator('#cgm-root .cgm-toggle').wait_for();page.locator('#prompt-textarea').fill('原生草稿保留')
    page.locator('#cgm-root .cgm-toggle').click();dialog=page.get_by_role('dialog',name='选择多开会话');dialog.wait_for()
    assert dialog.locator('input[type=checkbox]').count()==4
    assert page.locator('#cgm-root iframe').count()==0
    dialog.get_by_text('任务 C',exact=True).click();dialog.get_by_role('searchbox').fill('任务 A');dialog.get_by_text('任务 A',exact=True).click();dialog.get_by_role('searchbox').fill('');dialog.get_by_text('任务 B',exact=True).click()
    dialog.get_by_role('button',name='选择横排布局').click();dialog.get_by_role('button',name='打开所选会话').click()
    panes=page.locator('#cgm-root .cgm-pane');assert panes.count()==3
    assert page.locator('[data-cgm-shell]').count()==1
    assert page.locator('#stage-slideover-sidebar').is_visible()
    page.wait_for_function("document.querySelector('#cgm-root .cgm-indicator').dataset.status==='retry-wait'",timeout=10000)
    assert panes.nth(0).locator('.cgm-notice').is_visible()
    assert '自动重试' in panes.nth(0).locator('.cgm-notice').inner_text()
    assert panes.nth(1).locator('.cgm-indicator').get_attribute('data-status')=='queued'
    page.wait_for_function("[...document.querySelectorAll('#cgm-root .cgm-indicator')].every(n=>n.dataset.status==='ready')",timeout=25000)
    navigations=[(path,t) for path,t in requests if path in ('/c/one','/c/two','/c/three')]
    assert [path for path,_ in navigations]==['/c/one','/c/three','/c/three','/c/one','/c/two'],navigations
    assert navigations[2][1]-navigations[1][1]>=1.6, navigations
    print('PASS: limit cooldown, same-pane retry before the next navigation',flush=True)
    assert page.locator('#cgm-root iframe').evaluate_all("fs=>fs.map(f=>f.contentWindow.location.pathname)")==['/c/three','/c/one','/c/two']
    for i in range(3):
      frame=page.frame_locator('#cgm-root iframe').nth(i)
      assert not frame.locator('#stage-slideover-sidebar').is_visible()
      assert not frame.locator('#app-rail').is_visible()
      assert frame.locator('#prompt-textarea').is_visible()
      assert abs(page.locator('#cgm-root iframe').nth(i).evaluate('(f)=>f.contentWindow.innerWidth-f.clientWidth'))<2
    print('PASS: exact multi-selection order, independent viewports, one shared sidebar',flush=True)
    frame=page.frame_locator('#cgm-root iframe').first;frame.locator('#prompt-textarea').fill('C 独立请求');frame.get_by_role('button',name='发送').click()
    assert 'C 独立请求' in frame.locator('#thread').inner_text()
    assert page.locator('#prompt-textarea').input_value()=='原生草稿保留'
    page.get_by_role('button',name='重新多选会话').click();dialog.get_by_text('任务 B',exact=True).click();dialog.get_by_text('项目 D',exact=True).click();dialog.get_by_role('button',name='打开所选会话').click()
    page.wait_for_function("[...document.querySelectorAll('#cgm-root .cgm-indicator')].every(n=>n.dataset.status==='ready')",timeout=25000)
    assert 'C 独立请求' in frame.locator('#thread').inner_text()
    assert page.locator('#cgm-root iframe').count()==3
    print('PASS: re-selection preserves existing frame and independent content',flush=True)
    page.get_by_role('link',name='任务 A').click();assert page.locator('#cgm-root .cgm-pane[data-active=true] .cgm-pane-title').inner_text()=='one'
    panes.nth(0).get_by_role('button',name='最大化此窗口').click();assert not panes.nth(1).is_visible();panes.nth(0).get_by_role('button',name='恢复全部窗口').click();assert panes.nth(1).is_visible()
    assert 'C 独立请求' in frame.locator('#thread').inner_text()
    # Automation tests: observe actual stop-to-idle transition, do not submit just from history.
    page.wait_for_function("!document.querySelector('#cgm-root iframe').contentDocument.querySelector('[data-testid=stop-button]')")
    panes.nth(0).get_by_role('button',name='单会话自动继续开关').click()
    before=frame.locator('#thread').inner_text();page.wait_for_timeout(2500);assert frame.locator('#thread').inner_text()==before
    frame.locator('#prompt-textarea').fill('自动继续测试');frame.get_by_role('button',name='发送').click()
    page.wait_for_function("document.querySelector('#cgm-root iframe').contentWindow.submissions.includes('继续')",timeout=12000)
    panes.nth(0).get_by_role('button',name='单会话自动继续开关').click()
    page.wait_for_function("!document.querySelector('#cgm-root iframe').contentDocument.querySelector('[data-testid=stop-button]')")
    page.wait_for_timeout(2500);assert page.locator('#cgm-root iframe').first.evaluate("f=>f.contentWindow.submissions.filter(x=>x==='继续').length")==1
    goal=panes.nth(1);goal.get_by_role('button',name='单会话 Goal 开关').click();gd=page.get_by_role('dialog',name='设置会话 Goal');gd.get_by_role('textbox',name='Goal 内容').fill('保持严格边界\n继续验证');gd.locator('button.cgm-primary').click()
    page.wait_for_function("document.querySelectorAll('#cgm-root iframe')[1].contentWindow.submissions.length>=2",timeout=16000)
    assert page.locator('#cgm-root iframe').nth(1).evaluate('f=>f.contentWindow.submissions')==['保持严格边界\n继续验证']*2
    # Simulate a genuine native context exhaustion notice after a completed reply.
    old_frame=page.locator('#cgm-root iframe').nth(1)
    old_frame.evaluate("""f=>{const d=f.contentDocument;const warning=d.createElement('div');warning.setAttribute('role','alert');warning.textContent="You've reached the maximum length for this conversation, but you can keep talking by starting a new chat.";d.querySelector('main').append(warning);}""")
    page.wait_for_function("document.querySelectorAll('#cgm-root .cgm-pane')[1].querySelector('.cgm-auto-label').textContent.includes('续接')",timeout=12000)
    page.wait_for_function("document.querySelectorAll('#cgm-root iframe')[1].contentWindow.location.pathname.startsWith('/c/generated-') && document.querySelectorAll('#cgm-root iframe')[1].contentWindow.submissions.length>=2",timeout=25000)
    assert goal.get_by_role('button',name='单会话 Goal 开关').get_attribute('aria-pressed')=='true'
    assert goal.get_by_role('button',name='在新标签页查看上一个已满的聊天').is_visible()
    assert page.locator('#cgm-root iframe').count()==3
    assert old_frame.evaluate('f=>f.contentWindow.submissions')==['保持严格边界\n继续验证']*2
    print('PASS: native context exhaustion rolls the same pane into a fresh chat, continues Goal, retains old chat',flush=True)
    page.get_by_role('button',name='停止全部自动继续与 Goal').click()
    page.wait_for_function("[...document.querySelectorAll('#cgm-root iframe')].every(f=>!f.contentDocument.querySelector('[data-testid=stop-button]'))")
    page.wait_for_timeout(2500);assert page.locator('#cgm-root iframe').nth(1).evaluate('f=>f.contentWindow.submissions.length')==2
    print('PASS: independent auto-continue, multiline Goal loop, all-stop and no historical replay',flush=True)
    page.get_by_role('button',name='退出工作台，恢复原始页面').click();assert page.locator('#cgm-root iframe').count()==0
    assert page.locator('[data-cgm-shell]').count()==0;assert page.locator('#prompt-textarea').input_value()=='原生草稿保留';assert page.url.endswith('/c/one')
    print('PASS: maximize without reload, close workspace restores original draft',flush=True)
    page.reload();page.locator('#cgm-root .cgm-toggle').wait_for();assert page.locator('#cgm-root iframe').count()==0
    page.locator('#cgm-root .cgm-toggle').click();dialog.get_by_role('button',name='载入上次保存的会话选择').click();assert dialog.locator('input:checked').count()==3
    assert not errors,errors
    print('PASS: restore is explicit, no unsolicited reloads; no page errors',flush=True)
    ctx.close()
  server.shutdown()
if __name__=='__main__':run()
