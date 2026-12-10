/* Integration tests against actual content.js orchestration, using fake frame/DOM adapters.
   No production test hooks and no network traffic. */
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const Core=require('../core.js'),Auto=require('../automation.js');
const ORIGIN=Core.ORIGIN,goal='严格保持范围\n继续推进';
const oldSample={user:'u1',assistant:'a1',hasAnswer:true,running:false,blocked:'context',idleSafe:false,migrationSafe:true};
const blank={user:'',assistant:'',hasAnswer:false,running:false,blocked:'',idleSafe:true,contextSafe:true,migrationSafe:true,draft:''};
function harness(){
 let time=10000;const calls=[];
 class Clock extends Date{static now(){return time;}}
 // Both production modules must share the clock, including AutoCycle methods
 // whose omitted timestamp defaults to Date.now() when a dialog saves Goal.
 const autoContext={Date:Clock,module:{exports:{}}};vm.createContext(autoContext);vm.runInContext(fs.readFileSync(path.join(__dirname,'../automation.js'),'utf8'),autoContext);const PaneAuto=autoContext.module.exports;
 const doc=(sample,title='ChatGPT')=>({title,sample,documentElement:{},addEventListener(){},removeEventListener(){}});
 const setFrame=(f,url,sample)=>{f.contentDocument=doc(sample);f.contentDocument.location={pathname:new URL(url).pathname};f.contentWindow={location:{origin:ORIGIN,href:url}};};
 function frame(){return {isConnected:true,style:{},setAttribute(){},addEventListener(){},replaceWith(next){calls.push(['replace',next]);this.isConnected=false;},set src(url){calls.push(['navigate',url]);setFrame(this,url,{...blank});}};}
 const parent={};parent.top=parent;
 const c={window:parent,document:{createElement:()=>frame()},CGMCore:{...Core,LoadQueue:class extends Core.LoadQueue{constructor(){super({clock:()=>time,gap:15000});}}},CGMDom:{findChatLayout:()=>null,loadError:()=>null,ready:()=>true},CGMAuto:{...PaneAuto,sample:d=>({...d.sample,pageDoc:d,pagePath:d.location?.pathname||d.sample.pagePath||''}),writeDraft:(d,e,text)=>{e.value=text;d.sample={...d.sample,draft:text,idleSafe:false,composer:{editor:e,send:{disabled:false,getAttribute:()=>null,click:()=>{calls.push(['submit',text]);d.sample={...blank,user:'new-u1',running:true,idleSafe:false};}}}};return true;},clearDraft:(d,e,text)=>{
   // Native-editor adapter: orchestration must still own the exact editor/text.
   // The real editor mutation and input event are exercised by the DOM fixtures.
   if(d.sample.composer?.editor!==e||d.sample.draft!==text||e.value!==text)return false;
   e.value='';calls.push(['clear',text]);d.sample={...d.sample,draft:'',migrationSafe:!d.sample.running&&!d.sample.composer.attachments,idleSafe:!d.sample.blocked&&!d.sample.running&&!d.sample.composer.attachments};return true;
 }},Date:Clock,console};
 vm.createContext(c);const source=fs.readFileSync(path.join(__dirname,'../content.js'),'utf8');const at=source.indexOf('  bootPromise=boot();');assert.ok(at>0);
 vm.runInContext(source.slice(0,at)+`\nupdateControls=()=>{};updateAutomationControls=()=>{};save=()=>{};applyChildLayout=()=>{};toast=message=>callsForToast(message);globalThis.h={state,queue,scheduleRollover,pump,syncFrame,stopPaneAuto,stopAllAuto,observeAutomation,attachFrameDoc,savePaneGoal,openGoal,cancelGoalEdit,saveNativeGoal,toggleGoalPause,deleteGoal};})();`,Object.assign(c,{callsForToast:message=>calls.push(['toast',message])}));
 const h=c.h;h.state.enabled=true;const p={id:1,url:ORIGIN+'/c/old',title:'Old',status:'ready',auto:new PaneAuto.AutoCycle(),frame:frame(),previousChat:null,rollover:null,notice:{},noticeText:{},retry:{},dismiss:{},doc:null};setFrame(p.frame,p.url,{...oldSample});p.doc=p.frame.contentDocument;h.state.panes=[p];p.auto.observe({...oldSample},time);p.auto.enable('goal',goal,time);p.auto.observe({...oldSample},time);time+=Auto.SETTLE;p.auto.observe({...oldSample},time);
 return {h,p,calls,setFrame,tick:n=>{time+=n;return time;},now:()=>time};
}
test('actual pane orchestration: one pane, serial cooldown, fresh route, original Goal, native submit once',()=>{
 const {h,p,calls,tick,now}=harness(),old=p.frame;
 assert.equal(h.scheduleRollover(p,p.doc.sample,now()),true);assert.equal(p.status,'queued');assert.equal(p.frame,old);assert.equal(p.auto.mode,'goal');h.pump();assert.equal(calls.length,0);
 tick(14999);h.pump();assert.equal(calls.length,0);tick(1);h.pump();assert.equal(p.status,'loading');assert.notEqual(p.frame,old);assert.equal(p.previousChat,ORIGIN+'/c/old');assert.equal(p.url,ORIGIN+'/');assert.equal(p.auto.mode,'goal');assert.equal(h.state.panes.length,1);
 h.syncFrame(p);assert.equal(p.status,'loading');tick(2000);h.syncFrame(p);assert.equal(p.status,'ready');assert.equal(p.auto.phase,'ready');assert.equal(p.auto.goal,goal);assert.equal(p.rollover,null);
 p.doc.sample={...blank,composer:{editor:{}}};h.observeAutomation();assert.equal(p.auto.phase,'claimed');tick(500);h.observeAutomation();assert.equal(p.auto.phase,'awaiting');assert.deepEqual(calls.filter(x=>x[0]==='submit'),[['submit',goal]]);tick(500);h.observeAutomation();assert.equal(calls.filter(x=>x[0]==='submit').length,1);
});
test('actual all-stop cancels queued migration without closing the old conversation',()=>{
 const {h,p,calls,tick,now}=harness(),old=p.frame;h.scheduleRollover(p,p.doc.sample,now());h.stopAllAuto('手动停止');assert.equal(p.auto.mode,'off');assert.equal(p.rollover,null);assert.equal(p.status,'ready');assert.equal(p.frame,old);tick(60000);h.pump();assert.equal(calls.length,0);
});
test('actual queue rechecks draft and original route immediately before replacing iframe',()=>{
 const {h,p,calls,tick,now}=harness(),old=p.frame;h.scheduleRollover(p,p.doc.sample,now());p.doc.sample={...oldSample,migrationSafe:false,draft:'新草稿'};tick(15000);h.pump();assert.equal(p.frame,old);assert.equal(p.status,'ready');assert.equal(p.auto.mode,'goal');assert.equal(calls.length,0);
});
test('actual migration refuses a redirected history page and stops safely at timeout',()=>{
 const {h,p,tick,now,setFrame,calls}=harness();h.scheduleRollover(p,p.doc.sample,now());tick(15000);h.pump();setFrame(p.frame,ORIGIN+'/c/unrelated',{...blank,user:'history-user',assistant:'history-answer'});h.syncFrame(p);tick(31000);h.syncFrame(p);assert.equal(p.status,'error');assert.equal(p.auto.mode,'off');assert.equal(p.previousChat,ORIGIN+'/c/old');assert.equal(calls.filter(x=>x[0]==='submit').length,0);
});
test('actual frame remount keeps an opted-in Goal on the same chat but not an unrelated chat',()=>{
 const {h,p,setFrame}=harness();const old=p.doc;setFrame(p.frame,p.url,{...oldSample});h.attachFrameDoc(p,p.frame.contentDocument,p.url);assert.notEqual(p.doc,old);assert.equal(p.auto.mode,'goal');setFrame(p.frame,ORIGIN+'/c/different',{...blank});h.attachFrameDoc(p,p.frame.contentDocument,ORIGIN+'/c/different');assert.equal(p.auto.mode,'off');
});
test('context notice during owned Goal staging clears only that draft and resumes it once in the new chat',()=>{
 const {h,p,calls,tick,now}=harness();p.auto.reset();p.doc.sample={...blank,user:'old-user',assistant:'old-answer',hasAnswer:true,composer:{editor:{}}};p.auto.observe(p.doc.sample,now());p.auto.enable('goal',goal,now());
 h.observeAutomation();assert.equal(p.auto.phase,'claimed');assert.equal(p.doc.sample.draft,goal);
 p.doc.sample={...p.doc.sample,blocked:'context',migrationSafe:false,idleSafe:false};tick(500);h.observeAutomation();
 assert.equal(p.doc.sample.draft,'');assert.equal(calls.filter(x=>x[0]==='submit').length,0);assert.equal(p.auto.goal,goal);
 tick(Auto.SETTLE);h.observeAutomation();assert.equal(p.status,'queued');tick(15000);h.pump();assert.equal(p.status,'loading');assert.equal(p.previousChat,ORIGIN+'/c/old');
 h.syncFrame(p);tick(2000);h.syncFrame(p);p.doc.sample={...blank,composer:{editor:{}}};h.observeAutomation();tick(500);h.observeAutomation();
 assert.deepEqual(calls.filter(x=>x[0]==='clear'),[['clear',goal]]);assert.deepEqual(calls.filter(x=>x[0]==='submit'),[['submit',goal]]);assert.equal(p.auto.goal,goal);assert.equal(p.auto.mode,'goal');
 tick(60000);h.observeAutomation();assert.equal(calls.filter(x=>x[0]==='submit').length,1);
});
test('context rollover leaves a pre-existing user draft intact',()=>{
 const {h,p,calls,tick,now}=harness(),draft='这是尚未发送的手动草稿';p.auto.reset();p.doc.sample={...blank,draft,idleSafe:false,migrationSafe:false,composer:{editor:{value:draft}}};p.auto.observe(p.doc.sample,now());p.auto.enable('goal',goal,now());h.observeAutomation();
 p.doc.sample={...p.doc.sample,blocked:'context'};tick(500);h.observeAutomation();tick(60000);h.observeAutomation();h.pump();
 assert.equal(p.doc.sample.draft,draft);assert.equal(p.doc.sample.composer.editor.value,draft);assert.equal(p.auto.mode,'goal');assert.equal(p.status,'ready');assert.equal(calls.length,0);
});
test('context rollover never clears an edited Goal draft or a replacement editor',()=>{
 for(const replace of [false,true]){
  const {h,p,calls,tick,now}=harness();p.auto.reset();p.doc.sample={...blank,user:'old-user',assistant:'old-answer',hasAnswer:true,composer:{editor:{}}};p.auto.observe(p.doc.sample,now());p.auto.enable('goal',goal,now());h.observeAutomation();assert.equal(p.auto.phase,'claimed');
  const draft=replace?goal:'手动修改过的 Goal';const editor=replace?{value:draft}:p.doc.sample.composer.editor;editor.value=draft;
  p.doc.sample={...p.doc.sample,composer:{...p.doc.sample.composer,editor},draft,blocked:'context',migrationSafe:false,idleSafe:false};tick(500);h.observeAutomation();tick(60000);h.observeAutomation();h.pump();
  assert.equal(p.doc.sample.draft,draft);assert.equal(editor.value,draft);assert.equal(p.auto.mode,'goal');assert.equal(p.status,'ready');assert.equal(calls.length,0);
 }
});
test('authorized fresh-chat document replacement during readiness keeps Goal and submits once',()=>{
 const {h,p,calls,tick,now,setFrame}=harness();h.scheduleRollover(p,p.doc.sample,now());tick(15000);h.pump();h.syncFrame(p);const first=p.doc;
 setFrame(p.frame,ORIGIN+'/',{...blank});h.syncFrame(p);assert.notEqual(p.doc,first);assert.equal(p.auto.mode,'goal');assert.equal(p.auto.phase,'rolling');assert.equal(p.status,'loading');
 tick(1999);h.syncFrame(p);assert.equal(p.status,'loading');tick(1);h.syncFrame(p);assert.equal(p.status,'ready');assert.equal(p.auto.goal,goal);
 p.doc.sample={...blank,composer:{editor:{}}};h.observeAutomation();tick(500);h.observeAutomation();assert.deepEqual(calls.filter(x=>x[0]==='submit'),[['submit',goal]]);assert.equal(p.auto.mode,'goal');
});
test('a document replacement on an unrelated blank route cannot inherit the rollover Goal',()=>{
 const {h,p,calls,tick,now,setFrame}=harness();h.scheduleRollover(p,p.doc.sample,now());tick(15000);h.pump();h.syncFrame(p);
 setFrame(p.frame,ORIGIN+'/g/unrelated',{...blank});h.syncFrame(p);tick(2000);h.syncFrame(p);h.observeAutomation();
 assert.equal(p.auto.mode,'off');assert.equal(p.rollover,null);assert.equal(calls.filter(x=>x[0]==='submit').length,0);
});
test('actual content scheduler repeats Goal after missed busy state with unchanged user fingerprint',()=>{
 const {h,p,calls,tick,now}=harness();p.auto.reset();const modern=n=>({...blank,user:'same',assistant:'answer-'+n,userCount:1,assistantCount:n,assistantKey:'answer-id-'+n,tailAssistant:true,assistantBody:true,finalAction:true,voiceIdle:true,hasAnswer:true,composer:{editor:{}}});
 p.doc.sample=modern(1);p.auto.observe(p.doc.sample,now());p.auto.enable('goal',goal,now());h.observeAutomation();assert.equal(p.auto.phase,'claimed');
 for(let n=2;n<=6;n++){
  tick(500);h.observeAutomation();assert.equal(p.auto.phase,'awaiting');assert.equal(calls.filter(x=>x[0]==='submit').length,n-1);
  // Skip the mock busy sample; the next heartbeat sees a new completed assistant only.
  p.doc.sample=modern(n);tick(21000);h.observeAutomation();assert.equal(p.auto.phase,'settling');
  tick(Auto.SETTLE);h.observeAutomation();assert.equal(p.auto.mode,'goal');assert.equal(p.auto.phase,'claimed');
 }
 assert.equal(p.auto.mode,'goal');assert.equal(calls.filter(x=>x[0]==='submit').length,5);assert.equal(p.auto.count,5);
 h.stopAllAuto();tick(1000);h.observeAutomation();assert.equal(calls.filter(x=>x[0]==='submit').length,5);
});

test('actual content scheduler resumes two blind 0/0 completed panes while another is still generating',()=>{
 const {h,p,calls,tick,now}=harness();
 const mk=(pane,mode='goal')=>{
   const d=pane.doc;const editor={};
   pane.url=ORIGIN+'/';pane.frame.contentWindow.location.href=pane.url;d.location={pathname:'/'};
   const idle={...blank,pageDoc:d,pagePath:'/',userCount:0,assistantCount:0,tailAssistant:false,finalAction:false,voiceIdle:false,nativeStop:false,streaming:false,composer:{editor,attachments:false}};
   // Staging in the fake adapter retains this native sample identity.
   pane.auto.reset();d.sample=idle;pane.auto.observe(idle,now());pane.auto.enable(mode,'goal '+pane.id,now());
   return idle;
 };
 const mkPane=id=>{const d={title:'Pane '+id,documentElement:{}};return {id,url:ORIGIN+'/c/'+id,title:d.title,status:'ready',doc:d,frame:{contentDocument:d,contentWindow:{location:{href:ORIGIN+'/c/'+id}}},auto:new p.auto.constructor()};};
 const q=mkPane(2),r=mkPane(3);h.state.panes=[p,q,r];
 const samples=[mk(p),mk(q),mk(r)];const panes=[p,q,r];
 // Each Goal starts on a proven new chat. Native submission assigns a chat URL,
 // then every pane has its own witnessed native Stop on that conversation.
 for(let i=0;i<3;i++){const x=panes[i];assert.equal(x.auto.claim(),'goal '+x.id);assert.equal(x.auto.sent(now()),true);x.url=ORIGIN+'/c/'+x.id;x.frame.contentWindow.location.href=x.url;x.doc.location.pathname='/c/'+x.id;samples[i]={...samples[i],pagePath:x.doc.location.pathname};x.doc.sample={...samples[i],nativeStop:true,running:true,idleSafe:false};}
 h.observeAutomation();
 // First pane remains busy, second/third match the user's diagnostic.
 q.doc.sample=samples[1];r.doc.sample=samples[2];tick(500);h.observeAutomation();
 tick(Auto.NATIVE_IDLE_SETTLE-1);h.observeAutomation();assert.equal(calls.filter(x=>x[0]==='submit').length,0);
 tick(1);h.observeAutomation();assert.equal(q.auto.phase,'claimed');assert.equal(r.auto.phase,'ready');assert.equal(p.auto.phase,'generating');
 tick(500);h.observeAutomation();assert.equal(q.auto.phase,'awaiting');assert.deepEqual(calls.filter(x=>x[0]==='submit'),[['submit','goal 2']]);
 // Mock the real q Stop after native send rather than the adapter's generic sample.
 q.doc.sample={...samples[1],nativeStop:true,running:true,idleSafe:false};tick(Auto.SEND_GAP);h.observeAutomation();assert.equal(r.auto.phase,'claimed');
 tick(500);h.observeAutomation();assert.deepEqual(calls.filter(x=>x[0]==='submit'),[['submit','goal 2'],['submit','goal 3']]);assert.equal(p.auto.mode,'goal');assert.equal(p.auto.count,1);
 h.stopAllAuto();tick(60000);h.observeAutomation();assert.equal(calls.filter(x=>x[0]==='submit').length,2);
});

const completed=(n=1,extra={})=>({...blank,user:'user-'+n,assistant:'answer-'+n,userCount:n,assistantCount:n,assistantKey:'answer-id-'+n,tailAssistant:true,assistantBody:true,finalAction:true,voiceIdle:true,nativeStop:false,streaming:false,hasAnswer:true,composer:{editor:{},attachments:false},...extra});
function startEditableGoal(f,text='original goal'){
 f.p.auto.reset();f.p.doc.sample=completed();
 assert.equal(f.h.savePaneGoal(f.p,text),true);
}
test('saving Goal while awaiting acknowledgement keeps the old reply pending and sends only the latest edit',()=>{
 const f=harness(),{h,p,calls,tick}=f;startEditableGoal(f);h.observeAutomation();tick(500);h.observeAutomation();
 assert.equal(p.auto.phase,'awaiting');assert.equal(p.auto.count,1);
 // Native submission can precede any new user/assistant DOM by many heartbeats.
 p.doc.sample=completed();assert.equal(h.savePaneGoal(p,'second goal'),true);assert.equal(h.savePaneGoal(p,'latest goal'),true);
 assert.equal(p.auto.phase,'awaiting');assert.equal(p.auto.count,1);assert.equal(p.lastGoal,'latest goal');
 tick(60000);h.observeAutomation();assert.deepEqual(calls.filter(x=>x[0]==='submit'),[['submit','original goal']]);
 p.doc.sample=completed(2);h.observeAutomation();tick(Auto.SETTLE-1);h.observeAutomation();assert.equal(calls.filter(x=>x[0]==='submit').length,1);
 tick(1);h.observeAutomation();tick(500);h.observeAutomation();assert.deepEqual(calls.filter(x=>x[0]==='submit'),[['submit','original goal'],['submit','latest goal']]);assert.equal(p.auto.count,2);
 tick(60000);h.observeAutomation();assert.equal(calls.filter(x=>x[0]==='submit').length,2);
});
test('saving Goal preserves queued and loading context rollover and uses the latest Goal in the fresh chat',()=>{
 for(const phase of ['queued','loading']){
  const {h,p,calls,tick,now}=harness();p.auto.count=3;p.auto.rollovers=2;
  assert.equal(h.scheduleRollover(p,p.doc.sample,now()),true);const migration=p.rollover;
  if(phase==='loading'){tick(15000);h.pump();}
  assert.equal(p.status,phase);assert.equal(h.savePaneGoal(p,'new rollover goal'),true);
  assert.equal(p.rollover,migration);assert.equal(p.auto.phase,'rolling');assert.equal(p.auto.count,3);assert.equal(p.auto.rollovers,2);
  if(phase==='queued'){h.pump();assert.equal(calls.filter(x=>x[0]==='navigate').length,0);tick(15000);h.pump();}
  h.syncFrame(p);tick(2000);h.syncFrame(p);assert.equal(p.status,'ready');assert.equal(p.auto.goal,'new rollover goal');
  p.doc.sample={...blank,userCount:0,assistantCount:0,tailAssistant:false,assistantBody:false,finalAction:false,voiceIdle:true,composer:{editor:{},attachments:false}};
  h.observeAutomation();tick(500);h.observeAutomation();
  assert.deepEqual(calls.filter(x=>x[0]==='submit'),[['submit','new rollover goal']]);assert.equal(p.auto.count,4);assert.equal(p.auto.rollovers,3);
 }
});
test('saving an already completed Goal replaces only its owned unsent draft and submits the latest text once',()=>{
 const f=harness(),{h,p,calls,tick}=f;startEditableGoal(f);h.observeAutomation();
 assert.equal(p.auto.phase,'claimed');assert.equal(p.doc.sample.draft,'original goal');
 assert.equal(h.savePaneGoal(p,'second goal'),true);assert.equal(h.savePaneGoal(p,'latest goal'),true);
 assert.deepEqual(calls.filter(x=>x[0]==='clear'),[['clear','original goal']]);assert.equal(p.doc.sample.draft,'');assert.equal(p.auto.count,0);
 h.observeAutomation();tick(500);h.observeAutomation();assert.deepEqual(calls.filter(x=>x[0]==='submit'),[['submit','latest goal']]);assert.equal(p.auto.count,1);
 tick(60000);h.observeAutomation();assert.equal(calls.filter(x=>x[0]==='submit').length,1);
});
test('saving Goal cannot clear a manually changed draft or a replacement editor and resumes after their next completed turn',()=>{
 for(const replaceEditor of [false,true]){
  const f=harness(),{h,p,calls,tick}=f;startEditableGoal(f);h.observeAutomation();
  const text=replaceEditor?'original goal':'manually edited draft',editor=replaceEditor?{value:text}:p.doc.sample.composer.editor;editor.value=text;
  p.doc.sample={...p.doc.sample,draft:text,composer:{...p.doc.sample.composer,editor}};
  assert.equal(h.savePaneGoal(p,'latest goal'),true);tick(60000);h.observeAutomation();
  assert.equal(p.doc.sample.draft,text);assert.equal(editor.value,text);assert.equal(p.auto.goal,'latest goal');assert.equal(p.auto.mode,'goal');
  assert.deepEqual(calls.filter(x=>x[0]==='clear'||x[0]==='submit'),[]);
  // After the user sends the retained draft, its new completed answer may re-arm.
  p.doc.sample=completed(2);h.observeAutomation();tick(Auto.SETTLE);h.observeAutomation();tick(500);h.observeAutomation();
  assert.deepEqual(calls.filter(x=>x[0]==='submit'),[['submit','latest goal']]);
 }
});
test('saving Goal in one pane keeps another pane\'s staged native send intact',()=>{
 const {h,p,calls,tick}=harness();p.auto.reset();p.doc.sample=completed(2,{running:true,nativeStop:true,finalAction:false,voiceIdle:false,idleSafe:false});
 const d={title:'Second',sample:completed(),location:{pathname:'/c/second'},documentElement:{}};
 const q={id:2,url:ORIGIN+'/c/second',title:'Second',status:'ready',doc:d,frame:{contentDocument:d,contentWindow:{location:{href:ORIGIN+'/c/second'}}},auto:new p.auto.constructor(),rollover:null};
 h.state.panes.push(q);assert.equal(h.savePaneGoal(q,'second pane goal'),true);h.observeAutomation();assert.equal(q.auto.phase,'claimed');
 assert.equal(h.savePaneGoal(p,'first pane new goal'),true);assert.equal(q.doc.sample.draft,'second pane goal');
 tick(500);h.observeAutomation();assert.deepEqual(calls.filter(x=>x[0]==='submit'),[['submit','second pane goal']]);assert.equal(calls.filter(x=>x[0]==='clear').length,0);
 assert.equal(q.auto.count,1);assert.equal(p.auto.count,0);assert.equal(p.auto.phase,'generating');
});
test('first Goal or idle Continue conversion with an unavailable document cannot reuse stale completion',()=>{
 for(const priorMode of ['off','continue']){
  const {h,p,calls,tick,now}=harness();p.auto.reset();p.doc.sample=completed();p.auto.observe(p.doc.sample,now());const d=p.doc;
  if(priorMode==='continue'){p.auto.enable('continue','',now());assert.equal(p.auto.phase,'idle');}
  p.frame.contentDocument=null;assert.equal(h.savePaneGoal(p,'new goal'),true);h.observeAutomation();assert.equal(calls.filter(x=>x[0]==='submit').length,0);
  d.sample=completed(1,{finalAction:false,voiceIdle:false});p.frame.contentDocument=d;h.observeAutomation();tick(60000);h.observeAutomation();
  assert.equal(calls.filter(x=>x[0]==='submit').length,0);assert.equal(p.auto.mode,'goal');
  d.sample={...d.sample,finalAction:true,voiceIdle:true};h.observeAutomation();tick(Auto.FALLBACK_SETTLE);h.observeAutomation();tick(500);h.observeAutomation();
  assert.deepEqual(calls.filter(x=>x[0]==='submit'),[['submit','new goal']]);
 }
});
test('editing an awaiting Goal without a fresh sample retains the in-flight turn instead of treating it as a new enable',()=>{
 const f=harness(),{h,p,calls,tick}=f;startEditableGoal(f);h.observeAutomation();tick(500);h.observeAutomation();const d=p.doc;
 p.frame.contentDocument=null;assert.equal(h.savePaneGoal(p,'edited while unavailable'),true);assert.equal(p.auto.phase,'awaiting');assert.equal(p.auto.count,1);
 p.frame.contentDocument=d;d.sample=completed();tick(60000);h.observeAutomation();assert.equal(calls.filter(x=>x[0]==='submit').length,1);
 d.sample=completed(2);h.observeAutomation();tick(Auto.SETTLE);h.observeAutomation();tick(500);h.observeAutomation();
 assert.deepEqual(calls.filter(x=>x[0]==='submit'),[['submit','original goal'],['submit','edited while unavailable']]);assert.equal(p.auto.count,2);
});
test('a reply starting before Goal save keeps its fresh running evidence when the old staged job is cancelled',()=>{
 const f=harness(),{h,p,calls,tick}=f;startEditableGoal(f);h.observeAutomation();
 p.doc.sample={...p.doc.sample,...completed(2),composer:p.doc.sample.composer,draft:'original goal',running:true,nativeStop:true,finalAction:false,voiceIdle:false,idleSafe:false};
 assert.equal(h.savePaneGoal(p,'latest goal'),true);assert.equal(p.auto.phase,'generating');assert.equal(p.auto.nativeObserved,true);
 assert.equal(p.doc.sample.draft,'original goal');assert.deepEqual(calls.filter(x=>x[0]==='clear'||x[0]==='submit'),[]);
 p.doc.sample=completed(2);h.observeAutomation();tick(Auto.FALLBACK_SETTLE);h.observeAutomation();tick(500);h.observeAutomation();
 assert.deepEqual(calls.filter(x=>x[0]==='submit'),[['submit','latest goal']]);assert.equal(p.auto.count,1);
});
test('context exhaustion arriving during Goal save retracts its old staged draft and migrates the latest Goal once',()=>{
 const f=harness(),{h,p,calls,tick}=f;startEditableGoal(f);h.observeAutomation();
 p.doc.sample={...p.doc.sample,blocked:'context',idleSafe:false,migrationSafe:false};
 assert.equal(h.savePaneGoal(p,'new context goal'),true);assert.equal(p.doc.sample.draft,'');assert.equal(p.auto.mode,'goal');
 assert.deepEqual(calls.filter(x=>x[0]==='clear'),[['clear','original goal']]);assert.equal(calls.filter(x=>x[0]==='submit').length,0);
 tick(Auto.SETTLE);h.observeAutomation();assert.equal(p.status,'queued');tick(15000);h.pump();h.syncFrame(p);tick(2000);h.syncFrame(p);
 p.doc.sample={...blank,userCount:0,assistantCount:0,composer:{editor:{},attachments:false}};h.observeAutomation();tick(500);h.observeAutomation();
 assert.deepEqual(calls.filter(x=>x[0]==='submit'),[['submit','new context goal']]);assert.equal(p.auto.mode,'goal');
});
test('an ordinary error or rate limit detected during Goal save cannot re-arm a staged send',()=>{
 for(const blocked of ['error','limit']){
  const f=harness(),{h,p,calls,tick}=f;startEditableGoal(f);h.observeAutomation();p.doc.sample={...p.doc.sample,blocked,idleSafe:false};
  assert.equal(h.savePaneGoal(p,'new goal'),false);assert.equal(p.auto.mode,'off');assert.equal(p.auto.count,0);
  p.doc.sample=completed(2);tick(60000);h.observeAutomation();assert.equal(calls.filter(x=>x[0]==='submit').length,0);assert.equal(p.auto.mode,'off');
 }
});

const unrecognizedIdle=(editor={value:''})=>({...blank,userCount:0,assistantCount:0,assistantKey:'',tailAssistant:false,assistantBody:false,finalAction:false,voiceIdle:false,nativeStop:false,streaming:false,composer:{editor,attachments:false}});
test('first Goal on unrecognized completed history submits once after eight seconds of safe idle',()=>{
 const {h,p,calls,tick}=harness();p.auto.reset();const idle=unrecognizedIdle();p.doc.sample=idle;
 assert.equal(h.savePaneGoal(p,'initial history goal'),true);h.observeAutomation();assert.equal(p.auto.count,0);
 tick(7999);h.observeAutomation();assert.equal(p.doc.sample.draft,'');assert.equal(calls.filter(x=>x[0]==='submit').length,0);
 tick(1);h.observeAutomation();assert.equal(p.auto.phase,'claimed');tick(500);h.observeAutomation();
 assert.deepEqual(calls.filter(x=>x[0]==='submit'),[['submit','initial history goal']]);assert.equal(p.auto.count,1);
 // No busy/acknowledgement sample is observed after native submission.
 idle.composer.editor.value='';p.doc.sample=idle;tick(60000);h.observeAutomation();tick(60000);h.observeAutomation();
 assert.equal(p.auto.phase,'awaiting');assert.equal(calls.filter(x=>x[0]==='submit').length,1);
});
test('initial idle Goal proceeds independently of another generating pane and a retained manual draft',()=>{
 const {h,p,calls,tick}=harness();p.auto.reset();p.doc.sample=unrecognizedIdle();
 const make=(id,sample)=>{const d={title:'Pane '+id,sample,location:{pathname:'/c/'+id},documentElement:{}};return {id,url:ORIGIN+'/c/'+id,title:d.title,status:'ready',doc:d,frame:{contentDocument:d,contentWindow:{location:{href:ORIGIN+'/c/'+id}}},auto:new p.auto.constructor(),rollover:null};};
 const busy=make(2,unrecognizedIdle());busy.doc.sample={...busy.doc.sample,nativeStop:true,running:true,idleSafe:false};
 const draft='retained manual draft',draftPane=make(3,unrecognizedIdle({value:draft}));draftPane.doc.sample={...draftPane.doc.sample,draft,idleSafe:false,migrationSafe:false};
 h.state.panes.push(busy,draftPane);assert.equal(h.savePaneGoal(p,'idle pane goal'),true);assert.equal(h.savePaneGoal(busy,'busy pane goal'),true);assert.equal(h.savePaneGoal(draftPane,'draft pane goal'),true);
 h.observeAutomation();tick(8000);h.observeAutomation();tick(500);h.observeAutomation();
 assert.deepEqual(calls.filter(x=>x[0]==='submit'),[['submit','idle pane goal']]);assert.equal(p.auto.count,1);assert.equal(busy.auto.count,0);assert.equal(busy.auto.phase,'generating');assert.equal(draftPane.auto.count,0);
 assert.equal(draftPane.doc.sample.draft,draft);assert.equal(draftPane.doc.sample.composer.editor.value,draft);assert.equal(calls.filter(x=>x[0]==='clear').length,0);
});
test('editing after an initial idle Goal was sent cannot grant another first send while its reply is unconfirmed',()=>{
 const {h,p,calls,tick}=harness();p.auto.reset();const idle=unrecognizedIdle();p.doc.sample=idle;h.savePaneGoal(p,'first goal');h.observeAutomation();tick(8000);h.observeAutomation();tick(500);h.observeAutomation();
 assert.equal(p.auto.count,1);idle.composer.editor.value='';p.doc.sample=idle;
 assert.equal(h.savePaneGoal(p,'second goal'),true);tick(1000);assert.equal(h.savePaneGoal(p,'latest goal'),true);
 tick(60000);h.observeAutomation();tick(60000);h.observeAutomation();assert.deepEqual(calls.filter(x=>x[0]==='submit'),[['submit','first goal']]);assert.equal(p.auto.count,1);
 // A later genuine native Stop cycle still releases the latest saved Goal.
 p.doc.sample={...idle,nativeStop:true,running:true,idleSafe:false};h.observeAutomation();p.doc.sample=idle;tick(500);h.observeAutomation();tick(Auto.NATIVE_IDLE_SETTLE);h.observeAutomation();tick(500);h.observeAutomation();
 assert.deepEqual(calls.filter(x=>x[0]==='submit'),[['submit','first goal'],['submit','latest goal']]);assert.equal(p.auto.count,2);
});
test('Continue idle conversion may use initial idle but an awaiting Continue cannot acquire first-send permission',()=>{
 for(const alreadySent of [false,true]){
  const {h,p,calls,tick,now}=harness();p.auto.reset();p.doc.sample=alreadySent?completed():unrecognizedIdle();p.auto.observe(p.doc.sample,now());p.auto.enable('continue','',now());
  if(alreadySent){
   p.doc.sample=completed(2,{nativeStop:true,running:true,finalAction:false,voiceIdle:false,idleSafe:false});h.observeAutomation();
   p.doc.sample=completed(2);tick(500);h.observeAutomation();tick(Auto.FALLBACK_SETTLE);h.observeAutomation();tick(500);h.observeAutomation();
   assert.deepEqual(calls.filter(x=>x[0]==='submit'),[['submit','继续']]);assert.equal(p.auto.count,1);assert.equal(p.auto.phase,'awaiting');
  }else assert.equal(p.auto.phase,'idle');
  p.doc.sample=unrecognizedIdle();assert.equal(h.savePaneGoal(p,'converted goal'),true);h.observeAutomation();tick(8000);h.observeAutomation();tick(500);h.observeAutomation();
  assert.deepEqual(calls.filter(x=>x[0]==='submit'),[['submit',alreadySent?'继续':'converted goal']]);assert.equal(p.auto.count,1);
  tick(60000);h.observeAutomation();assert.equal(calls.filter(x=>x[0]==='submit').length,1);
 }
});
test('an unavailable document interrupts the initial idle interval and requires eight fresh safe seconds',()=>{
 const {h,p,calls,tick}=harness();p.auto.reset();p.doc.sample=unrecognizedIdle();const d=p.doc;
 assert.equal(h.savePaneGoal(p,'goal after sampling resumes'),true);h.observeAutomation();tick(4000);h.observeAutomation();
 p.frame.contentDocument=null;tick(500);h.observeAutomation();tick(10000);h.observeAutomation();
 p.frame.contentDocument=d;h.observeAutomation();assert.equal(p.doc.sample.draft,'');assert.equal(calls.filter(x=>x[0]==='submit').length,0);
 tick(7999);h.observeAutomation();assert.equal(calls.filter(x=>x[0]==='submit').length,0);assert.equal(p.doc.sample.draft,'');
 tick(1);h.observeAutomation();tick(500);h.observeAutomation();assert.deepEqual(calls.filter(x=>x[0]==='submit'),[['submit','goal after sampling resumes']]);
});
test('pausing a staged Goal releases the global send slot so another pane can submit',()=>{
 const f=harness(),{h,p,calls,tick}=f;startEditableGoal(f);h.observeAutomation();assert.equal(p.auto.phase,'claimed');
 const d={title:'Second',sample:completed(),location:{pathname:'/c/second'},documentElement:{}},q={id:2,url:ORIGIN+'/c/second',title:'Second',status:'ready',doc:d,frame:{contentDocument:d,contentWindow:{location:{href:ORIGIN+'/c/second'}}},auto:new p.auto.constructor(),rollover:null};
 h.state.panes.push(q);assert.equal(h.savePaneGoal(q,'other pane goal'),true);assert.equal(h.toggleGoalPause(p),true);
 assert.equal(p.goalPaused,true);assert.equal(p.auto.phase,'ready');assert.equal(p.auto.count,0);assert.equal(p.doc.sample.draft,'');
 h.observeAutomation();tick(500);h.observeAutomation();assert.deepEqual(calls.filter(x=>x[0]==='submit'),[['submit','other pane goal']]);
 assert.equal(h.toggleGoalPause(p),true);tick(Auto.SEND_GAP);h.observeAutomation();tick(500);h.observeAutomation();
 assert.deepEqual(calls.filter(x=>x[0]==='submit'),[['submit','other pane goal'],['submit','original goal']]);assert.equal(p.auto.count,1);
});
test('pausing and resuming an already submitted Goal preserves acknowledgement waiting and its count',()=>{
 const f=harness(),{h,p,calls,tick}=f;startEditableGoal(f);h.observeAutomation();tick(500);h.observeAutomation();p.doc.sample=completed();
 assert.equal(h.toggleGoalPause(p),true);assert.equal(p.goalPaused,true);assert.equal(p.auto.phase,'awaiting');assert.equal(p.auto.count,1);
 tick(60000);h.observeAutomation();assert.equal(h.toggleGoalPause(p),true);assert.equal(p.goalPaused,false);tick(60000);h.observeAutomation();
 assert.deepEqual(calls.filter(x=>x[0]==='submit'),[['submit','original goal']]);assert.equal(p.auto.phase,'awaiting');assert.equal(p.auto.count,1);
 p.doc.sample=completed(2);h.observeAutomation();tick(Auto.SETTLE);h.observeAutomation();tick(500);h.observeAutomation();
 assert.deepEqual(calls.filter(x=>x[0]==='submit'),[['submit','original goal'],['submit','original goal']]);assert.equal(p.auto.count,2);
});
test('native Goal editing suspends only its own pane and saves the next Goal without bypassing its pending reply',()=>{
 const f=harness(),{h,p,calls,tick}=f;startEditableGoal(f);h.observeAutomation();tick(500);h.observeAutomation();p.doc.sample=completed();
 const d={title:'Second',sample:completed(),location:{pathname:'/c/second'},documentElement:{}},q={id:2,url:ORIGIN+'/c/second',title:'Second',status:'ready',doc:d,frame:{contentDocument:d,contentWindow:{location:{href:ORIGIN+'/c/second'}}},auto:new p.auto.constructor(),rollover:null};
 h.state.panes.push(q);h.savePaneGoal(q,'other pane goal');tick(Auto.SEND_GAP);h.observeAutomation();assert.equal(q.auto.phase,'claimed');
 assert.equal(h.openGoal(p),true);assert.equal(p.goalEditing,true);assert.equal(p.doc.sample.draft,'original goal');
 tick(500);h.observeAutomation();assert.deepEqual(calls.filter(x=>x[0]==='submit'),[['submit','original goal'],['submit','other pane goal']]);
 const editor=p.doc.sample.composer.editor;editor.value='edited native goal';p.doc.sample={...p.doc.sample,draft:editor.value};p.goalEditSession.edited=true;
 assert.equal(h.saveNativeGoal(p),true);assert.equal(p.goalEditing,false);assert.equal(p.auto.goal,'edited native goal');assert.equal(p.auto.phase,'awaiting');assert.equal(p.auto.count,1);assert.equal(p.doc.sample.draft,'');
 tick(60000);h.observeAutomation();assert.equal(calls.filter(x=>x[0]==='submit').length,2);
 p.doc.sample=completed(2);h.observeAutomation();tick(Auto.SETTLE);h.observeAutomation();tick(500);h.observeAutomation();
 assert.deepEqual(calls.filter(x=>x[0]==='submit'),[['submit','original goal'],['submit','other pane goal'],['submit','edited native goal']]);assert.equal(p.auto.count,2);
});
test('cancelling native Goal edit retracts only untouched prefill and deleting Goal keeps ordinary drafts',()=>{
 for(const kind of ['untouched','edited','existing','replacement']){
  const f=harness(),{h,p,calls,tick}=f;startEditableGoal(f);const draft=kind==='existing'?'ordinary draft':'original goal';
  if(kind==='existing'){p.doc.sample.composer.editor.value=draft;p.doc.sample={...p.doc.sample,draft,idleSafe:false};}
  assert.equal(h.openGoal(p),true);const before=p.doc.sample.composer.editor;
  if(kind==='edited')p.goalEditSession.edited=true; // User edited and restored the same text.
  if(kind==='replacement')p.doc.sample={...p.doc.sample,composer:{...p.doc.sample.composer,editor:{value:draft}}};
  const editor=p.doc.sample.composer.editor;assert.equal(h.cancelGoalEdit(p),true);const expected=kind==='untouched'?'':draft;
  assert.equal(p.doc.sample.draft,expected);assert.equal(editor.value,expected);if(kind==='replacement')assert.equal(before.value,draft);
  assert.equal(h.deleteGoal(p),true);assert.equal(p.auto.mode,'off');assert.equal(p.lastGoal,'');assert.equal(p.doc.sample.draft,expected);assert.equal(editor.value,expected);
  tick(60000);h.observeAutomation();assert.equal(calls.filter(x=>x[0]==='submit').length,0);
 }
});

// A failed native request must not turn a Stop-to-idle transition into an
// unlimited Goal loop. Exercise the real pane scheduler and retained state,
// independently of the DOM warning text fixtures.
test('a native reply error while Goal is staged retracts its exact owned draft and latches the pane',()=>{
 const f=harness(),{h,p,calls,tick}=f;startEditableGoal(f);h.observeAutomation();
 const editor=p.doc.sample.composer.editor;assert.equal(p.auto.phase,'claimed');assert.equal(editor.value,'original goal');
 p.doc.sample={...p.doc.sample,blocked:'error',idleSafe:false};tick(500);h.observeAutomation();
 assert.ok(p.auto.fault);assert.equal(p.auto.phase,'blocked');assert.equal(p.auto.mode,'off');assert.equal(p.auto.count,0);
 assert.equal(p.doc.sample.draft,'');assert.equal(editor.value,'');assert.equal(p.lastGoal,'original goal');
 assert.deepEqual(calls.filter(x=>x[0]==='clear'||x[0]==='submit'),[['clear','original goal']]);
 p.doc.sample=completed(2);tick(60000);h.observeAutomation();assert.equal(p.auto.phase,'blocked');assert.equal(calls.filter(x=>x[0]==='submit').length,0);
});
test('a native reply error preserves manually edited drafts and replacement editors',()=>{
 for(const replacement of [false,true]){
  const f=harness(),{h,p,calls,tick}=f;startEditableGoal(f);h.observeAutomation();
  const prior=p.doc.sample.composer.editor,text=replacement?'original goal':'manually revised draft',editor=replacement?{value:text}:prior;editor.value=text;
  p.doc.sample={...p.doc.sample,composer:{...p.doc.sample.composer,editor},draft:text,blocked:'error',idleSafe:false};tick(500);h.observeAutomation();
  assert.ok(p.auto.fault);assert.equal(p.auto.phase,'blocked');assert.equal(p.doc.sample.draft,text);assert.equal(editor.value,text);
  if(replacement)assert.equal(prior.value,'original goal');
  assert.deepEqual(calls.filter(x=>x[0]==='clear'||x[0]==='submit'),[]);
 }
});
test('latched Goal fault rejects pause resume editing and saving without consuming an ordinary draft',()=>{
 const f=harness(),{h,p,calls,tick}=f;startEditableGoal(f);p.goalPaused=true;
 p.doc.sample={...p.doc.sample,blocked:'error',idleSafe:false};h.observeAutomation();assert.ok(p.auto.fault);
 // A later clean DOM snapshot alone cannot reopen the failed conversation.
 const text='ordinary draft after the failure',editor={value:text};p.doc.sample=completed(2,{draft:text,idleSafe:false,composer:{editor,attachments:false}});
 assert.equal(h.toggleGoalPause(p),false);assert.equal(h.openGoal(p),false);assert.equal(h.savePaneGoal(p,'replacement target'),false);
 // A Goal edit already in progress when the error arrives also cannot save.
 p.goalEditing=true;p.goalEditSession={doc:p.doc,editor,pagePath:'/c/old',prefill:'',edited:true,hadDraft:true};
 assert.equal(h.saveNativeGoal(p),false);assert.equal(p.doc.sample.draft,text);assert.equal(editor.value,text);assert.equal(p.lastGoal,'original goal');
 assert.equal(p.auto.canConfirm(),false);assert.equal(p.auto.confirmCompleted(),false);
 h.stopAllAuto('manual all-stop');tick(60000);h.observeAutomation();
 assert.ok(p.auto.fault);assert.equal(h.toggleGoalPause(p),false);assert.equal(p.auto.mode,'off');assert.equal(calls.filter(x=>x[0]==='submit'||x[0]==='clear').length,0);
});
test('faulting one pane preserves another pane\'s staged native send and completion cycle',()=>{
 const f=harness(),{h,p,calls,tick}=f;startEditableGoal(f);p.goalPaused=true;
 const d={title:'Healthy pane',sample:completed(),location:{pathname:'/c/healthy'},documentElement:{}};
 const q={id:2,url:ORIGIN+'/c/healthy',title:d.title,status:'ready',doc:d,frame:{contentDocument:d,contentWindow:{location:{href:ORIGIN+'/c/healthy'}}},auto:new p.auto.constructor(),rollover:null};
 h.state.panes.push(q);assert.equal(h.savePaneGoal(q,'healthy target'),true);h.observeAutomation();assert.equal(q.auto.phase,'claimed');
 p.doc.sample={...p.doc.sample,blocked:'error',idleSafe:false};tick(500);h.observeAutomation();
 assert.ok(p.auto.fault);assert.equal(p.auto.mode,'off');assert.equal(q.auto.mode,'goal');assert.equal(q.auto.count,1);
 assert.deepEqual(calls.filter(x=>x[0]==='submit'),[['submit','healthy target']]);assert.equal(calls.filter(x=>x[0]==='clear').length,0);
 q.doc.sample=completed(2);tick(1000);h.observeAutomation();tick(Auto.SETTLE);h.observeAutomation();tick(500);h.observeAutomation();
 assert.deepEqual(calls.filter(x=>x[0]==='submit'),[['submit','healthy target'],['submit','healthy target']]);assert.ok(p.auto.fault);
});
test('only a fresh document clears the fault and retains the saved Goal without automatically re-enabling',()=>{
 const f=harness(),{h,p,calls,tick,setFrame}=f;startEditableGoal(f);p.doc.sample={...p.doc.sample,blocked:'error',idleSafe:false};h.observeAutomation();assert.ok(p.auto.fault);
 const old=p.doc;p.doc.sample=completed(2);h.attachFrameDoc(p,old,p.url);assert.ok(p.auto.fault);assert.equal(h.savePaneGoal(p,'premature restart'),false);
 setFrame(p.frame,p.url,completed(3));h.attachFrameDoc(p,p.frame.contentDocument,p.url);
 assert.notEqual(p.doc,old);assert.equal(!!p.auto.fault,false);assert.equal(p.auto.mode,'off');assert.equal(p.lastGoal,'original goal');
 tick(60000);h.observeAutomation();assert.equal(calls.filter(x=>x[0]==='submit').length,0);
 assert.equal(h.toggleGoalPause(p),true);h.observeAutomation();tick(500);h.observeAutomation();
 assert.deepEqual(calls.filter(x=>x[0]==='submit'),[['submit','original goal']]);
});
test('actual scheduler blocks repeated blind Stop cycles after two unverified Goal submissions',()=>{
 const {h,p,calls,tick}=harness();p.auto.reset();const idle=unrecognizedIdle();p.doc.sample=idle;
 assert.equal(h.savePaneGoal(p,'bounded target'),true);h.observeAutomation();tick(Auto.INITIAL_IDLE_SETTLE);h.observeAutomation();tick(500);h.observeAutomation();
 assert.equal(p.auto.count,1);
 for(let round=0;round<2;round++){
  idle.composer.editor.value='';p.doc.sample={...idle,nativeStop:true,running:true,idleSafe:false};h.observeAutomation();
  p.doc.sample=idle;tick(500);h.observeAutomation();tick(Auto.NATIVE_IDLE_SETTLE);h.observeAutomation();tick(500);h.observeAutomation();
 }
 assert.deepEqual(calls.filter(x=>x[0]==='submit'),[['submit','bounded target'],['submit','bounded target']]);
 assert.equal(p.auto.count,2);assert.equal(p.auto.phase,'blocked');assert.equal(p.auto.mode,'off');assert.ok(p.auto.fault);
 tick(60000);h.observeAutomation();assert.equal(p.doc.sample.draft,'');assert.equal(calls.filter(x=>x[0]==='submit').length,2);
});
test('same-chat document remount and automatic context rollover both retain pending reply budget',()=>{
 {
  const {h,p,calls,tick,setFrame}=harness();p.auto.reset();const idle=unrecognizedIdle();p.doc.sample=idle;
  assert.equal(h.savePaneGoal(p,'refresh recovery target'),true);h.observeAutomation();tick(Auto.INITIAL_IDLE_SETTLE);h.observeAutomation();tick(500);h.observeAutomation();
  // One unknown Stop-to-idle cycle authorizes the second submission, whose
  // native reply is still running when the same conversation reloads.
  idle.composer.editor.value='';p.doc.sample={...idle,nativeStop:true,running:true,idleSafe:false};h.observeAutomation();
  p.doc.sample=idle;tick(500);h.observeAutomation();tick(Auto.NATIVE_IDLE_SETTLE);h.observeAutomation();tick(500);h.observeAutomation();
  idle.composer.editor.value='';p.doc.sample={...idle,nativeStop:true,running:true,idleSafe:false};h.observeAutomation();
  assert.equal(p.auto.count,2);assert.equal(p.auto.noReplyCount,2);assert.equal(p.auto.phase,'generating');assert.equal(p.auto.fault,'');
  const oldDoc=p.doc;setFrame(p.frame,p.url,completed(2,{assistantSubstantive:true}));h.attachFrameDoc(p,p.frame.contentDocument,p.url);
  assert.notEqual(p.doc,oldDoc);assert.equal(p.auto.mode,'goal');assert.equal(p.auto.noReplyCount,2);assert.equal(p.lastGoal,'refresh recovery target');
  h.observeAutomation();tick(Math.max(Auto.SETTLE,Auto.SEND_GAP));h.observeAutomation();tick(500);h.observeAutomation();
  assert.equal(p.auto.count,2);assert.equal(p.auto.noReplyCount,2);assert.ok(p.auto.fault||p.auto.phase==='awaiting'||p.auto.phase==='settling');
  assert.deepEqual(calls.filter(x=>x[0]==='submit'),Array.from({length:2},()=>['submit','refresh recovery target']));
 }
 {
  const f=harness(),{h,p,tick}=f;startEditableGoal(f);h.observeAutomation();tick(500);h.observeAutomation();
  assert.equal(p.auto.noReplyCount,1);p.doc.sample={...unrecognizedIdle(),blocked:'context',idleSafe:false,migrationSafe:true};
  h.observeAutomation();tick(Auto.SETTLE);h.observeAutomation();assert.equal(p.status,'queued');
  tick(15000);h.pump();h.syncFrame(p);tick(2000);h.syncFrame(p);
  assert.equal(p.status,'ready');assert.equal(p.auto.mode,'goal');assert.equal(p.auto.rollovers,1);assert.equal(p.auto.noReplyCount,1);
 }
});
