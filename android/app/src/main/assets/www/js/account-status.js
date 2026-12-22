'use strict';
(()=>{
 const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
 const NAME=/^[a-z0-9_]{3,20}$/;
 const flights=new Map();
 const matches=(a,b)=>a?.ruid&&a.ruid===b?.ruid||a===b;
 async function profile(u){
  if(!NAME.test(u)||u===SYSU)return {state:'missing'};
  if(flights.has(u))return flights.get(u);
  const c=new AbortController(),timer=setTimeout(()=>c.abort(),4200);
  const run=(async()=>{
   try{
    const url=new URL(SB_URL+'/rest/v1/profiles');
    url.search=new URLSearchParams({select:'id,is_banned,created_at',username:'eq.'+u,limit:'2'}).toString();
    const res=await fetch(url,{headers:{apikey:SB_KEY},signal:c.signal,cache:'no-store'});
    if(!res.ok)return {state:'unknown'};
    const rows=await res.json();
    if(!Array.isArray(rows)||rows.length>1)return {state:'unknown'};
    if(!rows.length)return {state:'missing'};
    if(!UUID.test(rows[0]?.id))return {state:'unknown'};
    return {state:rows[0].is_banned===true?'blocked':'ok',id:rows[0].id.toLowerCase(),createdAt:Date.parse(rows[0].created_at)||0}
   }catch(_){return {state:'unknown'}}finally{clearTimeout(timer)}
  })();
  flights.set(u,run);void run.finally(()=>{if(flights.get(u)===run)flights.delete(u)});return run
 }
 function local(u,a,id){
  if(!NAME.test(u||'')||u===SYSU)return '';
  const legacy=adStatus(u,a?.ruid,a?.rt||a?.t),pid=String(id||a?.publicId||'').toLowerCase();
  const canonical=NAME.test(a?.publicName||'')?a.publicName:u;
  const removed=ADS.accountDel||{};
  if(UUID.test(pid)&&(removed[JSON.stringify([u,pid])]||removed[JSON.stringify([canonical,pid])]))return 'deleted';
  if(legacy.d){
   // A historic, UUID-bound removal must not hide a different server
   // registration found later under the same name.
   const boundHistory=!a?.ruid&&UUID.test(pid)&&!ADS.u[u]?.dlLegacy&&
    Object.keys(removed).some(k=>k.startsWith('["'+u+'",'));
   if(!boundHistory)return 'deleted';
  }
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
  flight=(async()=>{
   const c=new AbortController(),timer=setTimeout(()=>c.abort(),4200);
   try{
    const url=new URL(SB_URL+'/rest/v1/profiles');
    url.search=new URLSearchParams({select:'username,id,is_banned',username:'in.('+names.join(',')+')',limit:String(names.length+1)}).toString();
    const res=await fetch(url,{headers:{apikey:SB_KEY},signal:c.signal,cache:'no-store'});if(!res.ok||me!==owner)return;
    const rows=await res.json();if(!Array.isArray(rows)||rows.some(p=>!names.includes(p.username)||!UUID.test(p.id)))return;
    const observed=new Map(rows.map(p=>[p.username,p]));if(observed.size!==rows.length||me!==owner)return;
    const db=users();
    for(const u of group){
     if(!db[u]||d[u].ruid!==db[u].ruid||d[u].publicId!==db[u].publicId)continue;
     const p=observed.get(name(u)),outcome=!p?'missing':p.id.toLowerCase()!==d[u].publicId.toLowerCase()?'stale':p.is_banned?'blocked':'';
     if(outcome)mark(u,d[u],outcome);else if(remembered(u,d[u])==='blocked'){try{localStorage.removeItem(keyFor(u,d[u]))}catch(_){}}
    }
    repaint()
   }catch(_){}finally{clearTimeout(timer);flight=null}
  })();return flight
 }
 async function state(u,a,{fresh=false}={}){
  const stopped=local(u,a);if(stopped)return stopped;
  // Offline only opens an already saved local session; never ignore a recorded denial.
  if(typeof navigator!=='undefined'&&navigator.onLine===false){
   const last=remembered(u,a);return ['deleted','missing','stale','blocked'].includes(last)?last:'unknown';
  }
  const canonical=a?.publicId&&NAME.test(a.publicName||'')?a.publicName:u;
  const [p]=await Promise.all([profile(canonical),fresh?Promise.race([adSync(true),new Promise(r=>setTimeout(r,4700))]):null]);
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
  if(fresh&&Date.now()-(adSync.statusAt||0)>10000)return 'unknown';
  return 'ok'
 }
 async function bindAuthorized(u,a){
  if(!a||a.publicId||!a.ruid||!navigator.onLine)return;
  try{
   const sb=getSupabase(),ses=(await sb.auth.getSession()).data?.session;
   if(!ses||ses.user?.email!==u+'@arevchat.com')return;
   const [auth,p]=await Promise.all([sb.auth.getUser(),profile(u)]);
   if(auth.error||auth.data?.user?.id!==p.id||p.state!=='ok'||me!==u)return;
   const db=users(),cur=db[u];if(!matches(a,cur)||cur.publicId||local(u,cur,p.id))return;
   cur.publicId=p.id;cur.publicName=u;saveUsers(db);
  }catch(_){}
 }
 // A code-only linked session has no Supabase Auth token. A confirmed
 // registration-bound encrypted device link may resolve the *public* profile
 // ID, without creating a server session or reading anyone's private data.
 async function bindLinkedPublic(u,a,issuedAt,stillLinked){
  if(!a||a.peer||a.bot||!a.ruid||a.publicId||!NAME.test(u)||!Number.isSafeInteger(issuedAt)||typeof stillLinked!=='function'||!stillLinked())return false;
  try{
   const name=NAME.test(a.publicName||'')?a.publicName:u;
   const [p,ok]=await Promise.all([profile(name),state(u,a,{fresh:true})]);
   if(ok!=='ok'||p.state!=='ok'||!UUID.test(p.id)||!p.createdAt||p.createdAt>issuedAt+120000||(+a.rt>0&&p.createdAt>+a.rt+300000))return false;
   if(me!==u||!stillLinked())return false;
   const db=users(),cur=db[u];if(!cur||cur.peer||cur.ruid!==a.ruid||cur.publicId||local(u,cur,p.id)||name!==u&&local(name,cur,p.id))return false;
   cur.publicId=p.id;cur.publicName=name;saveUsers(db);return true
  }catch(_){return false}
 }
 function word(status){
  const W=(ru,en)=>arevCaptchaWord(ru,en);
  if(status==='blocked')return W('Вход заблокирован администратором.','An administrator has blocked sign-in.');
  if(status==='deleted'||status==='missing'||status==='stale')return W('Этот аккаунт больше недоступен. Старый код входа не действует.','This account is no longer available. Its old sign-in code no longer works.');
  return W('Не удалось проверить аккаунт. Проверь интернет и попробуй снова.','Could not check the account. Check your connection and try again.');
 }
 window.arevAccount=Object.freeze({profile,state,local,bindAuthorized,bindLinkedPublic,word,gone,mark,hidden,inactive,saved,fallback,repaint,sweep,uuid:s=>UUID.test(s||'')})
})();
