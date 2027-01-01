'use strict';
(function(root){
 const copy=x=>structuredClone(x),same=(a,b)=>JSON.stringify(a)===JSON.stringify(b),rows=x=>new Map((Array.isArray(x)?x:[]).filter(m=>typeof m?.id==='string').map(m=>[m.id,m]));
 // Three-way merge: preserve unrelated concurrent messages and only apply
 // changes relative to the tab's last durable snapshot. Read/delivery flags
 // never go backwards. Explicit deletions in the local baseline remain deletions.
 function merge(base,local,latest){
  const b=rows(base),l=rows(local),r=rows(latest),out=new Map([...r].map(([id,m])=>[id,copy(m)]));
  const flags=new Set(['ok','dl','rd','r','s']);
  for(const id of b.keys())if(!l.has(id))out.delete(id);
  for(const [id,m] of l){const before=b.get(id),prior=out.get(id);if(!prior){if(!before)out.set(id,copy(m));continue}
   const x=copy(prior);
   for(const field of new Set([...Object.keys(m),...Object.keys(before||{})])){
    if(before&&same(m[field],before[field]))continue;
    if(flags.has(field)){if(m[field]===true)x[field]=true;else if(!Object.hasOwn(x,field)&&Object.hasOwn(m,field))x[field]=m[field];continue}
    if(!before&&Object.hasOwn(prior,field))continue;
    if(Object.hasOwn(m,field))x[field]=copy(m[field]);else if(before&&same(prior[field],before[field]))delete x[field];
   }
   out.set(id,x)
  }
  return [...out.values()].sort((a,b)=>(a.t||0)-(b.t||0));
 }
 async function locked(key,fn){
  const locks=root.navigator?.locks;if(locks?.request){
   // Abort only a pending lock request; never interrupt a running write.
   const controller=new AbortController();let acquired=false;
   const timer=setTimeout(()=>controller.abort(),5000);
   try{return await locks.request('arev-history:'+key,{signal:controller.signal},async()=>{acquired=true;clearTimeout(timer);return fn()})}
   catch(e){if(!acquired&&controller.signal.aborted)throw Object.assign(Error('Local history is busy'),{code:'local_history_busy'});throw e}
   finally{clearTimeout(timer)}
  }
  const store=root.localStorage;if(!store)return fn();
  const lock='arev-history-lock:'+key,token=crypto.randomUUID(),until=Date.now()+5000;
  let acquired=false,heartbeat=0;
  const read=()=>{try{return JSON.parse(store.getItem(lock)||'null')}catch{return null}};
  try{for(let i=0;i<110&&Date.now()<until;i++){
   const old=read();if(!old||old.expires<Date.now()){store.setItem(lock,JSON.stringify({token,expires:Date.now()+10000}));if(read()?.token===token){acquired=true;break}}
   await new Promise(r=>setTimeout(r,50));
  }}catch(e){if(!acquired)return fn();throw e}
  if(!acquired)throw Object.assign(Error('Local history is busy'),{code:'local_history_busy'});
  try{heartbeat=setInterval(()=>{try{if(read()?.token===token)store.setItem(lock,JSON.stringify({token,expires:Date.now()+10000}))}catch{}},2500);return await fn()}finally{clearInterval(heartbeat);try{if(read()?.token===token)store.removeItem(lock)}catch{}}
 }
 function create({account,active,busy,onRole,onHistory}){
  const tab=crypto.randomUUID(),key='arev-inbox-owner:'+account,historyKey='arev-inbox-history:'+account,lease=9000;
  let leader=false,closed=false,suspended=false,reserved=0,timer=0,channel=null,usable=true,focusAt=Date.now();
  try{root.localStorage.setItem(key+'-test',tab);root.localStorage.removeItem(key+'-test')}catch{usable=false}
  try{if(typeof root.BroadcastChannel==='function'){channel=new BroadcastChannel('arev-inbox:'+account);channel.onmessage=e=>{if(e.data?.type==='history'&&e.data.tab!==tab&&typeof e.data.chat==='string'&&active())onHistory(e.data.chat)}}}catch{}
  const read=()=>{try{return JSON.parse(root.localStorage.getItem(key)||'null')}catch{return null}};
  function setRole(next,handoff=false){if(leader===next)return;leader=next;try{onRole(next,handoff)}catch{}}
  function tick(force=false,reserve=false){
   if(closed||suspended||!active()){setRole(false);return false}
   const now=Date.now(),visible=!document.hidden;
   if(reserve)reserved=now+7000;
   if(!usable){setRole(true);return true}
   const old=read(),other=old&&old.tab!==tab&&old.expires>now,priority=visible&&!old?.busy&&(force||old?.visible===false||focusAt>(old?.focusAt||0)+150);
   if(!other||priority){
    try{root.localStorage.setItem(key,JSON.stringify({tab,expires:now+lease,visible,busy:!!busy()||reserved>now,focusAt}));}catch{usable=false;setRole(true);return true}
   }
   const chosen=read()?.tab===tab;
   setRole(chosen,chosen&&!!old&&old.tab!==tab&&Math.max(old.expires||0,old.releasedAt||0)>now-20000);
   if(!chosen&&reserve)reserved=0;
   return chosen;
  }
  function release(){if(usable)try{if(read()?.tab===tab)root.localStorage.setItem(key,JSON.stringify({tab,expires:0,releasedAt:Date.now(),visible:false,busy:false,focusAt}))}catch{}setRole(false)}
  const focus=()=>{focusAt=Date.now();tick(true)},vis=()=>{if(!document.hidden)focusAt=Date.now();tick(!document.hidden)},hide=()=>{suspended=true;release()},show=()=>{suspended=false;focusAt=Date.now();tick(true)},storage=e=>{if(closed||!active())return;if(e.key===key)tick();else if(!channel&&e.key===historyKey){try{const d=JSON.parse(e.newValue||'null');if(d?.tab!==tab&&typeof d?.chat==='string')onHistory(d.chat)}catch{}}};
  root.addEventListener('focus',focus);document.addEventListener('visibilitychange',vis);root.addEventListener('pagehide',hide);root.addEventListener('pageshow',show);root.addEventListener('storage',storage);timer=setInterval(()=>tick(),1800);
  function notify(chat){if(closed||!active()||typeof chat!=='string')return;try{if(channel)channel.postMessage({type:'history',tab,chat});else root.localStorage.setItem(historyKey,JSON.stringify({tab,chat,at:Date.now(),nonce:crypto.randomUUID()}))}catch{}}
  function close(){closed=true;clearInterval(timer);release();try{channel?.close()}catch{}root.removeEventListener('focus',focus);document.removeEventListener('visibilitychange',vis);root.removeEventListener('pagehide',hide);root.removeEventListener('pageshow',show);root.removeEventListener('storage',storage)}
  return Object.freeze({start:()=>tick(),claim:()=>{focusAt=Date.now();return tick(true,true)},notify,close,isLeader:()=>leader});
 }
 const api=Object.freeze({merge,locked,create});root.AreVTabSync=api;if(typeof module!=='undefined')module.exports=api;
})(globalThis);
