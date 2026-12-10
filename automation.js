/* Opt-in, pane-local native UI automation. No network calls or stored goal text. */
(() => {
  'use strict';
  const STOP='[data-testid="stop-button"], [data-testid="stop-generating-button"], button[aria-label="Stop generating" i], button[aria-label="Stop response" i], button[aria-label="Stop streaming" i], button[aria-label="停止生成"], button[aria-label="停止回答"], button[aria-label="Stop" i], button[aria-label="停止"], button[aria-label="Stop generating response" i], button[aria-label="生成を停止"]';
  const ROLE='[data-message-author-role="user"], [data-message-author-role="assistant"]';
  const OUTER='[data-turn="user"], [data-turn="assistant"], [data-turn-role="user"], [data-turn-role="assistant"]';
  const TURN=OUTER+', [data-testid^="conversation-turn-"]';
  const FINAL_ACTION='button[data-testid="copy-turn-action-button"], button[data-testid="good-response-turn-action-button"], button[data-testid="bad-response-turn-action-button"], button[data-testid="read-aloud-turn-action-button"], button[data-testid="regenerate-turn-action-button"], button[aria-label="Copy response" i], button[aria-label="Copy message" i], button[aria-label="Good response" i], button[aria-label="Bad response" i], button[aria-label="复制回复"], button[aria-label="复制消息"], button[aria-label="好回复"], button[aria-label="差评"], button[aria-label="Copy" i], button[aria-label="复制"]';
  const VOICE_IDLE='button[data-testid="voice-mode-button"], button[data-testid="start-voice-mode-button"], button[data-testid="voice-button"], button[data-testid="composer-speech-button"], button[data-testid="composer-voice-button"], button[aria-label="语音模式"], button[aria-label="语音对话"], button[aria-label="Voice mode" i], button[aria-label="Start voice mode" i], button[aria-label="Start voice conversation" i], button[aria-label="Start voice" i], button[aria-label="Use voice mode" i], button[aria-label="开启语音模式"], button[aria-label="启动语音模式"], button[aria-label="开始语音对话"], button[aria-label="使用语音模式"]';
  const STREAMING='[data-is-streaming="true"], [data-streaming="true"], [data-message-status="streaming"], [data-message-status="in_progress"]';
  const EDITOR='#prompt-textarea, textarea[data-testid="prompt-textarea"], [contenteditable="true"][data-testid="prompt-textarea"], .ProseMirror[contenteditable="true"][role="textbox"], .ProseMirror[contenteditable="true"]';
  const SEND='button[data-testid="send-button"], button[aria-label="Send prompt" i], button[aria-label="Send message" i], button[aria-label="发送提示"], button[aria-label="发送消息"], button[aria-label="发送"]';
  const ATTACH='[data-testid="attachment-preview"], [data-testid*="attachment-chip" i], [data-testid*="file-preview" i], [data-testid*="upload-progress" i], [data-testid="remove-file-button"], button[aria-label*="Remove attachment" i], button[aria-label*="Remove file" i], button[aria-label*="移除附件"], button[aria-label*="删除附件"], button[aria-label*="移除文件"]';
  const ERROR=/rate limit|too many requests|temporarily (?:limited|restricted|unavailable)|usage limit|message limit|(?:reached|exceeded).{0,50}(?:limit|quota)|limit for (?:this|your)|临时限制|达到.{0,12}(?:上限|限制)|请求过多|用量限制/i;
  // Context-length exhaustion is different from model usage/rate limits.
  const USAGE=/rate limit|too many requests|temporarily (?:limited|restricted|unavailable)|usage limit|message limit|(?:message|usage|request|model) quota|limit for (?:this|your) model|临时限制|请求过多|用量限制|模型.{0,8}(?:使用|用量|次数).{0,8}(?:上限|限制)|消息次数/i;
  const CONTEXT=/(?:(?:maximum|max(?:imum)? allowed|length limit).{0,65}(?:length|conversation|chat|context)|(?:conversation|chat|context).{0,65}(?:maximum length|length limit|too long|full|exhausted|context window|limit on length)|(?:context window|context length).{0,40}(?:limit|exceeded|insufficient|full)|(?:maximum|exceeded).{0,30}context (?:window|length)|(?:对话|聊天|会话|上下文).{0,28}(?:最大长度|长度上限|长度限制|字数上限|过长|太长|已满|不足|耗尽|容量上限|(?:已)?达(?:到)?上限|空间不足)|(?:达到|超出|超过).{0,18}(?:对话|聊天|会话|上下文).{0,10}(?:长度|上限|限制)|(?:對話|聊天|會話|上下文).{0,28}(?:最大長度|長度上限|長度限制|過長|太長|已滿|不足|耗盡|(?:已)?達(?:到)?上限)|(?:会話|チャット|コンテキスト).{0,35}(?:最大長|上限|長すぎ|不足))/i;
  const NEW_CHAT=/(?:(?:start(?:ing)?|open(?:ing)?|create(?:ing)?|begin(?:ning)?).{0,30}(?:a\s+)?new (?:chat|conversation)|(?:开始|重新开始|开启|打开|新建|创建|另开|另起|发起|切换到).{0,12}(?:新(?:的)?(?:聊天|对话|会话)|一个(?:聊天|对话|会话))|(?:開始|重新開始|開啟|打開|新建|建立|另開).{0,12}(?:新(?:的)?(?:聊天|對話|會話)|一個(?:聊天|對話|會話))|(?:新建|创建|另开|另起|建立|另開|重新开始|重新開始)(?:一个|一個)?(?:聊天|对话|会话|對話|會話)|新しい(?:チャット|会話).{0,18}(?:開始|始め|開))/i;
  const NOTICE='[role="alert"], [role="status"], [data-testid*="error" i], [data-testid*="warning" i], [data-testid*="context-limit" i], [data-testid*="conversation-limit" i]';
  const FAILED=/something went wrong|error (?:generating|occurred|processing)|failed to generate|network error|unable to generate|generation failed|(?:message|request|response|connection|transmission).{0,24}(?:timed? out|timeout)|(?:did not|didn't|haven't|have not|could not|couldn't|no).{0,24}(?:receive|received|response).{0,24}(?:ChatGPT|response)|check (?:your |the )?(?:network|internet) connection|生成.{0,12}(?:出错|失败)|网络错误|出现错误|出了点问题|发生错误|回复中断|(?:消息|请求|回复|响应|传输|连接).{0,12}超时|未(?:能)?收到.{0,24}(?:回复|响应)|(?:检查|檢查).{0,8}(?:网络|網路|網絡).{0,4}(?:连接|連線|連接)|(?:訊息|訊息傳輸|請求|回覆|連線).{0,12}逾時/i;
  const RETRY=/^(?:retry|try again|retry response|重试|重新尝试|再试一次|重試|重新嘗試|再試行)$/i;
  const REPLY_UI='[hidden], [aria-hidden="true"], [role="status"], [role="alert"], [data-testid*="tool" i], [data-testid*="reasoning" i], [data-testid*="thinking" i], [data-message-type="tool"], [data-message-type="analysis"], details, summary, button, [data-cgm-ignore]';
  const PROGRESS_ONLY=/^(?:(?:正在(?:思考|生成|运行命令|搜索|处理|加载)|思考中|生成中|thinking|working|loading|generating|running(?: tools?)?)[.。…!\s]*|(?:thought for|worked for|thinking for|思考了?|用时)\s*[\d\s.:分秒钟小時小时hms]+)$/i;
  const SETTLE=2000, FALLBACK_SETTLE=4000, NATIVE_IDLE_SETTLE=8000, INITIAL_IDLE_SETTLE=8000, END_TIMEOUT=15000, ACK_TIMEOUT=20000, STAGE_TIMEOUT=15000, SEND_GAP=3000, MAX_UNANSWERED_GOALS=2;
  const all=(n,s)=>{try{return [...n.querySelectorAll(s)];}catch{return [];}};
  const visible=n=>{try{const r=n.getBoundingClientRect(),s=n.ownerDocument.defaultView.getComputedStyle(n);return n.isConnected&&r.width>0&&r.height>0&&s.display!=='none'&&s.visibility!=='hidden'&&!n.closest('[hidden], [aria-hidden="true"]');}catch{return false;}};
  const first=(n,s)=>all(n,s).find(visible)||null;
  const normalize=t=>String(t??'').replace(/\r\n?/g,'\n').replace(/\u00a0/g,' ').trim();
  function readEditor(n){
    if(!n)return '';if(typeof n.value==='string')return normalize(n.value);
    // ProseMirror paragraphs can render as double newlines in innerText; preserve logical lines.
    const children=[...(n.children||[])];if(children.length&&children.every(x=>x.tagName==='P')&&[...n.childNodes].every(x=>x.nodeType===1||!normalize(x.textContent)))return normalize(children.map(x=>x.innerText??x.textContent??'').join('\n'));
    return normalize(n.innerText??n.textContent??'');
  }
  const roleOf=n=>n?.getAttribute('data-turn')||n?.getAttribute('data-turn-role')||n?.getAttribute('data-message-author-role')||'';
  const textStamp=t=>{t=normalize(t);let h=2166136261;for(const c of t.slice(0,1024)+t.slice(-4096)){h^=c.charCodeAt(0);h=Math.imul(h,16777619);}return `${t.length}:${h>>>0}`;};
  function replyText(n){
    if(n?.matches?.(REPLY_UI))return '';
    if(!n?.childNodes?.length)return normalize(n?.textContent);
    return [...n.childNodes].map(c=>c.nodeType===3?c.textContent:c.nodeType===1?replyText(c):'').join(' ');
  }
  // Group the outer article and nested author markers as ONE logical turn. New
  // Pro layouts can have tool/analysis blocks and only an outer data-turn role.
  // Read the current main thread, not any sidebar, editor, or portal history.
  function readTurns(doc){
    const main=doc.querySelector('#main, main, [role="main"], [data-testid="chat-container"]')||doc;
    const ignore='[hidden], [aria-hidden="true"], [data-cgm-child-side], nav, aside, [role="dialog"], [role="menu"], [contenteditable="true"], pre, code, .markdown';
    const groups=new Map();
    for(const n of all(main,OUTER+', '+ROLE)){
      if(n.closest(ignore))continue;
      const outer=n.closest(OUTER),role=roleOf(outer||n);
      if(role!=='user'&&role!=='assistant')continue;
      if(outer&&roleOf(n)!==role)continue;
      const wrapper=outer||n.closest('[data-testid^="conversation-turn-"]')||n.closest('article');
      // A generic wrapper may contain both roles; group by role separately.
      const root=wrapper||n.closest(ROLE)||n;
      let pair=groups.get(root);if(!pair){pair=new Map();groups.set(root,pair);}
      let t=pair.get(role);if(!t){t={role,root,nodes:[]};pair.set(role,t);}
      if(n!==root&&n.matches(ROLE)&&!t.nodes.some(x=>x.contains(n)))t.nodes.push(n);
    }
    const turns=[];
    for(const pair of groups.values())for(const t of pair.values()){
      const body=t.nodes.length?t.nodes:[t.root];
      const get=k=>t.root.getAttribute(k)||'';
      const nativeId=get('data-turn-id')||get('data-message-id');
      const innerId=body.length===1?body[0].getAttribute('data-message-id'):'';
      const testId=get('data-testid'),order=/^conversation-turn-(\d+)$/.exec(testId)?.[1]??null;
      // Real message IDs take precedence; an indexed article is a useful
      // fallback for identical Goal text even when inner author IDs are absent.
      t.key=nativeId?`id:${nativeId}`:testId.startsWith('conversation-turn-')?`turn:${testId}`:innerId?`id:${innerId}`:t.root.id?`dom:${t.root.id}`:'';
      t.order=order===null?null:Number(order);t.bodyNodes=body;
      turns.push(t);
    }
    // Long conversations: only fingerprint the latest user and assistant.
    for(const role of ['user','assistant']){const t=turns.findLast(t=>t.role===role);if(t){
      // Prefer rendered answer prose: tool/analysis labels and timestamps can
      // keep changing after a Pro reply has finished. The final Markdown can
      // be a sibling of an empty inner author marker, inside the turn article.
      const prose=role==='assistant'?all(t.root,'.markdown').filter(n=>!n.closest('[hidden], [aria-hidden="true"], pre, code, [role="status"]')):[];
      const raw=prose.length?prose.map(n=>normalize(n.textContent)).join('\n'):t.bodyNodes.map(n=>normalize(n.textContent)).join('\n');
      t.body=!!normalize(raw);t.stamp=`${t.key}:${textStamp(raw)}`;
      if(role==='assistant'){
        const text=normalize((prose.length?prose:t.bodyNodes).filter(n=>!n.closest(REPLY_UI)).map(replyText).join(' '));
        t.substantive=!!text&&!PROGRESS_ONLY.test(text);
      }
    }}
    return turns;
  }
  const finalControl=t=>t?all(t.root,FINAL_ACTION).find(n=>visible(n)&&!n.closest('.markdown, pre, code, [role="menu"], [role="dialog"]')&&(!n.closest(OUTER+', '+ROLE)||roleOf(n.closest(OUTER+', '+ROLE))==='assistant'))||null:null;
  const turnFinal=t=>!!t&&(t.root.matches?.('[data-is-complete="true"], [data-message-status="complete"], [data-message-status="finished"]')||!!finalControl(t));

  function composer(doc){
    const matches=all(doc,EDITOR).filter(n=>visible(n)&&!n.closest('[data-message-author-role], [role="dialog"], [role="menu"]')&&(n.tagName==='TEXTAREA'||n.isContentEditable));
    // Multiple distinct editors are ambiguous; never guess which one to submit.
    const editors=matches.filter(n=>!matches.some(x=>x!==n&&x.contains(n)));
    if(editors.length!==1)return null;
    const editor=editors[0];const scope=editor.closest('form, #composer-background, [data-testid="composer"]')||editor.parentElement;
    const form=editor.closest('form')||scope;
    const buttons=all(form,SEND).filter(visible);
    // The native send control may be outside the editor's immediate form in an A/B variant.
    const send=buttons.length===1?buttons[0]:null;
    const attachments=all(form,ATTACH).some(visible)||all(form,'input[type="file"]').some(n=>n.files?.length)||all(form,'[aria-busy="true"]').some(visible)||all(form,'img').some(visible);
    return {editor,form,send,attachments,draft:readEditor(editor)};
  }
  function isContextExhaustion(text){const t=normalize(text).replace(/\s+/g,' ');return !!t&&t.length<=600&&!USAGE.test(t)&&CONTEXT.test(t);}
  function isContextNotice(text){const t=normalize(text).replace(/\s+/g,' ');return isContextExhaustion(t)&&NEW_CHAT.test(t);}
  const NOTICE_EXCLUDED='[data-message-author-role], nav, aside, [role="navigation"], [role="menu"], [contenteditable="true"], textarea, input, pre, code, .markdown, [data-cgm-ignore]';
  const NOTICE_TURN=TURN+', article';
  function noticeScope(doc){
    const main=doc.querySelector('#main, main, [role="main"], [data-testid="chat-container"]');
    const region=doc.querySelector('[data-cgm-child-region]');
    return region&&(!main||region.contains(main))?region:main;
  }
  // Native error cards can precede hundreds of composer/tool/portal nodes.
  // Anchor the search on the real action instead of a global DOM tail slice.
  function noticeCandidates(main,action){
    const result=new Set();
    for(const button of all(main,'button, a[href], [role="button"]')){
      if(!visible(button)||button.closest(NOTICE_EXCLUDED)||!action(button))continue;
      for(let n=button.parentElement,depth=0;n&&n!==main&&depth<8;n=n.parentElement,depth++)result.add(n);
    }
    for(const n of all(main,'div, p, span, section').slice(-300))result.add(n);
    return [...result];
  }
  const actionLabel=b=>normalize(b.innerText||b.textContent||b.getAttribute('aria-label'));
  function latestNoticeTurn(doc,fallback=null){
    const main=noticeScope(doc);
    // Native failures must also block the 0/0 idle fallback: a turn wrapper
    // can exist even when none of its user/assistant roles are recognizable.
    return main?all(main,NOTICE_TURN+', '+ROLE).findLast(n=>n===fallback||(visible(n)&&!n.closest(NOTICE_EXCLUDED)&&!n.parentElement?.closest(NOTICE_TURN)))||fallback:fallback;
  }
  function currentNotice(n,latest){const turn=n.closest(NOTICE_TURN+', [data-message-author-role]');return !turn||!!latest&&(turn===latest||latest.contains(turn));}
  // Native failure cards can be siblings of the message body INSIDE its turn.
  // Keep the outer turn distinct from authored prose, and accept only the latest
  // turn's UI. Plain cards inside a turn also need a usable new-chat action.
  function contextNotice(doc,user,assistant,currentTurn=null){
    const main=noticeScope(doc);if(!main)return false;
    const safe=n=>visible(n)&&!n.closest(NOTICE_EXCLUDED)&&!n.querySelector('[data-message-author-role], .markdown, pre, code, [contenteditable="true"], textarea, input, nav, aside');
    const latest=currentTurn||latestNoticeTurn(doc,assistant||user);
    const newChatAction=n=>all(n,'button, a[href], [role="button"]').some(b=>visible(b)&&!b.disabled&&b.getAttribute('aria-disabled')!=='true'&&!b.closest(NOTICE_EXCLUDED)&&NEW_CHAT.test(normalize(b.innerText||b.textContent||b.getAttribute('aria-label'))));
    for(const n of all(doc,NOTICE)){
      if(!isContextNotice(n.textContent)||!safe(n)||!currentNotice(n,latest))continue;
      if(isContextNotice(n.innerText||n.textContent))return true;
    }
    for(const n of noticeCandidates(main,b=>NEW_CHAT.test(actionLabel(b)))){
      if(!isContextNotice(n.textContent)||!safe(n)||!currentNotice(n,latest))continue;
      if(n.closest(NOTICE_TURN)&&!newChatAction(n))continue;
      if(isContextNotice(n.innerText||n.textContent))return true;
    }
    return false;
  }
  function failureNotice(doc,latest){
    const main=noticeScope(doc);if(!main)return false;
    const safe=n=>visible(n)&&!n.closest(NOTICE_EXCLUDED)&&!n.querySelector(NOTICE_TURN+', [data-message-author-role], .markdown, pre, code, [contenteditable="true"], textarea, input, nav, aside');
    const failed=n=>{const text=normalize(n.innerText||n.textContent);return text.length<=600&&FAILED.test(text);};
    for(const n of all(main,NOTICE))if(safe(n)&&currentNotice(n,latest)&&failed(n))return true;
    // Plain native failure cards need both actual failure wording and a retry
    // action. A successful answer's ordinary Regenerate button is not a fault.
    for(const n of noticeCandidates(main,b=>RETRY.test(actionLabel(b)))){
      if(!safe(n)||!currentNotice(n,latest)||!failed(n))continue;
      if(all(n,'button, a[href], [role="button"]').some(b=>visible(b)&&!b.closest(NOTICE_EXCLUDED)&&RETRY.test(actionLabel(b))))return true;
    }
    return false;
  }
  function sample(doc){
    if(!doc?.documentElement)return null;
    const c=composer(doc),stop=first(doc,STOP),nativeStop=!!(c&&first(c.form,STOP));
    const turns=readTurns(doc),u=turns.findLast(t=>t.role==='user'),a=turns.findLast(t=>t.role==='assistant');
    const user=u?.root,assistant=a?.root;
    const tail=turns.at(-1)===a&&!!a;
    const answer=!!(tail&&u&&a.body);
    const turn=a?.root;
    const streaming=!!(turn&&(turn.matches?.(STREAMING)||first(turn,STREAMING)));
    const running=!!stop||streaming;
    const finalAction=!!(tail&&a.body&&turnFinal(a));
    const replyControl=tail?finalControl(a):null;
    const voiceIdle=!!(c&&first(c.form,VOICE_IDLE));
    const latestNotice=latestNoticeTurn(doc,turns.at(-1)?.root);
    let blocked=contextNotice(doc,user,assistant,latestNotice)?'context':failureNotice(doc,latestNotice)?'error':'';
    for(const n of all(doc,NOTICE)){
      if(!visible(n)||n.closest('.markdown, pre, code, [data-message-author-role="user"], nav, aside, [role="navigation"], [role="menu"], textarea, [contenteditable="true"], [data-cgm-ignore]'))continue;
      const t=normalize(n.innerText||n.textContent);if(!t||t.length>1200)continue;
      if(!currentNotice(n,latestNotice))continue;
      // A native banner can put the warning in an alert and "Start a new chat"
      // in a sibling button. Once their safe container proves context exhaustion,
      // do not reinterpret its warning-only child as a model usage limit.
      if(isContextNotice(t)||(blocked==='context'&&isContextExhaustion(t)))continue;
      if(USAGE.test(t)||(n.matches('[role="alert"], [data-testid*="error" i]')&&ERROR.test(t))){blocked='limit';break;}if(n.matches('[role="alert"], [data-testid*="error" i]')&&FAILED.test(t))blocked='error';
    }
    // A plain Retry/Regenerate action can belong to a successful reply.
    // Only a visible native error/alert with actual failure text is blocking.
    const modal=!!first(doc,'[role="dialog"], [aria-modal="true"], [role="menu"], [data-testid="edit-message-submit-button"], [data-testid="cancel-edit-button"], [data-testid="message-edit-form"]');
    const editorOK=!!c&&!c.editor.disabled&&!c.editor.readOnly&&c.editor.getAttribute('aria-disabled')!=='true';
    const editors=all(doc,EDITOR).filter(n=>visible(n)&&!n.closest('[data-message-author-role], [role="dialog"], [role="menu"]')&&(n.tagName==='TEXTAREA'||n.isContentEditable));
    const migrationSafe=!running&&!modal&&!editors.some(n=>readEditor(n))&&(!editors.length||!!c)&&!c?.attachments&&!all(doc,ATTACH).some(n=>visible(n)&&!n.closest('[data-message-author-role]'));
    return {pageDoc:doc,pagePath:doc.location?.pathname||'',running,nativeStop,streaming,assistantRoot:a?.root||null,userRoot:u?.root||null,replyControl,user:u?.stamp||'',assistant:a?.stamp||'',userKey:u?.key||'',assistantKey:a?.key||'',userOrder:u?.order??null,assistantOrder:a?.order??null,userCount:turns.filter(t=>t.role==='user').length,assistantCount:turns.filter(t=>t.role==='assistant').length,tailAssistant:!!tail,assistantBody:!!a?.body,assistantSubstantive:!!a?.substantive,finalAction,voiceIdle,hasAnswer:answer,blocked,migrationSafe,contextSafe:editorOK&&!modal&&!c.attachments,
      idleSafe:editorOK&&!modal&&!c.attachments&&!c.draft&&!running&&!blocked,draft:c?.draft||'',composer:c};
  }
  function replaceDraft(doc,editor,text,expected){
    if(!editor?.isConnected||readEditor(editor)!==expected)return false;
    try{
      const win=doc.defaultView;
      if(editor.tagName==='TEXTAREA')Object.getOwnPropertyDescriptor(win.HTMLTextAreaElement.prototype,'value').set.call(editor,text);
      else if(editor.isContentEditable){
        // Do not focus a background iframe. Only replace the expected draft.
        // Native ProseMirror observes the DOM mutation and receives the input event.
        const fragment=doc.createDocumentFragment();
        for(const line of text.split('\n')){const p=doc.createElement('p');if(line)p.textContent=line;else p.append(doc.createElement('br'));fragment.append(p);}
        editor.replaceChildren(fragment);
      }else return false;
      editor.dispatchEvent(new win.InputEvent('input',{bubbles:true,composed:true,inputType:text?'insertText':'deleteContentBackward',data:text||null}));
      return true;
    }catch{return false;}
  }
  function writeDraft(doc,editor,text){return replaceDraft(doc,editor,text,'');}
  // Call only while retaining the unsent staging job. Trusted user interaction
  // relinquishes that ownership in content.js, even if the text is unchanged.
  function clearDraft(doc,editor,expectedText){const expected=normalize(expectedText);return !!expected&&editor?.ownerDocument===doc&&replaceDraft(doc,editor,'',expected);}
  // Staging a draft naturally replaces the idle voice button with Send.
  // Only compare completion controls while settling, not in stageDecision.
  const latestSame=(a,b,role)=>{
    if(a[role]!==b[role]||a[role+'Key']!==b[role+'Key'])return false;
    if(a[role+'Root']&&b[role+'Root']&&a[role+'Root']!==b[role+'Root']&&b[role+'Root'].isConnected)return false;
    // Do not reset the timer if older virtualized history mounts/unmounts
    // while the identifiable latest turn and its final body stay unchanged.
    return !!(a[role+'Key']||a[role+'Root']&&a[role+'Root']===b[role+'Root'])||a[role+'Count']===b[role+'Count'];
  };
  const same=(a,b)=>!!a&&!!b&&latestSame(a,b,'user')&&latestSame(a,b,'assistant')&&a.tailAssistant===b.tailAssistant;
  const stableSame=(a,b)=>same(a,b)&&a.finalAction===b.finalAction&&a.voiceIdle===b.voiceIdle;
  function advanced(s,b,role){
    if(!s?.[role]||!b)return false;
    const key=s[role+'Key'],old=b[role+'Key'],order=s[role+'Order'],oldOrder=b[role+'Order'];
    // Ignore a virtualized/older turn reappearing or a changed count with the
    // exact same ID. Numeric conversation-turn positions must advance.
    if(Number.isInteger(order)&&Number.isInteger(oldOrder)&&order!==oldOrder)return order>oldOrder;
    if(key&&old)return key!==old;
    return Number.isInteger(s[role+'Count'])&&Number.isInteger(b[role+'Count'])&&s[role+'Count']>b[role+'Count'];
  }
  const newTurn=(s,b)=>!!s.user&&(s.user!==b?.user||advanced(s,b,'user'));
  // A Pro turn can expose its full answer text before its native final
  // toolbar appears. Preserve the unfinished-turn witness independently of
  // the text fingerprint; a tool/activity node or stale old toolbar is not
  // enough. No timeout by itself authorizes another send.
  const nativeTerminal=s=>!!(s?.tailAssistant&&s.assistantBody&&s.assistantSubstantive!==false&&s.finalAction&&s.voiceIdle&&!s.running);
  function unfinishedWitness(s,b){
    if(!s?.nativeStop||!s.tailAssistant||s.finalAction||!s.assistant||!b)return null;
    if(!advanced(s,b,'assistant')&&!newTurn(s,b)&&b.finalAction!==false&&!(s.assistantRoot&&b.assistantRoot&&s.assistantRoot!==b.assistantRoot&&b.assistantRoot.isConnected))return null;
    return {root:s.assistantRoot,key:s.assistantKey,order:s.assistantOrder};
  }
  function matchesWitness(s,w){if(!w||w.root&&s.assistantRoot&&w.root!==s.assistantRoot&&w.root.isConnected)return false;return !!(w.root&&w.root===s.assistantRoot||w.key&&w.key===s.assistantKey||Number.isInteger(w.order)&&w.order===s.assistantOrder);}
  // The live 6 Pro layout can expose neither author markers nor voice/final
  // controls, while the real native composer Stop is reliably observable.
  // This strictly scoped fallback requires a Stop witnessed in this very
  // cycle/document/route, then a safe idle composer. A timeout alone, a
  // generic streaming marker, or an existing history page cannot arm it.
  const unknownTurns=s=>!!s&&s.userCount===0&&s.assistantCount===0&&!s.user&&!s.assistant;
  const samePage=(a,b)=>!!a&&!!b&&!!a.pageDoc&&a.pageDoc===b.pageDoc&&a.pagePath===b.pagePath;
  // Explicit first-time Goal activation may encounter an already-finished
  // history whose turn/toolbar/voice selectors are all unknown. This is a
  // one-use initial-send permission, never evidence for a submitted reply.
  function initialIdleEvidence(s,source){
    return !!(samePage(s,source)&&unknownTurns(source)&&unknownTurns(s)&&s.running===false&&s.nativeStop===false&&s.streaming===false&&
      !s.blocked&&s.contextSafe===true&&s.idleSafe===true&&s.composer?.editor&&!s.composer.attachments&&!s.draft);
  }
  function nativeIdleEvidence(s,b,observedRunning,nativeObserved,nativeSource){
    return !!(observedRunning&&nativeObserved&&nativeSource?.nativeStop===true&&nativeSource.running===true&&
      samePage(s,nativeSource)&&unknownTurns(nativeSource)&&unknownTurns(s)&&b&&!b.user&&!b.assistant&&
      s.nativeStop===false&&s.running===false&&s.streaming===false&&!s.blocked&&s.contextSafe===true&&s.idleSafe===true&&
      s.composer?.editor&&!s.composer.attachments&&!s.draft);
  }
  function answerEvidence(s,b,observedRunning=false,witness=null,nativeObserved=false,nativeSource=null){
    if(nativeIdleEvidence(s,b,observedRunning,nativeObserved,nativeSource))return 'native-stop-idle';
    if(!b||!s.assistant||s.assistantSubstantive===false)return '';
    if(Number.isInteger(s.assistantOrder)&&Number.isInteger(b.assistantOrder)&&s.assistantOrder<b.assistantOrder)return '';
    const changed=s.assistant!==b.assistant,advance=advanced(s,b,'assistant');
    // Positive native completion evidence for the same rendered text / reused
    // turn ID. Only after an observed generation, or an independently new
    // assistant; never resume merely because an old toolbar is visible.
    if(nativeTerminal(s)&&observedRunning&&(matchesWitness(s,witness)||nativeObserved&&s.hasAnswer&&newTurn(s,b)))return 'native-completion';
    if(!changed&&!advance)return '';
    // Standard path: the latest user has a following, changed assistant reply.
    if(s.hasAnswer&&(newTurn(s,b)||observedRunning)){
      if(s.finalAction||s.finalAction===undefined||(observedRunning&&s.nativeStop===undefined))return 'paired';
      if(s.voiceIdle&&s.idleSafe)return 'idle-voice';
      // With DOM samples and a missed Stop transition, do not mistake the
      // first paragraph of a streaming response for a completed response.
    }
    // Repeated Goal / virtualized user: an independently NEW assistant turn
    // with native completion controls, or an idle voice composer, is evidence.
    // Do not accept an old assistant answer just because its text was edited.
    if(s.tailAssistant&&s.assistantBody&&advance){
      if(s.finalAction)return 'final-action';
      if(s.voiceIdle&&s.idleSafe)return 'idle-voice';
    }
    return '';
  }
  const canSettle=s=>!s.running&&!s.blocked&&s.contextSafe!==false;
  // Enabling Goal is not itself evidence that the current reply has finished.
  // A blank existing /c/ route can also mean unrecognized or loading history.
  const blankChat=s=>!!(s&&!s.running&&!s.blocked&&unknownTurns(s)&&s.pagePath&&!/\/c\/[^/]+/.test(s.pagePath));
  const completedReply=s=>!!(s&&!s.running&&!s.blocked&&s.assistantSubstantive!==false&&(s.tailAssistant&&s.assistantBody&&s.finalAction||s.hasAnswer&&s.finalAction===undefined));
  function diagnostics(s,b,phase,observedRunning,witness=null,nativeObserved=false,nativeSource=null,evidence=null){
    if(!s)return '尚未读取会话 DOM';
    return [`状态: ${phase}`,`已识别用户/助手轮次: ${s.userCount??'?'}/${s.assistantCount??'?'}`,`用户更新: ${newTurn(s,b)?'是':'否'}`,`助手更新: ${s.assistant!==b?.assistant?'是':'否'}`,`助手轮次新增: ${advanced(s,b,'assistant')?'是':'否'}`,`最新轮次为助手: ${s.tailAssistant?'是':'否'}`,`回复操作栏: ${s.finalAction?'是':'否'}`,`语音空闲按钮: ${s.voiceIdle?'是':'否'}`,`生成中: ${s.running?'是':'否'}`,`曾观察到生成: ${observedRunning?'是':'否'}`,`输入框可用: ${s.idleSafe?'是':'否'}`,`识别到输入框: ${s.composer?'是':'否'}`,`有草稿: ${s.draft?'是':'否'}`,`原生停止按钮: ${s.nativeStop?'是':'否'}`,`本轮曾观察到原生停止按钮: ${nativeObserved?'是':'否'}`,`残留流式标记: ${s.streaming?'是':'否'}`,`识别当前未完成轮次: ${witness?'是':'否'}`,`发送环境安全: ${s.contextSafe?'是':'否'}`,`附件或上传状态: ${s.composer?.attachments?'是':'否'}`,`本轮 Stop 与当前页面一致: ${samePage(s,nativeSource)?'是':'否'}`,`完成证据: ${(evidence??answerEvidence(s,b,observedRunning,witness,nativeObserved,nativeSource))||'无'}`].join('\n');
  }
  // A transient editor remount or disabled send button is not an automation failure.
  // Never click unless this exact staged message is still present, on the same turn.
  function stageDecision(job,s,now){
    if(s?.blocked)return 'blocked';
    if(s&&(s.running||!same(s,job.base)||(job.base?.pageDoc&&!samePage(s,job.base))))return 'changed';
    if(s?.draft&&s.draft!==job.text)return 'draft-changed';
    if(s?.contextSafe&&s.draft===job.text&&s.composer?.send&&!s.composer.send.disabled&&s.composer.send.getAttribute('aria-disabled')!=='true')return 'click';
    return now>=job.deadline?'timeout':'wait';
  }
  class AutoCycle{
    constructor(){this.mode='off';this.goal='';this.last=null;this.lastIdle=null;this.phase='idle';this.reason='';this.base=null;this.stable=null;this.since=0;this.deadline=0;this.direct=false;this.count=0;this.observedRunning=false;this.witness=null;this.nativeObserved=false;this.nativeSource=null;this.contextSince=null;this.rolloverPrevious=null;this.rollovers=0;this.freshPending=false;this.initialPending=false;this.initialIdleSource=null;this.fault='';this.faultSource=null;this.noReplyCount=0;this.replyBase=null;}
    stop(reason=''){this.mode='off';this.phase=this.fault?'blocked':'idle';this.reason=this.fault||reason;this.base=null;this.stable=null;this.direct=false;this.goal='';this.observedRunning=false;this.witness=null;this.nativeObserved=false;this.nativeSource=null;this.contextSince=null;this.rolloverPrevious=null;this.freshPending=false;this.initialPending=false;this.initialIdleSource=null;}
    // Clearing this latch requires a fresh document in content.js. Ordinary
    // stop, edit, pause/resume and mode switches retain the unanswered budget.
    resetReplyBudget(){this.noReplyCount=0;this.replyBase=null;}
    reset(){this.fault='';this.faultSource=null;this.resetReplyBudget();this.stop();this.last=null;this.lastIdle=null;this.count=0;}
    block(detail){this.stop();this.fault=`会话异常，需要刷新 · ${detail}`;this.faultSource=this.last;this.phase='blocked';this.reason=this.fault;return false;}
    verifyReply(s){
      if(!this.replyBase||!this.noReplyCount||!s||s.running||s.blocked||s.assistantSubstantive===false)return false;
      if(this.replyBase.pageDoc&&s.pageDoc&&this.replyBase.pageDoc!==s.pageDoc)return false;
      const evidence=answerEvidence(s,this.replyBase,this.observedRunning,this.witness,this.nativeObserved,this.nativeSource);
      if(!evidence||evidence==='native-stop-idle')return false;
      // A stale assistant body re-rendering after submission is not a reply.
      const b=this.replyBase;
      // A new user bubble or a transient Stop cannot turn an unchanged old
      // assistant into a verified reply and reset the unanswered budget.
      const changed=s.assistant!==b.assistant;
      const sameKey=!!(s.assistantKey&&b.assistantKey&&s.assistantKey===b.assistantKey);
      const freshIdentity=advanced(s,b,'assistant');
      const distinctRoot=!!(s.assistantRoot&&b.assistantRoot&&s.assistantRoot!==b.assistantRoot&&b.assistantRoot.isConnected);
      // Identical answers can be legitimate when the old and new native
      // turn roots coexist, or the native turn identity has advanced.
      if(sameKey||(!changed&&!freshIdentity&&!distinctRoot))return false;
      if(!freshIdentity&&!distinctRoot&&!matchesWitness(s,this.witness)&&!(newTurn(s,b)&&(!s.assistantKey||!b.assistantKey)))return false;
      this.noReplyCount=0;this.replyBase=null;return true;
    }
    replyBudget(s){this.verifyReply(s);return this.noReplyCount<MAX_UNANSWERED_GOALS||this.block(`连续 ${this.noReplyCount} 次提交未确认有效回复，已阻塞自动发送`);}
    enable(mode,goal='',now=Date.now()){
      if(this.fault)return false;
      if(mode!=='continue'&&mode!=='goal')return false;
      goal=normalize(goal);if(mode==='goal'&&!goal)return false;
      // Editing changes the next message, not the lifecycle of the reply that
      // is already pending. Preserve its baseline, completion witnesses,
      // settling clock, counters and any authorized new-chat navigation.
      if(mode==='goal'&&this.mode!=='off'&&(this.mode==='goal'||this.phase!=='idle')){this.mode='goal';this.goal=goal;return true;}
      this.mode=mode;this.goal=mode==='goal'?goal:'';this.reason='';this.base=null;this.stable=null;this.direct=false;this.count=0;this.observedRunning=false;this.witness=null;this.nativeObserved=false;this.nativeSource=null;this.contextSince=null;this.rolloverPrevious=null;this.rollovers=0;this.freshPending=false;this.initialPending=false;this.initialIdleSource=null;
      if(this.last?.blocked==='context'&&mode==='goal'){this.phase='idle';return true;}
      if(this.last?.blocked){if(this.last.blocked==='error')return this.block('页面提示回复失败或网络异常');this.stop('页面存在错误或限制');return false;}
      if(this.last?.running){this.phase='generating';this.base=this.lastIdle||{user:'',assistant:''};this.observedRunning=true;this.witness=unfinishedWitness(this.last,this.base);this.nativeObserved=!!this.last.nativeStop;this.nativeSource=this.nativeObserved?this.last:null;}
      else if(this.last?.user&&!this.last.hasAnswer){this.phase='awaiting';this.base={...this.last,user:''};this.deadline=now+ACK_TIMEOUT;}
      else if(mode==='goal'&&(blankChat(this.last)||completedReply(this.last))){this.phase='ready';this.direct=true;this.stable=this.last;this.since=now;}
      else if(mode==='goal'){
        this.phase='awaiting';this.base=this.last;this.initialPending=true;this.deadline=now+ACK_TIMEOUT;
        this.initialIdleSource=unknownTurns(this.last)?this.last:null;
        if(initialIdleEvidence(this.last,this.initialIdleSource))this.beginSettling(this.last,now);
      }
      else this.phase='idle';
      return true;
    }
    // Keep the user's opt-in and Goal; do not retry an ambiguous submission.
    // A subsequent genuine new turn (e.g. manually sending a retained draft) can re-arm the cycle.
    waitForTurn(reason='',base=this.last,now=Date.now()){
      if(this.mode==='off'||this.fault)return;
      this.phase='awaiting';this.base=base;this.stable=null;this.direct=false;this.observedRunning=false;this.witness=null;this.nativeObserved=false;this.nativeSource=null;this.initialPending=false;this.initialIdleSource=null;this.deadline=now+ACK_TIMEOUT;this.reason=reason;
    }
    sampleUnavailable(now=Date.now()){
      // A gap with no readable DOM is not continuous safe idle. Keep the
      // user's initial opt-in, but restart its interval when sampling resumes.
      if(this.initialPending&&this.initialIdleSource&&['awaiting','settling','ready'].includes(this.phase)){
        this.phase='awaiting';this.stable=null;this.since=now;this.direct=false;this.deadline=now+ACK_TIMEOUT;this.reason='Goal 已保存，等待会话加载';
      }
    }
    // Only content.js may release a claim, after retracting its exact owned
    // unsent draft and verifying that the current turn has not changed.
    releaseClaim(){if(this.phase!=='claimed')return false;this.phase='ready';return true;}
    completionEvidence(s){
      const evidence=answerEvidence(s,this.base,this.observedRunning,this.witness,this.nativeObserved,this.nativeSource);if(evidence)return evidence;
      // On first enable, a reply may already have its final prose but no Stop
      // or completion toolbar yet. The later toolbar can finish that same
      // reply; it must never re-arm an already submitted Goal after an edit.
      if(this.initialPending&&completedReply(s)&&(!this.base?.pageDoc||samePage(s,this.base))&&!(Number.isInteger(s.assistantOrder)&&Number.isInteger(this.base?.assistantOrder)&&s.assistantOrder<this.base.assistantOrder))return 'initial-completion';
      if(this.initialPending&&!this.observedRunning&&initialIdleEvidence(s,this.initialIdleSource))return 'initial-idle';
      return '';
    }
    // Keep opt-in intact while a native context-exhaustion notice is present.
    // Only a stable, safe notice on an existing chat may schedule a new one.
    rolloverReady(now=Date.now()){return this.mode==='goal'&&this.phase!=='rolling'&&!this.freshPending&&this.last?.blocked==='context'&&this.last.migrationSafe===true&&this.contextSince!==null&&now-this.contextSince>=SETTLE;}
    beginRollover(now=Date.now()){
      if(!this.rolloverReady(now))return false;
      this.rolloverPrevious=this.phase;this.phase='rolling';this.contextSince=null;this.reason='上下文耗尽，等待新聊天';return true;
    }
    cancelRollover(){
      if(this.mode!=='goal'||this.phase!=='rolling')return false;
      this.phase=this.rolloverPrevious==='claimed'?'awaiting':(this.rolloverPrevious||'idle');this.rolloverPrevious=null;this.contextSince=null;this.reason='迁移取消，等待安全状态';return true;
    }
    finishRollover(s,now=Date.now()){
      if(this.mode!=='goal'||this.phase!=='rolling'||!s?.idleSafe||s.blocked||s.running||s.user||s.assistant)return false;
      this.last=s;this.lastIdle=s;this.base=null;this.stable=s;this.since=now;this.deadline=0;this.direct=true;this.phase='ready';this.reason='';this.observedRunning=false;this.witness=null;this.nativeObserved=false;this.nativeSource=null;this.contextSince=null;this.rolloverPrevious=null;this.rollovers++;this.freshPending=true;this.initialPending=false;this.initialIdleSource=null;return true;
    }
    beginSettling(s,now){this.phase='settling';this.stable=s;this.since=now;this.deadline=now+END_TIMEOUT;this.reason='';}
    observe(s,now=Date.now()){
      if(!s){this.sampleUnavailable(now);return;}
      const prev=this.last;this.last=s;if(!s.running)this.lastIdle=s;
      if(this.mode==='off'||this.fault)return;
      // Once a reply is actually seen, or navigation changes its document or
      // route, the initial unknown-history shortcut must never be recreated by
      // editing Goal or by those reply markers later disappearing.
      if(this.initialIdleSource&&(!samePage(s,this.initialIdleSource)||!unknownTurns(s)||s.running)){
        this.initialIdleSource=null;
        if(this.phase==='ready'){this.phase='awaiting';this.stable=null;this.direct=false;this.deadline=now+ACK_TIMEOUT;this.reason='Goal 已保存，等待当前会话确认';}
      }
      // An initial unsent Goal can follow a remounted unfinished reply on the
      // same route. Start from evidence in that new document; a completed
      // history snapshot alone must not inherit the previous document's Stop.
      if(this.initialPending&&this.base?.pageDoc&&s.pageDoc&&this.base.pageDoc!==s.pageDoc&&this.base.pagePath===s.pagePath&&
        (s.running||s.assistant&&s.tailAssistant&&!s.finalAction||s.user&&!s.hasAnswer)){
        this.base=s;this.phase='awaiting';this.stable=null;this.direct=false;this.observedRunning=false;this.witness=null;this.nativeObserved=false;this.nativeSource=null;this.deadline=now+ACK_TIMEOUT;this.reason='';
      }
      // Do not carry a native Stop across document replacement. A reload is
      // not a completion transition, even if its new composer is empty.
      if(this.nativeSource?.pageDoc&&s.pageDoc&&this.nativeSource.pageDoc!==s.pageDoc){
        this.waitForTurn('页面已重载，等待本轮回复确认',this.base||prev,now);
      }
      if(s.blocked==='context'&&this.mode==='goal'){
        if(this.freshPending){this.stop('新聊天尚未成功回复，再次提示上下文耗尽；已停止');return;}
        if(this.phase==='rolling')return;
        if(this.initialIdleSource&&this.phase==='ready')this.beginSettling(s,now);
        if(s.migrationSafe===true)this.contextSince??=now;else this.contextSince=null;
        this.reason=s.migrationSafe?'上下文耗尽，确认后续接新聊天':'上下文耗尽；等待生成停止、清空草稿或关闭弹窗';return;
      }
      if(s.blocked){if(s.blocked==='error')this.block('页面提示回复失败或网络异常');else this.stop(s.blocked==='limit'?'临时限制，自动发送已停止':'上下文耗尽，继续模式已停止');return;}
      this.contextSince=null;
      if(this.phase==='rolling')return;
      if(this.initialPending&&!this.base){
        this.base=s;
        if(blankChat(s)||completedReply(s)){this.phase='ready';this.direct=true;this.stable=s;this.since=now;this.reason='';return;}
        this.initialIdleSource=unknownTurns(s)&&!s.running?s:null;
      }
      if(s.running){
        if(!['generating','settling','awaiting'].includes(this.phase)){this.base=prev&&!prev.running?prev:(this.lastIdle||{user:'',assistant:''});this.observedRunning=false;this.witness=null;this.nativeObserved=false;this.nativeSource=null;}
        this.phase='generating';this.direct=false;this.stable=null;this.observedRunning=true;this.witness=unfinishedWitness(s,this.base)||this.witness;this.nativeObserved ||= !!s.nativeStop;if(s.nativeStop)this.nativeSource=s;this.reason='';return;
      }
      if(this.phase==='awaiting'){
        // Even a whole generation between two heartbeat samples is observable via turn IDs.
        if(this.completionEvidence(s))this.beginSettling(s,now);
        else{if(now>=this.deadline&&!this.reason)this.reason=this.initialPending?'Goal 已保存，等待首次发送条件':'等待新回复确认（不重复发送）';return;}
      }else if(this.phase==='generating')this.beginSettling(s,now);
      else if(this.phase==='idle'&&prev&&newTurn(s,prev)){
        this.base=prev;this.observedRunning=false;this.witness=null;this.nativeObserved=false;this.nativeSource=null;this.beginSettling(s,now);
      }else if(this.phase==='ready'&&!this.direct&&(!stableSame(s,this.stable)||(this.nativeSource&&unknownTurns(this.stable)&&(!nativeIdleEvidence(s,this.base,this.observedRunning,this.nativeObserved,this.nativeSource)))||(this.initialIdleSource&&(!initialIdleEvidence(s,this.initialIdleSource)||s.composer?.editor!==this.stable?.composer?.editor)))){
        // Text or controls can change after the stop button disappears. Re-settle, do not disarm.
        if(newTurn(s,this.stable)){this.base=this.stable;this.observedRunning=false;this.witness=null;this.nativeObserved=false;this.nativeSource=null;}
        this.beginSettling(s,now);
      }else if(this.phase==='ready'&&this.direct&&prev&&newTurn(s,prev)){
        this.base=prev;this.direct=false;this.observedRunning=false;this.witness=null;this.nativeObserved=false;this.nativeSource=null;this.beginSettling(s,now);
      }
      if(this.phase==='settling'){
        if(!stableSame(s,this.stable)||!canSettle(s)||(prev&&!canSettle(prev))){this.stable=s;this.since=now;}
        const evidence=this.completionEvidence(s);
        // If the safe idle signal was interrupted by a draft, modal, editor
        // remount or another busy sample, restart the full fallback interval.
        if(evidence==='native-stop-idle'&&!nativeIdleEvidence(prev,this.base,this.observedRunning,this.nativeObserved,this.nativeSource))this.since=now;
        if(evidence==='initial-idle'&&(!initialIdleEvidence(prev,this.initialIdleSource)||s.composer?.editor!==prev?.composer?.editor))this.since=now;
        const settle=evidence==='initial-idle'?INITIAL_IDLE_SETTLE:evidence==='native-stop-idle'?NATIVE_IDLE_SETTLE:['idle-voice','native-completion','initial-completion'].includes(evidence)?FALLBACK_SETTLE:SETTLE;
        if(evidence&&canSettle(s)&&now-this.since>=settle){if(!this.replyBudget(s))return;this.phase='ready';this.stable=s;this.direct=false;this.reason='';this.freshPending=false;}
        else if(evidence==='native-stop-idle')this.reason=`原生 Stop 已结束 · 空闲确认 ${Math.max(0,Math.ceil((settle-now+this.since)/1000))}s`;
        else if(evidence==='initial-idle')this.reason=`首次 Goal · 空闲确认 ${Math.max(0,Math.ceil((settle-now+this.since)/1000))}s`;
        else if(now>=this.deadline)this.reason=!evidence?'等待完成证据（Goal/继续保持开启）':!canSettle(s)?'回复已识别，等待输入框恢复':'回复已识别，等待稳定';
      }
    }
    canConfirm(){return !this.fault&&this.mode!=='off'&&['settling','awaiting'].includes(this.phase)&&this.last?.idleSafe&&!this.last.running&&!this.last.blocked&&!!(this.last.assistantSubstantive!==false&&(this.last.finalAction||this.last.voiceIdle)||nativeIdleEvidence(this.last,this.base,this.observedRunning,this.nativeObserved,this.nativeSource));}
    confirmCompleted(now=Date.now()){
      if(!this.canConfirm()||!this.replyBudget(this.last))return false;
      this.phase='ready';this.direct=false;this.stable=this.last;this.since=now;this.reason='';this.freshPending=false;return true;
    }
    claim(){if(this.fault||this.mode==='off'||this.phase!=='ready'||!this.last?.idleSafe||!this.replyBudget(this.last))return null;this.phase='claimed';return this.mode==='goal'?this.goal:'继续';}
    sent(now=Date.now()){if(this.fault||this.phase!=='claimed'||!this.replyBudget(this.last))return false;this.replyBase=this.last;this.waitForTurn('',this.last,now);this.count++;this.noReplyCount++;return true;}
    diagnostics(){return diagnostics(this.last,this.base,this.phase,this.observedRunning,this.witness,this.nativeObserved,this.nativeSource,this.last?this.completionEvidence(this.last):'')+`\n识别到有效助手正文: ${this.last?.assistantSubstantive?'是':'否'}\n连续未确认有效回复: ${this.noReplyCount}/${MAX_UNANSWERED_GOALS}\n异常阻塞: ${this.fault||'无'}\n首次 Goal 待确认: ${this.initialPending?'是':'否'}\n首次空闲确认许可: ${this.initialIdleSource?'是':'否'}\n已提交次数: ${this.count}`;}
    status(){if(this.fault)return this.fault;if(this.mode==='off')return this.reason||'自动发送关闭';if(this.last?.blocked==='context'&&this.phase!=='rolling')return this.reason||'上下文耗尽';switch(this.phase){case 'rolling':return '上下文耗尽，续接新聊天…';case 'generating':return '等待本轮生成完成';case 'settling':return this.reason||'确认回复完成…';case 'ready':return this.last?.idleSafe?'等待自动发送':'等待空闲输入框（保留草稿）';case 'claimed':return '准备发送…';case 'awaiting':return this.reason||(this.initialPending?'Goal 已保存，等待本轮回复完成':'已发送，等待生成确认');default:return '等待下一次生成';}}
  }
  const api={STOP,EDITOR,SEND,ATTACH,SETTLE,FALLBACK_SETTLE,NATIVE_IDLE_SETTLE,INITIAL_IDLE_SETTLE,END_TIMEOUT,ACK_TIMEOUT,STAGE_TIMEOUT,SEND_GAP,MAX_UNANSWERED_GOALS,AutoCycle,normalize,readEditor,composer,sample,writeDraft,clearDraft,same,stageDecision,isContextNotice,contextNotice,readTurns,answerEvidence,diagnostics};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;else globalThis.CGMAuto=api;
})();
