"""Offline real Chromium DOM / same-origin srcdoc iframe tests (no network or account).
Exercises the production automation module and native input/button events.
The simulated page explicitly does not expose inner user IDs or Stop controls.
"""
from pathlib import Path
import shutil
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = r'''() => {
 const assert = (x,msg) => { if (!x) throw Error(msg); };
 const A = window.CGMAuto;
 const doc = document.querySelector('iframe').contentDocument;
 const thread=doc.querySelector('#thread'),form=doc.querySelector('form'),editor=doc.querySelector('#prompt-textarea');
 const voice=doc.querySelector('#voice'),send=doc.querySelector('#send');
 let order=0,now=1000,submissions=[];
 function addTurn(role,text,final=false) {
   const article=doc.createElement('article');article.dataset.turn=role;
   article.dataset.testid='conversation-turn-'+(++order);article.dataset.turnId='native-'+order;
   const content=doc.createElement('div');content.className='message';content.textContent=text;article.append(content);
   if(final){const copy=doc.createElement('button');copy.dataset.testid='copy-turn-action-button';copy.textContent='复制';article.append(copy);}
   thread.append(article);return article;
 }
 function toolbar(article){const b=doc.createElement('button');b.dataset.testid='copy-turn-action-button';b.textContent='复制';article.append(b);}
 function controls(){const draft=A.readEditor(editor);send.hidden=!draft;voice.hidden=!!draft;}
 editor.addEventListener('input',controls);
 send.addEventListener('click',e=>{e.preventDefault();const text=A.readEditor(editor);if(!text)throw Error('empty submission');submissions.push(text);editor.replaceChildren();send.hidden=true;voice.hidden=true;});
 addTurn('user','identical goal');addTurn('assistant','initial answer',true);
 controls();
 const cycle=new A.AutoCycle(),goal='identical goal\nline 2';cycle.observe(A.sample(doc),now);cycle.enable('goal',goal,now);
 for(let i=1;i<=5;i++){
   let base=A.sample(doc);assert(cycle.claim()===goal,'ready '+i);
   assert(A.writeDraft(doc,editor,goal),'draft writer '+i);
   const staged=A.sample(doc);assert(base.voiceIdle&&!staged.voiceIdle,'voice changed '+i);
   assert(A.stageDecision({text:goal,base,deadline:now+15000},staged,now)==='click','stage '+i);
   cycle.observe(staged,now);assert(cycle.sent(now),'sent '+i);staged.composer.send.click();
   assert(submissions.length===i,'exact native click count '+i);
   // New user role is omitted entirely to reproduce virtualized / unknown user markup.
   const partial=addTurn('assistant','partial '+i);
   now+=21000;cycle.observe(A.sample(doc),now);assert(cycle.claim()===null,'partial cannot send '+i);
   // Long thinking and complete reply with no detected Stop button.
   partial.querySelector('.message').textContent='finished reply '+i;toolbar(partial);voice.hidden=false;
   now+=30000;cycle.observe(A.sample(doc),now);assert(cycle.phase==='settling','settling '+i+': '+cycle.diagnostics());
   now+=A.SETTLE;cycle.observe(A.sample(doc),now);assert(cycle.phase==='ready','completed '+i+': '+cycle.diagnostics());
   assert(cycle.mode==='goal','goal preserved '+i);
   now+=A.SEND_GAP;
 }
 assert(cycle.count===5&&submissions.length===5,'five actual native clicks');
 assert(submissions.every(t=>t===goal),'unchanged Goal');
 return {rounds:cycle.count,submissions:submissions.length,phase:cycle.phase,mode:cycle.mode};
}'''

def run():
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=shutil.which('chromium') or shutil.which('google-chrome'), headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
        page=browser.new_page(viewport={'width':1000,'height':800})
        page.set_content('''<iframe style="width:500px;height:700px" srcdoc='<main id="main"><div id="thread" style="height:500px;overflow:auto"></div><form><div id="prompt-textarea" class="ProseMirror" contenteditable="true" style="width:300px;height:40px;border:1px solid black"></div><button id="voice" type="button" data-testid="voice-mode-button">Voice</button><button id="send" type="button" data-testid="send-button" hidden>Send</button></form></main>'></iframe>''')
        page.wait_for_function("document.querySelector('iframe').contentDocument.querySelector('#prompt-textarea') !== null")
        page.add_script_tag(content=(ROOT/'automation.js').read_text())
        result=page.evaluate(SCRIPT)
        print('PASS: real Chromium srcdoc iframe',result)
        browser.close()

if __name__=='__main__':
    run()
