const test=require('node:test');
const assert=require('node:assert/strict');
const {AutoCycle,SETTLE,END_TIMEOUT,ACK_TIMEOUT,normalize,readEditor,stageDecision,STAGE_TIMEOUT}=require('../automation.js');
const s=(user='u0',assistant='a0',extra={})=>({user,assistant,hasAnswer:true,running:false,blocked:'',idleSafe:true,...extra});
const run=(user,assistant)=>s(user,assistant,{running:true,idleSafe:false});
function end(a,user='u1',assistant='a1',t=100){a.observe(s(user,assistant),t);a.observe(s(user,assistant),t+SETTLE);}
function start(a,mode='continue',goal=''){a.observe(s(),0);assert.equal(a.enable(mode,goal,0),true);}
test('continue is opt-in and never submits upon merely opening existing history',()=>{
 const a=new AutoCycle();a.observe(s(),0);assert.equal(a.claim(),null);a.enable('continue');a.observe(s(),6000);assert.equal(a.phase,'idle');assert.equal(a.claim(),null);
});
test('new running-to-complete transition must settle and submits exactly once',()=>{
 const a=new AutoCycle();start(a);a.observe(run('u1','a1-stream'),10);a.observe(s('u1','a1'),20);a.observe(s('u1','a1'),20+SETTLE-1);assert.equal(a.claim(),null);a.observe(s('u1','a1'),20+SETTLE);assert.equal(a.claim(),'继续');assert.equal(a.claim(),null);assert.equal(a.sent(3000),true);assert.equal(a.sent(3001),false);assert.equal(a.claim(),null);
});
test('second genuine response can continue again only after the preceding send is acknowledged',()=>{
 const a=new AutoCycle();start(a);a.observe(run('u1','stream'),10);end(a);assert.equal(a.claim(),'继续');a.sent(3000);a.observe(s('u1','a1'),3010);assert.equal(a.claim(),null);a.observe(run('u2','stream2'),3020);end(a,'u2','a2',3100);assert.equal(a.claim(),'继续');a.sent(6000);assert.equal(a.count,2);
});
test('enable mid-generation tracks current response, not history',()=>{
 const a=new AutoCycle();a.observe(s(),0);a.observe(run('u1','stream'),10);a.enable('continue');end(a);assert.equal(a.claim(),'继续');
});
test('Goal sends immediately only after explicit enable and repeats the same multiline content',()=>{
 const a=new AutoCycle(),g='保持边界\n继续核验证明';start(a,'goal',g);assert.equal(a.claim(),g);assert.equal(a.claim(),null);a.sent(0);a.observe(run('u1','stream'),20);end(a);assert.equal(a.claim(),g);a.sent(3000);a.observe(run('u2','stream'),3010);end(a,'u2','a2',3200);assert.equal(a.claim(),g);
});
test('Goal enabled during running waits for the real response to finish',()=>{
 const a=new AutoCycle();a.observe(s(),0);a.observe(run('u1','stream'),10);a.enable('goal','specific goal');assert.equal(a.claim(),null);end(a);assert.equal(a.claim(),'specific goal');
});
test('modes are mutually exclusive; switching to continue discards queued Goal',()=>{
 const a=new AutoCycle();start(a,'goal','goal');assert.equal(a.phase,'ready');a.enable('continue');assert.equal(a.goal,'');assert.equal(a.claim(),null);a.observe(run('u1','stream'),50);end(a);assert.equal(a.claim(),'继续');
});
test('nonempty native draft or attachments block dispatch without overwriting a draft',()=>{
 const a=new AutoCycle();start(a);a.observe(run('u1','stream'),10);a.observe(s('u1','a1',{idleSafe:false,draft:'my draft'}),100);a.observe(s('u1','a1',{idleSafe:false,draft:'my draft'}),100+SETTLE);assert.equal(a.phase,'ready');assert.equal(a.claim(),null);a.observe(s('u1','a1'),4000);assert.equal(a.claim(),'继续');
});
test('assistant still changing resets settle timer; no completion from stop-button flicker',()=>{
 const a=new AutoCycle();start(a);a.observe(run('u1','stream'),10);a.observe(s('u1','partial'),100);a.observe(run('u1','partial'),1100);a.observe(s('u1','final'),1200);a.observe(s('u1','final'),1200+SETTLE-1);assert.equal(a.claim(),null);a.observe(s('u1','final'),1200+SETTLE);assert.equal(a.claim(),'继续');
});
test('no new assistant reply after generation stops means no auto submission',()=>{
 const a=new AutoCycle();start(a);a.observe(run('u1','a0'),10);a.observe(s('u1','a0',{hasAnswer:false}),100);a.observe(s('u1','a0',{hasAnswer:false}),100+END_TIMEOUT);assert.equal(a.mode,'continue');assert.equal(a.phase,'settling');assert.equal(a.claim(),null);
});
test('manual stop cancels an in-flight or queued continuation',()=>{
 const a=new AutoCycle();start(a);a.observe(run('u1','stream'),10);a.stop('manual stop');end(a);assert.equal(a.mode,'off');assert.equal(a.claim(),null);
});
test('rate limit and generation errors disable automation without retrying the message',()=>{
 for(const blocked of ['limit','error']){const a=new AutoCycle();start(a,'goal','goal');a.observe(s('u0','a0',{blocked,idleSafe:false}),100);assert.equal(a.mode,'off');a.observe(s(),100000);assert.equal(a.claim(),null);}
});
test('uncertain native submission times out without sending again',()=>{
 const a=new AutoCycle();start(a,'goal','goal');assert.equal(a.claim(),'goal');a.sent(100);a.observe(s(),100+ACK_TIMEOUT);assert.equal(a.mode,'goal');assert.equal(a.goal,'goal');assert.equal(a.phase,'awaiting');assert.equal(a.claim(),null);
});
test('an intervening new turn invalidates the old readiness and settles the new reply',()=>{
 const a=new AutoCycle();start(a);a.observe(run('u1','stream'),10);end(a);assert.equal(a.phase,'ready');a.observe(s('u2','a2'),3000);assert.equal(a.phase,'settling');assert.equal(a.claim(),null);a.observe(s('u2','a2'),3000+SETTLE);assert.equal(a.claim(),'继续');
});
test('per-pane state and goal are independent, stop/reset clears pending mode',()=>{
 const a=new AutoCycle(),b=new AutoCycle();start(a,'goal','goal A');start(b,'continue');assert.equal(a.claim(),'goal A');assert.equal(b.claim(),null);a.reset();b.observe(run('u1','stream'),10);end(b);assert.equal(a.claim(),null);assert.equal(b.claim(),'继续');
});
test('normalization preserves internal line breaks and reads logical ProseMirror paragraphs',()=>{
 assert.equal(normalize(' \r\na\r\nb  '),'a\nb');const p=t=>({tagName:'P',nodeType:1,innerText:t,textContent:t});const children=[p('a'),p('b')];assert.equal(readEditor({children,childNodes:children,innerText:'a\n\nb'}),'a\nb');
});

// Regressions for v2.2.0: a successful Goal round must not switch the user opt-in off.
test('five Goal rounds continue even when every stop-button observation is missed',()=>{
 const a=new AutoCycle(),goal='保持边界\n继续';start(a,'goal',goal);let t=100;
 for(let i=1;i<=5;i++){
   assert.equal(a.claim(),goal);assert.equal(a.sent(t),true);assert.equal(a.claim(),null);
   a.observe(s('u'+i,'a'+(i-1),{hasAnswer:false}),t+50);
   a.observe(s('u'+i,'a'+i),t+100);assert.equal(a.claim(),null);
   a.observe(s('u'+i,'a'+i),t+100+SETTLE);assert.equal(a.mode,'goal');assert.equal(a.goal,goal);assert.equal(a.phase,'ready');
   t+=4000;
 }
 assert.equal(a.count,5);
});
test('a completed response appearing after the old ACK timeout resumes Goal without duplicate submission',()=>{
 const a=new AutoCycle();start(a,'goal','目标');assert.equal(a.claim(),'目标');a.sent(100);
 a.observe(s(),100+ACK_TIMEOUT);assert.equal(a.mode,'goal');assert.equal(a.claim(),null);assert.equal(a.count,1);
 const t=100+ACK_TIMEOUT+90000;end(a,'u1','a1',t);assert.equal(a.claim(),'目标');assert.equal(a.sent(t+SETTLE),true);assert.equal(a.count,2);
});
test('long pause between stop-button disappearance and answer mounting preserves Goal',()=>{
 const a=new AutoCycle();start(a,'goal','目标');a.claim();a.sent(0);a.observe(run('u1','a0'),10);
 const pending=s('u1','a0',{hasAnswer:false,idleSafe:false});a.observe(pending,100);a.observe(pending,100+END_TIMEOUT+60000);
 assert.equal(a.mode,'goal');assert.equal(a.phase,'settling');assert.equal(a.claim(),null);
 end(a,'u1','a1',100+END_TIMEOUT+70000);assert.equal(a.claim(),'目标');
});
test('reply that changes after readiness is settled again, not dropped or sent early',()=>{
 const a=new AutoCycle();start(a,'goal','目标');a.claim();a.sent(0);a.observe(run('u1','a0'),10);end(a,'u1','a1',100);
 assert.equal(a.phase,'ready');a.observe(s('u1','a1-final'),3000);assert.equal(a.claim(),null);assert.equal(a.mode,'goal');a.observe(s('u1','a1-final'),3000+SETTLE);assert.equal(a.claim(),'目标');
});
test('missing or disabled composer after completion cannot send until stable and available',()=>{
 const a=new AutoCycle();start(a,'goal','目标');a.claim();a.sent(0);a.observe(run('u1','a0'),10);
 const missing=s('u1','a1',{contextSafe:false,idleSafe:false});a.observe(missing,100);a.observe(missing,100+END_TIMEOUT+5000);assert.equal(a.mode,'goal');assert.equal(a.claim(),null);
 a.observe(s('u1','a1'),30000);assert.equal(a.claim(),null);a.observe(s('u1','a1'),30000+SETTLE);assert.equal(a.claim(),'目标');
});
test('missing stop button for an ordinary manually submitted turn also re-arms continue',()=>{
 const a=new AutoCycle();start(a);a.observe(s('u1','a0',{hasAnswer:false}),100);assert.equal(a.claim(),null);end(a,'u1','a1',200);assert.equal(a.claim(),'继续');
});
test('initial Goal enabled during a pending user turn waits rather than sending over it',()=>{
 const a=new AutoCycle();a.observe(s('u1','a0',{hasAnswer:false}),0);a.enable('goal','目标',0);assert.equal(a.claim(),null);end(a,'u1','a1',500);assert.equal(a.claim(),'目标');
});
test('stage waits for transient editor loss and accepts a remounted editor only with exact draft',()=>{
 const base=s(),job={text:'目标',base,editor:{},deadline:STAGE_TIMEOUT};const button={disabled:false,getAttribute:()=>null};
 assert.equal(stageDecision(job,null,100),'wait');assert.equal(stageDecision(job,{...base,contextSafe:false,draft:''},100),'wait');
 assert.equal(stageDecision(job,{...base,contextSafe:true,draft:'目标',composer:{editor:{},send:{...button,disabled:true}}},200),'wait');
 assert.equal(stageDecision(job,{...base,contextSafe:true,draft:'目标',composer:{editor:{},send:button}},300),'click');
 assert.equal(stageDecision(job,{...base,contextSafe:true,draft:'手动修改',composer:{send:button}},400),'draft-changed');
 assert.equal(stageDecision(job,{...base,contextSafe:false,draft:''},STAGE_TIMEOUT),'timeout');
 assert.equal(stageDecision(job,{...base,user:'u2',contextSafe:true,draft:'目标',composer:{send:button}},400),'changed');
});
test('ambiguous staged send keeps Goal and waits for a manual new turn without resending',()=>{
 const a=new AutoCycle();start(a,'goal','目标');a.claim();a.waitForTurn('请检查草稿',a.last,10);
 a.observe(s(),ACK_TIMEOUT+1000);assert.equal(a.mode,'goal');assert.equal(a.claim(),null);assert.equal(a.count,0);end(a,'u1','a1',ACK_TIMEOUT+2000);assert.equal(a.claim(),'目标');
});

const exhausted=(extra={})=>s('u9','a9',{blocked:'context',idleSafe:false,migrationSafe:true,...extra});
const fresh=(extra={})=>s('','',{hasAnswer:false,...extra});
test('recognize explicit context exhaustion, not ordinary usage limits or generic chat suggestions',()=>{
 const {isContextNotice}=require('../automation.js');
 for(const text of ["You've reached the maximum length for this conversation, but you can keep talking by starting a new chat.","This conversation has reached its maximum length. Please start a new chat.","Maximum conversation length reached. Start a new conversation.",'此对话已达到最大长度，但你可以通过开始新的聊天继续对话。','你已达到此对话的长度上限，你可以开始新聊天以继续对话。','上下文不足，请重新开始一个聊天。','当前会话过长，请新建聊天继续。','此對話已達到最大長度，請開始新的聊天。'])assert.ok(isContextNotice(text),text);
 for(const text of ['Please start a new chat.','This conversation discusses context length.','You have reached the usage limit. Start a new chat.','Rate limit reached. This conversation is too long. Start a new chat.','临时限制，当前会话过长，请新建聊天。','当前上下文不足','模型使用次数已达上限，请开启新聊天。'])assert.equal(isContextNotice(text),false,text);
});
test('recognize Chinese length-exhaustion wording with 已达 instead of 达到',()=>{
 const {isContextNotice}=require('../automation.js');
 for(const text of ['此对话的长度已达上限，你可以开始新的聊天以继续对话。','此對話的長度已達上限，請開始新的聊天以繼續對話。'])assert.equal(isContextNotice(text),true,text);
 for(const text of ['模型使用次数已达上限，请开始新的聊天。','消息次数已达上限，请开始新的聊天。','此对话尚可继续，请开始新的聊天。'])assert.equal(isContextNotice(text),false,text);
});
test('Goal survives context exhaustion and sends once after confirmed blank chat, then continues across five rounds',()=>{
 const a=new AutoCycle(),g='保持 F 公式边界\n继续';start(a,'goal',g);assert.equal(a.claim(),g);a.sent(10);a.observe(exhausted(),100);assert.equal(a.mode,'goal');assert.equal(a.rolloverReady(100+SETTLE-1),false);a.observe(exhausted(),100+SETTLE);assert.equal(a.beginRollover(100+SETTLE),true);assert.equal(a.mode,'goal');assert.equal(a.goal,g);assert.equal(a.claim(),null);assert.equal(a.beginRollover(100+SETTLE),false);
 assert.equal(a.finishRollover(s()),false);assert.equal(a.finishRollover(fresh({idleSafe:false})),false);assert.equal(a.finishRollover(fresh(),5000),true);assert.equal(a.rollovers,1);assert.equal(a.count,1);assert.equal(a.claim(),g);assert.equal(a.claim(),null);a.sent(5000);
 let t=5100;for(let i=1;i<=5;i++){end(a,'new-u'+i,'new-a'+i,t);assert.equal(a.mode,'goal');assert.equal(a.claim(),g);a.sent(t+SETTLE);t+=4000;}
 assert.equal(a.count,7);assert.equal(a.freshPending,false);a.observe(exhausted(),t);a.observe(exhausted(),t+SETTLE);assert.equal(a.beginRollover(t+SETTLE),true);assert.equal(a.finishRollover(fresh(),t+SETTLE+100),true);assert.equal(a.rollovers,2);assert.equal(a.claim(),g);
});
test('context migration waits for safety and a continuously present notice',()=>{
 const a=new AutoCycle();start(a,'goal','目标');a.observe(exhausted({migrationSafe:false,draft:'手动草稿'}),100);a.observe(exhausted({migrationSafe:false}),5000);assert.equal(a.rolloverReady(5000),false);assert.equal(a.mode,'goal');a.observe(exhausted(),5100);a.observe(s(),5200);assert.equal(a.rolloverReady(9000),false);a.observe(exhausted(),9100);assert.equal(a.beginRollover(9100+SETTLE-1),false);assert.equal(a.beginRollover(9100+SETTLE),true);
 assert.equal(a.cancelRollover(),true);assert.equal(a.mode,'goal');assert.equal(a.rolloverReady(999999),false);
});
test('a fresh chat that also reports exhausted context before first success stops rather than creating endless chats',()=>{
 const a=new AutoCycle();start(a,'goal','目标');a.observe(exhausted(),0);a.observe(exhausted(),SETTLE);assert.equal(a.beginRollover(SETTLE),true);assert.equal(a.finishRollover(fresh(),5000),true);a.claim();a.sent(5000);a.observe(exhausted(),6000);assert.equal(a.mode,'off');assert.equal(a.rolloverReady(999999),false);
});
test('Goal can be enabled on an already-full chat, but continue mode never rolls over',()=>{
 const a=new AutoCycle();a.observe(exhausted(),0);assert.equal(a.enable('goal','目标',0),true);a.observe(exhausted(),10);assert.equal(a.beginRollover(10+SETTLE),true);
 const b=new AutoCycle();start(b);b.observe(exhausted(),0);assert.equal(b.mode,'off');assert.equal(b.rolloverReady(999999),false);
});
test('all-stop or native usage limit cancels a scheduled rollover',()=>{
 for(const stop of ['manual','limit']){const a=new AutoCycle();start(a,'goal','目标');a.observe(exhausted(),0);a.observe(exhausted(),SETTLE);a.beginRollover(SETTLE);if(stop==='manual')a.stop('手动停止');else a.observe(exhausted({blocked:'limit'}),3000);assert.equal(a.mode,'off');assert.equal(a.finishRollover(fresh(),5000),false);assert.equal(a.claim(),null);}
});

// v2.3.1: completion no longer requires every repeated user prompt to have a new fingerprint.
const modern=(n,extra={})=>s('identical-user','a'+n,{userKey:'',assistantKey:'id:answer-'+n,userCount:1,assistantCount:n,tailAssistant:true,assistantBody:true,finalAction:true,voiceIdle:true,contextSafe:true,...extra});
test('repeated Goal with identical user fingerprint and missed stop marker advances five rounds',()=>{
 const a=new AutoCycle(),goal='same goal';a.observe(modern(1),0);a.enable('goal',goal,0);let t=100;
 for(let n=2;n<=6;n++){
  assert.equal(a.claim(),goal);a.sent(t);a.observe(modern(n-1),t+ACK_TIMEOUT);assert.equal(a.phase,'awaiting');assert.equal(a.claim(),null);
  t+=ACK_TIMEOUT+100; a.observe(modern(n),t);assert.equal(a.phase,'settling');a.observe(modern(n),t+SETTLE);assert.equal(a.phase,'ready');assert.equal(a.mode,'goal');t+=SETTLE+3000;
 }
 assert.equal(a.count,5);
});
test('assistant-only virtualized turn with completion actions can acknowledge one new response',()=>{
 const a=new AutoCycle();a.observe(modern(4,{user:'',userCount:0,hasAnswer:false}),0);a.enable('goal','goal',0);a.claim();a.sent(0);
 const fresh=modern(5,{user:'',userCount:0,hasAnswer:false});a.observe(fresh,100);a.observe(fresh,100+SETTLE);assert.equal(a.claim(),'goal');assert.equal(a.claim(),null);
});
test('idle voice control provides fallback only for a newly identified assistant turn, after four seconds',()=>{
 const a=new AutoCycle(),{FALLBACK_SETTLE}=require('../automation.js');a.observe(modern(1,{finalAction:false}),0);a.enable('goal','goal',0);a.claim();a.sent(0);
 const fresh=modern(2,{finalAction:false});a.observe(fresh,100);a.observe(fresh,100+SETTLE);assert.equal(a.claim(),null);a.observe(fresh,100+FALLBACK_SETTLE);assert.equal(a.claim(),'goal');
});
test('older reply with a changed body but unchanged turn identity never unlocks a pending Goal',()=>{
 const a=new AutoCycle(),old=modern(1);a.observe(old,0);a.enable('goal','goal',0);a.claim();a.sent(0);
 const edited={...old,assistant:'old reply math typeset later',assistantCount:2};a.observe(edited,100);a.observe(edited,100+ACK_TIMEOUT);assert.equal(a.phase,'awaiting');assert.equal(a.claim(),null);
});
test('earlier virtualized history turn cannot be treated as a new response',()=>{
 const a=new AutoCycle();a.observe(modern(7,{assistantOrder:15}),0);a.enable('goal','goal',0);a.claim();a.sent(0);
 const older=modern(6,{assistantOrder:13,user:'different older prompt'});a.observe(older,100);a.observe(older,30000);assert.equal(a.claim(),null);
});
test('new user alone and unchanged assistant cannot acknowledge a pending submission',()=>{
 const a=new AutoCycle();a.observe(modern(1),0);a.enable('goal','goal',0);a.claim();a.sent(0);
 const oldAssistant=modern(1,{user:'new-user',userKey:'id:next'});a.observe(oldAssistant,100);a.observe(oldAssistant,100+ACK_TIMEOUT);assert.equal(a.claim(),null);
});
test('new assistant without completion controls and without user change waits; toolbar appearance recovers',()=>{
 const a=new AutoCycle();a.observe(modern(1),0);a.enable('goal','goal',0);a.claim();a.sent(0);
 const partial=modern(2,{finalAction:false,voiceIdle:false});a.observe(partial,100);a.observe(partial,30000);assert.equal(a.claim(),null);
 a.observe(modern(2),31000);a.observe(modern(2),31000+SETTLE);assert.equal(a.claim(),'goal');
});
test('fallback completed reply still respects drafts, limits and manual stop',()=>{
 const a=new AutoCycle();a.observe(modern(1),0);a.enable('goal','goal',0);a.claim();a.sent(0);
 const blockedDraft=modern(2,{idleSafe:false,draft:'manual draft'});a.observe(blockedDraft,100);a.observe(blockedDraft,100+SETTLE);assert.equal(a.phase,'ready');assert.equal(a.claim(),null);
 a.observe(modern(2,{blocked:'limit',idleSafe:false}),10000);assert.equal(a.mode,'off');assert.equal(a.claim(),null);
});
test('diagnostic report contains flags and counts, not message text, fingerprints or Goal',()=>{
 const a=new AutoCycle();a.observe(modern(1,{user:'PRIVATE_USER',assistant:'PRIVATE_REPLY'}),0);a.enable('goal','PRIVATE_GOAL',0);a.claim();a.sent(0);
 const report=a.diagnostics();assert.match(report,/已识别用户\/助手轮次/);assert.match(report,/完成证据/);assert.doesNotMatch(report,/PRIVATE_|id:answer/);
});
test('voice button replacement during staging does not invalidate an otherwise identical turn',()=>{
 const base=modern(1,{voiceIdle:true}),job={text:'same goal',base,deadline:15000};const send={disabled:false,getAttribute:()=>null};
 const staged={...base,voiceIdle:false,idleSafe:false,draft:'same goal',composer:{editor:{},send}};
 assert.equal(stageDecision(job,staged,500),'click');
});
test('modern paired turns with missed stop do not send while partial text has no native completion control',()=>{
 const a=new AutoCycle();a.observe(modern(1),0);a.enable('goal','goal',0);a.claim();a.sent(0);
 const partial=modern(2,{user:'new-user',finalAction:false,voiceIdle:false});a.observe(partial,100);a.observe(partial,30000);assert.equal(a.claim(),null);
 const finished={...partial,finalAction:true};a.observe(finished,31000);a.observe(finished,31000+SETTLE);assert.equal(a.claim(),'goal');
});

// v2.3.2: real native completion may not change the already-rendered answer.
const {FALLBACK_SETTLE}=require('../automation.js');
test('unchanged answer text after native Stop-to-voice transition recovers a stuck Goal',()=>{
 const a=new AutoCycle(),root={isConnected:true};
 const partial=modern(2,{assistantRoot:root,finalAction:false,voiceIdle:false,nativeStop:false,contextSafe:false,idleSafe:false});
 a.observe(partial,0);a.observe({...partial,nativeStop:true,running:true},100);a.enable('goal','same goal',100);
 const done={...partial,finalAction:true,voiceIdle:true,contextSafe:true,idleSafe:true};
 a.observe(done,500);a.observe(done,500+FALLBACK_SETTLE-1);assert.equal(a.claim(),null);
 a.observe(done,500+FALLBACK_SETTLE);assert.equal(a.claim(),'same goal');assert.equal(a.mode,'goal');
});
test('new unfinished Pro turn with reused IDs and identical text can finish via native toolbar',()=>{
 const a=new AutoCycle(),oldRoot={isConnected:true},newRoot={isConnected:true};
 const old=modern(1,{assistantRoot:oldRoot,assistantKey:'reused',userKey:'reused-user',nativeStop:false});
 a.observe(old,0);a.enable('goal','goal',0);a.claim();a.sent(0);
 const working={...old,assistantRoot:newRoot,finalAction:false,voiceIdle:false,nativeStop:true,running:true,idleSafe:false};
 a.observe(working,500);assert.equal(a.claim(),null);
 const done={...working,running:false,nativeStop:false,voiceIdle:true,finalAction:true,idleSafe:true};
 a.observe(done,1000);a.observe(done,1000+FALLBACK_SETTLE);assert.equal(a.claim(),'goal');assert.equal(a.claim(),null);
});
test('old toolbar and voice after a Stop flicker without a new turn cannot trigger another submission',()=>{
 const a=new AutoCycle(),old=modern(1,{assistantRoot:{isConnected:true},nativeStop:false});a.observe(old,0);a.enable('goal','goal',0);a.claim();a.sent(0);
 a.observe({...old,nativeStop:true,running:true,voiceIdle:false,finalAction:false,idleSafe:false},100);
 a.observe(old,500);a.observe(old,500+END_TIMEOUT+FALLBACK_SETTLE);assert.equal(a.claim(),null);assert.equal(a.mode,'goal');
});
test('virtualized history count churn does not reset latest identifiable completion or abort staged draft',()=>{
 const a=new AutoCycle(),old=modern(1,{userKey:'u1'});a.observe(old,0);a.enable('goal','goal',0);a.claim();a.sent(0);
 const next=modern(2,{userKey:'u2'});a.observe(next,100);a.observe({...next,userCount:51,assistantCount:52},1100);a.observe({...next,userCount:14,assistantCount:15},100+SETTLE);assert.equal(a.claim(),'goal');
 const base=a.last,send={disabled:false,getAttribute:()=>null};assert.equal(stageDecision({base,text:'goal',deadline:10000},{...base,assistantCount:55,userCount:54,draft:'goal',voiceIdle:false,composer:{send}},4000),'click');
});
test('manual completion confirmation resumes only a safe idle opted-in pane, not a running or blocked pane',()=>{
 const a=new AutoCycle();a.observe(modern(1),0);a.enable('goal','goal',0);a.claim();a.sent(0);a.observe(modern(1),ACK_TIMEOUT+100);
 assert.equal(a.canConfirm(),true);assert.equal(a.confirmCompleted(),true);assert.equal(a.claim(),'goal');assert.equal(a.claim(),null);
 a.sent();a.observe(modern(1,{running:true,idleSafe:false}),30000);assert.equal(a.confirmCompleted(),false);a.stop();assert.equal(a.confirmCompleted(),false);
});
test('a mere streaming flag without native Stop or new turn cannot certify identical old answer',()=>{
 const a=new AutoCycle(),old=modern(1,{finalAction:false,nativeStop:false,voiceIdle:false});a.observe({...old,finalAction:true,voiceIdle:true},0);a.enable('goal','goal',0);a.claim();a.sent(0);
 a.observe({...old,running:true,idleSafe:false},100);a.observe({...old,finalAction:true,voiceIdle:true},1000);a.observe({...old,finalAction:true,voiceIdle:true},1000+FALLBACK_SETTLE);assert.equal(a.claim(),null);
});

// v2.3.3: reproduce the user's actual 0/0 diagnostic, without message roles,
// final action selectors or voice identifiers. Native Stop is the only witness.
const {NATIVE_IDLE_SETTLE}=require('../automation.js');
function blind(doc={},path='/c/blind',extra={}){return {pageDoc:doc,pagePath:path,user:'',assistant:'',userCount:0,assistantCount:0,tailAssistant:false,assistantBody:false,finalAction:false,voiceIdle:false,hasAnswer:false,running:false,nativeStop:false,streaming:false,blocked:'',contextSafe:true,idleSafe:true,draft:'',composer:{editor:{},attachments:false},...extra};}
const blindBusy=s=>({...s,running:true,nativeStop:true,idleSafe:false});
function blindStart(mode='goal'){
 const a=new AutoCycle(),idle=blind();
 // Start the first Goal from a proven blank chat; the submitted turn then gets its own route.
 a.observe(mode==='goal'?{...idle,pagePath:'/'}:idle,0);a.enable(mode,'same goal',0);if(mode==='goal'){assert.equal(a.claim(),'same goal');assert.equal(a.sent(1),true);}return {a,idle};
}
test('blind native Stop-to-idle allows a second Goal but blocks a third without a concrete reply',()=>{
 const {MAX_UNANSWERED_GOALS}=require('../automation.js');assert.equal(MAX_UNANSWERED_GOALS,2);
 const {a,idle}=blindStart();assert.equal(a.noReplyCount,1);
 a.observe(blindBusy(idle),100);a.observe(idle,200);assert.match(a.diagnostics(),/完成证据: native-stop-idle/);
 a.observe(idle,200+NATIVE_IDLE_SETTLE-1);assert.equal(a.claim(),null);
 a.observe(idle,200+NATIVE_IDLE_SETTLE);assert.equal(a.claim(),'same goal');assert.equal(a.claim(),null);a.sent(200+NATIVE_IDLE_SETTLE);
 assert.equal(a.count,2);assert.equal(a.noReplyCount,2);
 a.observe(blindBusy(idle),10000);a.observe(idle,10100);a.observe(idle,10100+NATIVE_IDLE_SETTLE);
 assert.equal(a.claim(),null);assert.equal(a.phase,'blocked');assert.equal(a.mode,'off');assert.match(a.fault,/会话异常，需要刷新/);
 a.observe(idle,1000000);assert.equal(a.claim(),null);assert.equal(a.count,2);
});
test('native fallback also applies to opted-in Continue and mid-generation Goal',()=>{
 const {a,idle}=blindStart('continue');a.observe(idle,60000);assert.equal(a.claim(),null);
 a.observe(blindBusy(idle),60100);a.observe(idle,60200);a.observe(idle,60200+NATIVE_IDLE_SETTLE);assert.equal(a.claim(),'继续');
 const g=new AutoCycle();g.observe(blindBusy(idle),0);g.enable('goal','g',0);g.observe(idle,100);g.observe(idle,100+NATIVE_IDLE_SETTLE);assert.equal(g.claim(),'g');
});
test('0/0 idle history or missing native Stop does not unlock an unconfirmed send even after timeout',()=>{
 const {a,idle}=blindStart();a.observe(idle,100);a.observe(idle,200000);assert.equal(a.claim(),null);
 a.observe({...idle,running:true,streaming:true,idleSafe:false},210000);a.observe(idle,210100);a.observe(idle,400000);assert.equal(a.claim(),null);assert.equal(a.mode,'goal');
});
test('native Stop flicker and draft, attachment, disabled editor, modal or stream interrupt fallback timer',()=>{
 for(const unsafe of [{running:true,nativeStop:true,idleSafe:false},{draft:'manual',idleSafe:false},{composer:{editor:{},attachments:true},contextSafe:false,idleSafe:false},{composer:null,contextSafe:false,idleSafe:false},{contextSafe:false,idleSafe:false},{streaming:true,running:true,idleSafe:false}]){
  const {a,idle}=blindStart();a.observe(blindBusy(idle),10);a.observe(idle,100);
  a.observe({...idle,...unsafe},7000);assert.equal(a.claim(),null);
  a.observe(idle,9000);assert.equal(a.claim(),null);a.observe(idle,9000+NATIVE_IDLE_SETTLE-1);assert.equal(a.claim(),null);
  a.observe(idle,9000+NATIVE_IDLE_SETTLE);assert.equal(a.claim(),'same goal');
 }
});
test('native 0/0 fallback cannot inherit a Stop from a replaced document or another route',()=>{
 for(const changed of [s=>({...s,pageDoc:{}}),s=>({...s,pagePath:'/c/other'})]){
  const {a,idle}=blindStart();a.observe(blindBusy(idle),10);const next=changed(idle);a.observe(next,100);a.observe(next,100000);assert.equal(a.claim(),null);assert.equal(a.mode,'goal');
 }
});
test('native fallback rejects transient loss of recognized history, ordinary errors and manual stop',()=>{
 const {a,idle}=blindStart();a.observe({...blindBusy(idle),assistant:'old',assistantCount:1},10);a.observe(idle,100);a.observe(idle,100000);assert.equal(a.claim(),null);
 for(const blocked of ['limit','error']){const {a,idle}=blindStart();a.observe(blindBusy(idle),10);a.observe({...idle,blocked,idleSafe:false},100);a.observe(idle,100000);assert.equal(a.mode,'off');assert.equal(a.claim(),null);}
 const g=blindStart();g.a.observe(blindBusy(g.idle),10);g.a.stop('手动停止');g.a.observe(g.idle,100);g.a.observe(g.idle,100000);assert.equal(g.a.claim(),null);
});
test('fallback readiness is revoked when composer becomes unsafe while another pane is sending',()=>{
 const {a,idle}=blindStart();a.observe(blindBusy(idle),10);a.observe(idle,100);a.observe(idle,100+NATIVE_IDLE_SETTLE);assert.equal(a.phase,'ready');
 a.observe({...idle,idleSafe:false,draft:'manual draft'},10000);assert.equal(a.claim(),null);a.observe(idle,11000);assert.equal(a.claim(),null);a.observe(idle,11000+NATIVE_IDLE_SETTLE);assert.equal(a.claim(),'same goal');
});
test('0/0 staging must never submit on a different route or replacement document',()=>{
 const base=blind(),job={text:'goal',base,deadline:30000},send={disabled:false,getAttribute:()=>null};const draft={...base,draft:'goal',idleSafe:false,composer:{editor:{},send,attachments:false}};
 assert.equal(stageDecision(job,draft,100),'click');assert.equal(stageDecision(job,{...draft,pagePath:'/c/other'},100),'changed');assert.equal(stageDecision(job,{...draft,pageDoc:{}},100),'changed');
});

test('Goal edit while awaiting a reply cannot replay the previous completed answer',()=>{
 const a=new AutoCycle(),old=modern(1);a.observe(old,0);a.enable('goal','first goal',0);assert.equal(a.claim(),'first goal');a.sent(1);
 a.observe(old,100);a.enable('goal','edited goal',100);assert.equal(a.claim(),null);
 a.observe(old,ACK_TIMEOUT+1000);assert.equal(a.claim(),null);
 const done=modern(2);a.observe(done,30000);a.observe(done,30000+SETTLE-1);assert.equal(a.claim(),null);
 a.observe(done,30000+SETTLE);assert.equal(a.claim(),'edited goal');assert.equal(a.claim(),null);
});
test('Goal edit during completion settling preserves the original stable interval',()=>{
 const a=new AutoCycle();a.observe(modern(1),0);a.enable('goal','first goal',0);a.claim();a.sent(1);
 const done=modern(2);a.observe(done,100);a.enable('goal','edited goal',100+SETTLE-1);assert.equal(a.claim(),null);
 a.observe(done,100+SETTLE);assert.equal(a.claim(),'edited goal');assert.equal(a.claim(),null);
});
test('Goal edits after native Stop disappears keep its witness and remaining idle interval',()=>{
 const {a,idle}=blindStart();a.observe(blindBusy(idle),10);a.observe(idle,100);
 a.enable('goal','second goal',1000);assert.equal(a.claim(),null);
 a.enable('goal','latest goal',7000);assert.equal(a.claim(),null);
 a.observe(idle,100+NATIVE_IDLE_SETTLE-1);assert.equal(a.claim(),null);
 a.observe(idle,100+NATIVE_IDLE_SETTLE);assert.equal(a.claim(),'latest goal');assert.equal(a.claim(),null);
});
test('initial Goal on partial answer without Stop waits for completion of that same answer',()=>{
 const a=new AutoCycle(),partial=modern(2,{finalAction:false,voiceIdle:false,nativeStop:false});
 a.observe(partial,0);a.enable('goal','next goal',0);assert.equal(a.claim(),null);
 a.observe(partial,60000);assert.equal(a.claim(),null);
 const done={...partial,finalAction:true};a.observe(done,61000);assert.equal(a.claim(),null);
 a.observe(done,61000+FALLBACK_SETTLE);assert.equal(a.claim(),'next goal');assert.equal(a.claim(),null);
});
const INITIAL_IDLE_WAIT=8000;
test('initial Goal on unknown idle history waits eight seconds and cannot reuse that permission after sending',()=>{
 const a=new AutoCycle(),idle=blind({},'/c/unknown');a.observe(idle,0);a.enable('goal','next goal',0);assert.equal(a.claim(),null);
 a.observe(idle,INITIAL_IDLE_WAIT-1);assert.equal(a.claim(),null);
 a.observe(idle,INITIAL_IDLE_WAIT);assert.equal(a.claim(),'next goal');assert.equal(a.claim(),null);assert.equal(a.sent(INITIAL_IDLE_WAIT+1),true);
 a.observe(idle,60000);a.enable('goal','edited goal',60000);assert.equal(a.claim(),null);
 a.observe(idle,200000);assert.equal(a.claim(),null);
 a.observe(blindBusy(idle),201000);a.observe(idle,201100);a.observe(idle,201100+NATIVE_IDLE_SETTLE-1);assert.equal(a.claim(),null);
 a.observe(idle,201100+NATIVE_IDLE_SETTLE);assert.equal(a.claim(),'edited goal');assert.equal(a.claim(),null);
});
test('initial Goal without a sample waits and can recover on a proven blank chat',()=>{
 const a=new AutoCycle();a.enable('goal','next goal',0);assert.equal(a.claim(),null);
 a.observe(null,100);assert.equal(a.claim(),null);
 a.observe(blind({},'/'),200);assert.equal(a.claim(),'next goal');assert.equal(a.claim(),null);
});
test('initial Goal without a sample cannot treat a partial first sample as completed',()=>{
 const a=new AutoCycle();a.enable('goal','next goal',0);
 const partial=modern(2,{finalAction:false,voiceIdle:false,nativeStop:false});a.observe(partial,100);assert.equal(a.claim(),null);
 a.observe(partial,60000);assert.equal(a.claim(),null);
 const done={...partial,finalAction:true,voiceIdle:true};a.observe(done,61000);a.observe(done,61000+FALLBACK_SETTLE);assert.equal(a.claim(),'next goal');
});
test('initial Goal may send on a proven blank chat or a completed idle answer',()=>{
 for(const idle of [blind({},'/'),modern(1)]){
  const a=new AutoCycle();a.observe(idle,0);a.enable('goal','next goal',0);assert.equal(a.claim(),'next goal');assert.equal(a.claim(),null);
 }
});
test('Goal edits while a reply is running send only the latest goal after completion',()=>{
 const a=new AutoCycle();a.observe(modern(1),0);a.enable('goal','first goal',0);a.claim();a.sent(1);
 const working=modern(2,{finalAction:false,voiceIdle:false,nativeStop:true,running:true,idleSafe:false});a.observe(working,100);
 a.enable('goal','second goal',200);assert.equal(a.claim(),null);a.enable('goal','latest goal',300);assert.equal(a.claim(),null);
 const done={...working,finalAction:true,voiceIdle:true,nativeStop:false,running:false,idleSafe:true};a.observe(done,1000);a.observe(done,1000+FALLBACK_SETTLE-1);assert.equal(a.claim(),null);
 a.observe(done,1000+FALLBACK_SETTLE);assert.equal(a.claim(),'latest goal');assert.equal(a.claim(),null);
});
test('setting Goal during an awaiting Continue keeps the current reply pending',()=>{
 const a=new AutoCycle();a.observe(modern(1),0);a.enable('continue','',0);
 const previous=modern(2);a.observe({...previous,running:true,idleSafe:false},100);a.observe(previous,200);a.observe(previous,200+SETTLE);
 assert.equal(a.claim(),'继续');a.sent(3000);a.enable('goal','next goal',3100);assert.equal(a.claim(),null);
 a.observe(previous,60000);assert.equal(a.claim(),null);
 const done=modern(3);a.observe(done,61000);a.observe(done,61000+SETTLE);assert.equal(a.claim(),'next goal');assert.equal(a.claim(),null);
});
test('initial Goal can finish the same partial reply after its document is replaced on the same route',()=>{
 const a=new AutoCycle(),partial=modern(2,{pageDoc:{},pagePath:'/c/initial',finalAction:false,voiceIdle:false,nativeStop:false});
 a.observe(partial,0);a.enable('goal','next goal',0);assert.equal(a.claim(),null);
 const remounted={...partial,pageDoc:{}};a.observe(remounted,100);a.observe(remounted,60000);assert.equal(a.claim(),null);
 const done={...remounted,finalAction:true};a.observe(done,61000);a.observe(done,61000+FALLBACK_SETTLE-1);assert.equal(a.claim(),null);
 a.observe(done,61000+FALLBACK_SETTLE);assert.equal(a.claim(),'next goal');assert.equal(a.claim(),null);
});
test('initial Goal cannot adopt a partial reply and completion from another route after document replacement',()=>{
 const a=new AutoCycle(),partial=modern(2,{pageDoc:{},pagePath:'/c/initial',finalAction:false,voiceIdle:false,nativeStop:false});
 a.observe(partial,0);a.enable('goal','next goal',0);
 const other={...partial,pageDoc:{},pagePath:'/c/other'};a.observe(other,100);
 const done={...other,finalAction:true};a.observe(done,200);a.observe(done,100000);assert.equal(a.claim(),null);
});
test('replacement document showing a completed reply immediately cannot inherit initial wait or native Stop',()=>{
 for(const witnessedStop of [false,true]){
  const a=new AutoCycle(),partial=modern(2,{pageDoc:{},pagePath:'/c/initial',finalAction:false,voiceIdle:false,nativeStop:false});
  a.observe(partial,0);a.enable('goal','next goal',0);
  if(witnessedStop)a.observe({...partial,nativeStop:true,running:true,idleSafe:false},100);
  const done={...partial,pageDoc:{},finalAction:true,voiceIdle:true};a.observe(done,200);a.observe(done,100000);assert.equal(a.claim(),null);
 }
});

test('editing an initial Goal keeps the unknown idle countdown and sends only the latest value',()=>{
 const a=new AutoCycle(),idle=blind();a.observe(idle,0);a.enable('goal','first goal',0);
 a.observe(idle,3000);a.enable('goal','second goal',3000);assert.equal(a.claim(),null);
 a.observe(idle,7000);a.enable('goal','latest goal',7000);assert.equal(a.claim(),null);
 a.observe(idle,INITIAL_IDLE_WAIT-1);assert.equal(a.claim(),null);
 a.observe(idle,INITIAL_IDLE_WAIT);assert.equal(a.claim(),'latest goal');assert.equal(a.claim(),null);
});
test('initial Goal with no sample starts its unknown idle wait only when a usable sample arrives',()=>{
 const a=new AutoCycle(),idle=blind();a.enable('goal','next goal',0);a.observe(null,100);assert.equal(a.claim(),null);
 a.observe(idle,1000);assert.equal(a.claim(),null);a.observe(idle,INITIAL_IDLE_WAIT);assert.equal(a.claim(),null);
 a.observe(idle,1000+INITIAL_IDLE_WAIT-1);assert.equal(a.claim(),null);
 a.observe(idle,1000+INITIAL_IDLE_WAIT);assert.equal(a.claim(),'next goal');assert.equal(a.claim(),null);
});
test('recognized unfinished turns permanently revoke the initial unknown idle shortcut even if their markers disappear',()=>{
 const a=new AutoCycle(),idle=blind();a.observe(idle,0);a.enable('goal','next goal',0);
 const partial={...idle,...modern(2,{finalAction:false,voiceIdle:false,nativeStop:false})};a.observe(partial,7000);assert.equal(a.claim(),null);
 a.observe(idle,8000);a.enable('goal','latest goal',9000);a.observe(idle,100000);assert.equal(a.claim(),null);
 const done={...partial,finalAction:true};a.observe(done,101000);a.observe(done,101000+FALLBACK_SETTLE);assert.equal(a.claim(),'latest goal');assert.equal(a.claim(),null);
});
test('generic streaming without a native Stop revokes the initial idle shortcut and never certifies completion',()=>{
 const a=new AutoCycle(),idle=blind();a.observe(idle,0);a.enable('goal','next goal',0);
 a.observe({...idle,streaming:true,running:true,idleSafe:false},7000);assert.equal(a.claim(),null);
 a.observe(idle,8000);a.observe(idle,100000);assert.equal(a.claim(),null);a.enable('goal','latest goal',101000);a.observe(idle,200000);assert.equal(a.claim(),null);
 a.observe(blindBusy(idle),201000);a.observe(idle,201100);a.observe(idle,201100+NATIVE_IDLE_SETTLE-1);assert.equal(a.claim(),null);
 a.observe(idle,201100+NATIVE_IDLE_SETTLE);assert.equal(a.claim(),'latest goal');assert.equal(a.claim(),null);
});
test('a real native Stop during the initial idle wait requires the full native completion interval',()=>{
 const a=new AutoCycle(),idle=blind();a.observe(idle,0);a.enable('goal','next goal',0);
 a.observe(blindBusy(idle),7000);a.observe(idle,7500);a.observe(idle,INITIAL_IDLE_WAIT);assert.equal(a.claim(),null);
 a.observe(idle,7500+NATIVE_IDLE_SETTLE-1);assert.equal(a.claim(),null);
 a.observe(idle,7500+NATIVE_IDLE_SETTLE);assert.equal(a.claim(),'next goal');assert.equal(a.claim(),null);
});
test('drafts attachments modal state and missing editor restart the initial unknown idle wait',()=>{
 for(const unsafe of [
  {draft:'manual draft',idleSafe:false},
  {composer:{editor:{},attachments:true},contextSafe:false,idleSafe:false},
  {contextSafe:false,idleSafe:false},
  {composer:null,contextSafe:false,idleSafe:false}
 ]){
  const a=new AutoCycle(),idle=blind();a.observe(idle,0);a.enable('goal','next goal',0);
  a.observe({...idle,...unsafe},7000);assert.equal(a.claim(),null);
  a.observe(idle,9000);assert.equal(a.claim(),null);a.observe(idle,9000+INITIAL_IDLE_WAIT-1);assert.equal(a.claim(),null);
  a.observe(idle,9000+INITIAL_IDLE_WAIT);assert.equal(a.claim(),'next goal');assert.equal(a.claim(),null);
 }
});
test('a remounted editor starts a fresh initial unknown idle interval',()=>{
 const a=new AutoCycle(),idle=blind();a.observe(idle,0);a.enable('goal','next goal',0);
 const remounted={...idle,composer:{editor:{},attachments:false}};a.observe(remounted,7000);assert.equal(a.claim(),null);
 a.observe(remounted,INITIAL_IDLE_WAIT);assert.equal(a.claim(),null);
 a.observe(remounted,7000+INITIAL_IDLE_WAIT-1);assert.equal(a.claim(),null);
 a.observe(remounted,7000+INITIAL_IDLE_WAIT);assert.equal(a.claim(),'next goal');assert.equal(a.claim(),null);
});
test('initial unknown idle timing cannot be inherited by another route or document',()=>{
 for(const change of [s=>({...s,pageDoc:{}}),s=>({...s,pagePath:'/c/other'})]){
  const a=new AutoCycle(),idle=blind();a.observe(idle,0);a.enable('goal','next goal',0);
  const changed=change(idle);a.observe(changed,7000);assert.equal(a.claim(),null);
  a.observe(changed,INITIAL_IDLE_WAIT);assert.equal(a.claim(),null);
  a.observe(changed,7000+INITIAL_IDLE_WAIT-1);assert.equal(a.claim(),null);
 }
});
test('pending submission and manual stop cannot recreate an initial unknown idle permission',()=>{
 const waiting=new AutoCycle(),idle=blind();waiting.observe(idle,0);waiting.enable('goal','next goal',0);waiting.waitForTurn('waiting for a submitted turn',idle,1000);
 waiting.observe(idle,100000);waiting.enable('goal','edited goal',100000);waiting.observe(idle,200000);assert.equal(waiting.claim(),null);
 const stopped=new AutoCycle();stopped.observe(idle,0);stopped.enable('goal','next goal',0);stopped.stop();stopped.observe(idle,100000);assert.equal(stopped.claim(),null);
});
test('initial idle readiness is revoked by a draft before any automatic submission',()=>{
 const a=new AutoCycle(),idle=blind();a.observe(idle,0);a.enable('goal','next goal',0);a.observe(idle,INITIAL_IDLE_WAIT);
 a.observe({...idle,draft:'manual draft',idleSafe:false},9000);assert.equal(a.claim(),null);
 a.observe(idle,10000);assert.equal(a.claim(),null);a.observe(idle,10000+INITIAL_IDLE_WAIT-1);assert.equal(a.claim(),null);
 a.observe(idle,10000+INITIAL_IDLE_WAIT);assert.equal(a.claim(),'next goal');assert.equal(a.claim(),null);
});
test('initial idle readiness waiting for the scheduler cannot transfer to a different document or route',()=>{
 for(const change of [s=>({...s,pageDoc:{}}),s=>({...s,pagePath:'/c/different'})]){
  const a=new AutoCycle(),idle=blind();a.observe(idle,0);a.enable('goal','next goal',0);a.observe(idle,INITIAL_IDLE_WAIT);assert.equal(a.phase,'ready');
  const moved=change(idle);a.observe(moved,INITIAL_IDLE_WAIT+1);assert.equal(a.claim(),null);
  a.observe(moved,100000);assert.equal(a.claim(),null);
 }
});


// v2.4.1: repeated native Stop transitions are not proof of substantive replies.
test('native reply error latches a refresh-required fault and cannot be cleared by edits or stop',()=>{
 const a=new AutoCycle(),old=modern(1);a.observe(old,0);a.enable('goal','goal',0);a.claim();a.sent(1);
 a.observe({...old,blocked:'error',idleSafe:false},100);
 assert.equal(a.mode,'off');assert.equal(a.phase,'blocked');assert.match(a.fault,/会话异常，需要刷新/);
 const reason=a.fault;a.observe(old,100000);assert.equal(a.fault,reason);assert.equal(a.claim(),null);
 assert.equal(a.enable('goal','edited goal',100001),false);assert.equal(a.enable('continue','',100002),false);
 assert.equal(a.canConfirm(),false);assert.equal(a.confirmCompleted(100003),false);
 a.stop('manual stop');assert.equal(a.phase,'blocked');assert.equal(a.fault,reason);assert.equal(a.status(),reason);
 a.reset();assert.equal(a.fault,'');assert.equal(a.noReplyCount,0);a.observe(old,110000);
 assert.equal(a.enable('goal','new goal',110000),true);assert.equal(a.claim(),'new goal');
});
test('a new completed substantive assistant reply resets the unanswered Goal budget for continued work',()=>{
 const a=new AutoCycle();a.observe(modern(1,{assistantSubstantive:true}),0);a.enable('goal','goal',0);
 for(let i=1;i<=6;i++){
  const t=i*5000;assert.equal(a.claim(),'goal');a.sent(t);assert.equal(a.noReplyCount,1);
  const done=modern(i+1,{assistantSubstantive:true});a.observe(done,t+100);a.observe(done,t+100+SETTLE);
  assert.equal(a.noReplyCount,0);assert.equal(a.mode,'goal');assert.equal(a.phase,'ready');assert.equal(a.fault,'');
 }
 assert.equal(a.count,6);
});
test('old reply controls and text changes on the same assistant cannot reset an unanswered Goal',()=>{
 const a=new AutoCycle(),old=modern(1,{assistantSubstantive:true});a.observe(old,0);a.enable('goal','goal',0);a.claim();a.sent(1);
 a.observe(old,ACK_TIMEOUT+100);assert.equal(a.noReplyCount,1);assert.equal(a.claim(),null);
 const reformatted={...old,assistant:'same historical answer rendered again',assistantCount:3};
 a.observe(reformatted,30000);a.observe(reformatted,60000);assert.equal(a.noReplyCount,1);assert.equal(a.claim(),null);
});
test('a completed status-only assistant shell cannot reset the unanswered Goal budget',()=>{
 const a=new AutoCycle();a.observe(modern(1,{assistantSubstantive:true}),0);a.enable('goal','goal',0);a.claim();a.sent(1);
 const status=modern(2,{assistantSubstantive:false});a.observe(status,100);a.observe(status,100+SETTLE);
 assert.equal(a.noReplyCount,1);
 // Later real content for this response is still allowed to supply completion evidence.
 const done={...status,assistant:'a concrete final answer',assistantSubstantive:true};
 a.observe(done,5000);a.observe(done,5000+SETTLE);assert.equal(a.noReplyCount,0);assert.equal(a.mode,'goal');
});
test('long native generation remains pending even after two submissions lack a verified reply',()=>{
 const {a,idle}=blindStart();a.observe(blindBusy(idle),10);a.observe(idle,100);a.observe(idle,100+NATIVE_IDLE_SETTLE);
 assert.equal(a.claim(),'same goal');a.sent(9000);assert.equal(a.noReplyCount,2);
 a.observe(blindBusy(idle),9100);a.observe(blindBusy(idle),12*60*60*1000);
 assert.equal(a.phase,'generating');assert.equal(a.mode,'goal');assert.equal(a.fault,'');assert.equal(a.claim(),null);assert.equal(a.count,2);
});
test('Goal editing and an explicit stop followed by enable preserve the unanswered budget',()=>{
 const {a,idle}=blindStart();assert.equal(a.noReplyCount,1);
 a.enable('goal','edited goal',100);assert.equal(a.noReplyCount,1);a.stop('user stopped');assert.equal(a.noReplyCount,1);
 a.observe(idle,200);assert.equal(a.enable('goal','new goal',200),true);assert.equal(a.noReplyCount,1);
 a.observe(idle,200+INITIAL_IDLE_WAIT);assert.equal(a.claim(),'new goal');a.sent(9000);assert.equal(a.noReplyCount,2);
 a.observe(blindBusy(idle),9100);a.observe(idle,9200);a.observe(idle,9200+NATIVE_IDLE_SETTLE);
 assert.equal(a.claim(),null);assert.equal(a.phase,'blocked');assert.match(a.fault,/会话异常，需要刷新/);
});
test('switching through Continue cannot launder an exhausted unanswered Goal budget',()=>{
 const {a,idle}=blindStart();a.observe(blindBusy(idle),10);a.observe(idle,100);a.observe(idle,100+NATIVE_IDLE_SETTLE);
 assert.equal(a.claim(),'same goal');a.sent(9000);assert.equal(a.noReplyCount,2);
 a.enable('continue','',9100);assert.equal(a.noReplyCount,2);a.enable('goal','edited goal',9200);assert.equal(a.noReplyCount,2);
 a.observe(blindBusy(idle),9300);a.observe(idle,9400);a.observe(idle,9400+NATIVE_IDLE_SETTLE);
 assert.equal(a.claim(),null);assert.equal(a.phase,'blocked');assert.equal(a.count<=2,true);assert.match(a.fault,/会话异常，需要刷新/);
});

test('a fresh user bubble and native Stop do not clear the unanswered budget using the old assistant',()=>{
 const a=new AutoCycle(),old=modern(1,{assistantSubstantive:true});a.observe(old,0);a.enable('goal','goal',0);assert.equal(a.claim(),'goal');a.sent(1);
 const next={...old,user:'new goal user bubble',userKey:'id:new-user'};
 a.observe({...next,nativeStop:true,running:true,idleSafe:false},100);
 a.observe({...next,nativeStop:false},200);a.observe({...next,nativeStop:false},10000);
 assert.equal(a.noReplyCount,1);
 assert.equal(a.verifyReply({...next,nativeStop:false}),false);
});
