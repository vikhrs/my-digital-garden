'use strict';
async function serverRegister(n,u,p,fc,proof,consent){
  const sb=getSupabase();
  const response=await arevCaptchaPost('register',proof,{username:u,nickname:n,password:p,consent});
  if(!response.user?.id||!response.access_token||!response.refresh_token)throw new Error('Signup session missing');
  const {data,error}=await sb.auth.setSession({access_token:response.access_token,refresh_token:response.refresh_token});
  if(error||data?.user?.id!==response.user.id)throw new Error('Signup session could not be opened');
  const {error:perr}=await sb.from('profiles').upsert({id:data.user.id,username:u,nick:n,is_verified:false,is_banned:false});
  if(perr)throw perr;
  return data.user;
}
function signupProfileStatus(u,stored){
 const oldName=stored?.publicId&&/^[a-z0-9_]{3,20}$/.test(stored.publicName||'')?stored.publicName:u;
 return Promise.all([window.arevAccount.profile(u),oldName===u?null:window.arevAccount.profile(oldName)]).then(([current,alias])=>{
  if(current.state==='unknown'||alias?.state==='unknown')return 'unknown';
  if(current.state!=='missing'||alias&&alias.state!=='missing')return 'occupied';
  return 'available';
 });
}
function newProfileIdentity(u,record){
 // Keep legacy chat blobs for other saved accounts. The new registration
 // reads/writes only its incarnation-scoped message and key stores.
 for(const k of Object.keys(MEM))if(k.split('::').includes(u)){
  clearTimeout(MSGQ[k]);delete MSGQ[k];delete MEM[k]
 }
 for(const k of Object.keys(localStorage))if(reuseOwnedStorage(k,u))localStorage.removeItem(k);
 localStorage.removeItem('gChat');localStorage.removeItem('gChatMe');localStorage.gView='chats';
 if(localStorage.gAddFrom===u)localStorage.removeItem('gAddFrom');
 try{if(String(window.name).startsWith('ARV:'))window.name=''}catch(_){}
 const db=users();db[u]=record;saveUsers(db);try{window.__safeSnap()}catch(_){}
}
async function register(){
 const n=$('#rNick').value.trim(),u=$('#rUser').value.trim().toLowerCase(),p=genCode(),W=arevCaptchaWord;
 const error=$('#rErr'),E=k=>error.textContent=t(k),named=()=>$('#rUser').value.trim().toLowerCase()===u&&!$('#pageReg').classList.contains('hidden');
 if(!n||!u||!p)return E('e1r');
 if(!/^[a-z0-9_]{3,20}$/.test(u))return E('e5');
 if(u===SYSU||ADS.u[u]?.b&&!ADS.u[u]?.bu)return E('e3');
 const consent=()=>window.arevSignupConsent?.read();
 if(!consent()){error.textContent=arevConsentMessage();return}
 if(arevAuthBusy)return;arevAuthBusy=true;
 const previous=users()[u],localOwned=previous&&!previous.peer;
 try{
  if(localOwned){
   const availability=await signupProfileStatus(u,previous);
   if(!named())return;
   if(availability==='unknown'){error.textContent=W('Не удалось проверить, свободен ли ник. Проверь интернет и попробуй снова.','Could not check whether the username is available. Check your connection and retry.');return}
   if(availability==='occupied'){
    const saved=accList().includes(u);
    error.textContent=saved?W('Этот аккаунт сохранён. Вернись к списку и выбери @'+u+' без кода.','This account is saved. Go back and choose @'+u+' without a code.'):
      W('Этот ник всё ещё занят на сервере. Если это твой аккаунт, войди по коду.','This username is still in use on the server. If it is your account, sign in with a code.');
    renderAuthTiles();return;
   }
  }
  const proof=await arevCaptchaSolve('register');
  const agreed=consent();if(!proof||!agreed||!named())return;
  const canonical=await serverRegister(n,u,p,'',proof,agreed);
  if(!window.arevAccount.uuid(canonical?.id)||previous?.publicId&&canonical.id.toLowerCase()===String(previous.publicId).toLowerCase()){
   throw Error(W('Сервер не подтвердил новую регистрацию. Старые данные не менялись.','The server did not confirm a new registration. Previous local data was not changed.'));
  }
  const freshTs=Date.parse(canonical.created_at||'');
  const now=Date.now(),generationSince=Number.isFinite(freshTs)&&freshTs>0&&freshTs<=now+120000?freshTs:now;
  const salt=Math.random().toString(36).slice(2),hash=await hashPw(p,salt);
  newProfileIdentity(u,{nick:n,salt,hash,fam:'',lc:genCode(),lcT:now,t:now,ruid:newUid(),rt:now,publicId:canonical.id,publicName:u,generationSince});
  await start(u)
 }catch(e){
  const em=String(e&&e.message||e);
  if((e&&['USERNAME_TAKEN','username_taken'].includes(e.code))||/already registered|already been registered|already exists|duplicate key|unique constraint/i.test(em)){
   error.textContent=W('Ник ещё занят в Supabase Auth. Старые данные не менялись.','The username is still reserved in Supabase Auth. Previous local data was not changed.');return;
  }
  error.textContent=em.slice(0,180);
 }finally{arevAuthBusy=false}
}
