(function(){
'use strict';
const API='https://api.arevchat.com';
const CLIENT_ID='3202816749-8dkl9baqef3cflpnjrcb3dmjevokpvo5.apps.googleusercontent.com';
let session=null, busy=false, generation=0;
async function json(path,options){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),25000);
 try{
  const res=await fetch(API+path,{...options,signal:controller.signal,mode:'cors',credentials:'omit',cache:'no-store',redirect:'error'});
  if(!res.ok)throw Error('API: HTTP '+res.status);
  if(!/application\/json/i.test(res.headers.get('content-type')||''))throw Error('API вернул не JSON. Проверьте Serveo.');
  return await res.json();
 }finally{clearTimeout(timer)}
}
async function signIn(credential){
 if(typeof credential!=='string'||!credential)throw Error('Google не вернул токен.');
 if(busy)throw Error('Вход уже выполняется.');
 busy=true;session=null;const current=++generation;
 try{
  const result=await json('/auth/google',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({credential})});
  if(typeof result.token!=='string'||!result.token||typeof result.user?.id!=='string'||!result.user.id)throw Error('Некорректный ответ авторизации.');
  const me=await json('/auth/me',{headers:{Authorization:'Bearer '+result.token}});
  if(me?.id!==result.user.id)throw Error('Аккаунт не подтверждён сервером.');
  if(current!==generation)throw Error('Вход отменён.');
  session={token:result.token,user:Object.freeze({id:me.id,name:String(me.name||''),email:String(me.email||'')})};
  return session.user;
 }finally{busy=false}
}
function signOut(){++generation;session=null;window.google?.accounts?.id?.disableAutoSelect();}
function mount(){
 const btn=document.getElementById('vivoGoogleButton'),status=document.getElementById('vivoGoogleStatus'),panel=document.getElementById('vivoGoogleProfile'),out=document.getElementById('vivoGoogleLogout');
 if(!btn||!status||!panel||!out)return;
 const show=(s)=>{status.textContent=s;};
 const consentRoot=document.getElementById('rConsent');
 const consent=()=>Boolean(window.arevSignupConsent?.read());
 let googleReady=false;
 function syncConsent(){const ready=consent();btn.hidden=!!session||!googleReady;btn.inert=!ready;btn.style.opacity=ready?'1':'.5';if(!session&&googleReady)show(ready?'':'Подтвердите условия и возраст для регистрации.');}
 consentRoot?.addEventListener('change',syncConsent);
 const oldRegister=document.querySelector('#pageReg [data-act="register"]');if(oldRegister)new MutationObserver(syncConsent).observe(oldRegister,{attributes:true,attributeFilter:['disabled']});
 const form=document.getElementById('vivoUsernameForm'),input=document.getElementById('vivoUsername');
 async function profileRequest(method,username){if(!session)throw Error('Сначала войдите через Google.');return json('/profile/me',{method,headers:{Authorization:'Bearer '+session.token,...(method==='POST'?{'Content-Type':'application/json'}:{})},...(method==='POST'?{body:JSON.stringify({username})}:{})});}
 function renderProfile(p){if(!p||p.id!==session?.user.id)throw Error('Профиль не подтверждён.');form.hidden=!!p.username;show(p.username?'Аккаунт @'+p.username+' создан. Подключение чатов ещё не завершено.':'Выберите уникальное имя пользователя.');}
 form.addEventListener('submit',async e=>{e.preventDefault();if(!session)return;const user=session.user.id;try{const p=await profileRequest('POST',input.value.trim().toLowerCase());if(session?.user.id===user)renderProfile(p);}catch(e){if(session?.user.id===user)show(e.message==='API: HTTP 409'?'Имя уже занято или было задано ранее.':e.message);}});
 out.addEventListener('click',()=>{signOut();panel.hidden=true;form.hidden=true;input.value='';syncConsent();});
 async function receive(result){
  if(busy)return;
  if(!consent()){show('Подтвердите условия и возраст для регистрации.');return;}
  show('Проверяем аккаунт на Vivo…');
  try{
   const user=await signIn(result?.credential);
   document.getElementById('vivoGoogleName').textContent=user.name||user.email||user.id;
   btn.hidden=true;panel.hidden=false;
   const p=await profileRequest('GET');if(session?.user.id===user.id)renderProfile(p);
  }catch(e){show(e.name==='AbortError'?'Сервер не ответил за 25 секунд.':e instanceof TypeError?'Нет ответа API. Проверьте Vivo и Serveo.':e.message);}
 }
 if(location.origin!=='https://web.arevchat.com'){show('Google-вход доступен на web.arevchat.com.');return;}
 const script=document.createElement('script');
 script.src='https://accounts.google.com/gsi/client';script.async=true;
 script.onload=()=>{try{window.google.accounts.id.initialize({client_id:CLIENT_ID,callback:receive,ux_mode:'popup',auto_select:false});window.google.accounts.id.renderButton(btn,{theme:'outline',size:'large',text:'signin_with',shape:'pill',locale:'ru',width:Math.min(360,Math.max(200,document.getElementById('pageLogin').clientWidth-48))});googleReady=true;syncConsent();}catch(e){show('Не удалось запустить Google-вход.');}};
 script.onerror=()=>show('Не удалось загрузить Google.');document.head.appendChild(script);
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
})();