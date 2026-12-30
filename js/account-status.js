'use strict';
(()=>{
 const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
 const NAME=/^[a-z0-9_]{3,20}$/;
 const flights=new Map();
 const matches=(a,b)=>a?.ruid&&a.ruid===b?.ruid||a===b;
 const transport=()=>window.AreVOriginalTransport?.active()||window.AreVOriginalBindings?.transport();
 async function profile(u){
  if(!NAME.test(u)||u===SYSU)return {state:'missing'};
  const t=transport();if(!t)return {state:'unknown'};const flightKey=t.profile.id+'|'+u;if(flights.has(flightKey))return flights.get(flightKey);
  const run=(async()=>{try{
   if(u===t.profile.username){await t.request('/v6/device/list');return {state:'ok',id:t.profile.id,createdAt:Date.parse(t.profile.createdAt)||0}}
   const known=users()[u]?.publicId,p=known?await t.byId(known):await t.lookup(u);
   if(!p||p.username!==u||!UUID.test(p.id))return {state:'unknown'};
   return {state:'ok',id:p.id.toLowerCase(),createdAt:Date.parse(p.created_at)||0};
  }catch(_){return {state:'unknown'}}})();
  flights.set(flightKey,run);void run.finally(()=>{if(flights.get(flightKey)===run)flights.delete(flightKey)});return run
 }
 function local(u,a,id){
  if(!NAME.test(u||'')||u===SYSU)return '';
  const pid=String(id||a?.publicId||'').toLowerCase(),verified=UUID.test(pid);
  // A verified Vivo identity is the canonical binding. A historical admin
  // record for a DIFFERENT identity with the same nickname cannot hide it.
  // Exact UUID tombstones and genuinely unbound legacy rules remain in force.
  const legacy=adStatus(u,verified?pid:a?.ruid,verified?(a?.reg||a?.rt||a?.t):(a?.rt||a?.t));
  const canonical=NAME.test(a?.publicName||'')?a.publicName:u;
  const removed=ADS.accountDel||{};
  if(verified&&(ADS.del?.[pid]||removed[JSON.stringify([u,pid])]||removed[JSON.stringify([canonical,pid])]))return 'deleted';
  if(legacy.d)return 'deleted';
  if(legacy.b)return 'blocked';
  return ''
 }
 const keyFor=(u,a)=>'arevAccountStatus:'+JSON.stringify([u,a?.ruid||'',a?.publicId||'']);
 const gone=s=>['deleted','missing','stale'].includes(s);
 function remembered(u,a){try{return localStorage.getItem(keyFor(u,a))||''}catch(_){return ''}}
 function mark(u,a,s){try{localStorage.setItem(keyFor(u,a),s)}catch(_){}}
 function hidden(u,a){
  return NAME.test(u||'')&&u!==SYSU&&(local(u,a)==='deleted'||!!a&&gone(remembered(u,a)))
 }
 function inactive(u,a){return hidden(u,a)||local(u,a)==='blocked'||!!a&&remembered(u,a)==='blocked'}
 const saved=(u,a)=>!!a&&!a.peer&&!a.bot&&!a.sys&&a.hash!=='peer:'&&!inactive(u,a);
 async function fallback(names){
  const db=users(),options=[...new Set(names)].reverse().filter(u=>saved(u,db[u]));let offline=null;
  for(let i=0;i<options.length;i+=6){
   const results=await Promise.all(options.slice(i,i+6).map(async u=>[u,await state(u,db[u])]));
   // Unknown candidates may be valid offline, but favor a positively verified one.
   const ok=results.find(([u,s])=>s==='ok'&&saved(u,users()[u]));if(ok)return ok[0];
   offline||=results.find(([u,s])=>s==='unknown'&&saved(u,users()[u]))?.[0]||null;
  }
  return offline&&saved(offline,users()[offline])?offline:null;
 }
 let paints='',sweepAt=0,sweepOffset=0,flight=null;
 function repaint(){
  if(!me)return;
  const db=users(),bad=Object.keys(db).filter(u=>hidden(u,db[u])).sort().join(',');
  const stamp=me+'|'+bad+'|'+JSON.stringify(ADS.accountDel||{});
  if(stamp===paints)return;paints=stamp;
  if(view==='chat'&&chat&&hidden(peerOf(chat),db[peerOf(chat)])){try{closeSheet();closePop()}catch(_){}go('chats')}
  document.querySelectorAll('.gfL[data-prof]').forEach(x=>{if(hidden(x.dataset.prof,db[x.dataset.prof]))x.remove()});
  try{if(call&&hidden(call.u,db[call.u]))endCall()}catch(_){}
  if(view==='chats'){const list=document.querySelector('#clist');if(list)list.__h='';window.__M=0;drawChatList()}
  else if(view==='settings'&&!document.querySelector('#sheet[style*="flex"]'))renderSettings();
 }
 async function sweep(){
  if(!me||document.hidden||Date.now()-sweepAt<16000)return;
  if(flight)return flight;
  sweepAt=Date.now();const owner=me,d=users();
  const candidates=[...new Set([...myAccs(),...chatIdx().filter(k=>k.split('::').includes(owner)).map(peerOf)])]
    .filter(u=>u!==owner&&u!==SYSU&&UUID.test(d[u]?.publicId||'')&&!gone(remembered(u,d[u])));
  const group=candidates.slice(sweepOffset,sweepOffset+40);sweepOffset=sweepOffset+40>=candidates.length?0:sweepOffset+40;
  if(!group.length)return;
  const name=u=>NAME.test(d[u].publicName||'')?d[u].publicName:u;
  const names=[...new Set(group.map(name))].filter(u=>NAME.test(u));
  flight=(async()=>{try{for(const u of group){if(me!==owner||!transport())return;const p=await profile(name(u)),current=users()[u];if(!current||current.publicId!==d[u].publicId||current.ruid!==d[u].ruid)continue;
    // Vivo deliberately returns the same rejection for unavailable/private profiles.
    // Never delete local conversations merely because a peer cannot be queried.
    if(p.state==='ok'&&p.id===current.publicId.toLowerCase()){try{localStorage.removeItem(keyFor(u,current))}catch(_){}}
   }repaint()}catch(_){}finally{flight=null}})();return flight
 }
 async function state(u,a,{fresh=false}={}){
  const stopped=local(u,a);if(stopped)return stopped;
  // Offline only opens an already saved local session; never ignore a recorded denial.
  if(typeof navigator!=='undefined'&&navigator.onLine===false){
   const last=remembered(u,a);return ['deleted','missing','stale','blocked'].includes(last)?last:'unknown';
  }
  const canonical=a?.publicId&&NAME.test(a.publicName||'')?a.publicName:u;
  const p=await profile(canonical);
  // Check again after consuming the latest signed admin log, and never turn a
  // request failure into proof that the account is gone.
  const ad=local(u,a,p.id)||canonical!==u&&local(canonical,a,p.id);if(ad)return ad;
  // A device that already received an authoritative denial should not
  // reopen the same cached session just because it is now offline.
  const key=keyFor(u,a);
  let last='';try{last=localStorage.getItem(key)||''}catch(_){}
  if(p.state==='unknown')return ['missing','stale','blocked'].includes(last)?last:'unknown';
  const observed=p.state==='ok'&&a?.publicId&&(!UUID.test(a.publicId)||a.publicId.toLowerCase()!==p.id)?'stale':p.state;
  if(observed!=='ok'){try{localStorage.setItem(key,observed)}catch(_){}return observed}
  if((last==='missing'||last==='stale')&&!a?.publicId)return last;
  try{localStorage.removeItem(key)}catch(_){}
  return 'ok'
 }
 async function bindAuthorized(u,a){
  const t=transport();if(!t||!a||u!==t.profile.username||me!==u||a.ruid!==t.profile.id)return;
  const p=await profile(u);if(p.state!=='ok'||p.id!==t.profile.id)return;
  const db=users(),cur=db[u];if(!matches(a,cur)||cur.ruid!==t.profile.id||cur.publicId&&cur.publicId!==p.id)return;
  cur.publicId=p.id;cur.publicName=u;saveUsers(db)
 }
 // New links must prove possession of the canonical Vivo account key.
 async function bindLinkedPublic(){return false}

 function word(status){
  const W=(ru,en)=>arevCaptchaWord(ru,en);
  if(status==='blocked')return W('Вход заблокирован администратором.','An administrator has blocked sign-in.');
  if(status==='deleted'||status==='missing'||status==='stale')return W('Этот аккаунт больше недоступен. Старый код входа не действует.','This account is no longer available. Its old sign-in code no longer works.');
  return W('Не удалось проверить аккаунт. Проверь интернет и попробуй снова.','Could not check the account. Check your connection and try again.');
 }
 window.arevAccount=Object.freeze({profile,state,local,bindAuthorized,bindLinkedPublic,word,gone,mark,hidden,inactive,saved,fallback,repaint,sweep,uuid:s=>UUID.test(s||'')})
})();
