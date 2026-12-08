"""Real Chromium, offline DOM fixture: unchanged Pro output, old-history churn,
new voice-control variant, and native completion toolbar outside author node.
No login or network use. Logical time is advanced deterministically.
"""
from pathlib import Path
import shutil
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
SCRIPT=r'''() => {
 const A=window.CGMAuto, doc=document.querySelector('iframe').contentDocument;
 const thread=doc.querySelector('#thread'),editor=doc.querySelector('#prompt-textarea'),voice=doc.querySelector('#voice'),stop=doc.querySelector('#stop'),send=doc.querySelector('#send');
 const assert=(ok,msg)=>{if(!ok)throw Error(msg);};let now=100, clicks=0;
 function article(role,body){const a=doc.createElement('article'),m=doc.createElement('div');m.dataset.messageAuthorRole=role;m.textContent=role==='user'?body:'';a.append(m);if(role==='assistant'){const p=doc.createElement('div');p.className='markdown';p.textContent=body;a.append(p);}thread.append(a);return a;}
 function toolbar(a){const b=doc.createElement('button');b.dataset.testid='copy-turn-action-button';b.textContent='Copy';a.append(b);}
 function busy(v){stop.hidden=!v;voice.hidden=v;}
 editor.addEventListener('input',()=>{send.hidden=!A.readEditor(editor);voice.hidden=!!A.readEditor(editor);});
 send.addEventListener('click',()=>{assert(A.readEditor(editor)==='same goal','draft correct');clicks++;editor.replaceChildren();send.hidden=true;busy(true);});
 const current=article('user','same goal');const old=article('assistant','same complete output');
 busy(true);const cycle=new A.AutoCycle();cycle.observe(A.sample(doc),now);cycle.enable('goal','same goal',now);
 assert(cycle.phase==='generating','opened during real native generation');
 toolbar(old);busy(false);now+=20000;cycle.observe(A.sample(doc),now);now+=A.FALLBACK_SETTLE;cycle.observe(A.sample(doc),now);
 assert(cycle.phase==='ready','same body now complete '+cycle.diagnostics());
 for(let i=0;i<5;i++){
   const base=A.sample(doc);assert(cycle.claim()==='same goal','ready round '+i);assert(A.writeDraft(doc,editor,'same goal'),'write');
   const staged=A.sample(doc);assert(A.stageDecision({base,text:'same goal',deadline:now+15000},staged,now)==='click','stage');cycle.observe(staged,now);cycle.sent(now);staged.composer.send.click();
   // Identical text, no native IDs or numbered turns; keep prior DOM connected.
   const user=article('user','same goal'),answer=article('assistant','same complete output');
   const tool=doc.createElement('div');tool.textContent='working tool';answer.prepend(tool);
   now+=1000;cycle.observe(A.sample(doc),now);assert(cycle.claim()===null,'still busy');
   toolbar(answer);busy(false);now+=1000;cycle.observe(A.sample(doc),now);tool.textContent='completed tool, latency changed';
   // The latest response body is unchanged; activity labels do not affect it.
   now+=A.FALLBACK_SETTLE;cycle.observe(A.sample(doc),now);assert(cycle.phase==='ready','completion '+i+' '+cycle.diagnostics());
   assert(cycle.mode==='goal','mode persists');now+=A.SEND_GAP;
 }
 assert(clicks===5&&cycle.count===5,'exactly five native clicks');return {rounds:cycle.count,clicks,mode:cycle.mode,phase:cycle.phase};
}'''
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=shutil.which('chromium') or shutil.which('google-chrome'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
    page=browser.new_page(viewport={'width':1000,'height':800})
    page.set_content('''<iframe style="width:500px;height:700px" srcdoc='<main id="main"><div id="thread" style="height:500px;overflow:auto"></div><form><div id="prompt-textarea" contenteditable="true" style="width:300px;height:40px;border:1px solid"></div><button id="voice" type="button" data-testid="composer-speech-button">Voice</button><button id="stop" type="button" data-testid="stop-button" hidden>Stop</button><button id="send" type="button" data-testid="send-button" hidden>Send</button></form></main>'></iframe>''')
    page.wait_for_function("document.querySelector('iframe').contentDocument.querySelector('#prompt-textarea') !== null")
    page.add_script_tag(content=(ROOT/'automation.js').read_text());print('PASS: Pro completion native iframe',page.evaluate(SCRIPT));browser.close()
