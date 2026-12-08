const test = require('node:test');
const assert = require('node:assert/strict');
const {chatURL,conversationKey,cells,sanitizeSnapshot,MAX_PANES,selection,LoadQueue,randomGap,MIN_GAP,MAX_GAP,LIMIT_WAIT,MAX_AUTO_RETRIES} = require('../core.js');
test('restrict links to first-party conversation and GPT routes',()=>{
  assert.equal(chatURL('/c/abc-123#message'),'https://chatgpt.com/c/abc-123');
  assert.equal(chatURL('https://chatgpt.com/g/g-p-abc/c/123?model=o3'),'https://chatgpt.com/g/g-p-abc/c/123?model=o3');
  for(const u of ['https://example.org/c/a','javascript:alert(1)','//chatgpt.com.evil.org/c/x','https://chatgpt.com/backend-api/conversations','https://user@chatgpt.com/c/a','/settings','/g/g-p-123/project']) assert.equal(chatURL(u),null);
  assert.equal(conversationKey('/g/g-p-abc/c/123'),'123');assert.equal(conversationKey('/c/123'),'123');assert.equal(conversationKey('/'),null);
});
test('grid geometry has no overlaps and fills the workspace',()=>{
  for(const w of [450,750,1000,1500,2200])for(const n of [1,2,3,4,5,6])for(const layout of ['grid','rows','columns']){
    const rect={x:240,y:44,w,h:840};const a=cells(rect,n,layout,.65,6);assert.equal(a.length,n);
    for(let i=0;i<n;i++){const c=a[i];assert.ok(c.x>=rect.x&&c.y>=rect.y&&c.x+c.w<=rect.x+w+1&&c.y+c.h<=rect.y+rect.h+1);assert.ok(c.w>0&&c.h>0);
      for(let j=i+1;j<n;j++){const d=a[j];assert.ok(c.x+c.w<=d.x||d.x+d.w<=c.x||c.y+c.h<=d.y||d.y+d.h<=c.y);}}
  }
});
test('snapshots bounded, validated, no foreign URLs',()=>{
 const s=sanitizeSnapshot({enabled:true,layout:'invalid',ratio:2,active:99,panes:[{url:'https://evil.example'},{url:'/c/x',title:'a'.repeat(400)},...Array(8).fill({url:'/'})]});
 assert.equal(s.enabled,true);assert.equal(s.layout,'grid');assert.equal(s.ratio,.8);assert.equal(s.panes.length,MAX_PANES);assert.equal(s.panes[0].title.length,160);assert.equal(s.active,s.panes.length-1);
});

test('select exactly checked conversation IDs in check order; ignore stale or duplicate IDs',()=>{
 const rows=Array.from({length:9},(_,i)=>({id:String(i),title:'chat '+i}));
 assert.deepEqual(selection(rows,['3','1','3','missing','8','2','4','5','6']).map(x=>x.id),['3','1','8','2','4','5']);
 assert.deepEqual(selection(rows,[]),[]);
});
test('six real conversations persist, duplicate project route does not duplicate ID',()=>{
 const s=sanitizeSnapshot({enabled:true,panes:[{url:'/c/a'},{url:'/g/g-p-abc/c/a'},...Array.from({length:8},(_,i)=>({url:'/c/'+i}))]});
 assert.equal(s.panes.length,6);assert.equal(new Set(s.panes.map(p=>conversationKey(p.url))).size,6);assert.equal(s.version,2);
});
test('random inter-window gap is bounded by 15–30 seconds inclusive',()=>{
 assert.equal(MIN_GAP,15000);assert.equal(MAX_GAP,30000);assert.equal(randomGap(()=>0),MIN_GAP);assert.equal(randomGap(()=>.999999),MAX_GAP);
 for(let i=0;i<1000;i++){const x=randomGap();assert.ok(Number.isInteger(x)&&x>=MIN_GAP&&x<=MAX_GAP);}
});
test('first starts immediately, one active navigation at a time, success starts a fresh cooldown',()=>{
 let now=0;const gaps=[15000,30000,21000];const q=new LoadQueue({clock:()=>now,gap:()=>gaps.shift()});q.enqueue(1);q.enqueue(2);q.enqueue(3);assert.equal(q.take(),1);assert.equal(q.take(),null);
 now=5000;assert.equal(q.finish(1,'ready'),'ready');assert.equal(q.remaining(),15000);now=19999;assert.equal(q.take(),null);now=20000;assert.equal(q.take(),2);
 now=27000;q.finish(2,'ready');now=56999;assert.equal(q.take(),null);now=57000;assert.equal(q.take(),3);q.finish(3,'ready');assert.deepEqual(q.pending,[]);
});
test('generic temporary limit waits 60 seconds and retries the same pane ahead of all others',()=>{
 let now=0;const q=new LoadQueue({clock:()=>now,gap:15000});q.enqueue(1);q.enqueue(2);q.enqueue(3);assert.equal(q.take(),1);
 now=4000;assert.equal(q.finish(1,'limited'),'retry-wait');assert.equal(q.retryId,1);assert.equal(q.remaining(),LIMIT_WAIT);assert.equal(q.paused,false);assert.deepEqual(q.pending,[1,2,3]);
 q.reorder([3,2,1]);q.enqueue(4,true);assert.equal(q.pending[0],1);q.resume();now=63999;assert.equal(q.take(),null);now=64000;assert.equal(q.take(),1);assert.equal(q.retryId,null);assert.equal(q.take(),null);
 now=70000;assert.equal(q.finish(1,'ready'),'ready');assert.equal(q.retries.has(1),false);now=84999;assert.equal(q.take(),null);now=85000;assert.equal(q.take(),4);
});
test('repeated limit stops after one automatic retry; resume cannot shorten the cooldown',()=>{
 let now=0;const q=new LoadQueue({clock:()=>now,gap:15000});assert.equal(MAX_AUTO_RETRIES,1);q.enqueue(1);q.enqueue(2);q.take();q.finish(1,'limited');now=60000;assert.equal(q.take(),1);assert.equal(q.finish(1,'limited'),'error');assert.equal(q.paused,true);assert.deepEqual(q.pending,[2]);
 q.cancel(1);q.enqueue(1,true);q.resume();now=119999;assert.equal(q.take(),null);now=120000;assert.equal(q.take(),1);
});
test('cancel scheduled retry without shortening the global cooldown or resurrecting closed pane',()=>{
 let now=0;const q=new LoadQueue({clock:()=>now,gap:15000});q.enqueue(1);q.enqueue(2);q.take();q.finish(1,'limited');now=1000;q.cancel(1);assert.equal(q.retryId,null);assert.deepEqual(q.pending,[2]);q.reorder([2]);now=59999;assert.equal(q.take(),null);now=60000;assert.equal(q.take(),2);q.clear();assert.equal(q.take(),null);assert.equal(q.remaining(),0);
});
test('generic failures and explicit server wait instructions pause without automatic reload',()=>{
 for(const result of ['error','limited-manual']){let now=0;const q=new LoadQueue({clock:()=>now,gap:15000});q.enqueue(1);q.enqueue(2);q.take();assert.equal(q.finish(1,result),'error');assert.equal(q.paused,true);assert.deepEqual(q.pending,[2]);now=3600000;assert.equal(q.take(),null);q.resume();assert.equal(q.take(),2);}
});
test('manual retry prioritizes selected pane, cancellation removes pending jobs, stale completion is ignored',()=>{
 let now=0;const q=new LoadQueue({clock:()=>now,gap:15000});q.enqueue(1);q.enqueue(2);q.enqueue(3);assert.equal(q.take(),1);q.cancel(1);q.cancel(3);q.enqueue(1,true);assert.equal(q.finish(1,'ready'),null);now=14999;assert.equal(q.take(),null);now=15000;assert.equal(q.take(),1);q.finish(1,'ready');now=30000;assert.equal(q.take(),2);q.clear();assert.equal(q.take(),null);
});

test('new-chat rollover keeps explicit scope and model but drops conversation ID and unrelated query data',()=>{
 const {newChatURL,isFreshRoute}=require('../core.js');
 assert.equal(newChatURL('/c/old?foo=bar&model=o3#x'),'https://chatgpt.com/?model=o3');
 assert.equal(newChatURL('/g/g-p-abc/c/old'),'https://chatgpt.com/g/g-p-abc');
 assert.equal(newChatURL('/g/g-custom/c/old/'),'https://chatgpt.com/g/g-custom');
 assert.equal(newChatURL('/'),null);assert.equal(newChatURL('https://evil.example/c/old'),null);
 assert.equal(isFreshRoute('/?model=o3','/'),true);assert.equal(isFreshRoute('/c/old','/'),false);assert.equal(isFreshRoute('/','/g/g-p-abc'),false);assert.equal(isFreshRoute('/g/g-p-abc/','/g/g-p-abc'),true);
});
test('context continuation joins the existing serial loading queue, respects cooldown and cancellation',()=>{
 let now=0;const q=new LoadQueue({clock:()=>now,gap:15000});q.enqueue(1);q.take();q.finish(1,'ready');now=20000;q.defer(q.gap());q.enqueue(1);q.enqueue(2);
 assert.equal(q.take(),null);now=34999;assert.equal(q.take(),null);now=35000;assert.equal(q.take(),1);q.finish(1,'ready');now=50000;assert.equal(q.take(),2);
 q.finish(2,'ready');q.defer(q.gap());q.enqueue(1);q.cancel(1);now=99999;assert.equal(q.take(),null);
});
