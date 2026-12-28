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
 const btn=byId('vivoGoogleButton'),status=byId('vivoGoogleStatus'),panel=byId('vivoGoogleProfile'),out=byId('vivoGoogleLogout'),start=byId('vivoConsentStart'),dialog=byId('vivoConsentDialog'),notice=byId('vivoConsentStatus'),close=byId('vivoConsentClose'),register=byId('vivoRegisterStart'),legal=byId('rConsent'),title=byId('vivoConsentTitle');
 if(!btn||!status||!panel||!out||!start||!dialog||!notice||!close||!register||!legal||!title)return;
 const consent=()=>Boolean(window.arevSignupConsent?.read());
 let googleReady=false,loadError='',mode='login',receiving=false;
 const page=byId('pageLogin');
 const stepOpen=()=>!dialog.hidden;
 const show=s=>{(stepOpen()?notice:status).textContent=s;};
 function closeStep(){dialog.hidden=true;page.classList.remove('vivo-step-open');if(!session)start.focus();}
 function syncConsent(){
  const ready=mode==='login'||consent();
  btn.hidden=!!session||!googleReady;btn.inert=!ready||busy||receiving;btn.style.opacity=ready?'1':'.5';
  if(!session&&!busy&&!receiving)notice.textContent=loadError||(!googleReady?'Loading Google…':ready?'':'Accept the terms and confirm your age.');
 }
 byId('rConsent')?.addEventListener('change',syncConsent);
 const oldRegister=document.querySelector('#pageReg [data-act="register"]');
 if(oldRegister)new MutationObserver(syncConsent).observe(oldRegister,{attributes:true,attributeFilter:['disabled']});
 function openMode(next){if(stepOpen()||busy||receiving)return;mode=next;window.arevSignupConsent?.reset();legal.hidden=mode!=='register';title.textContent=mode==='register'?'Create an account':'Sign in with Google';status.textContent='';dialog.hidden=false;page.classList.add('vivo-step-open');if(googleReady)renderGoogle();syncConsent();close.focus();}
 start.addEventListener('click',()=>openMode('login'));
 register.addEventListener('click',()=>openMode('register'));
 close.addEventListener('click',()=>{if(!busy&&!receiving)closeStep();});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&stepOpen()&&!busy&&!receiving){closeStep();start.focus();}});
 const form=byId('vivoUsernameForm'),input=byId('vivoUsername');
 async function profileRequest(method,username){if(!session)throw Error('Sign in with Google first.');return json('/profile/me',{method,headers:{Authorization:'Bearer '+session.token,...(method==='POST'?{'Content-Type':'application/json'}:{})},...(method==='POST'?{body:JSON.stringify({username})}:{})});}
 function renderProfile(p){if(!p||p.id!==session?.user.id)throw Error('Your profile could not be verified.');form.hidden=!!p.username;show(p.username?'Account @'+p.username+' is ready. Chat integration is not yet available.':'Choose a unique username.');}
 form.addEventListener('submit',async e=>{e.preventDefault();if(!session)return;const user=session.user.id;try{const p=await profileRequest('POST',input.value.trim().toLowerCase());if(session?.user.id===user)renderProfile(p);}catch(e){if(session?.user.id===user)show(e.message==='API: HTTP 409'?'That username is unavailable or has already been set.':e.message);}});
 out.addEventListener('click',()=>{signOut();panel.hidden=true;form.hidden=true;input.value='';status.textContent='';start.hidden=false;register.hidden=false;syncConsent();});
 async function receive(result){
  if(busy||receiving||!stepOpen())return;
  if(mode==='register'&&!consent()){show('Accept the terms and confirm your age to register.');return;}
  receiving=true;btn.inert=true;close.disabled=true;
  show('Verifying your account…');
  try{
   const user=await signIn(result?.credential,mode,window.arevSignupConsent?.read());
   const p=await profileRequest('GET');
   if(mode==='login'&&!p.username){signOut();throw Object.assign(Error('Account not found.'),{code:'account_not_found'});}
   if(mode==='register'&&p.username){signOut();throw Object.assign(Error('An account already exists.'),{code:'account_already_exists'});}
   byId('vivoGoogleName').textContent=user.name||user.email||user.id;
   closeStep();start.hidden=true;register.hidden=true;panel.hidden=false;status.textContent='Checking your profile…';
   if(session?.user.id===user.id)renderProfile(p);
  }catch(e){signOut();show(e.code==='account_not_found'?'Account not found. Go back and choose Create an account.':e.code==='account_already_exists'?'An account already exists. Go back and sign in.':e.name==='AbortError'?'The server did not respond within 25 seconds.':e instanceof TypeError?'Unable to connect to the server. Try again.':e.message);}
  finally{receiving=false;close.disabled=false;btn.inert=mode==='register'&&!consent();if(session)btn.hidden=true;}
 }
 if(location.origin!=='https://web.arevchat.com'){loadError='Google sign-in is available at web.arevchat.com.';syncConsent();return;}
 function renderGoogle(){btn.replaceChildren();window.google.accounts.id.renderButton(btn,{theme:'outline',size:'large',text:mode==='register'?'signup_with':'signin_with',shape:'pill',locale:'en',width:Math.min(360,Math.max(200,page.clientWidth-48))});}
 const script=document.createElement('script');
 script.src='https://accounts.google.com/gsi/client?hl=en';script.async=true;
 script.onload=()=>{try{window.google.accounts.id.initialize({client_id:CLIENT_ID,callback:receive,ux_mode:'popup',auto_select:false});renderGoogle();googleReady=true;syncConsent();}catch(e){loadError='Unable to initialize Google sign-in.';syncConsent();}};
 script.onerror=()=>{loadError='Unable to load Google sign-in.';syncConsent();};document.head.appendChild(script);
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
})();