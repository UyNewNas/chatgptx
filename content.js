(() => {
  'use strict';
  if(window!==window.top)return;
  const {ORIGIN,MAX_PANES,chatURL,conversationKey,newChatURL,isFreshRoute,sanitizeSnapshot,cells,selection,LoadQueue}=CGMCore;
  const D=CGMDom,A=CGMAuto,HOME=ORIGIN+'/',STOP=A.STOP;
  const BAR=38,GAP=6,LOAD_TIMEOUT=30000,READY_SETTLE=2000;
  const state={enabled:false,panes:[],active:null,max:null,layout:'grid',ratio:.5,layoutInfo:null,shell:null,priorInert:false,saved:null,autoDefault:false};
  const queue=new LoadQueue();
  let root,toggle,toolbar,backdrop,splitter,counter,addBtn,resumeBtn,queueLabel,layoutBtns={},picker=null,area,frameRequest=0,saveTimer=0,nextId=1,toastEl,toastTimer,bootPromise,globalAutoBtn,allStopBtn,sendJob=null,lastAutoSend=0;
  const el=(tag,cls,txt)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(txt!=null)n.textContent=txt;return n;};
  const button=(txt,title,fn,cls='')=>{const b=el('button',cls,txt);b.type='button';b.title=title;b.setAttribute('aria-label',title);b.addEventListener('click',e=>{e.stopPropagation();fn(e);});return b;};
  const message=async(type,extra={})=>{try{return await chrome.runtime.sendMessage({type,...extra});}catch{return null;}};
  const running=doc=>{try{return !!doc?.querySelector(STOP);}catch{return false;}};
  const hasDraft=doc=>{try{const n=doc?.querySelector('#prompt-textarea, [data-testid="prompt-textarea"], .ProseMirror[contenteditable="true"]');return !!(n&&(n.value||n.textContent||'').trim());}catch{return false;}};
  const busy=p=>{try{return running(p.frame?.contentDocument)||hasDraft(p.frame?.contentDocument);}catch{return false;}};
  const goalSuspended=p=>!!(p.auto.fault||p.goalPaused||p.goalEditing);
  const findRegion=()=>D.findChatLayout(document);
  function toast(t){if(!root)return;if(!toastEl){toastEl=el('div','cgm-toast');toastEl.setAttribute('role','status');root.append(toastEl);}toastEl.textContent=t;toastEl.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>toastEl.hidden=true,4000);}
  function releaseShell(){const n=state.shell;if(n){n.removeAttribute('data-cgm-shell');n.inert=state.priorInert;}state.shell=null;}
  function markShell(info){if(!info)return;state.layoutInfo=info;if(state.shell!==info.region){releaseShell();state.shell=info.region;state.priorInert=state.shell.inert;state.shell.setAttribute('data-cgm-shell','');state.shell.inert=true;}}
  function geometry(){const {w,h}=D.size(document);let left=0;const sides=state.layoutInfo?.sides||[];
    for(const n of sides){if(!n.isConnected)continue;const r=D.rect(n),s=getComputedStyle(n);if(s.display!=='none'&&s.visibility!=='hidden'&&r.height>h*.3&&r.left<w*.5&&r.right>0&&r.right<w*.65)left=Math.max(left,r.right);}
    if(!sides.length){const r=D.rect(state.shell);if(r.left>0&&r.left<w*.65)left=r.left;}
    return {x:Math.round(left),y:0,w:Math.max(1,Math.floor(w-left)),h};}
  function box(n,r){if(!n)return;for(const [p,k] of [['left','x'],['top','y'],['width','w'],['height','h']]){const v=r[k]+'px';if(n.style[p]!==v)n.style[p]=v;}}
  function scheduleLayout(){if(!state.enabled||frameRequest)return;frameRequest=requestAnimationFrame(()=>{frameRequest=0;layout();});}
  function layout(){if(!state.enabled)return;const full=geometry();box(backdrop,full);box(toolbar,{...full,h:BAR});area={x:full.x+GAP,y:BAR+GAP,w:Math.max(1,full.w-GAP*2),h:Math.max(1,full.h-BAR-GAP*2)};
    const normal=cells(area,state.panes.length,state.layout,state.ratio,GAP);
    state.panes.forEach((p,i)=>{p.node.dataset.occluded=String(state.max!==null&&p.id!==state.max);box(p.node,state.max===p.id?area:normal[i]);});
    const split=state.max===null&&state.panes.length===2&&state.layout!=='rows'&&(state.layout==='columns'||area.w>=640);splitter.hidden=!split;if(split)box(splitter,{x:normal[0].x+normal[0].w,y:area.y,w:GAP,h:area.h});
  }
  function snapshot(enabled=state.enabled){return sanitizeSnapshot({enabled,layout:state.layout,ratio:state.ratio,active:Math.max(0,state.panes.findIndex(p=>p.id===state.active)),panes:state.panes.map(p=>({url:p.url,title:p.title}))});}
  function save(immediate=false,snap=null){clearTimeout(saveTimer);const f=()=>{const s=snap||snapshot();state.saved=s;void message('cgm:save',{snapshot:s});};if(immediate)f();else saveTimer=setTimeout(f,250);}
  function updateControls(){state.panes.forEach((p,i)=>{p.node.dataset.active=String(p.id===state.active);p.index.textContent=String(i+1);p.titleEl.textContent=p.title;p.titleEl.title=p.title;p.dot.dataset.status=p.status;p.previousBtn.hidden=!p.previousChat;p.dot.title=({queued:'等待加载','retry-wait':'临时限制，等待自动重试',loading:'加载中',ready:'已加载',error:'加载异常'})[p.status];p.maxBtn.textContent=state.max===p.id?'恢复':'最大化';p.maxBtn.title=state.max===p.id?'恢复全部窗口':'最大化此窗口';p.maxBtn.setAttribute('aria-label',p.maxBtn.title);});if(counter)counter.textContent=`${state.panes.length}/${MAX_PANES}`;if(addBtn)addBtn.disabled=state.panes.length>=MAX_PANES;if(resumeBtn)resumeBtn.hidden=!queue.paused||!queue.pending.length;updateQueueLabel();updateAutomationControls();for(const [k,b] of Object.entries(layoutBtns))b.setAttribute('aria-pressed',String(state.layout===k));}
  function updateQueueLabel(){
    if(!queueLabel)return;
    const seconds=Math.ceil(queue.remaining()/1000),n=queue.pending.length;
    let label='';
    if(queue.paused)label=seconds?`加载暂停 · 冷却 ${seconds}s`:'加载暂停';
    else if(queue.active!==null)label=`加载中 · 剩余 ${n} 个`;
    else if(queue.retryId!==null)label=`临时限制 · ${seconds}s 后重试`;
    else if(n)label=seconds?`下个窗口 ${seconds}s 后加载`:`等待加载 ${n} 个`;
    queueLabel.textContent=label;queueLabel.hidden=!label;
    for(const p of state.panes){
      if(p.status==='retry-wait')p.noticeText.textContent=`ChatGPT 临时限制 · ${seconds}s 后自动重试（最多一次）`;
      else if(p.status==='queued')p.noticeText.textContent=p.rollover?(queue.paused?'Goal 续接暂停，等待手动继续。':queue.pending[0]===p.id&&queue.active===null&&seconds?`上下文耗尽 · ${seconds}s 后打开新聊天`:'上下文耗尽 · 等待续接新聊天…'):queue.paused?'加载已暂停，等待手动继续。':queue.pending[0]===p.id&&queue.active===null&&seconds?`等待冷却：${seconds}s 后加载。`:'等待前面的会话加载…';
    }
  }
  function select(id){if(!state.panes.some(p=>p.id===id))return;const changed=state.active!==id;if(state.max!==null&&state.max!==id){state.max=id;scheduleLayout();}state.active=id;if(changed){updateControls();save();}}
  function maximize(id){state.max=state.max===id?null:id;state.active=id;updateControls();scheduleLayout();save();}
  function titleOf(doc,url,fallback=''){const t=(doc.title||'').replace(/\s*[|–—-]\s*ChatGPT\s*$/i,'').trim();return t&&t.toLowerCase()!=='chatgpt'?t:(fallback||(conversationKey(url)?'会话':'新会话'));}
  function openTab(p){const url=chatURL(p.url);if(url)window.open(url,'_blank','noopener');}
  function status(p,s,text=''){p.status=s;p.noticeText.textContent=text;p.notice.hidden=s==='ready';p.retry.hidden=s!=='error';p.dismiss.hidden=s!=='error';updateControls();}
  function createFrame(p){const f=el('iframe','cgm-frame');f.title='ChatGPT 独立会话';f.setAttribute('data-cgm-frame','1');f.loading='eager';f.referrerPolicy='strict-origin-when-cross-origin';f.addEventListener('load',()=>{if(p.frame===f)syncFrame(p);});return f;}
  function makePane(url,title){const p={id:nextId++,url:chatURL(url)||HOME,title:title||'新会话',status:'queued',doc:null,childLayout:null,childBox:null,started:0,readySince:null,detached:null,childStyles:new WeakMap(),auto:new A.AutoCycle(),lastGoal:'',goalPaused:false,goalEditing:false,goalEditSession:null,nativeGoalBar:null,rollover:null,previousChat:null};if(state.autoDefault)p.auto.enable('continue');
    p.node=el('section','cgm-pane');p.node.dataset.pane=String(p.id);const bar=el('div','cgm-pane-bar');bar.addEventListener('pointerdown',e=>{if(!e.target.closest('button'))select(p.id);});p.dot=el('span','cgm-indicator');p.index=el('span','cgm-pane-index');p.titleEl=el('span','cgm-pane-title');p.maxBtn=button('最大化','最大化此窗口',()=>maximize(p.id));p.previousBtn=button('旧聊天','在新标签页查看上一个已满的聊天',()=>{const url=chatURL(p.previousChat);if(url)window.open(url,'_blank','noopener');});p.previousBtn.hidden=true;bar.append(p.dot,p.index,p.titleEl,p.previousBtn,p.maxBtn,button('↗','在普通标签页中打开此会话',()=>openTab(p)),button('×','关闭此窗口',()=>closePane(p.id)));p.frame=createFrame(p);p.notice=el('div','cgm-notice');p.noticeText=el('span',null,'等待加载…');p.retry=button('重试','手动重新加载此会话',()=>navigate(p,p.url,p.title,true));p.dismiss=button('隐藏','隐藏提示',()=>p.notice.hidden=true);p.notice.append(p.noticeText,p.retry,button('新标签','在普通标签页中打开此会话',()=>openTab(p)),p.dismiss);p.retry.hidden=p.dismiss.hidden=true;const autoBar=el('div','cgm-auto-bar');p.autoBtn=button('继续：关','单会话自动继续开关',()=>toggleContinue(p),'cgm-auto-switch');p.goalBtn=button('Goal：关','单会话 Goal 开关',()=>{if(p.auto.mode==='goal')toggleGoalPause(p);else openGoal(p);},'cgm-auto-switch');p.goalEdit=button('编辑','编辑当前 Goal',()=>openGoal(p));p.goalEdit.hidden=true;p.autoLabel=el('span','cgm-auto-label');p.autoLabel.setAttribute('role','status');p.diagBtn=button('诊断','查看本窗口的回复完成判定（不含聊天或 Goal 内容）',()=>{const report='CGM 2.4.1\n'+p.auto.diagnostics();window.prompt('复制诊断信息（不含聊天正文或 Goal）',report);});p.diagBtn.hidden=true;p.confirmBtn=button('确认完成','仅当本轮确已完成时，手动确认一次并恢复循环',()=>{const s=refreshSample(p);if(!s)return;p.auto.observe(s);if(!p.auto.canConfirm())return;if(!window.confirm('确认当前回复已经完整结束？确认后将恢复本窗口的自动发送，不会重载会话。'))return;const fresh=refreshSample(p);if(!fresh||!A.same(s,fresh))return;p.auto.observe(fresh);if(p.auto.confirmCompleted())updateAutomationControls();},'cgm-auto-switch');p.confirmBtn.hidden=true;autoBar.append(p.autoBtn,p.goalBtn,p.goalEdit,p.autoLabel,p.confirmBtn,p.diagBtn);p.node.append(bar,autoBar,p.frame,p.notice);root.append(p.node);return p;}
  function detachFrame(p){p.detached?.();p.detached=null;p.nativeGoalBar?.node.remove();p.nativeGoalBar=null;p.doc=null;p.childLayout=null;p.childBox=null;p.childStyles=new WeakMap();}
  function attachFrameDoc(p,doc,url){
    const faultDoc=p.auto.faultSource?.pageDoc||p.doc,recovered=!!(p.auto.fault&&faultDoc&&faultDoc!==doc);
    if(recovered){stopPaneAuto(p);p.auto.reset();p.auto.reason='页面已刷新，需重新启用';}
    if(p.doc&&p.doc!==doc){
    const oldKey=conversationKey(p.url),newKey=conversationKey(url);
    const continuingRollover=p.status==='loading'&&p.rollover&&p.auto.phase==='rolling'&&isFreshRoute(p.url,p.rollover.target)&&isFreshRoute(url,p.rollover.target);
    // A genuine same-chat refresh renews the document's reply observations.
    // Context rollover retains its budget, so empty new chats cannot evade it.
    // Do not renew the unanswered budget on an unsolicited SPA document remount.
    // Only explicit recovery from a latched fault clears the budget above.
    const preserveGoal=p.auto.mode==='goal'&&(continuingRollover||(oldKey&&oldKey===newKey)||(!oldKey&&newKey&&p.auto.count>0&&['awaiting','generating','settling'].includes(p.auto.phase)));
    if(!preserveGoal){stopPaneAuto(p,'页面已重载，需重新启用');p.auto.last=null;p.auto.lastIdle=null;if(!recovered||oldKey!==newKey)p.lastGoal='';}
    else if(sendJob?.pane===p){const job=sendJob;sendJob=null;p.auto.waitForTurn('页面重载，等待新回复确认',job.base);}
  }detachFrame(p);p.doc=doc;const activate=()=>select(p.id);
    const manual=e=>{
      if(nativeGoalEvent(p,doc,e))return;
      if(!e.isTrusted)return;const t=e.target;
      if((e.type==='click'&&t?.closest?.(STOP))||(e.type==='keydown'&&e.key==='Escape'&&running(doc))){stopPaneAuto(p,'手动停止生成，自动发送已关闭');updateAutomationControls();return;}
      if(sendJob?.pane===p&&t?.closest?.(A.EDITOR+', '+A.SEND)){const job=sendJob;sendJob=null;p.auto.waitForTurn('检测到手动操作；等待手动发送',job.base);updateAutomationControls();}
    };
    const events=['click','pointerdown','keydown','input','compositionstart','compositionend','submit'];
    doc.addEventListener('pointerdown',activate,true);doc.addEventListener('keydown',activate,true);for(const ev of events)doc.addEventListener(ev,manual,true);
    p.detached=()=>{doc.removeEventListener('pointerdown',activate,true);doc.removeEventListener('keydown',activate,true);for(const ev of events)doc.removeEventListener(ev,manual,true);};
  }
  function applyChildLayout(p,doc,found){
    doc.documentElement.setAttribute('data-cgm-child','');
    const old=p.childLayout;
    // Record the chat branch and all left navigation branches, including a separate icon rail.
    // Inline important is a fallback even when the child content script or CSS never starts.
    if(old?.region!==found.region){
      if(old?.region?.isConnected){old.region.removeAttribute('data-cgm-child-region');D.clearFit(old.region);for(const prop of CHILD_BOX_PROPS)restoreChildStyle(p,old.region,prop);}
      p.childBox=null;
    }
    const nextSides=new Set(found.sides);
    for(const side of old?.sides||[])if(!nextSides.has(side)&&side.isConnected){side.removeAttribute('data-cgm-child-side');restoreChildStyle(p,side,'display');}
    for(const side of nextSides){side.setAttribute('data-cgm-child-side','');childStyle(p,side,'display','none');}
    const node=found.region;node.setAttribute('data-cgm-child-region','');
    for(const [prop,value] of Object.entries(CHILD_FIXED))childStyle(p,node,prop,value);
    const {w,h}=D.size(doc);
    p.childBox=D.fitBox(node,{x:0,y:0,w,h},p.childBox,(n,r)=>{for(const [prop,k] of [['left','x'],['top','y'],['width','w'],['height','h']])childStyle(p,n,prop,r[k]+'px');});
    D.markFit(found);p.childLayout=found;
  }
  const CHILD_FIXED={'position':'fixed','right':'auto','bottom':'auto','min-width':'0','max-width':'none','min-height':'0','max-height':'none','margin':'0','box-sizing':'border-box','flex':'none','overflow':'hidden','contain':'layout paint','transform':'none','translate':'none','--sidebar-width':'0px','--sidebar-rail-width':'0px'};
  const CHILD_BOX_PROPS=[...Object.keys(CHILD_FIXED),'left','top','width','height'];
  function childStyle(p,node,prop,value){
    p.childStyles ||= new WeakMap();let record=p.childStyles.get(node);if(!record){record=new Map();p.childStyles.set(node,record);}
    if(!record.has(prop))record.set(prop,[node.style.getPropertyValue(prop),node.style.getPropertyPriority(prop)]);
    D.setImportant(node,prop,value);
  }
  function restoreChildStyle(p,node,prop){const record=p.childStyles?.get(node),prev=record?.get(prop);if(!prev)return;if(prev[0])node.style.setProperty(prop,prev[0],prev[1]);else node.style.removeProperty(prop);record.delete(prop);}
  function syncFrame(p){if(!state.enabled||['queued','retry-wait','error'].includes(p.status)||!p.frame?.isConnected)return;
    let doc,url,found,available=false,err=null;
    try{const win=p.frame.contentWindow;if(win?.location.origin===ORIGIN){doc=p.frame.contentDocument;url=chatURL(win.location.href);if(doc&&url&&doc.documentElement){if(p.doc!==doc){p.readySince=null;attachFrameDoc(p,doc,url);}found=D.findChatLayout(doc);if(found)applyChildLayout(p,doc,found);err=D.loadError(found);available=D.ready(doc,found);}}}catch{}
    // Only initial queued navigations are automatically retried. Never reload an
    // already-open conversation because its in-page generation later hits a limit.
    if(err){
      if(err.includes('临时限制')){if(state.autoDefault||state.panes.some(x=>x.auto.mode!=='off'))stopAllAuto('检测到临时限制，自动发送全部停止');}else if(p.auto.mode!=='off')stopPaneAuto(p,'会话异常，自动发送已关闭');
      if(p.status==='loading'){
        const result=err==='ChatGPT 临时限制'?'limited':err.includes('页面等待提示')?'limited-manual':'error';
        const outcome=queue.finish(p.id,result);
        if(outcome==='retry-wait')status(p,'retry-wait','ChatGPT 临时限制 · 60s 后自动重试');
        else if(outcome==='error')status(p,'error',result==='limited'?'自动重试后仍受临时限制，已暂停后续加载。请稍后手动重试。':`${err}。已暂停后续加载，请遵循页面提示。`);
      }
      return;
    }
    if(available&&url){
      if(p.status==='loading'){
        const requested=conversationKey(p.url);
        const fresh=p.rollover?A.sample(doc):null;
        if(p.rollover&&fresh?.blocked){if(fresh.blocked==='limit')stopAllAuto('临时限制，自动发送全部停止');else stopPaneAuto(p,'新聊天出现异常或限制，Goal 已停止');queue.finish(p.id,fresh.blocked==='limit'?'limited-manual':'error');status(p,'error','新聊天出现异常或限制，未自动提交 Goal。请检查页面提示。');return;}
        if(p.rollover&&(!isFreshRoute(url,p.rollover.target)||!fresh?.idleSafe||fresh.user||fresh.assistant)){p.readySince=null;available=false;}
        else if(requested&&conversationKey(url)!==requested){p.readySince=null;available=false;}
        else{p.readySince??=Date.now();if(Date.now()-p.readySince<READY_SETTLE)return;
          if(p.rollover){if(!p.auto.finishRollover(fresh)){p.readySince=null;available=false;}else p.rollover=null;}}

      }
      if(available){
        const title=titleOf(doc,url,conversationKey(p.url)===conversationKey(url)?p.title:'');
        if(conversationKey(p.url)&&conversationKey(p.url)!==conversationKey(url)){stopPaneAuto(p,'会话已切换，需重新启用');p.lastGoal='';p.auto.last=null;p.auto.lastIdle=null;}
        if(p.url!==url||p.title!==title){p.url=url;p.title=title;updateControls();save();}
        if(p.status==='loading'){queue.finish(p.id,'ready');status(p,'ready');}return;
      }
    }
    p.readySince=null;
    if(p.status==='loading'&&Date.now()-p.started>=LOAD_TIMEOUT){if(p.rollover)stopPaneAuto(p,'无法确认新聊天，Goal 已停止');queue.finish(p.id,'error');status(p,'error','暂未识别会话页面。已暂停后续加载，请手动重试。');}
  }
  function pump(){
    if(!state.enabled)return;const id=queue.take();if(id===null){updateQueueLabel();return;}
    const p=state.panes.find(p=>p.id===id);if(!p){queue.cancel(id);return;}
    if(p.rollover&&goalSuspended(p)){queue.cancel(id);return;}
    if(p.rollover){
      // Recheck the original page after cooldown; never discard a newly entered draft.
      let current=null,currentURL=null;try{current=A.sample(p.frame.contentDocument);currentURL=chatURL(p.frame.contentWindow.location.href);}catch{}
      if(p.auto.mode!=='goal'||p.auto.phase!=='rolling'||current?.blocked!=='context'||!current.migrationSafe||currentURL!==p.rollover.oldUrl){
        queue.cancel(id);p.rollover=null;p.auto.cancelRollover();status(p,'ready');return;
      }
      p.previousChat=p.rollover.oldUrl;p.url=p.rollover.target;p.title='新聊天（Goal 续接）';
      detachFrame(p);const old=p.frame;p.frame=createFrame(p);old.replaceWith(p.frame);save();
    }else if(p.status==='retry-wait'){
      // A fresh iframe avoids observing the previous error DOM during navigation.
      detachFrame(p);const old=p.frame;p.frame=createFrame(p);old.replaceWith(p.frame);
    }
    p.started=Date.now();p.readySince=null;status(p,'loading',queue.retries.has(p.id)?'正在自动重试会话…':'正在加载会话…');p.frame.src=p.url;
  }
  function existing(url){const k=conversationKey(url);return k?state.panes.find(p=>conversationKey(p.url)===k):null;}
  function queuePane(url,title){const p=makePane(url,title);state.panes.push(p);queue.enqueue(p.id);return p;}
  function addPane(url=HOME,title=''){url=chatURL(url);if(!url){toast('仅支持 ChatGPT 会话链接。');return null;}const old=existing(url);if(old){select(old.id);return old;}if(state.panes.length>=MAX_PANES){toast(`最多 ${MAX_PANES} 个会话。`);return null;}if(!warnShell([url]))return null;const p=queuePane(url,title||(conversationKey(url)?'会话':'新会话'));state.active=p.id;state.max=null;updateControls();scheduleLayout();save();pump();return p;}
  function warnShell(urls){const k=conversationKey(location.href);return !k||!urls.some(u=>conversationKey(u)===k)||!running(document)||window.confirm('原始页面中的该会话仍在生成。新窗口会重新打开同一会话，生成状态可能暂不同步。确定继续？');}
  function navigate(p,url,title,force=false){const safe=chatURL(url);if(!safe)return;const old=existing(safe);if(!force&&old){select(old.id);return;}if(!force&&!conversationKey(safe)&&p.url===safe&&p.status==='ready'){select(p.id);return;}if(busy(p)&&!window.confirm('该窗口可能正在生成或含未发送草稿。确定切换或重载？'))return;if(!warnShell([safe]))return;const retained=force&&p.auto.fault&&safe===p.url?p.lastGoal:'';queue.cancel(p.id);stopPaneAuto(p,'会话切换，需重新启用');p.auto.last=null;p.auto.lastIdle=null;p.lastGoal=retained;if(!force)p.previousChat=null;detachFrame(p);const oldFrame=p.frame;p.frame=createFrame(p);oldFrame.replaceWith(p.frame);p.url=safe;p.title=title||(conversationKey(safe)?'会话':'新会话');status(p,'queued','等待加载…');queue.enqueue(p.id,force);if(force)queue.resume();select(p.id);updateControls();save();pump();}
  function removePane(p){queue.cancel(p.id);stopPaneAuto(p);detachFrame(p);p.node.remove();state.panes=state.panes.filter(x=>x!==p);if(state.max===p.id)state.max=null;if(state.active===p.id)state.active=state.panes[0]?.id??null;}
  function closePane(id){const p=state.panes.find(x=>x.id===id);if(!p)return;if(busy(p)&&!window.confirm('该窗口可能正在生成或含未发送草稿。确定关闭？'))return;if(state.panes.length===1){disable(false);return;}removePane(p);updateControls();scheduleLayout();save();pump();}
  function setLayout(l){state.layout=l;state.max=null;updateControls();scheduleLayout();save();}
  function makeToolbar(){backdrop=el('div','cgm-workspace-bg');root.append(backdrop);toolbar=el('div','cgm-toolbar');toolbar.setAttribute('role','toolbar');toolbar.setAttribute('aria-label','多会话工作台');counter=el('span','cgm-count');addBtn=button('+ 新会话','在新窗口中开始会话',()=>addPane());resumeBtn=button('继续加载','手动继续剩余会话的加载',()=>{queue.resume();updateControls();pump();});resumeBtn.hidden=true;queueLabel=el('span','cgm-queue-label');queueLabel.hidden=true;
    toolbar.append(el('span','cgm-brand','多会话'),counter,button('选择会话','重新多选会话',()=>openPicker(),'cgm-primary'),addBtn,button('打开链接','粘贴会话链接',()=>{const v=window.prompt('输入 ChatGPT 会话链接');if(v?.trim())addPane(v);}),el('span','cgm-sep'));
    for(const [k,l] of [['grid','网格'],['columns','横排'],['rows','纵排']]){const b=button(l,`${l}布局`,()=>setLayout(k));layoutBtns[k]=b;toolbar.append(b);}globalAutoBtn=button('全局继续：关','全局自动继续开关（批量控制非 Goal 会话）',toggleGlobalAuto,'cgm-auto-switch');allStopBtn=button('全部停止','停止全部自动继续与 Goal',()=>{stopAllAuto('已手动停止');updateAutomationControls();},'cgm-auto-switch');toolbar.append(el('span','cgm-sep'),globalAutoBtn,allStopBtn,el('span','cgm-spacer'),queueLabel,resumeBtn,button('退出','退出工作台，恢复原始页面',()=>disable()));root.append(toolbar);
    splitter=el('div','cgm-splitter');splitter.setAttribute('role','separator');splitter.setAttribute('aria-orientation','vertical');splitter.title='拖动调整宽度';splitter.tabIndex=0;splitter.addEventListener('pointerdown',e=>{e.preventDefault();splitter.setPointerCapture(e.pointerId);});splitter.addEventListener('pointermove',e=>{if(!splitter.hasPointerCapture(e.pointerId)||!area)return;state.ratio=Math.max(.2,Math.min(.8,(e.clientX-area.x)/Math.max(1,area.w-GAP)));scheduleLayout();});const end=e=>{if(splitter.hasPointerCapture(e.pointerId))splitter.releasePointerCapture(e.pointerId);save();};splitter.addEventListener('pointerup',end);splitter.addEventListener('pointercancel',end);splitter.addEventListener('keydown',e=>{if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();state.ratio=Math.max(.2,Math.min(.8,state.ratio+(e.key==='ArrowLeft'?-.05:.05)));scheduleLayout();save();}});root.append(splitter);
  }
  function applySelection(items,layoutChoice){if(!items.length||items.length>MAX_PANES)return false;const info=findRegion();if(!info){toast('未识别原生会话区域，请先打开普通聊天页面。');return false;}
    const chosen=new Set(items.map(x=>x.id));const retained=new Map(state.panes.map(p=>[conversationKey(p.url),p]));const removed=state.panes.filter(p=>!chosen.has(conversationKey(p.url)));if(removed.some(busy)&&!window.confirm('取消勾选的窗口可能正在生成或含草稿。确定关闭这些窗口？'))return false;
    if(!warnShell(items.filter(x=>!retained.has(x.id)).map(x=>x.url)))return false;
    if(!state.enabled){state.enabled=true;markShell(info);toggle.hidden=true;makeToolbar();}else markShell(info);
    for(const p of removed)removePane(p);const ordered=[];for(const item of items){const p=retained.get(item.id)||queuePane(item.url,item.title);ordered.push(p);}state.panes=ordered;state.layout=layoutChoice;state.max=null;if(!ordered.some(p=>p.id===state.active))state.active=ordered[0].id;
    // Reordering only changes layout coordinates, never moves/reparents live iframe nodes.
    queue.reorder(ordered.filter(p=>p.status==='queued'||p.status==='retry-wait').map(p=>p.id));
    updateControls();layout();save(true);pump();return true;}
  function disable(ask=true){if(!state.enabled)return;if(ask&&state.panes.some(busy)&&!window.confirm('部分窗口正在生成或含草稿。确定退出并关闭分屏？'))return;const prev=snapshot(false);state.enabled=false;stopAllAuto();queue.clear();for(const p of [...state.panes])removePane(p);toolbar?.remove();backdrop?.remove();splitter?.remove();toolbar=backdrop=splitter=queueLabel=null;layoutBtns={};state.max=null;state.layoutInfo=null;releaseShell();toggle.hidden=false;save(true,prev);}
  function closePicker(){if(!picker)return;const prev=picker.previousFocus;picker.overlay.remove();picker=null;if(prev?.isConnected&&!prev.hidden)prev.focus({preventScroll:true});}
  function openPicker(){if(picker){picker.search.focus();return;}const found=findRegion();const entries=D.sidebarChats(document,found,chatURL,conversationKey);const activeRows=state.panes.map(p=>({id:conversationKey(p.url),url:p.url,title:p.title})).filter(x=>x.id);const byId=new Map(entries.map(x=>[x.id,x]));for(const x of activeRows)if(!byId.has(x.id))byId.set(x.id,x);let items=[...byId.values()],ids=activeRows.map(x=>x.id),layoutChoice=state.layout,filter='',savedRows=[];
    const previousFocus=document.activeElement,overlay=el('div','cgm-picker-overlay'),dialog=el('div','cgm-picker');dialog.setAttribute('role','dialog');dialog.setAttribute('aria-modal','true');dialog.setAttribute('aria-labelledby','cgm-picker-title');const title=el('h2',null,'选择多开会话');title.id='cgm-picker-title';const head=el('div','cgm-picker-head');head.append(title,button('×','关闭会话选择器',closePicker));const desc=el('p','cgm-picker-desc','读取左侧栏当前已经加载的会话。勾选顺序即窗口顺序，最多 6 个。');const search=el('input','cgm-picker-search');search.type='search';search.placeholder='搜索会话名称…';search.setAttribute('aria-label','搜索会话名称');const tools=el('div','cgm-picker-tools'),list=el('div','cgm-picker-list'),foot=el('div','cgm-picker-foot'),selected=el('span','cgm-picker-count');list.setAttribute('role','group');list.setAttribute('aria-label','已加载的会话列表');
    const apply=button('打开所选会话','打开所选会话',()=>{const selectedItems=selection(items,ids);if(applySelection(selectedItems,layoutChoice))closePicker();},'cgm-primary');
    const filtered=()=>items.filter(x=>!filter||x.title.toLocaleLowerCase().includes(filter));
    const restore=button('上次选择','载入上次保存的会话选择',()=>{for(const x of savedRows)if(!items.some(y=>y.id===x.id))items.push(x);ids=savedRows.map(x=>x.id).slice(0,MAX_PANES);render();});restore.disabled=true;
    tools.append(button('选满 6 个','按当前搜索结果选满上限',()=>{for(const x of filtered()){if(ids.length>=MAX_PANES)break;if(!ids.includes(x.id))ids.push(x.id);}render();}),button('清空','清空选择',()=>{ids=[];render();}),button('刷新列表','重新读取已加载侧栏',()=>{const fresh=D.sidebarChats(document,findRegion(),chatURL,conversationKey);const map=new Map(fresh.map(x=>[x.id,x]));for(const x of [...activeRows,...items.filter(x=>ids.includes(x.id))])if(!map.has(x.id))map.set(x.id,x);items=[...map.values()];render();}),restore);
    const layoutRow=el('div','cgm-picker-layout');layoutRow.append(el('span',null,'布局'));const lb={};for(const [k,l] of [['grid','网格'],['columns','横排'],['rows','纵排']]){const b=button(l,`选择${l}布局`,()=>{layoutChoice=k;for(const [key,x] of Object.entries(lb))x.setAttribute('aria-pressed',String(key===k));});b.setAttribute('aria-pressed',String(k===layoutChoice));lb[k]=b;layoutRow.append(b);}
    function render(){const rows=filtered(),scroll=list.scrollTop,focus=document.activeElement?.dataset?.cgmChoice;list.replaceChildren();if(!rows.length)list.append(el('div','cgm-picker-empty',items.length?'没有匹配会话。':'侧边栏尚未发现已加载的会话。请打开侧栏并刷新列表。'));
      for(const x of rows){const row=el('label','cgm-picker-row'),ck=el('input');ck.type='checkbox';ck.dataset.cgmChoice=x.id;ck.checked=ids.includes(x.id);ck.disabled=!ck.checked&&ids.length>=MAX_PANES;const num=el('span','cgm-picker-order',ck.checked?String(ids.indexOf(x.id)+1):'');const name=el('span','cgm-picker-name',x.title);name.title=x.title;row.append(ck,num,name);ck.addEventListener('change',()=>{if(ck.checked&&ids.length<MAX_PANES)ids.push(x.id);else if(!ck.checked)ids=ids.filter(id=>id!==x.id);render();});list.append(row);if(focus===x.id)ck.focus({preventScroll:true});}list.scrollTop=scroll;selected.textContent=`已选 ${ids.length}/${MAX_PANES} · 已加载 ${items.length} 项`;apply.textContent=state.enabled?`应用选择 (${ids.length})`:`打开 ${ids.length} 个会话`;apply.disabled=!ids.length;}
    search.addEventListener('input',()=>{filter=search.value.trim().toLocaleLowerCase();render();});foot.append(selected,button('取消','取消选择',closePicker),apply);dialog.append(head,desc,search,tools,list,layoutRow,foot);overlay.append(dialog);overlay.addEventListener('click',e=>{if(e.target===overlay)closePicker();});dialog.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();closePicker();}else if(e.key==='Tab'){const nodes=[...dialog.querySelectorAll('button:not(:disabled), input:not(:disabled)')].filter(n=>!n.hidden);if(e.shiftKey&&document.activeElement===nodes[0]){e.preventDefault();nodes.at(-1)?.focus();}else if(!e.shiftKey&&document.activeElement===nodes.at(-1)){e.preventDefault();nodes[0]?.focus();}}});root.append(overlay);picker={overlay,search,previousFocus};render();search.focus();
    const thisPicker=picker;void(async()=>{const r=state.saved?.panes?.length?state.saved:(await message('cgm:last'))?.snapshot;if(picker!==thisPicker)return;savedRows=(r?.panes||[]).map(p=>({id:conversationKey(p.url),url:p.url,title:p.title||'会话'})).filter(p=>p.id);restore.disabled=!savedRows.length;})();
  }
  function sidebarClick(e){if(!state.enabled||picker||e.defaultPrevented||e.button!==0||e.ctrlKey||e.metaKey||e.altKey)return;const target=e.target instanceof Element?e.target:e.target?.parentElement;if(!target||root.contains(target))return;const a=target.closest('a[href]'),newChat=target.closest(D.NEW_CHAT);if(!a&&!newChat)return;const source=a||newChat;const known=(state.layoutInfo?.sides||[]).some(n=>n.isConnected&&n.contains(source))||!!source.closest(D.SIDE);const r=D.rect(source),left=area?.x||0;const onLeft=left>20&&r.left>=-2&&r.right<=left+8&&r.width>0&&r.height>0&&!state.shell?.contains(source)&&!source.closest('[role="dialog"], [role="menu"]');if(!known&&!onLeft)return;const b=target.closest('button,[aria-haspopup="menu"],[data-testid*="options"]');if(b&&a&&b!==a&&a.contains(b)&&!newChat)return;if(a?.hasAttribute('download')||a?.target==='_blank')return;const url=chatURL(a?.getAttribute('href')||(newChat?HOME:''));if(!url)return;const label=(a?.innerText||a?.textContent||'').trim().replace(/\s+/g,' ').slice(0,160);e.preventDefault();e.stopImmediatePropagation();const old=existing(url);if(old){select(old.id);return;}if(e.shiftKey||!state.panes.length){addPane(url,label);return;}const p=state.panes.find(p=>p.id===state.active);if(p)navigate(p,url,label);}
  // Each pane is independently opt-in. Only one automatic native submit is staged at a time.
  function stopPaneAuto(p,reason=''){if(sendJob?.pane===p)sendJob=null;const pending=!!p.rollover&&p.status==='queued';p.rollover=null;p.goalPaused=false;p.goalEditing=false;p.goalEditSession=null;p.goalComposing=false;p.auto.stop(reason);if(pending){queue.cancel(p.id);status(p,'ready');}}
  function scheduleRollover(p,s,now){
    if(goalSuspended(p)||p.status!=='ready'||p.rollover||s.blocked!=='context'||!p.auto.rolloverReady(now))return false;
    let oldUrl=null;try{oldUrl=chatURL(p.frame.contentWindow.location.href);}catch{}
    const target=newChatURL(oldUrl);if(!target){stopPaneAuto(p,'无法确认原会话或新聊天地址，Goal 已停止');return false;}
    if(!p.auto.beginRollover(now))return false;
    if(sendJob?.pane===p)sendJob=null;
    p.rollover={oldUrl,target};queue.defer(queue.gap());queue.enqueue(p.id);
    status(p,'queued','上下文耗尽，等待续接新聊天…');return true;
  }
  function stopAllAuto(reason=''){state.autoDefault=false;sendJob=null;for(const p of state.panes)stopPaneAuto(p,reason);}
  function refreshSample(p){if(p.status!=='ready'||!p.doc)return null;try{if(p.frame.contentDocument!==p.doc||!chatURL(p.frame.contentWindow.location.href))return null;return A.sample(p.doc);}catch{return null;}}
  function cancelPaneSend(p,reason='Goal 已更新；等待当前回复或手动草稿完成'){
    let s=refreshSample(p);if(s)p.auto.observe(s);
    if(sendJob?.pane===p){
      const job=sendJob;sendJob=null;
      // Replace only this pane's exact, still-owned unsent draft. A user edit,
      // different editor/document or new running reply relinquishes ownership.
      const owned=s?.pageDoc===job.doc&&s.pagePath===job.base.pagePath&&s.composer?.editor===job.editor&&!s.running&&!s.composer.attachments;
      const cleared=owned&&A.clearDraft(job.doc,job.editor,job.text);
      if(p.auto.phase==='claimed'){
        if(cleared&&A.same(s,job.base)&&!s.blocked)p.auto.releaseClaim();
        else p.auto.waitForTurn(reason,job.base);
      }
      if(cleared){s=refreshSample(p);if(s)p.auto.observe(s);}
    }
    return s;
  }
  function savePaneGoal(p,value){
    if(goalBlocked(p))return false;
    const goal=A.normalize(value);if(!goal)return false;
    const s=cancelPaneSend(p);
    if(goalBlocked(p,s))return false;
    // A missing fresh document cannot authorize the first send from an old
    // idle sample. Active waiting/rollover state remains intact until sampling
    // resumes; queued/loading new-chat navigation must not be cancelled.
    if(!s&&(p.auto.mode==='off'||p.auto.mode==='continue'&&p.auto.phase==='idle')){p.auto.last=null;p.auto.lastIdle=null;}
    p.lastGoal=goal;return p.auto.enable('goal',goal);
  }
  function toggleContinue(p){
    if(p.auto.mode==='continue')stopPaneAuto(p);
    else{const s=refreshSample(p);if(s)p.auto.observe(s);stopPaneAuto(p);p.auto.enable('continue');}
    updateAutomationControls();
  }
  function toggleGlobalAuto(){
    const eligible=state.panes.filter(p=>p.auto.mode!=='goal');
    const allOn=eligible.length>0&&eligible.every(p=>p.auto.mode==='continue');
    if(state.autoDefault||allOn){state.autoDefault=false;for(const p of eligible)stopPaneAuto(p);}
    else{state.autoDefault=true;for(const p of eligible)if(p.auto.mode!=='continue'){const s=refreshSample(p);if(s)p.auto.observe(s);p.auto.enable('continue');}}
    updateAutomationControls();
  }
  function updateAutomationControls(){
    const eligible=state.panes.filter(p=>p.auto.mode!=='goal'),on=eligible.filter(p=>p.auto.mode==='continue').length;
    if(globalAutoBtn){const all=eligible.length>0&&on===eligible.length,enabled=state.autoDefault||all;globalAutoBtn.textContent=`全局继续：${enabled?'开':on?'部分':'关'}${on!==eligible.length&&on?` ${on}/${eligible.length}`:''}`;globalAutoBtn.setAttribute('aria-pressed',String(enabled));globalAutoBtn.dataset.mixed=String(on>0&&!all);}
    if(allStopBtn)allStopBtn.disabled=!state.autoDefault&&!state.panes.some(p=>p.auto.mode!=='off');
    for(const p of state.panes){syncNativeGoalBar(p);if(!p.autoBtn)continue;const cont=p.auto.mode==='continue',goal=p.auto.mode==='goal',fault=!!p.auto.fault;p.autoBtn.textContent=`继续：${cont?'开':'关'}`;p.autoBtn.setAttribute('aria-pressed',String(cont));p.goalBtn.textContent=`Goal：${fault?'阻塞':goal?p.goalPaused?'暂停':'开':'关'}`;p.goalBtn.setAttribute('aria-pressed',String(goal&&!p.goalPaused));p.autoBtn.disabled=p.goalBtn.disabled=p.goalEdit.disabled=fault;p.goalEdit.hidden=!goal&&!p.lastGoal;if(p.diagBtn)p.diagBtn.hidden=p.auto.mode==='off'&&!fault;if(p.confirmBtn)p.confirmBtn.hidden=goalSuspended(p)||!(p.auto.canConfirm()&&Date.now()>=p.auto.deadline);
      const label=p.auto.fault||(p.goalEditing?'正在编辑 Goal':p.goalPaused?'Goal 已暂停':p.rollover?'上下文耗尽 · 续接新聊天':p.auto.mode!=='off'&&p.status!=='ready'?'待会话加载':p.auto.status());p.autoLabel.textContent=label+(p.auto.count&&p.auto.mode!=='off'?` · 已发 ${p.auto.count} 次`:'')+(goal&&p.auto.rollovers?` · 续接 ${p.auto.rollovers} 次`:'');p.autoLabel.title=`${label}\n${p.auto.diagnostics()}`;p.autoLabel.dataset.enabled=String(p.auto.mode!=='off'&&!p.goalPaused);p.autoLabel.dataset.blocked=String(fault);}
  }
  function goalBlocked(p,s=null){
    if(s?.blocked==='error'&&!p.auto.fault){p.auto.observe(s);if(!p.auto.fault)p.auto.block('页面提示回复失败或网络异常');}
    if(!p.auto.fault)return false;toast(p.auto.fault);updateAutomationControls();return true;
  }
  // Goal is edited in the native composer. The pane flag suspends only this
  // pane's dispatch; its in-flight reply and completion evidence keep updating.
  function openGoal(p){
    if(goalBlocked(p))return false;
    if(p.goalEditing){p.goalEditSession?.editor?.focus?.({preventScroll:true});return true;}
    const initial=refreshSample(p);if(goalBlocked(p,initial))return false;if(!initial?.composer?.editor){toast('等待本窗口的原生输入框加载后再编辑 Goal。');return false;}
    p.goalEditing=true;
    const s=cancelPaneSend(p,'编辑 Goal；等待当前回复或手动草稿完成'),editor=s?.composer?.editor;
    if(!s||!editor){p.goalEditing=false;updateAutomationControls();return false;}
    const session={doc:s.pageDoc,editor,pagePath:s.pagePath,prefill:'',edited:false,hadDraft:!!A.readEditor(editor)};
    p.goalEditSession=session;p.goalComposing=false;
    const goal=p.auto.goal||p.lastGoal||'';
    if(!session.hadDraft&&goal){
      p.goalWriting=true;try{if(A.writeDraft(session.doc,editor,goal))session.prefill=goal;}finally{p.goalWriting=false;}
    }
    updateAutomationControls();syncNativeGoalBar(p);editor.focus?.({preventScroll:true});return true;
  }
  function cancelGoalEdit(p){
    if(!p.goalEditing)return false;
    const session=p.goalEditSession,s=refreshSample(p);
    // Only retract an untouched extension prefill. Existing or edited native
    // drafts stay in place, even if the user changes the text and changes it back.
    if(session?.prefill&&!session.edited&&s?.pageDoc===session.doc&&s.pagePath===session.pagePath&&s.composer?.editor===session.editor){
      p.goalWriting=true;try{A.clearDraft(session.doc,session.editor,session.prefill);}finally{p.goalWriting=false;}
    }
    p.goalEditing=false;p.goalEditSession=null;p.goalComposing=false;updateAutomationControls();syncNativeGoalBar(p);return true;
  }
  function saveNativeGoal(p){
    if(goalBlocked(p))return false;
    const session=p.goalEditSession;if(!p.goalEditing||!session)return false;
    const s=refreshSample(p),editor=s?.composer?.editor;
    if(goalBlocked(p,s))return false;
    if(!s||s.pageDoc!==session.doc||s.pagePath!==session.pagePath||editor!==session.editor){
      toast('输入框已更新，请取消后重新编辑 Goal。');syncNativeGoalBar(p,s);return false;
    }
    if(s.composer.attachments||s.contextSafe!==true){
      toast(s.composer.attachments?'Goal 只保存文字，请先移除附件。':'请先关闭弹窗并等待输入框恢复，再保存 Goal。');syncNativeGoalBar(p,s);return false;
    }
    const goal=A.normalize(A.readEditor(editor));if(!goal)return false;
    // This save explicitly consumes the current native draft as the Goal.
    // Clear it before taking the fresh lifecycle sample, including during generation.
    let cleared=false;p.goalWriting=true;try{cleared=A.clearDraft(session.doc,editor,goal);}finally{p.goalWriting=false;}
    if(!cleared){toast('未能保存原生输入框，请保留内容后重试。');return false;}
    p.goalEditing=false;p.goalEditSession=null;p.goalComposing=false;
    const saved=savePaneGoal(p,goal);updateAutomationControls();syncNativeGoalBar(p);return saved;
  }
  function toggleGoalPause(p){
    if(goalBlocked(p,refreshSample(p)))return false;
    if(p.auto.mode!=='goal'){
      if(!p.lastGoal)return openGoal(p);
      if(!savePaneGoal(p,p.lastGoal)){updateAutomationControls();return false;}
      p.goalPaused=false;
    }else{
      p.goalPaused=!p.goalPaused;
      if(p.goalPaused){cancelPaneSend(p,'Goal 已暂停；等待当前回复或手动草稿完成');if(p.rollover&&p.status==='queued')queue.cancel(p.id);}
      else if(p.rollover&&p.status==='queued')queue.enqueue(p.id);
    }
    updateAutomationControls();syncNativeGoalBar(p);return true;
  }
  function deleteGoal(p){
    // Deleting a Goal never deletes the ordinary native draft, including text
    // left by an interrupted edit or an unconfirmed automatic staging attempt.
    stopPaneAuto(p,'Goal 已删除');p.lastGoal='';updateAutomationControls();syncNativeGoalBar(p);return true;
  }
  function nativeGoalEvent(p,doc,e){
    if(!p.goalEditing||p.goalWriting)return false;
    // A remounted editor is still in Goal editing mode, but it does not inherit
    // the old session's authority to consume text. Intercept its Enter/Send too;
    // saveNativeGoal will require an explicit cancel and re-entry before saving.
    const session=p.goalEditSession,t=e.target,c=A.composer(doc),editor=c?.editor||session?.editor;
    const inEditor=!!editor&&(t===editor||editor.contains?.(t));
    if(inEditor&&e.type==='compositionstart')p.goalComposing=true;
    if(inEditor&&e.type==='compositionend')p.goalComposing=false;
    if(inEditor&&e.type==='input'){if(session)session.edited=true;syncNativeGoalBar(p);}
    const send=e.type==='click'?t?.closest?.(A.SEND):null;
    const nativeSend=!!send&&!t.closest?.(STOP)&&!!c?.form?.contains?.(send);
    const enter=e.type==='keydown'&&inEditor&&e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&!p.goalComposing&&e.keyCode!==229;
    const submit=e.type==='submit'&&!!c?.editor&&!!e.target?.contains?.(c.editor);
    if(nativeSend||enter||submit){e.preventDefault();e.stopImmediatePropagation();saveNativeGoal(p);return true;}
    if(e.type==='keydown'&&inEditor&&e.key==='Escape'&&!running(doc)){e.preventDefault();e.stopImmediatePropagation();cancelGoalEdit(p);return true;}
    return false;
  }
  function syncNativeGoalBar(p,s=null){
    const doc=p.doc;if(!doc?.createElement||!doc.querySelector)return;
    const goal=p.auto.goal||p.lastGoal||'';
    if(!goal&&!p.goalEditing&&!p.auto.fault){p.nativeGoalBar?.node.remove();p.nativeGoalBar=null;return;}
    const current=s?.pageDoc===doc?s:p.goalEditing?refreshSample(p):null;
    const c=current?current.composer:A.composer(doc),editor=c?.editor;
    if(!editor?.isConnected)return;
    const anchor=editor.closest('form')||editor.closest('#composer-background, [data-testid="composer"]')||c.form||editor.parentElement;
    if(!anchor?.parentNode)return;
    let card=p.nativeGoalBar;
    if(!card||card.doc!==doc||card.anchor!==anchor||!card.node.isConnected){
      card?.node.remove();
      const make=(tag,cls,text)=>{const n=doc.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n;};
      const node=make('div','cgm-native-goal-bar');node.setAttribute('data-cgm-goal-bar','');node.setAttribute('data-cgm-ignore','');node.setAttribute('role','group');node.setAttribute('aria-label','会话 Goal');
      const copy=make('div','cgm-native-goal-copy'),summary=make('div','cgm-native-goal-summary'),label=make('span','cgm-native-goal-label','Goal'),text=make('span','cgm-native-goal-text'),hint=make('div','cgm-native-goal-hint'),actions=make('div','cgm-native-goal-actions');summary.append(label,text);copy.append(summary,hint);
      const action=(text,label,handler,cls='')=>{const b=make('button','cgm-native-goal-action '+cls,text);b.type='button';b.setAttribute('aria-label',label);b.title=label;b.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();handler();});actions.append(b);return b;};
      const save=action('保存','保存原生输入框为 Goal',()=>saveNativeGoal(p),'cgm-native-goal-save'),cancel=action('取消','取消 Goal 编辑',()=>cancelGoalEdit(p));
      const pause=action('暂停','暂停 Goal',()=>toggleGoalPause(p)),edit=action('编辑','编辑 Goal',()=>openGoal(p)),remove=action('删除','删除 Goal',()=>deleteGoal(p)),refresh=action('刷新','刷新异常会话',()=>{if(p.auto.fault)navigate(p,p.url,p.title,true);});
      node.append(copy,actions);anchor.parentNode.insertBefore(node,anchor);card={node,doc,anchor,text,hint,save,cancel,pause,edit,remove,refresh};p.nativeGoalBar=card;
    }
    const editing=!!p.goalEditing,paused=!!p.goalPaused,active=p.auto.mode==='goal',session=p.goalEditSession,fault=!!p.auto.fault;
    const valid=!!session&&session.doc===doc&&session.editor===editor&&session.pagePath===(doc.location?.pathname||'');
    card.node.dataset.state=fault?'blocked':editing?'editing':paused?'paused':active?'active':'off';card.node.dataset.paused=String(paused);
    const summary=editing&&!fault?'在下方输入目标':goal.replace(/\s+/g,' ')||'自动发送已阻塞';
    if(card.text.textContent!==summary)card.text.textContent=summary;card.text.title=editing?'当前原生输入框用于编辑 Goal':goal;
    const hint=p.auto.fault||(editing?(!valid?'输入框已更新，请取消后重新编辑':c.attachments?'请先移除附件 · Goal 只保存文字':current?.contextSafe!==true?'等待弹窗关闭或输入框恢复':session.hadDraft?'原草稿已保留 · 保存后作为 Goal':'Enter 保存 · Shift+Enter 换行'):paused?'已暂停':active?p.auto.status()+(p.auto.count?` · 已发 ${p.auto.count} 次`:''):p.auto.status());
    if(card.hint.textContent!==hint)card.hint.textContent=hint;
    card.save.hidden=card.cancel.hidden=!editing;card.pause.hidden=card.edit.hidden=card.remove.hidden=editing;
    card.refresh.hidden=!fault;card.pause.disabled=card.edit.disabled=fault;
    card.save.disabled=fault||!valid||!!c.attachments||current?.contextSafe!==true||!A.normalize(A.readEditor(editor));
    const resume=paused||!active;card.pause.textContent=resume?'继续':'暂停';card.pause.setAttribute('aria-label',resume?'继续 Goal':'暂停 Goal');card.pause.title=resume?'继续 Goal':'暂停 Goal';
  }
  function observeAutomation(){
    if(!state.enabled)return;const now=Date.now(),samples=new Map();
    for(const p of state.panes){const s=refreshSample(p);if(!s){p.auto.sampleUnavailable(now);continue;}samples.set(p,s);if(s.blocked==='limit'&&(state.autoDefault||state.panes.some(x=>x.auto.mode!=='off'))){stopAllAuto('临时限制，自动发送全部停止');break;}p.auto.observe(s,now);}
    if(sendJob){const job=sendJob,p=job.pane,s=samples.get(p);
      if(p.auto.fault){cancelPaneSend(p,p.auto.fault);}
      else if(s?.blocked==='context'&&p.auto.mode==='goal'){
        // Handle terminal notices before discarding a staged send. observe()
        // may already have changed the phase; keep our draft ownership proof.
        sendJob=null;
        const owned=s.pageDoc===job.doc&&s.pagePath===job.base.pagePath&&s.composer?.editor===job.editor&&!s.running&&!s.composer.attachments;
        const cleared=owned&&A.clearDraft(job.doc,job.editor,job.text);
        if(cleared){const fresh=refreshSample(p);if(fresh){samples.set(p,fresh);p.auto.observe(fresh,now);}}
      }
      else if(p.auto.phase!=='claimed'||!state.panes.includes(p)||p.doc!==job.doc){sendJob=null;}
      else if(goalSuspended(p)){cancelPaneSend(p,'Goal 已暂停或正在编辑；等待当前回复或手动草稿完成');}
      else if(!picker){
        const decision=A.stageDecision(job,s,now);
        if(decision==='click'){
          const native=s.composer.send;
          if(!p.auto.sent(now)){cancelPaneSend(p,p.auto.fault);}
          else{sendJob=null;lastAutoSend=now;try{native.click();}catch{p.auto.reason='原生发送未确认；请检查草稿，不自动重发';}}
        }else if(decision!=='wait'){
          sendJob=null;
          if(decision==='blocked'&&s?.blocked==='context'&&p.auto.mode==='goal'){
            // A context notice may arrive between filling Goal and clicking Send.
            // Retract only our exact, still-owned unsent draft, so it cannot block
            // rollover forever. A manual edit/interaction already cancels sendJob.
            const owned=s.pageDoc===job.doc&&s.pagePath===job.base.pagePath&&s.composer?.editor===job.editor&&!s.running&&!s.composer.attachments;
            const cleared=owned&&A.clearDraft(job.doc,job.editor,job.text);
            p.auto.waitForTurn(cleared?'上下文耗尽，等待续接新聊天':'上下文耗尽；请先处理未发送草稿',job.base,now);
            if(cleared){const fresh=refreshSample(p);if(fresh){samples.set(p,fresh);p.auto.observe(fresh,now);}}
          }
          else if(decision==='blocked')stopPaneAuto(p,'页面错误或限制，自动发送已停止');
          else p.auto.waitForTurn(decision==='timeout'?'发送按钮或草稿未确认；请检查后手动发送':decision==='draft-changed'?'检测到草稿变化；等待手动发送':'会话状态变化；等待新回复',decision==='changed'?job.base:s||job.base,now);
        }
      }
    }
    if(!picker){for(const [p,s] of samples){if(scheduleRollover(p,s,now))samples.delete(p);}}
    if(!sendJob&&!picker&&now-lastAutoSend>=A.SEND_GAP){
      for(const p of state.panes){const s=samples.get(p);if(goalSuspended(p)||!s||!s.idleSafe||p.auto.phase!=='ready')continue;const text=p.auto.claim();if(!text)continue;
        const editor=s.composer?.editor;if(!editor||!A.writeDraft(p.doc,editor,text)){p.auto.waitForTurn('无法安全填写原生输入框；请手动发送',s,now);continue;}
        sendJob={pane:p,doc:p.doc,editor,text,base:s,deadline:now+A.STAGE_TIMEOUT};break;
      }
    }
    updateAutomationControls();
  }
  function heartbeat(){if(!state.enabled)return;const info=findRegion();if(info)markShell(info);for(const p of state.panes)syncFrame(p);observeAutomation();pump();scheduleLayout();}
  async function boot(){if(document.readyState==='loading')await new Promise(r=>document.addEventListener('DOMContentLoaded',r,{once:true}));root=el('div');root.id='cgm-root';toggle=button('▥ 多开','选择 ChatGPT 多会话 (Alt+Shift+M)',openPicker,'cgm-toggle');root.append(toggle);document.body.append(root);window.addEventListener('click',sidebarClick,true);window.addEventListener('resize',()=>{heartbeat();});window.addEventListener('popstate',heartbeat);setInterval(heartbeat,500);document.addEventListener('visibilitychange',heartbeat);const {snapshot:s}=(await message('cgm:read'))||{};state.saved=s||null;if(s?.panes?.length){state.layout=s.layout;state.ratio=s.ratio;}}
  bootPromise=boot();chrome.runtime.onMessage.addListener((msg,_sender,reply)=>{if(msg?.type==='cgm:toggle'){bootPromise.then(()=>{openPicker();reply({ok:true});});return true;}return false;});
})();
