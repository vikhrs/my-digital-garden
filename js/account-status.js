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
    url.search=new URLSearchParams({select:'id,is_banned',username:'eq.'+u,limit:'2'}).toString();
    const res=await fetch(url,{headers:{apikey:SB_KEY},signal:c.signal,cache:'no-store'});
    if(!res.ok)return {state:'unknown'};
    const rows=await res.json();
    if(!Array.isArray(rows)||rows.length>1)return {state:'unknown'};
    if(!rows.length)return {state:'missing'};
    if(!UUID.test(rows[0]?.id))return {state:'unknown'};
    return {state:rows[0].is_banned===true?'blocked':'ok',id:rows[0].id.toLowerCase()}
   }catch(_){return {state:'unknown'}}finally{clearTimeout(timer)}
  })();
  flights.set(u,run);void run.finally(()=>{if(flights.get(u)===run)flights.delete(u)});return run
 }
 function local(u,a,id){
  const legacy=adStatus(u,a?.ruid,a?.rt);
  if(legacy.d||UUID.test(id||a?.publicId||'')&&ADS.accountDel?.[JSON.stringify([u,id||a.publicId])])return 'deleted';
  if(legacy.b)return 'blocked';
  return ''
 }
 async function state(u,a,{fresh=false}={}){
  const stopped=local(u,a);if(stopped)return stopped;
  const canonical=a?.publicId&&NAME.test(a.publicName||'')?a.publicName:u;
  const [p]=await Promise.all([profile(canonical),fresh?Promise.race([adSync(),new Promise(r=>setTimeout(r,4700))]):null]);
  // Check again after consuming the latest signed admin log, and never turn a
  // request failure into proof that the account is gone.
  const ad=local(u,a,p.id)||canonical!==u&&local(canonical,a,p.id);if(ad)return ad;
  // A device that already received an authoritative denial should not
  // reopen the same cached session just because it is now offline.
  const key='arevAccountStatus:'+JSON.stringify([u,a?.ruid||'',a?.publicId||'']);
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
 function word(status){
  const W=(ru,en)=>arevCaptchaWord(ru,en);
  if(status==='blocked')return W('Вход заблокирован администратором.','An administrator has blocked sign-in.');
  if(status==='deleted'||status==='missing'||status==='stale')return W('Этот аккаунт больше недоступен. Старый код входа не действует.','This account is no longer available. Its old sign-in code no longer works.');
  return W('Не удалось проверить аккаунт. Проверь интернет и попробуй снова.','Could not check the account. Check your connection and try again.');
 }
 window.arevAccount=Object.freeze({profile,state,local,bindAuthorized,word,uuid:s=>UUID.test(s||'')})
})();
