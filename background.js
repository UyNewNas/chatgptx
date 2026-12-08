'use strict';
importScripts('core.js');
const {sanitizeSnapshot} = CGMCore;
const key = id => `cgm:tab:${id}`;
const LAST = 'cgm:v2:lastWorkspace';

chrome.action.onClicked.addListener(async tab => {
  if (!tab.id) return;
  try {
    await chrome.tabs.sendMessage(tab.id, {type:'cgm:toggle'}, {frameId:0});
    await chrome.action.setBadgeText({tabId:tab.id,text:''});
  } catch {
    await chrome.action.setBadgeText({tabId:tab.id,text:'!'}).catch(()=>{});
    await chrome.action.setTitle({tabId:tab.id,title:'请先打开或刷新 chatgpt.com'}).catch(()=>{});
  }
});

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (!message?.type?.startsWith('cgm:') || sender.frameId !== 0 || !sender.tab?.id || sender.origin !== 'https://chatgpt.com') return false;
  const id = sender.tab.id;
  (async () => {
    switch (message.type) {
      case 'cgm:read': {
        const saved = (await chrome.storage.session.get(key(id)))[key(id)];
        return {snapshot: sanitizeSnapshot(saved)};
      }
      case 'cgm:save': {
        const snapshot = sanitizeSnapshot(message.snapshot);
        if (!snapshot) return {ok:false};
        await chrome.storage.session.set({[key(id)]:snapshot});
        // A fresh blank split must not overwrite a previously saved conversation set.
        if (snapshot.panes.some(p => p.url !== 'https://chatgpt.com/')) await chrome.storage.local.set({[LAST]:snapshot});
        return {ok:true};
      }
      case 'cgm:last': {
        return {snapshot:sanitizeSnapshot((await chrome.storage.local.get(LAST))[LAST])};
      }
      default: return {ok:false};
    }
  })().then(reply, () => reply({ok:false}));
  return true;
});
chrome.tabs.onRemoved.addListener(id => { chrome.storage.session.remove(key(id)).catch(()=>{}); });
