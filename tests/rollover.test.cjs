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
 const doc=(sample,title='ChatGPT')=>({title,sample,documentElement:{},addEventListener(){},removeEventListener(){}});
 const setFrame=(f,url,sample)=>{f.contentDocument=doc(sample);f.contentWindow={location:{origin:ORIGIN,href:url}};};
 function frame(){return {isConnected:true,style:{},setAttribute(){},addEventListener(){},replaceWith(next){calls.push(['replace',next]);this.isConnected=false;},set src(url){calls.push(['navigate',url]);setFrame(this,url,{...blank});}};}
 const parent={};parent.top=parent;
 const c={window:parent,document:{createElement:()=>frame()},CGMCore:{...Core,LoadQueue:class extends Core.LoadQueue{constructor(){super({clock:()=>time,gap:15000});}}},CGMDom:{findChatLayout:()=>null,loadError:()=>null,ready:()=>true},CGMAuto:{...Auto,sample:d=>d.sample,writeDraft:(d,e,text)=>{d.sample={...d.sample,draft:text,idleSafe:false,composer:{editor:e,send:{disabled:false,getAttribute:()=>null,click:()=>{calls.push(['submit',text]);d.sample={...blank,user:'new-u1',running:true,idleSafe:false};}}}};return true;}},Date:Clock,console};
 vm.createContext(c);const source=fs.readFileSync(path.join(__dirname,'../content.js'),'utf8');const at=source.indexOf('  bootPromise=boot();');assert.ok(at>0);
 vm.runInContext(source.slice(0,at)+`\nupdateControls=()=>{};updateAutomationControls=()=>{};save=()=>{};applyChildLayout=()=>{};globalThis.h={state,queue,scheduleRollover,pump,syncFrame,stopPaneAuto,stopAllAuto,observeAutomation,attachFrameDoc};})();`,c);
 const h=c.h;h.state.enabled=true;const p={id:1,url:ORIGIN+'/c/old',title:'Old',status:'ready',auto:new Auto.AutoCycle(),frame:frame(),previousChat:null,rollover:null,notice:{},noticeText:{},retry:{},dismiss:{},doc:null};setFrame(p.frame,p.url,{...oldSample});p.doc=p.frame.contentDocument;h.state.panes=[p];p.auto.observe({...oldSample},time);p.auto.enable('goal',goal,time);p.auto.observe({...oldSample},time);time+=Auto.SETTLE;p.auto.observe({...oldSample},time);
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
   const idle={...blank,pageDoc:d,pagePath:'/c/'+pane.id,userCount:0,assistantCount:0,tailAssistant:false,finalAction:false,voiceIdle:false,nativeStop:false,streaming:false,composer:{editor,attachments:false}};
   // Staging in the fake adapter retains this native sample identity.
   pane.auto.reset();d.sample=idle;pane.auto.observe(idle,now());pane.auto.enable(mode,'goal '+pane.id,now());
   return idle;
 };
 const mkPane=id=>{const d={title:'Pane '+id,documentElement:{}};return {id,url:ORIGIN+'/c/'+id,title:d.title,status:'ready',doc:d,frame:{contentDocument:d,contentWindow:{location:{href:ORIGIN+'/c/'+id}}},auto:new Auto.AutoCycle()};};
 const q=mkPane(2),r=mkPane(3);h.state.panes=[p,q,r];
 const samples=[mk(p),mk(q),mk(r)];const panes=[p,q,r];
 // Each Goal was already sent; all panes have a witnessed native Stop.
 for(let i=0;i<3;i++){const x=panes[i];x.auto.claim();x.auto.sent(now());x.doc.sample={...samples[i],nativeStop:true,running:true,idleSafe:false};}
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
