'use strict';
(()=>{
 const targets='button,[role="button"][data-act],.r2[data-act],.chat[data-chat]';
 let pressed=null;
 const opts={capture:true,passive:true};
 function clear(id){
  if(!pressed||(id!=null&&pressed.id!==id))return;
  pressed.button.classList.remove('arev-pressed');pressed=null;
 }
 document.addEventListener('pointerdown',e=>{
  if(!e.isPrimary||e.button!==0)return;
  clear();
  const button=e.target.closest?.(targets);
  if(!button||button.matches(':disabled,[aria-disabled="true"]'))return;
  pressed={button,id:e.pointerId,x:e.clientX,y:e.clientY};
  button.classList.add('arev-pressed');
 },opts);
 document.addEventListener('pointermove',e=>{
  if(pressed?.id===e.pointerId&&Math.hypot(e.clientX-pressed.x,e.clientY-pressed.y)>10)clear(e.pointerId);
 },opts);
 for(const name of ['pointerup','pointercancel','lostpointercapture'])document.addEventListener(name,e=>clear(e.pointerId),opts);
 window.addEventListener('blur',()=>clear());document.addEventListener('visibilitychange',()=>{if(document.hidden)clear()});
})();

/* Keep the real touch target mounted while an incoming chat update is rendered. */
(()=>{
 let held=null,timer=0;
 function flush(){
  const previous=held;held=null;clearTimeout(timer);timer=0;
  if(previous?.list.isConnected)previous.redraw?.();
 }
 window.arevDeferTapList=(list,redraw)=>{
  if(held?.list!==list)return false;
  held.redraw=redraw;return true;
 };
 document.addEventListener('pointerdown',e=>{
  if(!e.isPrimary||e.button!==0||e.pointerType!=='touch')return;
  if(held){clearTimeout(timer);if(held.redraw)setTimeout(held.redraw,0);held=null;}
  const row=e.target.closest?.('#clist .chat');
  if(!row)return;
  held={list:row.closest('#clist'),id:e.pointerId,x:e.clientX,y:e.clientY};
  timer=setTimeout(flush,1500);
 },{capture:true,passive:true});
 document.addEventListener('pointermove',e=>{
  if(held?.id===e.pointerId&&Math.hypot(e.clientX-held.x,e.clientY-held.y)>10)flush();
 },{capture:true,passive:true});
 document.addEventListener('pointerup',e=>{
  if(held?.id!==e.pointerId)return;
  clearTimeout(timer);timer=setTimeout(flush,350);
 },{capture:true,passive:true});
 document.addEventListener('pointercancel',e=>{if(held?.id===e.pointerId)flush()},{capture:true,passive:true});
 window.addEventListener('click',()=>{
  if(!held)return;
  // The trusted click already has its target. Let explicit UI actions render now;
  // defer only the incoming refresh that was queued while the finger was down.
  const previous=held;held=null;clearTimeout(timer);timer=0;
  if(previous.redraw)setTimeout(()=>{if(previous.list.isConnected)previous.redraw()},0);
 },true);
 document.addEventListener('visibilitychange',()=>{if(document.hidden)flush()});
})();
