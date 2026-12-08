/* Pure helpers; shared by the content script and the local tests. */
(() => {
  'use strict';
  const ORIGIN = 'https://chatgpt.com';
  const MAX_PANES = 6;
  const LAYOUTS = ['grid', 'columns', 'rows'];
  function chatURL(raw) {
    if (typeof raw !== 'string' || !raw.trim()) return null;
    try {
      const u = new URL(raw, ORIGIN + '/');
      if (u.origin !== ORIGIN || u.username || u.password) return null;
      if (!/^(?:\/|\/c\/[\w-]+\/?|\/g\/[\w-]+(?:\/c\/[\w-]+)?\/?)$/.test(u.pathname)) return null;
      u.hash = '';
      return u.href;
    } catch { return null; }
  }
  function conversationKey(raw) {
    const url = chatURL(raw);
    if (!url) return null;
    const match = new URL(url).pathname.match(/\/c\/([\w-]+)\/?$/);
    return match ? match[1] : null;
  }
  // A continuation must start a new chat, never reopen the full conversation.
  // Retain an explicit GPT/project path and an explicit model parameter if present.
  function newChatURL(raw){
    const url=chatURL(raw);if(!url||!conversationKey(url))return null;
    const old=new URL(url),next=new URL(old.pathname.replace(/\/c\/[\w-]+\/?$/,'')||'/',ORIGIN);
    if(old.searchParams.has('model'))next.searchParams.set('model',old.searchParams.get('model'));
    return chatURL(next.href);
  }
  function isFreshRoute(raw,target){
    const a=chatURL(raw),b=chatURL(target);if(!a||!b||conversationKey(a)||conversationKey(b))return false;
    return new URL(a).pathname.replace(/\/$/,'')===new URL(b).pathname.replace(/\/$/,'');
  }
  function sanitizeSnapshot(input) {
    if (!input || typeof input !== 'object') return null;
    const panes = [];
    const seen = new Set();
    for (const p of Array.isArray(input.panes) ? input.panes : []) {
      const url = chatURL(p?.url); if (!url) continue;
      const key = conversationKey(url); if (key && seen.has(key)) continue;
      if (key) seen.add(key);
      panes.push({url, title:typeof p.title === 'string' ? p.title.slice(0,160) : ''});
      if (panes.length === MAX_PANES) break;
    }
    const layout = LAYOUTS.includes(input.layout) ? input.layout : 'grid';
    const ratio = Number.isFinite(input.ratio) ? Math.min(.8, Math.max(.2, input.ratio)) : .5;
    const active = Number.isInteger(input.active) ? Math.min(Math.max(0,panes.length-1), Math.max(0, input.active)) : 0;
    return { version:2, enabled: input.enabled === true, panes, layout, ratio, active };
  }
  function cells(rect, count, layout = 'grid', ratio = .5, gap = 6) {
    if (count < 1) return [];
    const {x, y, w, h} = rect;
    if (count === 2 && layout !== 'rows' && (layout === 'columns' || w >= 640)) {
      const available = Math.max(2, w - gap);
      const min = Math.min(260, available * .4);
      const a = Math.round(Math.max(min, Math.min(available - min, available * ratio)));
      return [{x,y,w:a,h}, {x:x+a+gap,y,w:available-a,h}];
    }
    let cols;
    if (layout === 'columns') cols = count;
    else if (layout === 'rows') cols = 1;
    else cols = Math.min(count, w < 640 ? 1 : (count > 4 && w >= 1320 ? 3 : 2));
    const rows = Math.ceil(count / cols);
    const rowHeight = Math.max(1, (h - gap * (rows - 1)) / rows);
    const result = [];
    for (let row = 0; row < rows; row++) {
      const n = Math.min(cols, count - row * cols);
      const cw = Math.max(1, (w - gap * (n - 1)) / n);
      for (let col = 0; col < n; col++) {
        const left = Math.round(x + col * (cw + gap));
        const top = Math.round(y + row * (rowHeight + gap));
        result.push({x:left,y:top,w:Math.max(1,Math.round(x+col*(cw+gap)+cw)-left),h:Math.max(1,Math.round(y+row*(rowHeight+gap)+rowHeight)-top)});
      }
    }
    return result;
  }
  // Selection order is the window order, not the order of search results.
  function selection(items, ids, max=MAX_PANES) {
    const byId=new Map(items.map(i=>[i.id,i])), out=[], seen=new Set();
    for(const id of ids){if(seen.has(id)||!byId.has(id))continue;seen.add(id);out.push(byId.get(id));if(out.length>=max)break;}
    return out;
  }
  const MIN_GAP=15000, MAX_GAP=30000, LIMIT_WAIT=60000, MAX_AUTO_RETRIES=1;
  function randomGap(random=Math.random){return MIN_GAP+Math.floor(random()*(MAX_GAP-MIN_GAP+1));}
  class LoadQueue {
    constructor({clock=()=>Date.now(),gap=randomGap,retryWait=LIMIT_WAIT,maxRetries=MAX_AUTO_RETRIES}={}){
      this.clock=clock;this.gap=typeof gap==='function'?gap:()=>gap;this.retryWait=retryWait;this.maxRetries=maxRetries;this.clear();
    }
    defer(ms){this.nextAt=Math.max(this.nextAt,this.clock()+ms);}
    enqueue(id,front=false){if(this.active===id)return;this.pending=this.pending.filter(x=>x!==id);if(front)this.pending.unshift(id);else this.pending.push(id);this.prioritizeRetry();}
    prioritizeRetry(){if(this.retryId!==null&&this.pending.includes(this.retryId))this.pending=[this.retryId,...this.pending.filter(x=>x!==this.retryId)];}
    reorder(ids){this.pending=[...new Set(ids)].filter(id=>id!==this.active);if(this.retryId!==null&&!this.pending.includes(this.retryId))this.retryId=null;this.prioritizeRetry();}
    cancel(id){this.pending=this.pending.filter(x=>x!==id);this.retries.delete(id);if(this.retryId===id)this.retryId=null;if(this.active===id){this.active=null;this.defer(this.gap());}}
    remaining(){return Math.max(0,this.nextAt-this.clock());}
    take(){if(this.active!==null||this.paused||this.remaining()>0||!this.pending.length)return null;this.prioritizeRetry();this.active=this.pending.shift();if(this.retryId===this.active)this.retryId=null;return this.active;}
    finish(id,result='ready'){
      if(this.active!==id)return null;
      this.active=null;
      if(result==='ready'){this.retries.delete(id);this.defer(this.gap());return 'ready';}
      if(result==='limited'){
        this.defer(this.retryWait);
        const count=this.retries.get(id)||0;
        if(count<this.maxRetries){this.retries.set(id,count+1);this.retryId=id;this.enqueue(id,true);return 'retry-wait';}
      }else if(result==='limited-manual'){this.defer(this.retryWait);}else{this.defer(this.gap());}
      this.paused=true;return 'error';
    }
    resume(){this.paused=false;}
    clear(){this.pending=[];this.active=null;this.paused=false;this.nextAt=0;this.retryId=null;this.retries=new Map();}
  }
  const core = {ORIGIN, MAX_PANES, LAYOUTS, chatURL, conversationKey, newChatURL, isFreshRoute, sanitizeSnapshot, cells, selection, LoadQueue, MIN_GAP, MAX_GAP, LIMIT_WAIT, MAX_AUTO_RETRIES, randomGap};
  if (typeof module !== 'undefined' && module.exports) module.exports = core;
  else globalThis.CGMCore = core;
})();
