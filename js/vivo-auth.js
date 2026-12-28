(function(){
'use strict';
const API='https://api.arevchat.com';
const CLIENT_ID='3202816749-8dkl9baqef3cflpnjrcb3dmjevokpvo5.apps.googleusercontent.com';
let session=null, busy=false, generation=0;
async function json(path,options){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),25000);
 try{
  const res=await fetch(API+path,{...options,signal:controller.signal,mode:'cors',credentials:'omit',cache:'no-store',redirect:'error'});
  if(!res.ok){const e=Error('API: HTTP '+res.status);try{const b=await res.json();e.code=b.error;}catch{}throw e;}
  if(!/application\/json/i.test(res.headers.get('content-type')||''))throw Error('The API returned an unexpected response. Check Serveo.');
  return await res.json();
 }finally{clearTimeout(timer)}
}
async function signIn(credential,mode,acceptance){
 if(typeof credential!=='string'||!credential)throw Error('Google did not return a credential.');
 if(busy)throw Error('Sign-in is already in progress.');
 busy=true;session=null;const current=++generation;
 try{
  const health=await json('/health',{});
  if(health?.authModes!==true)throw Error('The server has not been updated yet.');
  const result=await json('/auth/google',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({credential,mode,...(mode==='register'?{consent:acceptance}:{})})});
  if(typeof result.token!=='string'||!result.token||typeof result.user?.id!=='string'||!result.user.id)throw Error('Invalid authentication response.');
  const me=await json('/auth/me',{headers:{Authorization:'Bearer '+result.token}});
  if(me?.id!==result.user.id)throw Error('The server could not verify your account.');
  if(current!==generation)throw Error('Sign-in cancelled.');
  session={token:result.token,user:Object.freeze({id:me.id,name:String(me.name||''),email:String(me.email||'')})};
  return session.user;
 }finally{busy=false}
}
function signOut(){++generation;session=null;window.google?.accounts?.id?.disableAutoSelect();}
function mount(){
 const byId=id=>document.getElementById(id);
 const btn=byId('vivoGoogleButton'),regBtn=byId('vivoGoogleRegisterButton'),slot=byId('vivoGoogleSlot'),status=byId('vivoGoogleStatus'),panel=byId('vivoGoogleProfile'),out=byId('vivoGoogleLogout'),dialog=byId('vivoConsentDialog'),notice=byId('vivoConsentStatus'),close=byId('vivoConsentClose'),register=byId('vivoRegisterStart'),legal=byId('rConsent'),title=byId('vivoConsentTitle');
 if(!btn||!regBtn||!slot||!status||!panel||!out||!dialog||!notice||!close||!register||!legal||!title)return;
 const consent=()=>Boolean(window.arevSignupConsent?.read());
 let googleReady=false,loadError='',receiving=false,renderTimedOut=false,opening='',openingTimer=0,openingAway=false,openingGeneration=0;
 const loaded={login:false,register:false};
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

 const buttonWidth=host=>Math.min(400,Math.max(200,Math.floor(host.parentElement?.clientWidth||page.clientWidth-32||360)));
 const stepOpen=()=>page.classList.contains('vivo-step-open');
 const modeNow=()=>stepOpen()?'register':'login';
 const show=s=>{(stepOpen()?notice:status).textContent=s;};
 function clearOpening(){clearTimeout(openingTimer);opening='';openingAway=false;openingGeneration++;}
 function beginOpening(kind){
  if(opening||kind!==modeNow()||busy||receiving||session||(kind==='register'&&!consent()))return;
  opening=kind;openingAway=document.hidden||!document.hasFocus();const attempt=++openingGeneration;
  // Do not change the Google iframe during its own click dispatch.
  setTimeout(()=>{if(openingGeneration===attempt&&opening&&!receiving)syncConsent();},0);
  openingTimer=setTimeout(()=>{if(openingGeneration===attempt){clearOpening();syncConsent();}},120000);
 }
 function onReturn(){if(!opening||!openingAway||receiving||document.hidden)return;clearOpening();syncConsent();}
 window.addEventListener('blur',()=>{if(opening)openingAway=true;});
 window.addEventListener('focus',onReturn);
 document.addEventListener('visibilitychange',()=>{if(document.hidden&&opening)openingAway=true;else if(!document.hidden)onReturn();});
 window.addEventListener('pageshow',event=>{if(event.persisted&&!receiving&&!busy){clearOpening();syncConsent();}});
 function closeStep(){clearOpening();page.classList.remove('vivo-step-open');dialog.inert=true;dialog.setAttribute('aria-hidden','true');window.arevSignupConsent?.reset();syncConsent();if(!session)register.focus({preventScroll:true});}
 function syncConsent(){
  const allowed=consent(),active=modeNow(),loginReady=googleReady&&loaded.login,registerReady=googleReady&&loaded.register;
  if((loginReady&&registerReady)||loadError||renderTimedOut)window.__arevGoogleReadyDone?.();
  loginSlot.hidden=!!session;
  for(const [kind,container,ready] of [['login',loginSlot,loginReady],['register',slot,registerReady]]){const working=kind===active&&(opening===kind||busy||receiving),loading=working||(!ready&&!loadError&&!renderTimedOut);container.dataset.ready=String(ready);container.dataset.unavailable=String(!ready&&(!!loadError||renderTimedOut));container.dataset.working=String(working);container.dataset.loading=String(loading);container.setAttribute('aria-busy',String(loading));}
  slot.dataset.consent=String(allowed);
  register.disabled=!!opening||busy||receiving;close.disabled=!!opening||busy||receiving;
  for(const [kind,host,ready] of [['login',btn,loginReady],['register',regBtn,registerReady]]){
   const shown=kind===active&&ready&&!session;
   host.classList.toggle('vivo-google-ready',shown);
   host.setAttribute('aria-hidden',shown?'false':'true');
   host.inert=!shown||(kind==='register'&&!allowed)||busy||receiving||opening===kind;
  }
  if(!session&&!busy&&!receiving){
   if(active==='register')notice.textContent=loadError||(!allowed?'Accept the terms and confirm your age.':!registerReady&&renderTimedOut?'Google sign-in is unavailable. Try again shortly.':'');
   else if(loadError||(!loginReady&&renderTimedOut))status.textContent=loadError||'Google sign-in is unavailable. Try again shortly.';
   else if(status.textContent==='Google sign-in is unavailable. Try again shortly.')status.textContent='';
  }
 }
 byId('rConsent')?.addEventListener('change',syncConsent);
 const oldRegister=document.querySelector('#pageReg [data-act="register"]');
 if(oldRegister)new MutationObserver(syncConsent).observe(oldRegister,{attributes:true,attributeFilter:['disabled']});
 function openRegistration(){if(stepOpen()||opening||busy||receiving||session)return;clearOpening();window.arevSignupConsent?.reset();legal.hidden=false;status.textContent='';dialog.inert=false;dialog.setAttribute('aria-hidden','false');dialog.scrollTop=0;page.classList.add('vivo-step-open');syncConsent();close.focus({preventScroll:true});}
 register.addEventListener('click',openRegistration);
 close.addEventListener('click',()=>{if(!opening&&!busy&&!receiving)closeStep();});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&stepOpen()&&!opening&&!busy&&!receiving)closeStep();});
 const form=byId('vivoUsernameForm'),input=byId('vivoUsername');
 async function profileRequest(method,username){if(!session)throw Error('Sign in with Google first.');return json('/profile/me',{method,headers:{Authorization:'Bearer '+session.token,...(method==='POST'?{'Content-Type':'application/json'}:{})},...(method==='POST'?{body:JSON.stringify({username})}:{})});}
 function renderProfile(p){if(!p||p.id!==session?.user.id)throw Error('Your profile could not be verified.');form.hidden=!!p.username;show(p.username?'Account @'+p.username+' is ready. Chat integration is not yet available.':'Choose a unique username.');}
 form.addEventListener('submit',async e=>{e.preventDefault();if(!session)return;const user=session.user.id;try{const p=await profileRequest('POST',input.value.trim().toLowerCase());if(session?.user.id===user)renderProfile(p);}catch(e){if(session?.user.id===user)show(e.message==='API: HTTP 409'?'That username is unavailable or has already been set.':e.message);}});
 out.addEventListener('click',()=>{signOut();panel.hidden=true;form.hidden=true;input.value='';status.textContent='';register.hidden=false;syncConsent();});
 async function receive(result){
  if(busy||receiving||session)return;
  const mode=modeNow();clearOpening();
  if(result?.state!==mode){syncConsent();show('Google sign-in was cancelled. Please try again.');return;}
  if(mode==='register'&&!consent()){syncConsent();show('Accept the terms and confirm your age to register.');return;}
  receiving=true;syncConsent();btn.inert=true;regBtn.inert=true;close.disabled=true;
  show('Verifying your account…');
  try{
   const user=await signIn(result?.credential,mode,window.arevSignupConsent?.read());
   const p=await profileRequest('GET');
   if(mode==='login'&&!p.username){signOut();throw Object.assign(Error('Account not found.'),{code:'account_not_found'});}
   if(mode==='register'&&p.username){signOut();throw Object.assign(Error('An account already exists.'),{code:'account_already_exists'});}
   byId('vivoGoogleName').textContent=user.name||user.email||user.id;
   if(stepOpen())closeStep();loginSlot.hidden=true;register.hidden=true;panel.hidden=false;status.textContent='Checking your profile…';
   if(session?.user.id===user.id)renderProfile(p);
  }catch(e){signOut();show(e.code==='account_not_found'?'Account not found. Choose Create an account.':e.code==='account_already_exists'?'An account already exists. Go back and sign in.':e.name==='AbortError'?'The server did not respond within 25 seconds.':e instanceof TypeError?'Unable to connect to the server. Try again.':e.message);}
  finally{receiving=false;close.disabled=false;if(stepOpen()&&!session){const error=notice.textContent;syncConsent();notice.textContent=error;}else syncConsent();}
 }
 if(location.origin!=='https://web.arevchat.com'){loadError='Google sign-in is available at web.arevchat.com.';syncConsent();return;}
 function renderGoogle(host,kind){
  const seen=new WeakSet();
  let frameLoaded=false,settleTimer=0,stopWatching=false;
  // Google can resize the standard button when its personalised iframe loads.
  // Reveal the real widget only once its initial outer geometry has settled.
  const settle=()=>{
   if(stopWatching||loaded[kind]||!frameLoaded)return;
   clearTimeout(settleTimer);
   settleTimer=setTimeout(()=>{
    const frame=host.querySelector('iframe'),rect=frame?.getBoundingClientRect();
    if(!rect||rect.width<=0||rect.height<=0)return;
    loaded[kind]=true;stopWatching=true;observer.disconnect();resize?.disconnect();syncConsent();
   },450);
  };
  const resize=typeof ResizeObserver==='function'?new ResizeObserver(settle):null;
  const watch=()=>{
   for(const frame of host.querySelectorAll('iframe')){
    if(seen.has(frame))continue;
    seen.add(frame);frameLoaded=false;
    resize?.observe(frame);
    if(frame.parentElement)resize?.observe(frame.parentElement);
    frame.addEventListener('load',()=>{if(host.contains(frame)){frameLoaded=true;settle();}});
   }
   settle();
  };
  const observer=new MutationObserver(watch);observer.observe(host,{childList:true,subtree:true,attributes:true,attributeFilter:['style','width','height']});
  window.google.accounts.id.renderButton(host,{theme:'outline',size:'large',text:kind==='register'?'signup_with':'signin_with',shape:'pill',locale:'en',width:buttonWidth(host),state:kind,click_listener:()=>beginOpening(kind)});watch();
 }
 const script=byId('vivoGoogleSdk');
 function initializeGoogle(){if(googleReady)return;try{window.google.accounts.id.initialize({client_id:CLIENT_ID,callback:receive,ux_mode:'popup',auto_select:false});renderGoogle(btn,'login');renderGoogle(regBtn,'register');googleReady=true;syncConsent();}catch(e){loadError='Unable to initialize Google sign-in.';syncConsent();}}
 if(window.google?.accounts?.id)initializeGoogle();else if(script){script.addEventListener('load',initializeGoogle,{once:true});script.addEventListener('error',()=>{loadError='Unable to load Google sign-in.';syncConsent();},{once:true});}
 setTimeout(()=>{renderTimedOut=true;syncConsent();},6500);
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
})();