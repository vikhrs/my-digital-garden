(function(){
'use strict';
const API='https://qxzmkvtprwnfhsjdblycgaeui.arevchat.com';
const CLIENT_ID='3202816749-8dkl9baqef3cflpnjrcb3dmjevokpvo5.apps.googleusercontent.com';
let session=null, busy=false, generation=0, healthPromise=null, healthAt=0;
const connectionInfo=window.AreVConnectionInfo={phase:'starting',error:'',path:'',lastOk:0,lastErrorAt:0};
const diagnosticKey=()=>window.__arevOriginalOwnerId?'arev-connection-diagnostic:'+window.__arevOriginalOwnerId:null;
window.AreVReadDiagnostic=()=>{try{const key=diagnosticKey(),d=key&&JSON.parse(sessionStorage.getItem(key)||'{}');if(!d)return {};return {send:Date.now()-(d.sendAt||0)<600000?d.send:undefined,sendAt:Date.now()-(d.sendAt||0)<600000?d.sendAt:undefined,call:Date.now()-(d.callAt||0)<600000?d.call:undefined,callAt:Date.now()-(d.callAt||0)<600000?d.callAt:undefined}}catch(e){return {}}};
window.AreVNoteDiagnostic=(kind,raw)=>{if(!['send','call'].includes(kind))return;const value=typeof raw==='number'?'HTTP '+raw:/^[a-z0-9_]{1,60}$/.test(String(raw))?String(raw):'network_error',stamp=Date.now();connectionInfo[kind]=value;connectionInfo[kind+'At']=stamp;try{const key=diagnosticKey();if(key)sessionStorage.setItem(key,JSON.stringify({...window.AreVReadDiagnostic(),[kind]:value,[kind+'At']:stamp}))}catch(e){}};

const connectionFailure=e=>{connectionInfo.error=typeof e?.code==='string'&&/^[a-z0-9_]{1,60}$/.test(e.code)?e.code:e?.httpStatus?'HTTP '+e.httpStatus:e?.name==='AbortError'?'timeout':'network_error';connectionInfo.path=typeof e?.arevStage==='string'&&/^\/[a-z0-9/-]{1,80}$/.test(e.arevStage)?e.arevStage:'';connectionInfo.lastErrorAt=Date.now()};

async function json(path,options={},timeout=25000){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeout),external=options.signal;
 const abort=()=>controller.abort();if(external?.aborted)abort();else external?.addEventListener('abort',abort,{once:true});
 try{
  const res=await fetch(API+path,{...options,signal:controller.signal,mode:'cors',credentials:'omit',cache:'no-store',redirect:'error'});
  if(!res.ok){const e=Error('API: HTTP '+res.status);e.httpStatus=res.status;e.proxyHtml=/text\/html/i.test(res.headers.get('content-type')||'');try{const b=await res.json();e.code=b.error;}catch{}throw e;}
  if(res.status===204){connectionInfo.lastOk=Date.now();return null}
  if(!/application\/json/i.test(res.headers.get('content-type')||''))throw Error('The API returned an unexpected response. Check Serveo.');
  const result=await res.json();connectionInfo.lastOk=Date.now();return result;
 }catch(e){if(e&&typeof e==='object')e.arevStage=path;if(!external?.aborted)connectionFailure(e);throw e;}
 finally{clearTimeout(timer);external?.removeEventListener('abort',abort)}
}
// Verify the device first, before launching other requests. A slow or
// connection-limited proxy must not create four simultaneous retry loops.
// Every original account, profile, key and device check remains mandatory.
async function verifySavedRoutes(headers,deviceHeaders,valid,onReady){
 const steps=connectionInfo.verifySteps={};
 const paths=['/auth/me','/profile/me','/v6/device/account','/v6/device/list'];
 let checkedDevice=null,reported=false;
 const request=async(i,timeout)=>{
  if(!valid())throw Error('Session changed');
  const path=paths[i],started=Date.now();steps[path]='проверяется';
  try{const value=await json(path,{headers:i===3?deviceHeaders:headers},timeout);if(!valid())throw Error('Session changed');steps[path]='ok '+(Date.now()-started)+' ms';if(i===3)checkedDevice=value;if(i===2&&checkedDevice&&!reported){reported=true;onReady?.(checkedDevice,value)}return value}
  catch(e){steps[path]=(isDenialCandidate(e)?'denied':e?.name==='AbortError'?'timeout':e?.httpStatus?'HTTP '+e.httpStatus:'network_error');throw e}
 };
 const results=new Array(4);let serial=false;
 const deviceStarted=Date.now();
 try{results[3]=await request(3,10000)}catch(e){if(isDenialCandidate(e)||!valid())throw e;serial=true;results[3]=await request(3,15000)}
 if(Date.now()-deviceStarted>2000)serial=true;
 if(serial){for(const i of [2,0,1])results[i]=await request(i,15000);return results}
 const initial=await Promise.allSettled([0,1,2].map(i=>request(i,10000)));
 if(!valid())throw Error('Session changed');
 const denied=initial.find(r=>r.status==='rejected'&&isDenialCandidate(r.reason));if(denied)throw denied.reason;
 for(let i=0;i<3;i++){if(initial[i].status==='fulfilled')results[i]=initial[i].value;else results[i]=await request(i,15000)}
 return results;
}
const persistent=window.AreVPersistentSession.make(json);
async function renewAccess(current,force=false){
 const version=generation,old=current.token;
 const token=await persistent.run(current.user.id,old,{force,nonBlocking:true});
 if(session!==current||generation!==version)throw Error('Session changed');
 current.token=token;return token;
}
async function enablePersistence(profile,restoreView,attempt=0){
 const current=session,version=generation;
 if(!current||current.user.id!==profile.id)return;
 let supported=false;
 try{
  const health=await checkHealth();supported=health?.persistentSessions===true;
  if(!supported||session!==current||generation!==version)return;
  const token=await persistent.run(profile.id,current.token,{start:true,reset:!restoreView&&attempt===0});
  if(session!==current||generation!==version)return;
  current.token=token;
  await window.AreVVault.rememberSession(profile.id,token,{id:profile.id,username:profile.username,name:profile.name||current.user.name,email:current.user.email});
 }catch(e){if(supported&&attempt<3&&session===current&&generation===version&&e.code!=='persistent_session_revoked')setTimeout(()=>{if(session===current&&generation===version)void enablePersistence(profile,restoreView,attempt+1)},10000)}
}
// A tunnel can return its own error page/status. Only a genuine denial
// from the account/device service may erase a previously verified session.
const deviceDenials=new Set(['device_revoked_or_invalid','device_required','account_suspended']);
const isDenialCandidate=e=>!!e&&(e.code==='persistent_session_revoked'||deviceDenials.has(e.code)||(!e.proxyHtml&&(e.httpStatus===401||(e.httpStatus===403&&e.arevStage==='/auth/me'))));
async function confirmDenial(e,token,userId){
 if(!token||!isDenialCandidate(e))return false;
 if(e.code==='persistent_session_revoked'&&e.arevStage==='/v6/session/renew')return true;
 if(userId&&!deviceDenials.has(e.code)){
  try{const renewed=await persistent.run(userId,token,{force:true,nonBlocking:true});if(renewed!==token){if(session?.user.id===userId&&session.token===token)session.token=renewed;return false}}
  catch(check){return check.code==='persistent_session_revoked'&&check.arevStage==='/v6/session/renew'}
 }
 const headers={Authorization:'Bearer '+token};
 if(deviceDenials.has(e.code)){
  // A missing device header can be a transient proxy issue; only a fresh,
  // authenticated device rejection or confirmed suspension is conclusive.
  try{
   const identity=userId&&await window.AreVVault.readIdentity(userId);
   if(!identity?.device?.token)return false;
   await json(e.code==='account_suspended'?'/v6/settings':'/v6/device/list',{headers:{...headers,'X-Arev-Device':identity.device.token}},5000);
   return false;
  }catch(check){if(!check.proxyHtml&&['device_revoked_or_invalid','account_suspended'].includes(check.code))return true;if(check.httpStatus!==401)return false}
 }
 try{await json('/auth/me',{headers},5000);return false}
 catch(check){return !check.proxyHtml&&[401,403].includes(check.httpStatus)&&check.arevStage==='/auth/me'}
}
window.AreVConfirmSessionDenial=async e=>{const current=session,version=generation;if(!current)return false;const denied=await confirmDenial(e,current.token,current.user.id);return denied&&session===current&&generation===version};
function checkHealth(){
 if(healthPromise&&(!healthAt||Date.now()-healthAt<30000))return healthPromise;
 healthAt=0;
 healthPromise=json('/health',{}).then(health=>{
  if(health?.authModes!==true)throw Error('The server has not been updated yet.');
  healthAt=Date.now();return health;
 }).catch(e=>{healthPromise=null;healthAt=0;throw e;});
 return healthPromise;
}
async function signIn(credential,mode,acceptance,progress=()=>{}){
 if(typeof credential!=='string'||!credential)throw Error('Google did not return a credential.');
 if(busy)throw Error('Sign-in is already in progress.');
 busy=true;session=null;const current=++generation;
 try{
  progress('Connecting to ArevChat…');await checkHealth();
  progress('Verifying your Google account…');
  const result=await json('/auth/google',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({credential,mode,...(mode==='register'?{consent:acceptance}:{})})});
  if(typeof result.token!=='string'||!result.token||typeof result.user?.id!=='string'||!result.user.id)throw Error('Invalid authentication response.');
  progress('Loading your account and profile…');
  const headers={Authorization:'Bearer '+result.token};
  const [me,profile]=await Promise.all([json('/auth/me',{headers}),json('/profile/me',{headers})]);
  if(me?.id!==result.user.id||profile?.id!==result.user.id)throw Error('The server could not verify your account.');
  if(current!==generation)throw Error('Sign-in cancelled.');
  session={token:result.token,user:Object.freeze({id:me.id,name:String(me.name||''),email:String(me.email||'')})};
  return {user:session.user,profile};
 }finally{busy=false}
}
function signOut({forget=true}={}){try{localStorage.setItem('arevVivoSessionHint','0')}catch{}const owner=session?.user.id;window.AreVOriginalBindings?.disconnect();window.AreVOriginalTransport?.disconnect();++generation;session=null;if(forget)void window.AreVVault?.forgetSession(owner).catch(()=>{});window.google?.accounts?.id?.disableAutoSelect();}
function mount(){
 const byId=id=>document.getElementById(id);
 const btn=byId('vivoGoogleButton'),regBtn=byId('vivoGoogleRegisterButton'),slot=byId('vivoGoogleSlot'),status=byId('vivoGoogleStatus'),panel=byId('vivoGoogleProfile'),out=byId('vivoGoogleLogout'),dialog=byId('vivoConsentDialog'),notice=byId('vivoConsentStatus'),close=byId('vivoConsentClose'),register=byId('vivoRegisterStart'),legal=byId('rConsent'),title=byId('vivoConsentTitle');
 if(!btn||!regBtn||!slot||!status||!panel||!out||!dialog||!notice||!close||!register||!legal||!title)return;
 const consent=()=>Boolean(window.arevSignupConsent?.read());
 let googleReady=false,loadError='',receiving=false,renderTimedOut=false,opening='',openingTimer=0,openingAway=false,openingGeneration=0;
 let startupRevealTimer=0,startupReleased=false,restorePending=true;
 const webRoot=document.documentElement,webApp=byId('app');
 const returnOwner=()=>{try{return sessionStorage.getItem('gOpenPriv')==='1'?sessionStorage.getItem('arevAddReturnOwner'):null}catch(e){return null}};
 const returning=!!returnOwner();let returnSheetHeld=false;
 const authLanguage=()=>window.AreVLocale?.language()||'en',trAuth=v=>window.AreVLocale?.lookup(v,authLanguage())??v;
 function resetLanguageIfEmpty(){if(addOwner()||session||Object.keys(vivoSavedAccounts()).length)return;lang='en';try{localStorage.removeItem('psLang2')}catch(e){}applyAll();window.uiTrWalk?.(document.body)}
 const clearReturn=()=>{try{sessionStorage.removeItem('gOpenPriv');sessionStorage.removeItem('arevAddReturnOwner')}catch(e){}webRoot.classList.remove('arev-add-return')};
 if(returning&&webRoot.classList.contains('arev-web'))webRoot.classList.add('arev-add-return');
 const holdWeb=()=>{if(!webRoot.classList.contains('arev-web'))return;webRoot.classList.add('arev-web-restore');if(webApp)webApp.inert=true;};
 const revealWeb=()=>{if(!webRoot.classList.contains('arev-web'))return;webRoot.classList.remove('arev-web-restore');if(webApp)webApp.inert=false;if(returnSheetHeld){byId('sheet').inert=false;returnSheetHeld=false}};
 const sessionHint=present=>{try{localStorage.setItem('arevVivoSessionHint',present?'1':'0')}catch{}};
 if(webRoot.classList.contains('arev-web-restore'))holdWeb();
 const releaseStartup=(immediate=false)=>{
  if(startupReleased||restorePending)return;
  const finish=()=>{clearTimeout(startupRevealTimer);startupRevealTimer=0;startupReleased=true;window.__arevGoogleReadyDone?.();};
  if(immediate){finish();return;}
  if(!startupRevealTimer)startupRevealTimer=setTimeout(finish,450);
 };
 const rememberStep=kind=>{try{if(kind==='register')sessionStorage.setItem('arevVivoAuthStep','register');else sessionStorage.removeItem('arevVivoAuthStep');}catch(e){}};
 const restoreStep=()=>{try{return sessionStorage.getItem('arevVivoAuthStep')==='register';}catch(e){return false;}};
 const addOwner=()=>{try{return sessionStorage.getItem('gAddFlow')==='1'?sessionStorage.getItem('arevVivoAddOwner'):null}catch(e){return null}};
 function clearAddFlow(){try{sessionStorage.removeItem('gAddFlow');sessionStorage.removeItem('arevVivoAddOwner');localStorage.removeItem('gAddFrom')}catch(e){}byId('addBack')?.remove()}
 function showAddBack(){
  if(!addOwner()||byId('addBack'))return;
  const back=document.createElement('button');back.id='addBack';back.type='button';back.className='ibtn';back.innerHTML=ic('back');back.setAttribute('aria-label',({ru:'Назад',hy:'Հետ',el:'Πίσω',ar:'رجوع'})[lang]||'Back');back.style.cssText='position:fixed;left:14px;top:14px;z-index:60;width:42px;height:42px;border-radius:50%;border:1px solid var(--line);background:var(--card);color:var(--text);cursor:pointer';
  back.onclick=async()=>{if(busy||receiving||opening||back.disabled)return;back.disabled=true;receiving=true;syncConsent();const owner=addOwner();try{const saved=await window.AreVVault.restoreSession(owner);if(!saved||saved.user!==owner||saved.profile?.id!==owner)throw Error('Saved account could not be verified');await window.AreVVault.put('vault','last-user',owner);sessionHint(true);clearAddFlow();if(stepOpen())closeStep();rememberStep('login');sessionStorage.setItem('arevAddReturnOwner',owner);sessionStorage.setItem('gOpenPriv','1');receiving=false;await restoreSaved(saved,true)}catch(e){receiving=false;back.disabled=false;syncConsent();show(e.message)}};
  document.body.append(back)
 }
 const leaveAuth=async(p,keep=false)=>{if(!keep)await persistent.revoke(p.id).catch(()=>{});signOut({forget:!keep});if(!keep){await window.AreVVault.forgetSession(p.id);dropVivoAccount(p.username);resetLanguageIfEmpty()}panel.hidden=true;form.hidden=true;input.value='';status.textContent='';register.hidden=false;if(keep){buttonSettlers.get(btn)?.();buttonSettlers.get(regBtn)?.()}syncConsent();if(keep){clearTimeout(toast.t);byId('toast').style.display='none';showAddBack()}else clearAddFlow();webRoot.classList.remove('arev-add-enter')};
 let switchingSaved=false;
 window.AreVSwitchSavedAccount=async(u,id)=>{if(switchingSaved||!session||!window.AreVOriginalBindings?.active()||id===session.user.id)return;switchingSaved=true;const owner=session.user.id;try{const saved=await window.AreVVault.restoreSession(id);if(!saved||saved.user!==id||saved.profile?.id!==id||saved.profile?.username!==u)throw Error('Saved account could not be verified. Sign in with Google again.');if(session?.user.id!==owner||!window.AreVOriginalBindings.active())return;closeSheet();await window.AreVOriginalBindings.leave(true);await window.AreVVault.put('vault','last-user',id);clearAddFlow();rememberStep('login');sessionHint(true);location.reload()}catch(e){toast(e.message)}finally{switchingSaved=false}};
 window.AreVForgetSavedAccount=async(u,id)=>{if(!session||id===session.user.id)return;const saved=await window.AreVVault.restoreSession(id);if(saved&&saved.profile?.id===id&&saved.profile?.username===u){await persistent.revoke(id).catch(()=>{});await window.AreVVault.forgetSession(id)}};
 function finishAddFlow(){clearAddFlow();try{if(sessionStorage.getItem('gOpenPriv')==='1'&&(!returnOwner()||returnOwner()===session?.user.id)){go('settings');accountsSheet()}}finally{clearReturn()}}

 const loaded={login:false,register:false},everReady={login:false,register:false},buttonSettlers=new WeakMap();
 const page=byId('pageLogin'),loginSlot=byId('vivoLoginSlot');
 if(!page||!loginSlot)return;
 // Keep the entire login panel inside the visible mobile browser area, even
 // when its first reported layout viewport still includes the browser chrome.
 const fitLoginViewport=()=>{
  const vv=window.visualViewport;
  if(vv&&Math.abs(vv.scale-1)>.02)return;
  const h=Math.min(window.innerHeight||Infinity,vv?.height||Infinity);
  if(Number.isFinite(h)&&h>0)page.parentElement.style.setProperty('--vivo-visible-height',Math.floor(h)+'px');
 };
 fitLoginViewport();
 window.addEventListener('resize',fitLoginViewport,{passive:true});
 window.visualViewport?.addEventListener('resize',fitLoginViewport,{passive:true});
 window.addEventListener('pageshow',fitLoginViewport);

 // The login panel is hidden while a session restores. Its hidden clientWidth
 // is zero; use the layout viewport, not a transient/hidden measurement.
 const buttonWidth=()=>Math.min(400,Math.max(180,Math.floor((window.innerWidth||document.documentElement.clientWidth||360)-56)));
 const renderedWidths=new WeakMap();let googleResizeTimer=0;
 window.addEventListener('resize',()=>{clearTimeout(googleResizeTimer);googleResizeTimer=setTimeout(()=>{if(!googleReady||busy||receiving||opening||session)return;for(const [host,kind] of [[btn,'login'],[regBtn,'register']])if(Math.abs((renderedWidths.get(host)||0)-buttonWidth())>8)renderGoogle(host,kind)},180)},{passive:true});
 const stepOpen=()=>page.classList.contains('vivo-step-open');
 const modeNow=()=>stepOpen()?'register':'login';
 const show=s=>{const key=window.AreVLocale?.connectionNotice(s)??s;(stepOpen()?notice:status).textContent=trAuth(key);};
 function localizeAuth(){const l=authLanguage();page.querySelectorAll('[data-auth-copy]').forEach(el=>{el.textContent=trAuth(el.dataset.authCopy)});page.querySelectorAll('[data-auth-placeholder]').forEach(el=>{el.placeholder=trAuth(el.dataset.authPlaceholder)});close.setAttribute('aria-label',trAuth('Back'));byId('addBack')?.setAttribute('aria-label',trAuth('Back'));window.arevSignupConsent?.setLanguage(l)}
 localizeAuth();
 function clearOpening(){clearTimeout(openingTimer);opening='';openingAway=false;openingGeneration++;}
 function beginOpening(kind){
  if(opening||kind!==modeNow()||busy||receiving||session||(kind==='register'&&!consent()))return;
  opening=kind;openingAway=document.hidden||!document.hasFocus();const attempt=++openingGeneration;
  void checkHealth().catch(()=>{});
  // Do not change the Google iframe during its own click dispatch.
  setTimeout(()=>{if(openingGeneration===attempt&&opening&&!receiving)syncConsent();},0);
  openingTimer=setTimeout(()=>{if(openingGeneration===attempt){clearOpening();syncConsent();}},120000);
 }
 function onReturn(){if(!opening||!openingAway||receiving||document.hidden)return;clearOpening();syncConsent();}
 window.addEventListener('blur',()=>{if(opening)openingAway=true;});
 window.addEventListener('focus',onReturn);
 document.addEventListener('visibilitychange',()=>{if(document.hidden&&opening)openingAway=true;else if(!document.hidden)onReturn();});
 window.addEventListener('pageshow',event=>{if(event.persisted&&!receiving&&!busy){clearOpening();syncConsent();}});
 function closeStep(){clearOpening();rememberStep('login');page.classList.remove('vivo-step-open');dialog.inert=true;dialog.setAttribute('aria-hidden','true');window.arevSignupConsent?.reset();syncConsent();if(!session)register.focus({preventScroll:true});}
 function syncConsent(){
  const allowed=consent(),active=modeNow(),loginReady=googleReady&&loaded.login,registerReady=googleReady&&loaded.register;
  if(loadError||renderTimedOut)releaseStartup(true);else if(loginReady&&registerReady)releaseStartup();
  loginSlot.hidden=!!session&&!panel.hidden;
  for(const [kind,container,ready] of [['login',loginSlot,loginReady],['register',slot,registerReady]]){const working=kind===active&&(opening===kind||busy||receiving),unavailable=!ready&&(!!loadError||renderTimedOut&&!everReady[kind]),loading=working||(!ready&&!unavailable);container.dataset.ready=String(ready);container.dataset.unavailable=String(unavailable);container.dataset.working=String(working);container.dataset.loading=String(loading);container.setAttribute('aria-busy',String(loading));}
  slot.dataset.consent=String(allowed);
  register.disabled=!!opening||busy||receiving;close.disabled=!!opening||busy||receiving;
  for(const [kind,host,ready] of [['login',btn,loginReady],['register',regBtn,registerReady]]){
   const shown=kind===active&&ready&&(!session||(receiving&&panel.hidden));
   host.classList.toggle('vivo-google-ready',shown);
   host.setAttribute('aria-hidden',shown?'false':'true');
   host.inert=!shown||(kind==='register'&&!allowed)||busy||receiving||opening===kind;
  }
  if(!session&&!busy&&!receiving){
   if(active==='register')notice.textContent=trAuth(loadError||(!allowed?'Accept the terms and confirm your age.':!registerReady&&renderTimedOut&&!everReady.register?'Google sign-in is unavailable. Try again shortly.':''));
   else if(loadError||(!loginReady&&renderTimedOut&&!everReady.login))status.textContent=trAuth(loadError||'Google sign-in is unavailable. Try again shortly.');
   else if(status.textContent===trAuth('Google sign-in is unavailable. Try again shortly.'))status.textContent='';
  }
 }
 byId('rConsent')?.addEventListener('change',syncConsent);
 const oldRegister=document.querySelector('#pageReg [data-act="register"]');
 if(oldRegister)new MutationObserver(syncConsent).observe(oldRegister,{attributes:true,attributeFilter:['disabled']});
 function openRegistration(restore=false){if(stepOpen()||opening||busy||receiving||session)return;clearOpening();rememberStep('register');localizeAuth();window.arevSignupConsent?.reset();legal.hidden=false;status.textContent='';dialog.inert=false;dialog.setAttribute('aria-hidden','false');dialog.scrollTop=0;page.classList.add('vivo-step-open');syncConsent();if(!restore)close.focus({preventScroll:true});}
 register.addEventListener('click',()=>openRegistration(false));
 close.addEventListener('click',()=>{if(!opening&&!busy&&!receiving)closeStep();});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&stepOpen()&&!opening&&!busy&&!receiving)closeStep();});
 const form=byId('vivoUsernameForm'),input=byId('vivoUsername');
 async function profileRequest(method,username){if(!session)throw Error('Sign in with Google first.');return json('/profile/me',{method,headers:{Authorization:'Bearer '+session.token,...(method==='POST'?{'Content-Type':'application/json'}:{})},...(method==='POST'?{body:JSON.stringify({username})}:{})});}
 async function renderProfile(p,restoreView=false,preflight=null){
  if(!p||p.id!==session?.user.id)throw Error('Your profile could not be verified.');form.hidden=!!p.username;
  if(!p.username){panel.hidden=false;loginSlot.hidden=true;register.hidden=true;show('Choose a unique username.');return}
  panel.hidden=true;status.textContent='';notice.textContent='';
  const current=generation,owner=session.user.id;
  const request=async(path,body,deviceToken,options={})=>{
   if(!session||generation!==current||session.user.id!==owner)throw Error('Session expired. Please sign in again.');
   if(!/^\/v6\/[a-z0-9/-]+$/.test(path))throw Error('Unavailable operation');
   const prepared=body===undefined&&preflight?.get(path);
   if(prepared&&prepared.device===deviceToken)return prepared.promise;
   const active=session,appleMobile=/iPad|iPhone|iPod/i.test(navigator.userAgent)||(/Mac/i.test(navigator.platform||'')&&navigator.maxTouchPoints>1);
   if(!options.keepalive&&persistent.due(active.token))await renewAccess(active);
   const receivePath=['/v6/messages/poll','/v6/messages/wait-chat','/v6/messages/wait-call'].includes(path);
   const perform=()=>json(path,{signal:options.signal,priority:options.priority===true||receivePath?'high':'auto',keepalive:options.keepalive===true,method:body===undefined?'GET':'POST',headers:{Authorization:'Bearer '+active.token,...(deviceToken?{'X-Arev-Device':deviceToken}:{}),...(body===undefined?{}:{'Content-Type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})},path==='/v6/messages/poll'?6500:path==='/v6/capabilities'?7000:(path==='/v6/profiles/peer'&&options.presence===true)?3500:(path==='/v6/messages/status'&&body?.presence)?3500:options.signal?25000:(appleMobile&&options.priority===true&&(path==='/v6/profiles/lookup'||path==='/v6/profiles/peer'||path==='/v6/messages/send'&&body?.kind==='message'))?10000:restorePending&&restoreView?7000:25000);
   try{return await perform()}catch(e){
    if(e.httpStatus!==401&&e.code!=='persistent_session_revoked')throw e;
    const before=active.token,after=await renewAccess(active,true);if(after===before)throw e;return perform();
   }
  };
  let finishPairing=null;try{
  let transport;try{transport=await window.AreVOriginalTransport.connect(p,request,window.AreVVault)}catch(e){if(e.code!=='device_pairing_required')throw e;preflight?.clear();if(returnSheetHeld)closeSheet();window.AreVOriginalBindings?.clearPreview();restorePending=false;window.__arevRestoringSession=false;webRoot.classList.remove('arev-add-return');revealWeb();releaseStartup(true);finishPairing=await window.AreVOriginalBackupUI.linkDevice(p,request);if(current!==generation)return;transport=await window.AreVOriginalTransport.connect(p,request,window.AreVVault)}
  if(current!==generation)return;
  await window.AreVVault.rememberSession(p.id,session.token,{id:p.id,username:p.username,name:p.name||session.user.name,email:session.user.email});
  if(current!==generation){await window.AreVVault.forgetSession(p.id);return}
  if(!restoreView&&!finishPairing)await enablePersistence(p,false);
  if(current!==generation)return;
  await window.AreVOriginalBindings.enter({profile:{...p,name:p.name||session.user.name},transport,restoreView,store:{get:k=>window.AreVVault.get('vault','original-binding|'+p.id+'|'+k),put:(k,v)=>window.AreVVault.put('vault','original-binding|'+p.id+'|'+k,v)},onSignOut:keep=>leaveAuth(p,keep)});
  if(current!==generation)return;rememberVivoAccount(p.username,p.id);finishAddFlow();sessionHint(true);restorePending=false;window.__arevRestoringSession=false;revealWeb();releaseStartup(true);if(restoreView||finishPairing)void enablePersistence(p,restoreView);
  }finally{finishPairing?.()}
 }
 form.addEventListener('submit',async e=>{e.preventDefault();if(!session||receiving)return;const user=session.user.id;receiving=true;const submit=form.querySelector('button[type=submit]');if(submit)submit.disabled=true;try{const p=await profileRequest('POST',input.value.trim().toLowerCase());if(session?.user.id===user)await renderProfile(p);}catch(e){if(session?.user.id===user){panel.hidden=false;form.hidden=false;show(e.message==='API: HTTP 409'?'That username is unavailable or has already been set.':e.message);}}finally{receiving=false;if(submit)submit.disabled=false;syncConsent()}});
 out.addEventListener('click',()=>{signOut();panel.hidden=true;form.hidden=true;input.value='';status.textContent='';register.hidden=false;resetLanguageIfEmpty();syncConsent();});
 async function receive(result){
  if(busy||receiving||session)return;
  const mode=modeNow();clearOpening();
  if(result?.state!==mode){syncConsent();show('Google sign-in was cancelled. Please try again.');return;}
  if(mode==='register'&&!consent()){syncConsent();show('Accept the terms and confirm your age to register.');return;}
  receiving=true;syncConsent();btn.inert=true;regBtn.inert=true;close.disabled=true;
  show('Verifying your account…');
  try{
   const {user,profile:p}=await signIn(result?.credential,mode,window.arevSignupConsent?.read(),show);
   if(mode==='login'&&!p.username){signOut();throw Object.assign(Error('Account not found.'),{code:'account_not_found'});}
   if(mode==='register'&&p.username){signOut();throw Object.assign(Error('An account already exists.'),{code:'account_already_exists'});}
   byId('vivoGoogleName').textContent=user.name||user.email||user.id;
   if(stepOpen())closeStep();panel.hidden=!!p.username;loginSlot.hidden=!p.username;register.hidden=true;status.textContent='';
   if(session?.user.id===user.id)await renderProfile(p);
  }catch(e){signOut({forget:false});panel.hidden=true;form.hidden=true;register.hidden=false;show(e.code==='account_not_found'?'Account not found. Choose Create an account.':e.code==='account_already_exists'?'An account already exists. Go back and sign in.':e.name==='AbortError'?({
    '/health':'ArevChat server connection timed out. Try again.',
    '/auth/google':'Google verification timed out on the ArevChat server. Try again.',
    '/auth/me':'Account verification timed out. Try signing in again.',
    '/profile/me':'Profile loading timed out. Try signing in again.'
   }[e.arevStage]||'The server did not respond. Try again.'):e instanceof TypeError?'Unable to connect to the server. Try again.':e.message);}
  finally{receiving=false;close.disabled=false;if(stepOpen()&&!session){const error=notice.textContent;syncConsent();notice.textContent=error;}else syncConsent();}
 }
 if(location.origin!=='https://web.arevchat.com'){restorePending=false;revealWeb();loadError='Google sign-in is available at web.arevchat.com.';syncConsent();return;}
 const googleObservers=new WeakMap();
 function renderGoogle(host,kind){
  googleObservers.get(host)?.disconnect();loaded[kind]=false;host.replaceChildren();
  const width=buttonWidth();renderedWidths.set(host,width);
  const seen=new WeakSet(),completed=new WeakSet(),observed=new Set();let timer=0,stopped=false,geometry='';
  const frames=()=>[...host.querySelectorAll('iframe')].filter(el=>el.getBoundingClientRect().width>0&&el.getBoundingClientRect().height>0&&getComputedStyle(el).display!=='none');
  const boxSize=el=>Math.round(el.getBoundingClientRect().height);
  const sizeKey=()=>[...host.children,...host.querySelectorAll('iframe')].map(el=>boxSize(el)).join(',');
  const single=()=>{const f=frames();return f.length===1&&completed.has(f[0])&&boxSize(f[0])<=48&&[...host.children].every(el=>boxSize(el)<=48)};
  function settle(){if(stopped)return;loaded[kind]=false;clearTimeout(timer);syncConsent();timer=setTimeout(()=>{if(stopped||!single())return;loaded[kind]=everReady[kind]=true;syncConsent()},180)}
  const changed=()=>{const next=sizeKey();if(next!==geometry){geometry=next;settle()}};
  const sizing=typeof ResizeObserver==='function'?new ResizeObserver(changed):null;
  const watch=()=>{
   const nodes=new Set([...host.children,...host.querySelectorAll('iframe')]);
   for(const node of [...observed])if(!nodes.has(node)){sizing?.unobserve(node);observed.delete(node)}
   for(const node of nodes)if(!observed.has(node)){observed.add(node);sizing?.observe(node)}
   for(const frame of host.querySelectorAll('iframe'))if(!seen.has(frame)){seen.add(frame);frame.addEventListener('load',()=>{if(stopped)return;completed.add(frame);settle()},{once:true})}
   changed();
  };
  const observer=new MutationObserver(records=>{if(records.some(r=>r.type==='childList'||r.target!==host)){watch();if(!single()&&loaded[kind])settle()}});
  const cleanup={disconnect(){stopped=true;clearTimeout(timer);observer.disconnect();sizing?.disconnect()}};
  googleObservers.set(host,cleanup);buttonSettlers.set(host,settle);observer.observe(host,{childList:true,subtree:true,attributes:true,attributeFilter:['style','width','height','hidden']});
  window.google.accounts.id.renderButton(host,{theme:'outline',size:'large',text:kind==='register'?'signup_with':'signin_with',shape:'pill',locale:authLanguage(),width,state:kind,click_listener:()=>beginOpening(kind)});watch();
 }
 if(restoreStep()&&!document.documentElement.classList.contains('hasme')){restorePending=false;openRegistration(true);}
 else if(document.documentElement.classList.contains('hasme'))rememberStep('login');
 const script=byId('vivoGoogleSdk');let googleLocale=authLanguage();
 window.AreVAuthLanguageChanged=()=>{localizeAuth();const next=authLanguage();if(googleReady&&next!==googleLocale&&!busy&&!receiving&&!opening){googleLocale=next;renderGoogle(btn,'login');renderGoogle(regBtn,'register');syncConsent()}};

 function initializeGoogle(){if(googleReady)return;try{googleLocale=authLanguage();window.google.accounts.id.initialize({client_id:CLIENT_ID,callback:receive,ux_mode:'popup',auto_select:false});renderGoogle(btn,'login');renderGoogle(regBtn,'register');googleReady=true;syncConsent();}catch(e){loadError='Unable to initialize Google sign-in.';syncConsent();}}
 if(window.google?.accounts?.id)initializeGoogle();else if(script){script.addEventListener('load',initializeGoogle,{once:true});script.addEventListener('error',()=>{loadError='Unable to load Google sign-in.';syncConsent();},{once:true});}
 setTimeout(()=>{renderTimedOut=true;syncConsent();},6500);
 void persistent.flushRevocations().catch(()=>{});
 // Local history is already available to a previously verified device offline.
 // Open it immediately on a normal refresh; authorize all network traffic separately.
 async function bootCached(saved,local,attempt){
  const p=saved.profile,V=window.AreVVault,B=window.AreVOriginalBindings,T=window.AreVOriginalTransport;
  if(!p?.username||p.id!==saved.user||!local?.device?.token||!local.privateKey||!local.publicKey)return false;
  const cachedOwner=J('arevVivoOriginal:'+p.id+':psUsers2',{})[p.username];if(cachedOwner?.ruid!==p.id||cachedOwner?.hash!=='vivo-authorized')return false;
  if(await V.get('vault',p.id+'|original-stage')||attempt!==generation||session)return false;
  const active={token:saved.token,user:Object.freeze({id:p.id,name:p.name||p.username,email:p.email||''})};
  let authorized=false,checking=false,retryTimer=0,offlineNotified=false,verifyJob=null;
  const transport=T.open({profile:p,identity:local,request:async(path,body,deviceToken,options={})=>{
   if(!authorized||!valid())throw Error('Offline. Connect to ArevChat to synchronize.');
   if(!options.keepalive&&persistent.due(active.token))await renewAccess(active);
   if(!valid()||!authorized)throw Error('Session changed');
   const receivePath=['/v6/messages/poll','/v6/messages/wait-chat','/v6/messages/wait-call'].includes(path);
   const perform=()=>json(path,{signal:options.signal,priority:options.priority===true||receivePath?'high':'auto',keepalive:options.keepalive===true,method:body===undefined?'GET':'POST',headers:{Authorization:'Bearer '+active.token,...(deviceToken?{'X-Arev-Device':deviceToken}:{}),...(body===undefined?{}:{'Content-Type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})},path==='/v6/messages/poll'?6500:path==='/v6/capabilities'?7000:(path==='/v6/profiles/peer'&&options.presence===true)?3500:(path==='/v6/messages/status'&&body?.presence)?3500:25000);
   try{return await perform()}catch(e){if(e.httpStatus!==401&&e.code!=='persistent_session_revoked')throw e;const before=active.token,after=await renewAccess(active,true);if(!valid()||!authorized||after===before)throw e;return perform()}
  },store:{get:k=>V.get('vault','original-transport|'+k),put:(k,v)=>V.put('vault','original-transport|'+k,v)}});
  const valid=()=>generation===attempt&&session===active&&B.transport()===transport;
  const stop=()=>{if(!authorized)window.AreVCancelForegroundPrime?.();authorized=false;clearTimeout(retryTimer);window.removeEventListener('online',verify);document.removeEventListener('visibilitychange',visibleVerify);if(window.AreVRetryConnection===verify)window.AreVRetryConnection=null};
  session=active;
  try{await B.enterOffline({profile:p,transport,quiet:true,store:{get:k=>V.get('vault','original-binding|'+p.id+'|'+k),put:(k,v)=>V.put('vault','original-binding|'+p.id+'|'+k,v)},onSignOut:async keep=>{stop();await leaveAuth(p,keep)}})}catch(e){stop();session=null;B.disconnect();throw e}
  if(!valid())return true;
  rememberVivoAccount(p.username,p.id);finishAddFlow();sessionHint(true);restorePending=false;window.__arevRestoringSession=false;receiving=false;revealWeb();releaseStartup(true);
  function verify(){
   if(verifyJob)return verifyJob;
   if(!valid()||!window.__arevOriginalOffline||authorized)return Promise.resolve(authorized);
   const job=verifyAttempt();verifyJob=job;return job.finally(()=>{if(verifyJob===job)verifyJob=null});
  }
  function visibleVerify(){if(!document.hidden)void verify()}
  async function verifyAttempt(){
   checking=true;connectionInfo.phase='verifying';
   try{
    await renewAccess(active);if(!valid()||!window.__arevOriginalOffline)return;
    const headers={Authorization:'Bearer '+active.token},dh={...headers,'X-Arev-Device':local.device.token};
    const [who,profile,account]=await verifySavedRoutes(headers,dh,()=>valid()&&window.__arevOriginalOffline,(device,account)=>{
     // The protected device/list endpoint authenticates the bearer and exact
     // saved device. The account key must match the verified local identity.
     // Only presence may be reported here; the transport remains unauthorized
     // until all four original checks complete.
     if(!valid()||!window.__arevOriginalOffline||device?.current!==local.device.id||!account?.initialized||!V.same(local.publicKey,account.publicKey))return;
     window.AreVPrimeForeground?.((body,options)=>json('/v6/messages/status',{method:'POST',priority:'high',keepalive:options.keepalive===true,headers:{...dh,'Content-Type':'application/json'},body:JSON.stringify(body)},3500));
    });
    if(!valid()||!window.__arevOriginalOffline)return;
    if(who?.id!==p.id||profile?.id!==p.id)throw Error('Saved account could not be verified.');
    if(!account?.initialized)throw Error('Account key unavailable.');
    if(profile.username!==p.username||!V.same(local.publicKey,account.publicKey)){
     // A changed identity must use the ordinary verified recovery/pairing flow.
     stop();window.__arevOriginalPreview=true;B.clearPreview();
     try{await renderProfile(profile,true)}catch(e){signOut({forget:false});show(e.message)}
     return;
    }
    if(!valid()||!window.__arevOriginalOffline)return;
    authorized=true;window.removeEventListener('online',verify);document.removeEventListener('visibilitychange',visibleVerify);clearTimeout(retryTimer);if(window.AreVRetryConnection===verify)window.AreVRetryConnection=null;
    B.resumeOffline(transport);connectionInfo.phase='online';connectionInfo.error='';connectionInfo.path='';void enablePersistence(profile,true);return true;
   }catch(e){
    if(valid())window.AreVCancelForegroundPrime?.();authorized=false;connectionInfo.phase='offline';connectionFailure(e);if(!valid()||!window.__arevOriginalOffline)return false;
    if(await confirmDenial(e,active.token,p.id)&&valid()){stop();await B.leave();return}
    if(valid()&&window.__arevOriginalOffline){if(!offlineNotified){offlineNotified=true;toast('Offline. Saved chat history is available.')}clearTimeout(retryTimer);retryTimer=setTimeout(verify,5000)}
   }finally{checking=false}
  }
  window.AreVRetryConnection=verify;window.addEventListener('online',verify);document.addEventListener('visibilitychange',visibleVerify);void verify();return true;
 }
 // Verify a restored encrypted session and its device before using any account state.
 async function restoreSaved(preloaded=null,fromAdd=false){let saved=null,attempt=generation,prepared=new Map(),preserveSession=false;
  // Cancel Add Account in the already-loaded page. Keep login visible until
  // the verified local account preview is ready; never show an empty shell.
  if(fromAdd)restorePending=true;
  const clearReturnPreview=()=>{if(fromAdd)closeSheet();window.AreVOriginalBindings?.clearPreview()};
  try{saved=preloaded||await window.AreVVault.restoreSession();if(!saved||session||busy||receiving||attempt!==generation)return;
   window.__arevRestoringSession=true;if(fromAdd){if(webApp)webApp.inert=true;byId('sheet').inert=true;returnSheetHeld=true}else holdWeb();receiving=true;syncConsent();
   // Run independent read-only session checks concurrently; never unlock a live
   // account until both account and device verification succeed.
   const restoreTimeout=12000;
   const cached=saved.profile,local=cached?.id===saved.user&&cached?.username?await window.AreVVault.readIdentity(cached.id):null;
   if(!fromAdd&&webRoot.classList.contains('arev-web')&&await bootCached(saved,local,attempt))return;
   const renewal=persistent.run(saved.user,saved.token);void renewal.catch(()=>{});
   // Only previously verified, encrypted local data is rendered during verification. The preview has no working network transport or user controls.
   if((fromAdd||!returning)&&webRoot.classList.contains('arev-web')&&saved.profile?.id===saved.user&&saved.profile?.username){try{if(local?.device?.token&&local.privateKey){const transport=window.AreVOriginalTransport.open({profile:cached,identity:local,request:async()=>{throw Error('Offline. Connect to ArevChat to synchronize.')},store:{get:k=>window.AreVVault.get('vault','original-transport|'+cached.id+'|'+k),put:(k,v)=>window.AreVVault.put('vault','original-transport|'+cached.id+'|'+k,v)}});await window.AreVOriginalBindings.enterOffline({profile:cached,transport,preview:true,store:{get:k=>window.AreVVault.get('vault','original-binding|'+cached.id+'|'+k),put:(k,v)=>window.AreVVault.put('vault','original-binding|'+cached.id+'|'+k,v)}});if(fromAdd){go('settings');accountsSheet()}}}catch(e){clearReturnPreview()}}
   saved.token=await renewal;if(attempt!==generation)return;
   const headers={Authorization:'Bearer '+saved.token},verification=Promise.allSettled([json('/auth/me',{headers},restoreTimeout),json('/profile/me',{headers},restoreTimeout)]);
   const prepare=(path,device)=>{const promise=json(path,{method:'GET',headers:{...headers,...(device?{'X-Arev-Device':device}:{})}},restoreTimeout);void promise.catch(()=>{});prepared.set(path,{device,promise})};
   if(local?.device?.token&&local.privateKey){prepare('/v6/device/account',undefined);for(const path of ['/v6/device/list','/v6/call/config','/v6/settings','/v6/profile/details','/v6/chat/preferences','/v6/blocks'])prepare(path,local.device.token)}
   const checked=await verification,deviceChecks=await Promise.allSettled(['/v6/device/account','/v6/device/list'].filter(path=>prepared.has(path)).map(path=>prepared.get(path).promise)),failed=checked.filter(r=>r.status==='rejected');
   const definitive=[...failed,...deviceChecks.filter(r=>r.status==='rejected')].find(r=>isDenialCandidate(r.reason));
   if(definitive)throw definitive.reason;
   if(failed.length)throw (failed.find(r=>isDenialCandidate(r.reason))||failed[0]).reason;
   const [identity,p]=checked.map(r=>r.value);
   if(attempt!==generation||session)return;
   if(identity?.id!==saved.user||p?.id!==saved.user||!p.username)throw Error('Saved account could not be verified.');if(me&&me!==p.username)window.AreVOriginalBindings?.clearPreview();
   session={token:saved.token,user:Object.freeze({id:identity.id,name:String(identity.name||''),email:String(identity.email||'')})};
   byId('vivoGoogleName').textContent=session.user.name||session.user.email||session.user.id;
   panel.hidden=true;register.hidden=true;await renderProfile(p,true,prepared);
  }catch(e){if(attempt!==generation)return;if(!fromAdd)window.AreVOriginalBindings?.clearPreview();const denied=await confirmDenial(e,saved?.token,saved?.user);if(attempt!==generation)return;if(denied)clearReturnPreview();if(saved?.profile?.id===saved?.user&&!denied){try{const p=saved.profile,identity=await window.AreVVault.readIdentity(p.id);if(identity?.device?.token&&identity.privateKey){window.AreVOriginalBindings?.clearPreview();window.AreVOriginalBindings?.disconnect();session=null;if(await bootCached(saved,identity,attempt))return}}catch(err){session=null;window.AreVOriginalBindings?.disconnect();window.__arevOriginalOwnerId=null;me=null}}// A broken cache, malformed response or non-auth endpoint must not
  // delete the encrypted credential. The user can retry or sign in again.
  preserveSession=!denied&&(!!saved||localStorage.getItem('arevVivoSessionHint')==='1');
  if(fromAdd){clearReturnPreview();if(!me){webRoot.classList.remove('hasme');webApp.style.display='none';byId('auth').style.display='';byId('screen').replaceChildren()}}if(denied)clearReturn();signOut({forget:denied});panel.hidden=true;form.hidden=true;register.hidden=false;
  show(denied?'Sign in with Google again.':'Connection interrupted. Your saved session has not been removed.');
  if(preserveSession){const retryButton=document.createElement('button');retryButton.type='button';retryButton.className='vivoSessionRetry';retryButton.textContent=AT('Повторить подключение','Retry connection');retryButton.onclick=()=>location.reload();status.append(document.createElement('br'),retryButton)}
  }
  finally{prepared.clear();restorePending=false;window.__arevRestoringSession=false;receiving=false;sessionHint(preserveSession||!!session&&!!window.AreVOriginalBindings?.active());webRoot.classList.remove('arev-add-return','arev-add-enter');revealWeb();syncConsent();if(session&&window.AreVOriginalBindings?.active())releaseStartup(true)}
 }
 if(!restoreStep()&&!addOwner())void restoreSaved();else{restorePending=false;revealWeb();syncConsent();showAddBack();}
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
})();