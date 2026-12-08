/* Shared layout discovery and viewport correction. No chat content is stored. */
(() => {
  'use strict';
  const MAIN = '#main, main, [role="main"], [data-testid="chat-container"]';
  const COMPOSER = '#prompt-textarea, [data-testid="prompt-textarea"], #composer-background, [data-testid="composer-plus-btn"], [data-testid="composer"], form[data-type="unified-composer"], [contenteditable="true"][role="textbox"], .ProseMirror[contenteditable="true"]';
  const THREAD = '#thread, [data-testid="conversation-turns"], [data-testid^="conversation-turn-"], [data-message-author-role]';
  const SIDE = '[data-cgm-child-side], #stage-slideover-sidebar, #stage-slideover-sidebar-container, #sidebar, #sidebar-rail, [data-testid="sidebar"], [data-testid="sidebar-container"], [data-testid="sidebar-rail"], [data-testid="navigation-rail"], nav[aria-label*="chat history" i], nav[aria-label*="聊天记录"], nav[aria-label*="会话历史"]';
  const HISTORY_LINK = 'a[href^="/c/"], a[href*="/c/"], a[data-testid^="history-item"]';
  const NEW_CHAT = '[data-testid="create-new-chat-button"], [data-testid="new-chat-button"], [aria-label="New chat" i], [aria-label="New conversation" i], [aria-label="新聊天"], [aria-label="新会话"]';
  const HEAD = '#page-header, [data-testid="conversation-header"]';
  const ignored = n => !!n?.closest?.('#cgm-root, [role="dialog"], [role="menu"], [data-cgm-ignore]');
  const query = (n,s) => {try{return n?.querySelector(s)||null;}catch{return null;}};
  const all = (n,s) => {try{return [...(n?.querySelectorAll(s)||[])];}catch{return [];}};
  const rect = n => n?.getBoundingClientRect?.() || {left:0,top:0,right:0,bottom:0,width:0,height:0};
  const visibleBox = n => {const r=rect(n);return r.width>0&&r.height>0;};
  const size = doc => ({w:doc.documentElement?.clientWidth||doc.defaultView?.innerWidth||1,h:doc.documentElement?.clientHeight||doc.defaultView?.innerHeight||1});
  function containsSignal(n){return !!(query(n,COMPOSER)||query(n,THREAD));}
  function chooseMain(doc){
    const candidates=all(doc,MAIN).filter(n=>!ignored(n)&&visibleBox(n)&&(n.ownerDocument.defaultView.getComputedStyle(n).visibility!=='hidden'||n.closest('[data-cgm-native][data-cgm-hidden]')));
    const rank=n=>(query(n,COMPOSER)?100:0)+(query(n,THREAD)?50:0)+(n.id==='main'?20:0)+(n.tagName==='MAIN'?10:0)+Math.min(9,rect(n).width/200);
    return candidates.sort((a,b)=>rank(b)-rank(a))[0]||null;
  }
  function isLeftBranch(n,main,doc){
    if(!n||n===main||n.contains(main)||ignored(n))return false;
    if(n.matches?.(SIDE)||query(n,SIDE))return true;
    const r=rect(n),m=rect(main),{w,h}=size(doc);
    // A history nav may have an A/B-tested ID. Never infer it from links inside chat.
    const nav=(n.matches?.('nav, aside, [role="navigation"]')?n:query(n,'nav, aside, [role="navigation"]'));
    if(nav&&(query(nav,HISTORY_LINK)||query(nav,NEW_CHAT)))return true;
    // Narrow, full-height app rails without history links (e.g. the left icon rail).
    return r.width>0&&r.width<=Math.min(420,w*.5)&&r.height>=h*.48&&r.left>=-4&&r.right<=m.left+12&&!!query(n,'button, a[href], [role="button"]');
  }
  function findChatLayout(doc){
    const main=chooseMain(doc);if(!main)return null;
    const sides=new Set();let region=null,node=main;
    // Walk all ancestors, identifying only sidebar branches off the chat path.
    while(node.parentElement&&node.parentElement!==doc.body&&node.parentElement!==doc.documentElement){
      const siblings=[...node.parentElement.children].filter(n=>n!==node&&isLeftBranch(n,main,doc));
      if(siblings.length){if(!region)region=node;siblings.forEach(n=>sides.add(n));}
      node=node.parentElement;
    }
    // Cover portal-mounted and collapsed named sidebars too, but not the chat itself.
    for(const n of all(doc,SIDE))if(!ignored(n)&&!n.contains(main)&&!main.contains(n))sides.add(n);
    if(!region){
      // If the sidebar has been removed, retain the native chat wrapper already located
      // by the previous pass. Do not accidentally select the entire application root.
      for(let p=main;p&&p!==doc.body&&p!==doc.documentElement;p=p.parentElement){if(p.hasAttribute('data-cgm-native')||p.hasAttribute('data-cgm-child-region')){region=p;break;}}
    }
    if(!region){region=main;const p=main.parentElement;if(p&&p!==doc.body&&p!==doc.documentElement&&query(p,HEAD)&&!([...sides].some(s=>p.contains(s))))region=p;}
    if(!region||region===doc.body||region===doc.documentElement||ignored(region)||[...sides].some(s=>region.contains(s)))return null;
    return {main,region,sides:[...sides],rect:rect(region)};
  }
  function ready(doc,layout){return containsSignal(layout?.main||layout?.region||doc);}
  function setImportant(n,key,value){if(n.style.getPropertyValue(key)!==value||n.style.getPropertyPriority(key)!=='important')n.style.setProperty(key,value,'important');}
  function setVar(n,key,value){if(n.style.getPropertyValue(key)!==value)n.style.setProperty(key,value);}
  // Target screen-space coordinates even if the SPA introduces a transformed containing block.
  // Use measured error, not an assumption that fixed coordinates are always viewport-relative.
  function correctedBox(desired,actual,previous,scaleX=1,scaleY=1){
    const sx=Number.isFinite(scaleX)&&scaleX>.05?scaleX:1,sy=Number.isFinite(scaleY)&&scaleY>.05?scaleY:1;
    return {x:previous.x+(desired.x-actual.left)/sx,y:previous.y+(desired.y-actual.top)/sy,w:Math.max(1,desired.w/sx),h:Math.max(1,desired.h/sy)};
  }
  function fitBox(node,target,cache,write){
    const same=cache&&['x','y','w','h'].every(k=>Math.abs(cache.target[k]-target[k])<.5);
    let applied=same?{...cache.applied}:{...target};
    write(node,applied);
    // Most pages need no correction. A second pass also handles translated/scaled ancestors.
    for(let i=0;i<2;i++){
      const r=rect(node);if(r.width<=0||r.height<=0)break;
      if(Math.abs(r.left-target.x)<1&&Math.abs(r.top-target.y)<1&&Math.abs(r.width-target.w)<1&&Math.abs(r.height-target.h)<1)break;
      const sx=r.width/Math.max(1,node.offsetWidth||applied.w),sy=r.height/Math.max(1,node.offsetHeight||applied.h);
      const next=correctedBox(target,r,applied,sx,sy);
      if(!Object.values(next).every(Number.isFinite))break;
      // Prevent extreme moves on unexpected CSS/layout constraints.
      if(Math.abs(next.x)>Math.max(10000,target.w*5)||Math.abs(next.y)>Math.max(10000,target.h*5))break;
      applied=next;write(node,applied);
    }
    return {target:{...target},applied};
  }
  function markFit(layout){
    const {region,main}=layout,marked=new Set([main]);
    // Scope width fixes to structural paths, never to message contents or arbitrary widgets.
    const firstTurn=query(main,'[data-testid^="conversation-turn-"]');
    const anchors=[query(main,COMPOSER),query(main,'#thread, [data-testid="conversation-turns"]'),firstTurn?.parentElement,query(region,HEAD)].filter(Boolean);
    for(const a of anchors){for(let n=a;n&&n!==region;n=n.parentElement){if(!region.contains(n))break;marked.add(n);}}
    for(let n=main;n&&n!==region;n=n.parentElement)marked.add(n);
    for(const n of all(region,'[data-cgm-fit]'))if(!marked.has(n)){n.removeAttribute('data-cgm-fit');n.removeAttribute('data-cgm-fit-position');n.removeAttribute('data-cgm-fit-screen');}
    const bounds=rect(region);
    for(const n of marked){if(n===region)continue;n.setAttribute('data-cgm-fit','');
      // w-screen/min-w-screen use the top viewport rather than the native pane.
      const screenClass=[...n.classList].some(c=>/(?:^|:)(?:w-screen|min-w-screen|w-dvw|min-w-dvw|w-svw|min-w-svw)$/.test(c));
      n.toggleAttribute('data-cgm-fit-screen',screenClass);
      const style=n.ownerDocument.defaultView.getComputedStyle(n),r=rect(n);
      if(!n.hasAttribute('data-cgm-fit-position')&&bounds.width>0&&r.width>0&&['fixed','absolute'].includes(style.position)&&(r.left<bounds.left-3||r.right>bounds.right+3))n.setAttribute('data-cgm-fit-position','');
    }
    return marked;
  }
  function clearFit(region){for(const n of all(region,'[data-cgm-fit], [data-cgm-fit-position], [data-cgm-fit-screen]'))for(const a of ['data-cgm-fit','data-cgm-fit-position','data-cgm-fit-screen'])n.removeAttribute(a);}
  function sidebarChats(doc,layout,parse,keyOf){
    const sides=layout?.sides||[], result=[],seen=new Set(), w=size(doc).w;
    const boundary=layout?.rect?.left||rect(layout?.region).left;
    for(const a of all(doc,'a[href]')){
      if(ignored(a)||a.closest?.('[data-message-author-role]'))continue;
      const known=sides.some(n=>n.contains(a))||!!a.closest?.(SIDE);
      const r=rect(a);
      const geometric=boundary>20&&r.width>0&&r.height>0&&r.left>=-2&&r.right<=Math.min(boundary+8,w*.65)&&!layout?.region?.contains(a);
      if(!known&&!geometric)continue;
      if(layout?.region?.contains(a))continue;
      const url=parse(a.getAttribute('href')),id=keyOf(url);if(!id||seen.has(id))continue;
      // Include mounted off-scroll items, not hidden template entries.
      if(r.width<=0||r.height<=0)continue;
      const style=doc.defaultView.getComputedStyle(a);if(style.display==='none'||style.visibility==='hidden')continue;
      const label=(a.innerText||a.textContent||a.getAttribute('aria-label')||a.getAttribute('title')||'').trim().replace(/\s+/g,' ').slice(0,160);
      seen.add(id);result.push({id,url,title:label||'未命名会话'});
    }
    return result;
  }
  function loadError(layout){
    const main=layout?.main;if(!main)return null;
    const candidates=new Set(all(main,'[role="alert"], [data-testid*="error" i]'));
    for(const b of all(main,'button')){
      const t=(b.innerText||b.textContent||'').trim();
      if(/^(?:再试一次|重试|稍后重试|Try again|Retry)$/i.test(t))for(let n=b.parentElement,i=0;n&&n!==main&&i<3;n=n.parentElement,i++)candidates.add(n);
    }
    for(const n of candidates){
      if(n.closest?.('[data-message-author-role], [data-testid^="conversation-turn-"]')||!visibleBox(n))continue;
      const t=(n.innerText||n.textContent||'').trim();if(t.length>600)continue;
      if(/临时限制|此聊天暂时无法加载|too many requests|rate limit|temporarily (?:limited|restricted|unavailable)/i.test(t)){
        // No guessing a server-directed wait/reset time from a localized message.
        if(/(?:\d+|[一二三四五六七八九十半两]+)\s*(?:秒|分钟|小时|天|seconds?|minutes?|hours?|days?)|\b(?:one|two|three|five|ten|fifteen|thirty|sixty|an?)\s+(?:seconds?|minutes?|hours?|days?)|(?:retry|try again|reset|available)\s+(?:at|after|in|on)\s+\S|(?:等待|稍后|请于|请|恢复时间|重试时间|重置时间).*?(?:\d{1,2}[:：]\d{2}|明天|次日)|\b(?:tomorrow|until)\b/i.test(t))return 'ChatGPT 临时限制（请遵循页面等待提示）';
        return 'ChatGPT 临时限制';
      }
      if(/无法加载(?:此|该)?(?:聊天|会话)|(?:unable|failed) to load (?:the |this )?(?:conversation|chat)/i.test(t))return 'ChatGPT 无法加载会话';
    }
    return null;
  }
  const api={MAIN,COMPOSER,THREAD,SIDE,HISTORY_LINK,NEW_CHAT,HEAD,query,all,rect,size,chooseMain,findChatLayout,ready,setImportant,setVar,correctedBox,fitBox,markFit,clearFit,sidebarChats,loadError};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;else globalThis.CGMDom=api;
})();
