'use strict';
const arevChatUser=/^[a-z0-9_]{3,20}$/;
function arevHistoryOwner(k,u){
 if(typeof k!=='string'||!u)return false;
 const a=k.split('::');return a.length===2&&a[0]!==a[1]&&a.includes(u)&&a[0]!==SYSU&&a[1]!==SYSU&&a.every(x=>arevChatUser.test(x))&&ckey(...a)===k
}
function arevHistoryKey(u){return 'arevChatCutoffs:'+u+':'+String(users()[u]?.ruid||'')}
function arevScopedMessagePrefix(u=me){return arevHistoryKey(u)+':messages:'}
function arevHistoryMarks(u=me){return u?J(arevHistoryKey(u),{}):{}}
function arevGenerationSince(u=me){
 const value=Number(users()[u]?.generationSince)||0;
 return Number.isSafeInteger(value)&&value>0&&value<=Date.now()+120000?value:0
}
function arevChatCutoff(k,u=me){
 const boundary=typeof k==='string'&&k.split('::').includes(u)?arevGenerationSince(u):0;
 return Math.max(boundary,Number(arevHistoryMarks(u)?.[k])||0)
}
function arevHistoryAfter(k,t){const cut=arevChatCutoff(k);return !cut||Number(t)>cut}
function arevHistoryFilter(k,list){const cut=arevChatCutoff(k);return cut?list.filter(m=>Number(m?.t)>cut):list}
function arevHistoryStamp(k,t,arrival){const n=Number(t)||Date.parse(arrival||'')||0;return n||(!arevChatCutoff(k)?Date.now():0)}
function arevSetCutoff(k,ts,u=me){
 if(!arevHistoryOwner(k,u)||!Number.isSafeInteger(ts)||ts<1||ts>Date.now()+300000)return false;
 const map={...arevHistoryMarks(u)};if((Number(map[k])||0)>=ts)return false;
 map[k]=ts;const key=arevHistoryKey(u);
 localStorage[key]=JSON.stringify(map);if(window.__M)window.__M[key]=map;return true
}
function wipeChat(k,ts=Date.now()){
 if(!arevSetCutoff(k,ts))return false;
 clearTimeout(MSGQ[k]);delete MSGQ[k];
 const keep=arevHistoryFilter(k,msgs(k));MEM[k]=keep;
 const peer=k.split('::').find(x=>x!==me);
 // Another locally signed-in account may share the legacy pair key. Its visible
 // history must remain intact when only this account deletes the conversation.
 const shared=myAccs().includes(peer);
 localStorage.removeItem(arevScopedMessagePrefix()+k);
 if(!shared)localStorage.removeItem('psM2_'+k);
 if(keep.length)queueMsgSave(k);
 if(!keep.length&&!shared)saveIdx(chatIdx().filter(x=>x!==k));
 if(!keep.length){
  localStorage[pcKey()]=JSON.stringify(J(pcKey(),[]).filter(x=>x!==k));
  localStorage[arKey()]=JSON.stringify(J(arKey(),[]).filter(x=>x!==k));
 }
 return true
}
function arevDeletePaint(k){
 closeSheet();
 if(view==='chat'&&chat===k){if(msgs(k).length)drawMsgs();else go('chats')}
 else if(view==='chats')drawChatList();
 updateNavBadge()
}
async function chatDelMe(k){
 const owner=me;if(!arevHistoryOwner(k,owner))return;
 if(!await uiAsk(AT('Удалить переписку только у себя? У собеседника она останется.','Delete this chat only for you? The other person will keep it.'),AT('Удалить у себя','Delete for me'),AT('Отмена','Cancel'))||owner!==me)return;
 try{wipeChat(k);arevDeletePaint(k);toast(AT('Переписка удалена у тебя','Chat deleted for you'))}catch(e){toast(AT('Не удалось удалить переписку','Could not delete the chat'))}
}
async function chatDelBoth(k){
 const from=me;if(!arevHistoryOwner(k,from))return;
 if(!await uiAsk(AT('Удалить переписку у обоих? Сообщения до этого момента исчезнут и у собеседника.','Delete this chat for both people? The other person will also lose the messages up to now.'),AT('Удалить у обоих','Delete for both'),AT('Отмена','Cancel'))||from!==me)return;
 try{
  const migrated=window.AreVOriginalBindings?.active();if(migrated){await migrated.clearBoth(k);if(me===from){arevDeletePaint(k);toast(AT('Переписка удалена','Chat deleted'))}return}
  const o={t:'chatdel',from,to:peerOf(k),ts:Date.now()},sg=await signPayload(o);
  if(from!==me)return;
  wipeChat(k,o.ts);arevDeletePaint(k);
  const published=await sendEvt({...o,sg});
  if(!published&&me===from)toast(AT('У тебя удалено. У собеседника пока нет.','Deleted for you. Not yet deleted for the other person.'));
 }catch(e){toast(AT('Не удалось удалить переписку у обоих','Could not delete the chat for both people'))}
}
async function arevReceiveChatDelete(o){
 const owner=me,k=ckey(owner,String(o.from||'')),ts=o.ts;
 if(o.to!==owner||!arevHistoryOwner(k,owner)||!Object.hasOwn(users(),o.from)||!Number.isSafeInteger(ts)||ts<1||ts>Date.now()+300000||ts<=arevChatCutoff(k)||typeof o.sg!=='string')return false;
 if(!await verifyPayload(o.from,{t:'chatdel',from:o.from,to:owner,ts},o.sg)||owner!==me)return false;
 if(!wipeChat(k,ts))return false;
 if(view==='chat'&&chat===k)drawMsgs();
 else if(view==='chats')drawChatList();
 updateNavBadge();return true
}
