import "./binding-store.js";
import "./call-events.js";
import {connectWebCallPush,supportsWebCallPush} from "./client.mjs";

const ORIGIN="https://vikhrs.github.io", PATH="/my-digital-garden/";
if(location.origin===ORIGIN && [PATH,PATH+"index.html"].includes(location.pathname) &&
   window.top===window && !window.AndroidHost && !window.AndroidPush && !window.Capacitor?.isNativePlatform?.()){
  const capable=supportsWebCallPush();
  const STORE="arevWebCallsV1",ENDPOINT=SB_URL+"/functions/v1/push-fcm-new";
  const store=globalThis.ArevWebBinding, events=globalThis.ArevCallEvents;
  const words=(ru,en)=>arevCaptchaWord(ru,en);
  const makeSecret=()=>btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
  const saved=()=>{try{return JSON.parse(localStorage.getItem(STORE)||"null")}catch{return null}};
  const current=()=>typeof me==="string"&&me&&!regGate?me:"";
  let busy=false,client;
  async function request(body,owner,keepalive=false){
    try{
      let jwt="";
      if(body.action!=="forget"){
        const {data}=await getSupabase().auth.getSession();
        jwt=data?.session?.access_token||"";
        if(!jwt||!owner||current()!==owner)return {reason:"verified_web_session_required"};
      }
      const res=await fetch(ENDPOINT,{method:"POST",mode:"cors",cache:"no-store",keepalive,
        headers:{apikey:SB_KEY,"Content-Type":"application/json",...(jwt?{Authorization:"Bearer "+jwt}:{})},
        body:JSON.stringify({scope:"web-call",...body,...(owner?{from:owner}:{})}),
        signal:AbortSignal.timeout(8500)});
      const result=await res.json().catch(()=>({}));
      return res.ok?result:{reason:result.error||"connection"};
    }catch{return {reason:"connection"}}
  }
  function render(){
    if(!capable||view!=="settings"||!current())return;
    const screen=document.querySelector("#screen"),chatSettings=screen?.querySelector('[data-gf="csopen"]');
    if(!chatSettings||screen.querySelector("[data-web-calls]"))return;
    const enabled=saved()?.user===current()&&Notification.permission==="granted";
    chatSettings.insertAdjacentHTML("afterend",row("phone","#6978d7",
      words("Уведомления о звонках в браузере","Browser call notifications"),
      enabled?words("Включены. Нажми, чтобы отключить","On. Tap to turn off")
        :words("Входящие и пропущенные звонки","Incoming and missed calls"),
      "webCallNotifications"));
    chatSettings.nextElementSibling?.setAttribute("data-web-calls","");
  }
  const original=renderSettings;
  renderSettings=function(){const v=original.apply(this,arguments);render();return v};
  function redraw(){if(view==="settings"&&current()&&!document.querySelector("#sheet[style*='flex']"))renderSettings()}
  function explain(reason){
    const msg={
      verified_web_session_required:words("Этот вход не подтверждён сервером. Веб-пуш пока доступен только в браузере с подтверждённой сессией.", "This sign-in has no verified server session. Browser push needs a verified session."),
      denied:words("Разреши уведомления для ArevChat в настройках браузера.","Allow notifications for ArevChat in your browser settings."),
      default:words("Разрешение на уведомления не выдано.","Notification permission was not granted."),
      too_many_browsers:words("Лимит браузеров достигнут. Отключи уведомления в одном из них.","Browser limit reached. Turn off notifications in one of your other browsers."),
      unsupported:words("Этот браузер не поддерживает уведомления о звонках.","This browser does not support call notifications.")
    };
    toast(msg[reason]||words("Не удалось включить уведомления. Попробуй ещё раз.","Could not enable notifications. Try again."));
  }
  function asBinding(rec){
    return {binding:rec.binding,owner:rec.owner,expires:rec.expires,lang:lang==="ru"?"ru":"en"};
  }
  async function clearNotices(){
    const reg=await navigator.serviceWorker.getRegistration(new URL("./",import.meta.url).href).catch(()=>null);
    for(const n of await reg?.getNotifications().catch(()=>[])||[]){if(n.tag.startsWith("arev-call:"))n.close()}
    reg?.active?.postMessage({kind:"arev-web-clear"});
  }
  async function disable(owner, removeToken = true){
    const item=saved();
    if(!item||owner&&item.user!==owner)return;
    localStorage.removeItem(STORE);
    const c=client;client=null;c?.stop();
    const forget=request({action:"forget",binding:item.binding,forget:item.forget},null,true);
    await store.write(null).catch(()=>{});
    void clearNotices();
    if(removeToken)void c?.forget().catch(()=>{});
    return await forget;
  }
  async function enable(userInitiated){
    const owner=current();
    if(!owner||busy)return;
    let previous=saved();
    if(!userInitiated&&(!previous||previous.user!==owner||Notification.permission!=="granted"))return;
    busy=true;
    let active;
    try {
      if(userInitiated && Notification.permission==="default")await Notification.requestPermission();
      if(Notification.permission!=="granted"){if(userInitiated)explain(Notification.permission);return}
      const verify=await request({action:"verify"},owner);
      if(!verify.ok || current()!==owner){if(userInitiated)explain(verify.reason);return}
      if(previous && (previous.user!==owner || previous.owner!==verify.owner)){
        await disable(previous.user);previous=null;
      }
      active=previous||{user:owner,owner:verify.owner,binding:crypto.randomUUID(),forget:makeSecret()};
      const result=await connectWebCallPush(async token=>{
        const bound=await request({action:"bind",binding:active.binding,forget:active.forget,token},owner);
        if(!bound.ok||bound.owner!==active.owner||current()!==owner){
          if(bound.ok)void request({action:"forget",binding:active.binding,forget:active.forget},null,true);
          return {ok:false,reason:bound.reason};
        }
        active.expires=Date.now()+14*86400000;active.renewed=Date.now();
        // Check the account again after IndexedDB commits; logout may race the bind.
        localStorage.setItem(STORE,JSON.stringify(active));
        await store.write(asBinding(active));
        if(current()!==owner||saved()?.binding!==active.binding){
          void request({action:"forget",binding:active.binding,forget:active.forget},null,true);
          if(!saved())await store.write(null);
          return {ok:false};
        }
        return {ok:true};
      },payload=>{
        const data=payload?.data,rec=saved();
        if(rec?.user!==current()||data?.recipient!==rec.owner||data.binding!==rec.binding)return;
        const event=events.parse(data);
        if(event?.type==="call")void pull(true);
        if(event&&event.type!=="call")void navigator.serviceWorker.getRegistration(new URL("./",import.meta.url).href)
          .then(async r=>{for(const n of await r?.getNotifications({tag:event.tag})||[])n.close()}).catch(()=>{});
      },{renew:!userInitiated});
      if(!result.ok){if(userInitiated)explain(result.reason);return}
      client?.stop();client=result;
      if(userInitiated)toast(words("Уведомления о звонках включены","Call notifications are on"));
      redraw();
    }catch{
      if(active&&!previous)void disable(owner);
      if(userInitiated)explain("connection");
    }finally{busy=false}
  }
  async function wake(data){
    const rec=saved(),owner=current(),event=events.parse(data);
    if(!event||!rec||!owner||rec.user!==owner||rec.owner!==data.recipient||rec.binding!==data.binding||rec.expires<=Date.now())return;
    const verify=await request({action:"verify"},owner);
    if(!verify.ok||verify.owner!==rec.owner||current()!==owner||saved()?.binding!==rec.binding)return;
    if(event.type==="call"){void pull(true);return}
    if(event.type==="missed"){
      const key=ckey(owner,event.from);
      if(chatIdx().includes(key)&&!window.arevAccount.inactive(event.from,users()[event.from]))openChat(key);
      else {void pull(true);toast(words("Пропущенный звонок","Missed call"))}
    }
  }
  let pending;
  if(location.hash.startsWith("#webcall=")){
    try{pending=JSON.parse(decodeURIComponent(location.hash.slice(9)))}catch{}
    history.replaceState(null,"",location.pathname+location.search);
  }
  navigator.serviceWorker?.addEventListener("message",e=>{
    if(e.source?.scriptURL!==new URL("./sw.js",import.meta.url).href)return;
    if(e.data?.arevCall)void wake(e.data.arevCall);
    if(e.data?.arevCallSignal){
      const r=saved();
      if(r?.user===current()&&r?.binding===e.data.binding&&r.owner===e.data.recipient&&r.expires>Date.now())void pull(true);
    }
  });
  async function resume(){
    const owner=current(),rec=saved();
    if(!capable||!owner)return;
    if(rec?.user&&rec.user!==owner){void disable(rec.user);return}
    if(pending){const p=pending;pending=null;void wake(p)}
    if(rec&&Notification.permission!=="granted"){void disable(owner);return}
    if(rec&&(!client||Date.now()-rec.renewed>12*3600000))void enable(false);
  }
  document.addEventListener("click",e=>{
    const b=e.target.closest?.("[data-web-calls]");if(!b)return;
    e.preventDefault();e.stopImmediatePropagation();
    const owner=current();if(!owner||busy)return;
    if(saved()?.user===owner){
      void disable(owner).then(r=>{
        toast(r?.ok?words("Уведомления о звонках отключены","Call notifications are off")
          :words("Уведомления отключены в этом браузере","Notifications are off in this browser"));
      });
      redraw();
    }else void enable(true);
  },true);
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)void resume()});
  window.addEventListener("storage",e=>{
    if(e.key===STORE&&!e.newValue){client?.stop();client=null;redraw()}
  });
  window.arevWebCalls=Object.freeze({
    resume,
    active:()=>capable&&saved()?.user===current()&&Notification.permission==="granted",
    beforeExit:owner=>disable(owner),
    send:(owner,peer,cid,type,video)=>request({action:"send",peer,cid,type,video:!!video},owner,true),
    finish:(owner,peer,cid,type,video)=>request({action:"finish",peer,cid,type,video:!!video},owner,true)
  });
  render();void resume();
}
