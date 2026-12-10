/* DOM fixture tests (Node only). Geometry and selectors emulate the relevant page tree.
 * These are not a live-browser or live-ChatGPT test. */
const test=require('node:test');
const assert=require('node:assert/strict');
const D=require('../dom.js');
const R=(x=0,y=0,w=0,h=0)=>({left:x,top:y,right:x+w,bottom:y+h,width:w,height:h});
function matches(n,selector){return selector.split(',').some(sel=>{
  sel=sel.trim();const tag=sel.match(/^[a-z][\w-]*/i);if(tag&&n.tagName!==tag[0].toUpperCase())return false;
  const id=sel.match(/#([\w-]+)/);if(id&&n.id!==id[1])return false;
  for(const m of sel.matchAll(/\.([\w-]+)/g))if(!n.classList.includes(m[1]))return false;
  for(const m of sel.matchAll(/\[([\w-]+)(?:([*^]?=)"([^"]*)"( i)?)?\]/g)){
    let v=n.getAttribute(m[1]);if(v===null)return false;if(!m[2])continue;let e=m[3];if(m[4]){v=v.toLowerCase();e=e.toLowerCase();}
    if(m[2]==='='&&v!==e||m[2]==='^='&&!v.startsWith(e)||m[2]==='*='&&!v.includes(e))return false;
  }return true;
});}
class Style{constructor(){this.props=new Map();}getPropertyValue(k){return this.props.get(k)?.[0]||'';}getPropertyPriority(k){return this.props.get(k)?.[1]||'';}setProperty(k,v,p=''){this.props.set(k,[v,p]);}removeProperty(k){this.props.delete(k);}}
class N{
  constructor(tag,attrs={},box=R()){this.tagName=tag.toUpperCase();this.attrs={...attrs};this.id=attrs.id||'';this.classList=(attrs.class||'').split(/\s+/).filter(Boolean);this.box=box;this.children=[];this.parentElement=null;this.style=new Style();this.hidden=false;this.pos='static';}
  append(...ns){for(const n of ns){this.children.push(n);n.parentElement=this;n.attach(this.ownerDocument);}return this;}
  attach(d){this.ownerDocument=d;for(const c of this.children)c.attach(d);}
  getAttribute(k){return Object.hasOwn(this.attrs,k)?this.attrs[k]:null;}
  hasAttribute(k){return Object.hasOwn(this.attrs,k);}
  setAttribute(k,v){this.attrs[k]=String(v);}
  removeAttribute(k){delete this.attrs[k];}
  toggleAttribute(k,on){if(on)this.setAttribute(k,'');else this.removeAttribute(k);}
  matches(s){return matches(this,s);}
  closest(s){for(let p=this;p;p=p.parentElement)if(p.matches(s))return p;return null;}
  contains(n){for(let p=n;p;p=p.parentElement)if(p===this)return true;return false;}
  querySelectorAll(s){return this.children.flatMap(c=>[...(c.matches(s)?[c]:[]),...c.querySelectorAll(s)]);}
  querySelector(s){return this.querySelectorAll(s)[0]||null;}
  getBoundingClientRect(){for(let n=this;n;n=n.parentElement)if(n.hidden||n.style.getPropertyValue('display')==='none')return R();return this.box;}
}
function fixture(){
  const html=new N('html',{},R(0,0,1400,900)),body=new N('body',{},R(0,0,1400,900));
  const doc={documentElement:html,body,defaultView:{innerWidth:1400,innerHeight:900,getComputedStyle:n=>({position:n.pos,visibility:n.hidden?'hidden':'visible',display:n.style.getPropertyValue('display')||'block'})},querySelectorAll:s=>html.querySelectorAll(s),querySelector:s=>html.querySelector(s)};html.attach(doc);html.append(body);
  const outer=new N('div',{},R(0,0,1400,900)),rail=new N('div',{},R(0,0,50,900)).append(new N('button'));
  const inner=new N('div',{},R(50,0,1350,900)),history=new N('div',{id:'history-experiment-new'},R(50,0,260,900)).append(new N('nav').append(new N('a',{href:'/c/one'},R(60,100,240,30))));
  const region=new N('div',{},R(310,0,1090,900)),main=new N('main',{id:'main'},R(310,0,1090,900));
  const thread=new N('div',{id:'thread'},R(310,40,1090,730)),message=new N('article',{'data-message-author-role':'assistant'},R(430,100,840,150));thread.append(message);
  const wrapper=new N('div',{class:'md:w-screen'},R(310,760,1400,140)),prompt=new N('div',{class:'ProseMirror',contenteditable:'true'},R(340,780,1100,70));wrapper.pos='fixed';wrapper.append(prompt);main.append(thread,wrapper);region.append(main);inner.append(history,region);outer.append(rail,inner);body.append(outer);
  return {doc,outer,inner,rail,history,region,main,thread,wrapper,prompt,message};
}
test('find unknown history nav and separate app rail, never put them inside the chat region',()=>{
  const f=fixture(),l=D.findChatLayout(f.doc);assert.equal(l.region,f.region);assert.equal(l.main,f.main);assert.ok(l.sides.includes(f.history));assert.ok(l.sides.includes(f.rail));assert.ok(D.ready(f.doc,l));
});
test('child navigation branches stay identified after they have been hidden',()=>{
  const f=fixture();for(const s of [f.rail,f.history]){s.setAttribute('data-cgm-child-side','');s.style.setProperty('display','none','important');}f.region.setAttribute('data-cgm-child-region','');
  const l=D.findChatLayout(f.doc);assert.equal(l.region,f.region);assert.ok(l.sides.includes(f.rail));assert.ok(l.sides.includes(f.history));
});
test('reselect remounted chat region while old SPA tree stays connected but hidden',()=>{
  const f=fixture();f.region.setAttribute('data-cgm-native','');f.region.hidden=true;
  const newer=new N('div',{},R(310,0,1090,900)),m=new N('main',{id:'main'},R(310,0,1090,900)).append(new N('textarea',{id:'prompt-textarea'},R(400,800,600,80)));newer.append(m);f.inner.append(newer);
  const l=D.findChatLayout(f.doc);assert.equal(l.region,newer);assert.equal(l.main,m);
});
test('recognise composer even if frame handshake was never sent; generic login main not ready',()=>{
  const f=fixture();assert.ok(D.ready(f.doc,D.findChatLayout(f.doc)));const login=new N('main',{},R(0,0,500,700)).append(new N('button'));assert.equal(D.ready(null,{main:login}),false);assert.ok(D.ready(null,{main:new N('main').append(new N('div',{class:'ProseMirror',contenteditable:'true'}))}));
});
test('only fit structural ancestors, leave message contents unchanged',()=>{
  const f=fixture(),l=D.findChatLayout(f.doc);D.markFit(l);assert.ok(f.wrapper.hasAttribute('data-cgm-fit-screen'));assert.ok(f.wrapper.hasAttribute('data-cgm-fit-position'));assert.ok(f.thread.hasAttribute('data-cgm-fit'));assert.equal(f.message.hasAttribute('data-cgm-fit'),false);D.clearFit(f.region);assert.equal(f.wrapper.hasAttribute('data-cgm-fit-screen'),false);
});
test('compensate translated and scaled containing blocks, including changed offsets after routing',()=>{
  let applied,dx=324,dy=40,sx=1,sy=1;const target={x:330,y:72,w:702,h:750};
  const node={get offsetWidth(){return applied.w;},get offsetHeight(){return applied.h;},getBoundingClientRect(){return R(dx+applied.x*sx,dy+applied.y*sy,applied.w*sx,applied.h*sy);}};
  const write=(_,r)=>{applied={...r};};let cache=D.fitBox(node,target,null,write);assert.deepEqual(node.getBoundingClientRect(),R(330,72,702,750));
  dx=366;dy=20;cache=D.fitBox(node,target,cache,write);assert.deepEqual(node.getBoundingClientRect(),R(330,72,702,750));
  dx=100;dy=10;sx=.8;sy=.75;cache=D.fitBox(node,target,cache,write);const r=node.getBoundingClientRect();for(const k of ['left','top','width','height'])assert.ok(Math.abs(r[k]-R(330,72,702,750)[k])<1);
});

test('picker collects only mounted sidebar conversation URLs, deduplicates pinned and project entries',()=>{
 const f=fixture(),nav=f.history.querySelector('nav');const {chatURL,conversationKey}=require('../core.js');
 nav.children[0].textContent='任务 A';
 const add=(href,label,box=R(60,130,240,30))=>{const n=new N('a',{href},box);n.textContent=label;nav.append(n);return n;};
 add('/g/g-p-abc/c/one','重复 A');add('/c/two','任务 B');add('/g/g-p-abc/c/three','项目 C',R(60,1400,240,30));add('/c/hidden','隐藏项目',R());add('/','新会话');add('https://evil.example/c/x','外部');
 const chatLink=new N('a',{href:'/c/not-history'},R(350,100,100,20));chatLink.textContent='正文链接';f.message.append(chatLink);
 const rows=D.sidebarChats(f.doc,D.findChatLayout(f.doc),chatURL,conversationKey);
 assert.deepEqual(rows.map(x=>[x.id,x.title]),[['one','任务 A'],['two','任务 B'],['three','项目 C']]);
});
test('detect native temporary-limit UI without confusing assistant discussion of rate limits',()=>{
 const f=fixture();const alert=new N('div',{'role':'alert'},R(350,80,420,100));alert.textContent='由于受到临时限制，此聊天暂时无法加载。请稍后重试。';f.main.append(alert);
 assert.equal(D.loadError(D.findChatLayout(f.doc)),'ChatGPT 临时限制');
 f.main.children=f.main.children.filter(x=>x!==alert);f.message.append(alert);
 assert.equal(D.loadError(D.findChatLayout(f.doc)),null);
});

test('explicit wait/reset instructions must not be retried automatically',()=>{
 const f=fixture(),a=new N('div',{'role':'alert'},R(350,80,420,100));f.main.append(a);
 for(const message of ['由于受到临时限制，请等待 5 分钟后重试。','Too many requests. Try again in 10 minutes.','Rate limit reached. Try again after 14:00.','临时限制，请明天重试。','Rate limit reached. Try again tomorrow.']){
  a.textContent=message;assert.equal(D.loadError(D.findChatLayout(f.doc)),'ChatGPT 临时限制（请遵循页面等待提示）',message);
 }
 a.textContent='由于受到临时限制，此聊天暂时无法加载。请稍后重试。';assert.equal(D.loadError(D.findChatLayout(f.doc)),'ChatGPT 临时限制');
 a.textContent='无法加载此会话';assert.equal(D.loadError(D.findChatLayout(f.doc)),'ChatGPT 无法加载会话');
});

const Auto=require('../automation.js');
function autoFixture(){
 const f=fixture();const user=new N('div',{'data-message-author-role':'user','data-message-id':'u1'},R(350,90,500,50));user.textContent='用户问题';f.message.textContent='真实回复';f.message.setAttribute('data-message-id','a1');f.thread.append(user);f.thread.children=[user,f.message];
 const form=new N('form',{},R(350,760,600,120)),editor=new N('textarea',{id:'prompt-textarea'},R(350,780,500,80)),send=new N('button',{'data-testid':'send-button'},R(870,800,30,30));editor.value='';form.append(editor,send);f.wrapper.children=[];f.wrapper.append(form);
 for(const n of f.doc.querySelectorAll('*'))n.isConnected=true;return {...f,user,form,editor,send};
}
test('automation sample distinguishes actual native generation from an already-finished history reply',()=>{
 const f=autoFixture();let s=Auto.sample(f.doc);assert.ok(s.hasAnswer&&s.idleSafe&&!s.running);assert.equal(s.composer.send,f.send);
 const stop=new N('button',{'data-testid':'stop-button'},R(870,800,30,30));stop.isConnected=true;f.form.append(stop);s=Auto.sample(f.doc);assert.ok(s.running&&!s.idleSafe);
 stop.hidden=true;assert.equal(Auto.sample(f.doc).running,false);
});
test('automation DOM sample blocks draft, attachments, modal, and ambiguous editors',()=>{
 const f=autoFixture();f.editor.value='user draft';assert.equal(Auto.sample(f.doc).idleSafe,false);f.editor.value='';
 const attachment=new N('button',{'aria-label':'Remove attachment'},R(350,780,20,20));attachment.isConnected=true;f.form.append(attachment);assert.equal(Auto.sample(f.doc).contextSafe,false);attachment.hidden=true;
 const dialog=new N('div',{role:'dialog'},R(300,100,400,100));dialog.isConnected=true;f.main.append(dialog);assert.equal(Auto.sample(f.doc).idleSafe,false);dialog.hidden=true;
 const extra=new N('textarea',{id:'prompt-textarea'},R(350,800,200,50));extra.isConnected=true;f.form.append(extra);assert.equal(Auto.composer(f.doc),null);
});
test('native alert about limits stops automation; plain assistant discussion does not',()=>{
 const f=autoFixture();f.message.textContent='Discuss rate limit errors in a mathematical example.';assert.equal(Auto.sample(f.doc).blocked,'');
 const alert=new N('div',{role:'alert'},R(350,80,500,50));alert.isConnected=true;alert.textContent="You've reached the limit for your model.";f.main.append(alert);assert.equal(Auto.sample(f.doc).blocked,'limit');assert.equal(Auto.sample(f.doc).idleSafe,false);
});
test('extension Goal status and target text cannot be mistaken for native limit or error UI',()=>{
 for(const [role,text] of [['status','Review a rate limit report'],['alert','生成回复时出现错误']]){
  const f=autoFixture(),bar=new N('div',{'data-cgm-ignore':'','data-cgm-goal-bar':''},R(340,760,500,30));bar.isConnected=true;
  const label=new N('span',{role},R(340,760,400,30));label.isConnected=true;label.textContent=text;bar.append(label);f.form.append(bar);
  assert.equal(Auto.sample(f.doc).blocked,'');assert.equal(Auto.sample(f.doc).idleSafe,true);
 }
});
test('native textarea writer refuses nonempty draft and dispatches one input event',()=>{
 const events=[];class TextArea{constructor(){this._value='';this.tagName='TEXTAREA';this.isConnected=true;}get value(){return this._value;}set value(v){this._value=v;}dispatchEvent(e){events.push(e);}}
 const editor=new TextArea(),doc={defaultView:{HTMLTextAreaElement:TextArea,InputEvent:class{constructor(type,props){this.type=type;Object.assign(this,props);}}}};
 editor.value='existing draft';assert.equal(Auto.writeDraft(doc,editor,'继续'),false);assert.equal(editor.value,'existing draft');editor.value='';assert.equal(Auto.writeDraft(doc,editor,'Goal\nline 2'),true);assert.equal(editor.value,'Goal\nline 2');assert.equal(events.length,1);assert.equal(events[0].type,'input');
});
test('retracting an unchanged staged textarea draft clears it through one native input event',()=>{
 const events=[];class TextArea{constructor(){this._value='';this.tagName='TEXTAREA';this.isConnected=true;}get value(){return this._value;}set value(v){this._value=v;}dispatchEvent(e){events.push(e);}}
 const doc={defaultView:{HTMLTextAreaElement:TextArea,InputEvent:class{constructor(type,props){this.type=type;Object.assign(this,props);}}}},editor=new TextArea();editor.ownerDocument=doc;
 editor.value='Goal\r\nline 2';assert.equal(Auto.clearDraft(doc,editor,'Goal\nline 2'),true);assert.equal(editor.value,'');assert.equal(events.length,1);assert.equal(events[0].type,'input');assert.equal(events[0].bubbles,true);
 assert.equal(Auto.clearDraft(doc,editor,'Goal\nline 2'),false);assert.equal(events.length,1);
});
test('staged draft retraction preserves edited, foreign, detached and unowned empty drafts',()=>{
 for(const scenario of ['edited','foreign','detached','empty-expected','empty-draft']){
  const events=[];class TextArea{constructor(){this._value='';this.tagName='TEXTAREA';this.isConnected=true;}get value(){return this._value;}set value(v){this._value=v;}dispatchEvent(e){events.push(e);}}
  const doc={defaultView:{HTMLTextAreaElement:TextArea,InputEvent:class{constructor(type,props){this.type=type;Object.assign(this,props);}}}},editor=new TextArea();editor.ownerDocument=doc;editor.value='Goal';let expected='Goal';
  if(scenario==='edited')editor.value='Goal with my edits';
  if(scenario==='foreign')editor.ownerDocument={};
  if(scenario==='detached')editor.isConnected=false;
  if(scenario==='empty-expected')expected=' \n ';
  if(scenario==='empty-draft')editor.value='';
  const before=editor.value;assert.equal(Auto.clearDraft(doc,editor,expected),false,scenario);assert.equal(editor.value,before,scenario);assert.equal(events.length,0,scenario);
 }
});

test('normal Retry action after successful response is not a generation error',()=>{
 const f=autoFixture(),retry=new N('button',{'data-testid':'retry-button','aria-label':'Retry'},R(400,300,40,20));retry.isConnected=true;retry.textContent='重试';f.message.append(retry);
 assert.equal(Auto.sample(f.doc).blocked,'');assert.ok(Auto.sample(f.doc).hasAnswer);
 const alert=new N('div',{role:'alert'},R(400,330,200,40));alert.isConnected=true;alert.textContent='生成回复时出现错误';f.message.append(alert);assert.equal(Auto.sample(f.doc).blocked,'error');
});
test('explicit stream marker keeps generation running even without native stop button',()=>{
 const f=autoFixture();f.message.setAttribute('data-is-streaming','true');assert.equal(Auto.sample(f.doc).running,true);assert.equal(Auto.sample(f.doc).idleSafe,false);f.message.removeAttribute('data-is-streaming');assert.equal(Auto.sample(f.doc).running,false);
});

const CTX="You've reached the maximum length for this conversation, but you can keep talking by starting a new chat.";
test('native context-exhaustion alert permits safe rollover, including when composer is disabled or absent',()=>{
 const f=autoFixture(),alert=new N('div',{role:'alert'},R(350,350,500,60));alert.isConnected=true;alert.textContent=CTX;f.main.append(alert);f.editor.disabled=true;
 let sample=Auto.sample(f.doc);assert.equal(sample.blocked,'context');assert.equal(sample.migrationSafe,true);assert.equal(sample.idleSafe,false);
 f.form.children=[];sample=Auto.sample(f.doc);assert.equal(sample.blocked,'context');assert.equal(sample.migrationSafe,true);
});
test('Chinese length-exhaustion alert stops sends to the old chat and keeps Goal ready for rollover',()=>{
 const f=autoFixture(),cycle=new Auto.AutoCycle(),goal='继续完成当前任务';
 cycle.observe(Auto.sample(f.doc),0);cycle.enable('goal',goal,0);
 const alert=new N('div',{role:'alert'},R(350,350,500,60));alert.isConnected=true;alert.textContent='此对话的长度已达上限，你可以开始新的聊天以继续对话。';f.main.append(alert);
 const sample=Auto.sample(f.doc);assert.equal(sample.blocked,'context');assert.equal(sample.idleSafe,false);
 cycle.observe(sample,100);assert.equal(cycle.claim(),null);assert.equal(cycle.mode,'goal');assert.equal(cycle.goal,goal);
 cycle.observe(Auto.sample(f.doc),100+Auto.SETTLE);assert.equal(cycle.beginRollover(100+Auto.SETTLE),true);
});
test('context warning with a separate new-chat action is not reclassified as a usage limit',()=>{
 for(const tag of ['div','section'])for(const [warning,action] of [["You've reached the length limit for this conversation.",'Start a new chat'],['已达到此对话的长度上限。','开始新聊天']]){
  const f=autoFixture(),cycle=new Auto.AutoCycle(),goal='继续完成当前任务';
  cycle.observe(Auto.sample(f.doc),0);cycle.enable('goal',goal,0);
  const banner=new N(tag,{},R(350,350,500,90)),alert=new N('div',{role:'alert'},R(350,350,500,50)),button=new N('button',{},R(350,410,140,30));
  for(const n of [banner,alert,button])n.isConnected=true;
  // This lightweight fixture sets aggregate parent text explicitly.
  alert.textContent=warning;button.textContent=action;banner.textContent=warning+' '+action;banner.append(alert,button);f.main.append(banner);
  const sample=Auto.sample(f.doc);assert.equal(sample.blocked,'context',tag+': '+warning);assert.equal(sample.idleSafe,false);
  cycle.observe(sample,100);assert.equal(cycle.mode,'goal');assert.equal(cycle.goal,goal);assert.equal(cycle.claim(),null);
  cycle.observe(Auto.sample(f.doc),100+Auto.SETTLE);assert.equal(cycle.beginRollover(100+Auto.SETTLE),true);
 }
});
test('a new-chat action beside a native usage limit must still stop Goal',()=>{
 const f=autoFixture(),cycle=new Auto.AutoCycle();cycle.observe(Auto.sample(f.doc),0);cycle.enable('goal','继续完成当前任务',0);
 const banner=new N('div',{},R(350,350,500,90)),alert=new N('div',{role:'alert'},R(350,350,500,50)),button=new N('button',{},R(350,410,140,30));
 for(const n of [banner,alert,button])n.isConnected=true;
 alert.textContent='模型使用次数已达到上限。';button.textContent='开始新聊天';banner.textContent='模型使用次数已达到上限。 开始新聊天';banner.append(alert,button);f.main.append(banner);
 const sample=Auto.sample(f.doc);assert.equal(sample.blocked,'limit');cycle.observe(sample,100);assert.equal(cycle.mode,'off');assert.equal(cycle.beginRollover(100+Auto.SETTLE),false);
});
test('plain context banner outside the generated message body is recognised, prose and draft are not',()=>{
 const f=autoFixture();f.message.textContent=CTX;assert.equal(Auto.sample(f.doc).blocked,'');f.editor.value=CTX;assert.equal(Auto.sample(f.doc).blocked,'');f.editor.value='';
 const banner=new N('div',{},R(400,350,500,60));banner.isConnected=true;banner.textContent='当前上下文不足，请重新开始一个聊天。';f.main.append(banner);assert.equal(Auto.sample(f.doc).blocked,'context');banner.hidden=true;assert.equal(Auto.sample(f.doc).blocked,'');
});
test('old history alerts and assistant Markdown quoting a context warning do not trigger rollover',()=>{
 const f=autoFixture(),old=new N('div',{'data-message-author-role':'assistant'},R(350,100,500,50));old.isConnected=true;const alert=new N('div',{role:'alert'},R(350,100,500,50));alert.isConnected=true;alert.textContent=CTX;old.append(alert);f.thread.append(old);f.thread.children=[old,f.user,f.message];assert.equal(Auto.sample(f.doc).blocked,'');
 const markdown=new N('div',{class:'markdown'},R(350,250,500,60));markdown.isConnected=true;const quote=new N('div',{role:'alert'},R(350,250,500,60));quote.isConnected=true;quote.textContent=CTX;markdown.append(quote);f.message.append(markdown);assert.equal(Auto.sample(f.doc).blocked,'');
});
test('context exhaustion never overrides real native usage limits; attachments or drafts block migration',()=>{
 const f=autoFixture(),alert=new N('div',{role:'alert'},R(350,350,500,50));alert.isConnected=true;alert.textContent=CTX;f.main.append(alert);
 f.editor.value='还没发的草稿';assert.equal(Auto.sample(f.doc).migrationSafe,false);f.editor.value='';
 const attach=new N('button',{'aria-label':'Remove attachment'},R(350,780,20,20));attach.isConnected=true;f.form.append(attach);assert.equal(Auto.sample(f.doc).migrationSafe,false);attach.hidden=true;
 const usage=new N('div',{role:'status'},R(350,430,500,50));usage.isConnected=true;usage.textContent='Usage limit reached. Please wait until tomorrow.';f.main.append(usage);assert.equal(Auto.sample(f.doc).blocked,'limit');
});

// Realistic outer article structure: Pro answer / tool status blocks can be nested.
function addTurn(f,role,order,text,opts={}){
 const attrs={'data-turn':role,'data-testid':'conversation-turn-'+order};if(opts.id)attrs['data-turn-id']=opts.id;
 const article=new N('article',attrs,R(350,100,500,150));article.isConnected=true;article.textContent=text;
 if(opts.inner){const inner=new N('div',{'data-message-author-role':role},R(360,110,480,110));inner.textContent=text;inner.isConnected=true;article.append(inner);}
 if(opts.final){const copy=new N('button',{'data-testid':'copy-turn-action-button','aria-label':'复制'},R(360,240,30,30));copy.isConnected=true;article.append(copy);}
 f.thread.append(article);return article;
}
const CURRENT_CONTEXT_WARNING='你已达到此对话的长度上限，你可以开始新聊天以继续对话。';
function contextCard(kind='plain'){
 const card=new N('div',kind==='alert'?{role:'alert'}:{},R(350,350,500,100)),warning=new N('p',{},R(360,360,480,40)),button=new N('button',{type:'button'},R(360,410,140,30));
 for(const n of [card,warning,button])n.isConnected=true;
 warning.textContent=CURRENT_CONTEXT_WARNING;button.textContent='开始新聊天';card.textContent=CURRENT_CONTEXT_WARNING+' 开始新聊天';card.append(warning,button);return {card,button};
}
for(const role of ['user','assistant'])for(const kind of ['alert','plain'])test(`native ${kind} context card outside the latest ${role} message body preserves Goal for rollover`,()=>{
 const f=autoFixture();f.thread.children=[];addTurn(f,'user',0,'Earlier task',{inner:true});addTurn(f,'assistant',1,'Earlier answer',{inner:true,final:true});
 const cycle=new Auto.AutoCycle(),goal='继续完成当前任务';cycle.observe(Auto.sample(f.doc),0);cycle.enable('goal',goal,0);assert.equal(cycle.claim(),goal);cycle.sent(10);
 let latest=addTurn(f,'user',2,goal,{inner:true,final:true});if(role==='assistant')latest=addTurn(f,'assistant',3,'',{inner:true});
 const {card}=contextCard(kind);latest.append(card);
 const sample=Auto.sample(f.doc);assert.equal(sample.blocked,'context');assert.equal(sample.idleSafe,false);assert.equal(sample.migrationSafe,true);
 cycle.observe(sample,100);assert.equal(cycle.mode,'goal');assert.equal(cycle.goal,goal);assert.equal(cycle.claim(),null);
 cycle.observe(Auto.sample(f.doc),100+Auto.SETTLE);assert.equal(cycle.beginRollover(100+Auto.SETTLE),true);
});
test('context cards quoted in actual user or assistant prose cannot trigger rollover',()=>{
 for(const role of ['user','assistant'])for(const placement of ['author-body','markdown']){
  const f=autoFixture();f.thread.children=[];addTurn(f,'user',0,'Earlier task',{inner:true});const latest=addTurn(f,role,1,'Message prose',{inner:true});const {card}=contextCard();
  if(placement==='author-body')latest.querySelector('[data-message-author-role]').append(card);
  else{const prose=new N('div',{class:'markdown'},R(350,300,500,120));prose.isConnected=true;prose.append(card);latest.append(prose);}
  assert.equal(Auto.sample(f.doc).blocked,'',role+' '+placement);
 }
});
test('a plain context card inside a turn needs a visible enabled new-chat action',()=>{
 for(const unavailable of ['hidden','disabled','aria-disabled','missing']){
  const f=autoFixture();f.thread.children=[];addTurn(f,'user',0,'Task',{inner:true});const latest=addTurn(f,'assistant',1,'Answer',{inner:true}),{card,button}=contextCard();latest.append(card);
  if(unavailable==='hidden')button.hidden=true;
  if(unavailable==='disabled')button.disabled=true;
  if(unavailable==='aria-disabled')button.setAttribute('aria-disabled','true');
  if(unavailable==='missing')card.children=card.children.filter(n=>n!==button);
  assert.equal(Auto.sample(f.doc).blocked,'',unavailable);
 }
});
test('native context cards in earlier outer turns do not block a newer conversation turn',()=>{
 for(const role of ['user','assistant'])for(const kind of ['alert','plain']){
  const f=autoFixture();f.thread.children=[];const first=addTurn(f,'user',0,'Earlier task',{inner:true}),second=addTurn(f,'assistant',1,'Earlier answer',{inner:true,final:true});
  const {card}=contextCard(kind);(role==='user'?first:second).append(card);addTurn(f,'user',2,'New task',{inner:true});addTurn(f,'assistant',3,'New answer',{inner:true,final:true});
  assert.equal(Auto.sample(f.doc).blocked,'',role+' '+kind);
 }
});
test('a previous assistant context card is stale once a newer user turn exists',()=>{
 for(const kind of ['alert','plain']){
  const f=autoFixture();f.thread.children=[];addTurn(f,'user',0,'Earlier task',{inner:true});const previous=addTurn(f,'assistant',1,'Earlier answer',{inner:true,final:true}),{card}=contextCard(kind);previous.append(card);
  addTurn(f,'user',2,'New task',{inner:true});assert.equal(Auto.sample(f.doc).blocked,'',kind);
 }
});
function addGenericTurn(f,order){
 const article=new N('article',{'data-testid':'conversation-turn-'+order},R(350,300,500,150));article.isConnected=true;f.thread.append(article);return article;
}
test('native context cards in the latest generic turn block 0/0-turn fallback and allow Goal rollover',()=>{
 for(const kind of ['alert','plain']){
  const f=autoFixture();f.thread.children=[];addGenericTurn(f,7);const latest=addGenericTurn(f,9),{card}=contextCard(kind);latest.append(card);
  const sample=Auto.sample(f.doc);assert.equal(sample.userCount,0);assert.equal(sample.assistantCount,0);assert.equal(sample.blocked,'context',kind);assert.equal(sample.idleSafe,false);
  const cycle=new Auto.AutoCycle();cycle.observe(sample,0);cycle.enable('goal','继续完成当前任务',0);cycle.observe(sample,100);assert.equal(cycle.claim(),null);
  cycle.observe(Auto.sample(f.doc),100+Auto.SETTLE);assert.equal(cycle.beginRollover(100+Auto.SETTLE),true);
 }
});
test('a context card in an older generic turn stays excluded with 0/0 recognized roles',()=>{
 for(const kind of ['alert','plain']){
  const f=autoFixture();f.thread.children=[];const previous=addGenericTurn(f,7),{card}=contextCard(kind);previous.append(card);addGenericTurn(f,9);
  const sample=Auto.sample(f.doc);assert.equal(sample.userCount,0);assert.equal(sample.assistantCount,0);assert.equal(sample.blocked,'',kind);
 }
});
test('a real usage limit in the latest generic turn takes precedence over context rollover',()=>{
 const f=autoFixture();f.thread.children=[];const latest=addGenericTurn(f,9),{card}=contextCard('alert');latest.append(card);
 const usage=new N('div',{role:'alert'},R(350,460,500,50));usage.isConnected=true;usage.textContent='Usage limit reached. Please wait until tomorrow.';latest.append(usage);
 const sample=Auto.sample(f.doc);assert.equal(sample.userCount,0);assert.equal(sample.assistantCount,0);assert.equal(sample.blocked,'limit');
 const cycle=new Auto.AutoCycle();cycle.enable('goal','继续完成当前任务',0);cycle.observe(sample,100);assert.equal(cycle.mode,'off');assert.equal(cycle.beginRollover(100+Auto.SETTLE),false);
});
test('a parent cannot combine authored prose or code with a sibling new-chat action into a context card',()=>{
 for(const kind of ['markdown','pre','code']){
  const f=autoFixture();f.thread.children=[];addTurn(f,'user',0,'Question');const latest=addTurn(f,'assistant',1,'');
  const wrapper=new N('div',{},R(350,350,500,100)),prose=new N(kind==='markdown'?'div':kind,kind==='markdown'?{class:'markdown'}:{},R(360,350,480,50)),button=new N('button',{},R(360,410,140,30));
  for(const n of [wrapper,prose,button])n.isConnected=true;
  prose.textContent=CURRENT_CONTEXT_WARNING;button.textContent='开始新聊天';wrapper.textContent=CURRENT_CONTEXT_WARNING+' 开始新聊天';wrapper.append(prose,button);latest.append(wrapper);
  assert.equal(Auto.sample(f.doc).blocked,'',kind);
 }
});
test('outer article with data-turn role is recognized; nested author nodes are not counted twice',()=>{
 const f=autoFixture();f.thread.children=[];addTurn(f,'user',2,'same goal',{inner:true});addTurn(f,'assistant',3,'first answer',{inner:true,final:true});
 const s=Auto.sample(f.doc);assert.equal(s.userCount,1);assert.equal(s.assistantCount,1);assert.equal(s.userOrder,2);assert.equal(s.assistantOrder,3);assert.equal(s.hasAnswer,true);assert.equal(s.finalAction,true);
});
test('DOM sampling of consecutive identical Goal prompts without inner message IDs produces distinct turns',()=>{
 const f=autoFixture();f.thread.children=[];addTurn(f,'user',2,'same goal');addTurn(f,'assistant',3,'first answer',{final:true});const base=Auto.sample(f.doc);
 addTurn(f,'user',4,'same goal');addTurn(f,'assistant',5,'second answer',{final:true});const next=Auto.sample(f.doc);
 assert.notEqual(base.user,next.user);assert.notEqual(base.assistantKey,next.assistantKey);assert.equal(next.userCount,2);assert.equal(next.assistantCount,2);assert.equal(Auto.answerEvidence(next,base),'paired');
});
test('assistant-only DOM with a native toolbar after virtualizing the user is accepted if new article advances',()=>{
 const f=autoFixture();f.thread.children=[];addTurn(f,'assistant',3,'old answer',{id:'old',final:true});const base=Auto.sample(f.doc);
 f.thread.children=[];addTurn(f,'assistant',5,'new answer',{id:'new',final:true});const next=Auto.sample(f.doc);
 assert.equal(next.user,'');assert.equal(next.hasAnswer,false);assert.equal(next.tailAssistant,true);assert.equal(Auto.answerEvidence(next,base),'final-action');
});
test('native copy toolbar in old reply and code-copy button in new reply are not final evidence',()=>{
 const f=autoFixture();f.thread.children=[];addTurn(f,'user',2,'same goal');addTurn(f,'assistant',3,'old answer',{final:true});const base=Auto.sample(f.doc);
 const latest=addTurn(f,'assistant',5,'unfinished new text');const pre=new N('pre',{},R(360,110,480,110));const copy=new N('button',{'aria-label':'Copy'},R(370,120,30,30));copy.isConnected=true;pre.append(copy);latest.append(pre);
 const next=Auto.sample(f.doc);assert.equal(next.finalAction,false);assert.equal(Auto.answerEvidence(next,base),'');
});
test('native idle voice button is scoped to composer and suppressed by a running stop control',()=>{
 const f=autoFixture();const voice=new N('button',{'data-testid':'voice-mode-button'},R(860,800,30,30));voice.isConnected=true;f.form.append(voice);assert.equal(Auto.sample(f.doc).voiceIdle,true);
 const stop=new N('button',{'aria-label':'停止'},R(860,800,30,30));stop.isConnected=true;f.form.append(stop);const busy=Auto.sample(f.doc);assert.equal(busy.running,true);assert.equal(busy.idleSafe,false);
});
test('outer assistant prose with context wording is not treated as a native context notice',()=>{
 const f=autoFixture();f.thread.children=[];const outer=addTurn(f,'assistant',3,'');const prose=new N('p',{},R(360,110,480,110));prose.textContent=CTX;prose.isConnected=true;outer.append(prose);assert.equal(Auto.sample(f.doc).blocked,'');
});

test('plain article wrapping inner assistant and sibling native toolbar is recognized',()=>{
 const f=autoFixture();f.thread.children=[];addTurn(f,'user',2,'goal');
 const article=new N('article',{},R(350,100,500,200));article.isConnected=true;
 const inner=new N('div',{'data-message-author-role':'assistant'},R(360,110,480,110));inner.isConnected=true;inner.textContent='';
 const prose=new N('div',{class:'markdown'},R(360,110,480,110));prose.isConnected=true;prose.textContent='The final answer.';
 const action=new N('button',{'data-testid':'copy-turn-action-button'},R(360,250,30,30));action.isConnected=true;article.append(inner,prose,action);f.thread.append(article);
 const voice=new N('button',{'data-testid':'composer-speech-button'},R(860,800,30,30));voice.isConnected=true;f.form.append(voice);
 const s=Auto.sample(f.doc);assert.ok(s.assistantBody&&s.finalAction&&s.voiceIdle&&s.tailAssistant);assert.equal(s.assistantRoot,article);
});
test('Pro tool progress labels outside final Markdown cannot churn its completion fingerprint',()=>{
 const f=autoFixture();f.thread.children=[];addTurn(f,'user',2,'goal');const a=addTurn(f,'assistant',3,'tool state',{final:true,inner:true});
 const prose=new N('div',{class:'markdown'},R(360,110,480,110));prose.textContent='Fixed final text';prose.isConnected=true;a.append(prose);
 const before=Auto.sample(f.doc);a.children[0].textContent='tool state changed';const after=Auto.sample(f.doc);assert.equal(before.assistant,after.assistant);
 prose.textContent='Actually changed answer';assert.notEqual(Auto.sample(f.doc).assistant,before.assistant);
});

test('native timeout and missing-response failures block alert and plain retry cards',()=>{
 for(const text of ['消息传输超时。请重试。','未收到 ChatGPT 的回复。请检查网络连接。','The message timed out. Try again.',"We did not receive a response from ChatGPT. Please check your network connection."]){
  for(const plain of [false,true]){
   const f=autoFixture(),card=new N('div',plain?{}:{role:'alert'},R(350,350,500,100)),retry=new N('button',{},R(360,400,100,30));
   card.isConnected=retry.isConnected=true;card.textContent=text;retry.textContent='重试';card.append(retry);f.main.append(card);
   const s=Auto.sample(f.doc);assert.equal(s.blocked,'error',text);assert.equal(s.idleSafe,false);
  }
 }
});
test('a native error only blocks the latest turn and cannot be inherited from a wrapping history container',()=>{
 const f=autoFixture();f.thread.children=[];
 const old=new N('article',{'data-testid':'conversation-turn-0'},R(350,100,500,100)),card=new N('div',{},R(350,120,450,70)),retry=new N('button',{},R(360,160,80,25));
 const newer=new N('article',{'data-testid':'conversation-turn-1'},R(350,250,500,100));
 for(const n of [old,card,retry,newer])n.isConnected=true;
 card.textContent='消息传输超时。请重试。';retry.textContent='重试';card.append(retry);old.append(card);f.thread.append(old,newer);f.thread.textContent=card.textContent;
 assert.equal(Auto.sample(f.doc).blocked,'');
 newer.append(card);old.children=[];assert.equal(Auto.sample(f.doc).blocked,'error');
});
test('native failure wording inside quoted prose, code, navigation and the extension Goal bar is not a fault',()=>{
 for(const kind of ['markdown','pre','nav','goal']){
  const f=autoFixture(),wrap=new N(kind==='pre'?'pre':kind==='nav'?'nav':'div',kind==='markdown'?{class:'markdown'}:kind==='goal'?{'data-cgm-ignore':''}:kind==='assistant'?{'data-message-author-role':'assistant'}:{},R(350,350,500,100));
  const card=new N('div',{role:'alert'},R(360,350,480,50)),retry=new N('button',{},R(360,410,80,25));
  for(const n of [wrap,card,retry])n.isConnected=true;
  card.textContent='未收到 ChatGPT 的回复。请检查网络连接。';retry.textContent='重试';card.append(retry);wrap.append(card);f.main.append(wrap);
  assert.equal(Auto.sample(f.doc).blocked,'',kind);
 }
});
test('thinking-only prose is not substantive while a short final answer is',()=>{
 const f=autoFixture();f.thread.children=[];addTurn(f,'user',0,'Question');const a=addTurn(f,'assistant',1,'',{final:true});
 const prose=new N('div',{class:'markdown'},R(360,110,480,110));prose.isConnected=true;a.append(prose);
 for(const text of ['正在思考','Thinking…','Working','Thought for 10m 30s']){prose.textContent=text;assert.equal(Auto.sample(f.doc).assistantSubstantive,false,text);}
 prose.textContent='Yes.';assert.equal(Auto.sample(f.doc).assistantSubstantive,true);
});
test('a normal completed answer inside an accessibility live region remains substantive',()=>{
 const f=autoFixture();for(const value of ['polite','off','assertive']){f.main.setAttribute('aria-live',value);assert.equal(Auto.sample(f.doc).assistantSubstantive,true,value);}
});

test('plain terminal cards are found even when hundreds of later DOM nodes hide them from a tail scan',()=>{
 for(const kind of ['context','error']){
  const f=autoFixture();f.thread.children=[];addGenericTurn(f,1);const latest=addGenericTurn(f,2);
  const {card,button}=contextCard();
  if(kind==='error'){card.textContent='未收到 ChatGPT 的回复。请检查网络连接。';button.textContent='重试';card.children[0].textContent=card.textContent;}
  latest.append(card);
  const portal=new N('div',{},R(350,500,500,100));portal.isConnected=true;f.main.append(portal);
  for(let i=0;i<360;i++){const span=new N('span',{},R(350,500,10,10));span.isConnected=true;span.textContent='UI';portal.append(span);}
  const sample=Auto.sample(f.doc);assert.equal(sample.blocked,kind);assert.equal(sample.idleSafe,false);
  const cycle=new Auto.AutoCycle();cycle.enable('goal','继续',0);cycle.observe(sample,100);assert.equal(cycle.claim(),null);
  if(kind==='context'){cycle.observe(sample,100+Auto.SETTLE);assert.equal(cycle.beginRollover(100+Auto.SETTLE),true);}
  else assert.match(cycle.fault,/会话异常/);
 }
});
test('native terminal card in the fitted chat region but outside main is still recognized',()=>{
 const f=autoFixture(),parent=f.main.parentElement;
 parent.setAttribute('data-cgm-child-region','');const {card}=contextCard();parent.append(card);
 const s=Auto.sample(f.doc);assert.equal(s.blocked,'context');assert.equal(s.idleSafe,false);
});
