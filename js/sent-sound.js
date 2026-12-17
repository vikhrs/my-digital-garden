'use strict';
(()=>{
 const pending=new Map(),lifetime=20000;
 function enabled(peer){
  return !document.hidden&&typeof Notification!=='undefined'&&Notification.permission==='granted'&&
   !(typeof isMuted==='function'&&isMuted(peer))&&!(typeof call!=='undefined'&&call)&&
   !(typeof pendingCall!=='undefined'&&pendingCall)
 }
 function arm(owner,peer,id){
  try{
   if(!owner||!peer||!id||!enabled(peer))return;
   const now=Date.now();for(const [id,p] of pending)if(now-p.t>lifetime)pending.delete(id);
   if(pending.size>=100)pending.delete(pending.keys().next().value);
   // Open audio on the user's gesture, but do not sound anything yet.
   const c=audioCtx();if(!c)return;
   pending.set(id,{owner,peer,t:now})
  }catch(_){}
 }
 function confirmed(owner,peer,id){
  try{
   const p=pending.get(id);if(!p||p.owner!==owner||p.peer!==peer)return;
   pending.delete(id);
   if(owner!==me||Date.now()-p.t>lifetime||!enabled(peer))return;
   beep(720,.105,.055)
  }catch(_){}
 }
 window.arevSentSound=Object.freeze({arm,confirmed});
})();
