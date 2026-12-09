"""Offline real Chromium fixture for bounded 0/0 completion fallback.
All three iframes deliberately lack message-author and completion selectors.
Use real DOM sampling, editor input events and native button clicks. Logical
clock advances deterministically; this is not live ChatGPT verification.
"""
from pathlib import Path
from html import escape
import shutil
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parents[1]
FIXTURE='''<main id="main"><div id="thread" style="height:260px;overflow:auto"><div>Existing completed reply</div></div><form><div id="prompt-textarea" contenteditable="true" style="width:240px;height:35px;border:1px solid"></div><button id="voice" type="button">Audio</button><button id="stop" type="button" data-testid="stop-button" hidden>Stop</button><button id="send" type="button" data-testid="send-button" hidden>Send</button></form></main>'''
SCRIPT=r'''() => {
 const A=window.CGMAuto, assert=(ok,msg)=>{if(!ok)throw Error(msg);};
 let now=100;
 const panes=[...document.querySelectorAll('iframe')].map((frame,i)=>{
  const doc=frame.contentDocument,thread=doc.querySelector('#thread'),editor=doc.querySelector('#prompt-textarea'),voice=doc.querySelector('#voice'),stop=doc.querySelector('#stop'),send=doc.querySelector('#send');
  const p={doc,cycle:new A.AutoCycle(),goal:'same goal '+i,clicks:0};
  p.busy=v=>{stop.hidden=!v;voice.hidden=v;};
  editor.addEventListener('input',()=>{send.hidden=!A.readEditor(editor);voice.hidden=!!A.readEditor(editor);});
  send.addEventListener('click',()=>{assert(A.readEditor(editor)===p.goal,'correct draft');p.clicks++;editor.replaceChildren();send.hidden=true;p.busy(true);thread.append(doc.createElement('div'));});
  p.finish=()=>{thread.lastElementChild.textContent='Completed response';p.busy(false);};
  p.observe=()=>p.cycle.observe(A.sample(doc),now);
  p.submit=()=>{const base=A.sample(doc);assert(p.cycle.claim()===p.goal,'claim '+i+' '+p.cycle.diagnostics());assert(A.writeDraft(doc,editor,p.goal),'write');const staged=A.sample(doc);assert(A.stageDecision({base,text:p.goal,deadline:now+15000},staged,now)==='click','stage');p.cycle.observe(staged,now);p.cycle.sent(now);staged.composer.send.click();};
  p.observe();p.cycle.enable('goal',p.goal,now);p.submit();p.observe();
  return p;
 });
 function tick(dt){now+=dt;panes.forEach(p=>p.observe());}
 // A real Stop-to-idle transition can release the first blind continuation,
 // but repeated unverified cycles must never turn into an unlimited loop.
 for(let round=0;round<2;round++){
  panes[1].finish();panes[2].finish();tick(500);
  for(const p of panes.slice(1)){const s=A.sample(p.doc);assert(s.userCount===0&&s.assistantCount===0&&!s.finalAction&&!s.voiceIdle&&!s.running&&s.idleSafe,'exact blind diagnostic');assert(p.cycle.diagnostics().includes('native-stop-idle'),'fallback evidence');}
  tick(A.NATIVE_IDLE_SETTLE-1);assert(panes.every(p=>p.cycle.phase!=='ready'),'no early sends');tick(1);
  assert(panes[0].cycle.phase==='generating','busy A protected');
  for(const p of panes.slice(1)){
   if(round===0){assert(p.cycle.phase==='ready','first B/C continuation');p.submit();p.observe();}
   else{assert(p.cycle.phase==='blocked'&&p.cycle.mode==='off','unverified B/C cycles block');assert(p.cycle.claim()===null,'no third blind send');}
  }
  // Length of active generation is not an error signal. The other two panes'
  // counters/faults cannot interrupt this still-running pane.
  tick(3600000);assert(panes[0].cycle.phase==='generating'&&!panes[0].cycle.fault,'long active A protected');
  panes[0].finish();tick(500);tick(A.NATIVE_IDLE_SETTLE);
  if(round===0){assert(panes[0].cycle.phase==='ready','first A continuation');panes[0].submit();panes[0].observe();}
  else assert(panes[0].cycle.phase==='blocked'&&panes[0].cycle.claim()===null,'A also stops before third unverified send');
 }
 assert(A.MAX_UNANSWERED_GOALS===2,'documented unverified submission budget');
 assert(panes.every(p=>p.clicks===2&&p.cycle.count===2&&p.cycle.phase==='blocked'),'at most two unverified submissions per pane');
 assert(panes.every(p=>p.cycle.status().includes('会话异常，需要刷新')),'actionable refresh-required status');
 panes.forEach(p=>p.cycle.stop());panes.forEach(p=>p.finish());tick(60000);assert(panes.every(p=>p.cycle.claim()===null),'all stop');
 return panes.map(p=>({clicks:p.clicks,rounds:p.cycle.count,phase:p.cycle.phase}));
}'''
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=shutil.which('chromium') or shutil.which('google-chrome'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
    page=browser.new_page(viewport={'width':1400,'height':800})
    page.set_content(''.join(f'<iframe style="width:390px;height:500px" srcdoc="{escape(FIXTURE,quote=True)}"></iframe>' for _ in range(3)))
    page.wait_for_function("[...document.querySelectorAll('iframe')].every(f=>f.contentDocument?.querySelector('#prompt-textarea'))")
    page.add_script_tag(content=(ROOT/'automation.js').read_text())
    print('PASS: bounded native Stop-to-idle 0/0, three actual Chromium iframes',page.evaluate(SCRIPT))
    browser.close()
