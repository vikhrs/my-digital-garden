'use strict';
(()=>{
 const pending=new Map(),textLifetime=20000,mediaLifetime=15*60*1000;
 function enabled(peer){
  return !document.hidden&&typeof Notification!=='undefined'&&Notification.permission==='granted'&&
   !(typeof isMuted==='function'&&isMuted(peer))&&!(typeof call!=='undefined'&&call)&&
   !(typeof pendingCall!=='undefined'&&pendingCall)
 }
 function arm(owner,peer,id,kind){
  try{
   if(!owner||!peer||!id||!enabled(peer))return;
   const now=Date.now();for(const [id,p] of pending)if(now>p.expires)pending.delete(id);
   if(pending.size>=100)pending.delete(pending.keys().next().value);
   // Open audio on the user's gesture, but do not sound anything yet.
   const c=audioCtx();if(!c)return;
   pending.set(id,{owner,peer,expires:now+(kind==='media'?mediaLifetime:textLifetime)})
  }catch(_){}
 }
 function confirmed(owner,peer,id){
  try{
   const p=pending.get(id);if(!p||p.owner!==owner||p.peer!==peer)return;
   pending.delete(id);
   if(owner!==me||Date.now()>p.expires||!enabled(peer))return;
   beep(720,.105,.055)
  }catch(_){}
 }
 window.arevSentSound=Object.freeze({arm,confirmed});
})();
