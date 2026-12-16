'use strict';
const CODE_AL='ABCDEFGHJKLMNPQRSTUVWXYZ23456789',CODE_TTL=20*60*1000;
const codeFlights=new Map();
let codeNewBusy=false;
let codeSheetFlight=null,codeSheetReady=null;
const codeSheetKey=(owner,a)=>JSON.stringify([owner,a.ruid||'',a.lc,a.lcT]);
const codeSheetCurrent=(owner,key)=>!codeNewBusy&&me===owner&&(()=>{
 const a=users()[owner];return codeLeft(a)>0&&codeSheetKey(owner,a)===key;
})();
function codeSheetPrepare(owner,a,key){
 if(codeSheetFlight?.key===key)return codeSheetFlight.run;
 const run=(async()=>{
  const ok=await codePush(true,()=>window.arevHistoryTransfer.pack(owner,a.lc));
  if(!codeSheetCurrent(owner,key))return 'changed';
  if(ok!==true)return typeof ok==='string'?ok:'unavailable';
  codeSheetReady={key,until:Date.now()+10000};
  return 'ready';
 })();
 codeSheetFlight={key,run};
 void run.finally(()=>{if(codeSheetFlight?.run===run)codeSheetFlight=null}).catch(()=>{});
 return run;
}
function genCode(){return Array.from(crypto.getRandomValues(new Uint8Array(12)),x=>CODE_AL[x%32]).join('')}
function normCode(c){return String(c||'').normalize('NFKC').toUpperCase().replace(/[^A-Z0-9]/g,'')}
function fmtCode(c){return (String(c).match(/.{1,4}/g)||[]).join('-')}
function codeLeft(a){return a?.lc&&a.lcT?Math.max(0,a.lcT+CODE_TTL-Date.now()):0}
function codeMin(ms){return Math.max(1,Math.ceil(ms/60000))}
async function codeTopic(c){const h=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('arevchat-code-v2:'+c));return 'impc_'+[...new Uint8Array(h)].map(b=>b.toString(16).padStart(2,'0')).join('').slice(0,40)}
async function codeKey(c){const b=new TextEncoder(),base=await crypto.subtle.importKey('raw',b.encode(c),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',salt:b.encode('arevchat-code-v2'),iterations:300000,hash:'SHA-256'},base,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])}
async function codeDec(c,msg){const p=String(msg).split('.');if(p.length!==2)throw Error('invalid code record');const pt=await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64u(p[0])},await codeKey(c),unb64u(p[1]));return JSON.parse(new TextDecoder().decode(pt))}
async function codeFetch(c,row){return row?codeDec(c,row.msg):null}
async function codeLast(c,topic){const [ev]=await sbGet(topic||await codeTopic(c),0,true,1,6500);return ev?codeDec(c,ev.message):null}
async function codeWrite(c,record,topic){const iv=crypto.getRandomValues(new Uint8Array(12)),ct=await crypto.subtle.encrypt({name:'AES-GCM',iv},await codeKey(c),new TextEncoder().encode(JSON.stringify(record)));
 await hedgedPost(JSON.stringify({action:'post',rows:[{topic:topic||await codeTopic(c),msg:b64u(iv)+'.'+b64u(ct)}]}),9500,[0])}
async function codePush(strict,prepareHistory){
 // A code already shown to the user names an immutable history snapshot.
 // Do not create codes in background or rewrite a published record.
 const owner=me,a=users()[owner],c=a?.lc;
 if(typeof prepareHistory!=='function'||codeNewBusy||!owner||!c||!codeLeft(a))return false;
 let run=codeFlights.get(c);
 if(!run){
  run=(async()=>{
   const account=await window.arevAccount.state(owner,a,{fresh:true});
   if(account!=='ok')return account;
   const topic=await codeTopic(c),last=await codeLast(c,topic);
   const still=()=>codeSheetCurrent(owner,codeSheetKey(owner,a));
   if(!still()||last?.rev)return false;
   if(last&&(last.u!==owner||last.t!==a.lcT||last.r!==a.ruid))return false;
   if(last?.history||last?.historyReady===1)return true;
   const history=await prepareHistory();
   if(!still())return false;
   const current=users()[owner];
   const rec={u:owner,n:current.nick||owner,f:current.fam||'',b:String(current.bio||'').slice(0,200),t:a.lcT,r:a.ruid||'',rt:current.rt||0,pid:current.publicId||'',pn:current.publicName||owner,gs:arevGenerationSince(owner)||undefined,historyReady:1,history:history||null};
   const beforeWrite=await codeLast(c,topic);
   if(!still()||beforeWrite?.rev||beforeWrite?.history||beforeWrite?.historyReady===1)return false;
   if(beforeWrite&&(beforeWrite.u!==owner||beforeWrite.r!==a.ruid||beforeWrite.t!==a.lcT))return false;
   await codeWrite(c,rec,topic);
   const confirmed=await codeLast(c,topic);
   return still()&&confirmed?.u===owner&&confirmed.r===a.ruid&&confirmed.t===a.lcT&&!confirmed.rev&&confirmed.historyReady===1&&confirmed.history?.topic===rec.history?.topic&&confirmed.history?.key===rec.history?.key;
  })();
  codeFlights.set(c,run);void run.finally(()=>{if(codeFlights.get(c)===run)codeFlights.delete(c)}).catch(()=>{});
 }
 try{return await run}catch(e){if(strict)throw e;return false}
}
function codeEnsure(){
 const db=users(),a=db[me];if(!a||a.peer||a.bot||a.hash==='peer:')return;
 if(!codeLeft(a)){a.lc=genCode();a.lcT=Date.now();saveUsers(db)}
 if(!window.__codeW)window.__codeW=setInterval(()=>{void codeWatch()},5000);
}
function codeRow(){const a=users()[me]||{};return `<div class="r2" data-act="codeSheet"><div class="ico" style="background:#34c759;font-size:20px;line-height:1">🔒</div><div class="grow"><b>${X('Sign-in code')}</b><small>${a.lc&&codeLeft(a)?X('Valid for another')+' '+codeMin(codeLeft(a))+' '+X('min'):X('Tap to create')}</small></div></div>${row('chat','#6978d7',esc(codeWord('Перенести переписки','Import chats')),esc(codeWord('По коду с другого устройства','Use a code from your other device')),'historyImport')}`}
const codeWord=(ru,en)=>arevCaptchaWord(ru,en);
async function codeSheet(){
 const owner=me,db=users(),a=db[owner];if(!a)return;
 if(codeNewBusy)return;
 if(!codeLeft(a)){a.lc=genCode();a.lcT=Date.now();saveUsers(db)}
 const c=a.lc,key=codeSheetKey(owner,a);
 const limit=new Date(a.lcT+CODE_TTL).toLocaleTimeString(lang==='ru'?'ru-RU':undefined,{hour:'2-digit',minute:'2-digit'});
 const ready=codeSheetReady?.key===key&&codeSheetReady.until>Date.now();
 openSheet(`<div class="bar" style="justify-content:space-between"><b>${X('Sign-in code')}</b><button class="ibtn" data-act="close">${ic('close')}</button></div><div id="codeBox"><div class="sub">${esc(codeWord('Введи этот код на другом устройстве: вход и перенос сохранённых чатов пройдут вместе. Никому не сообщай код.','Use this code on your other device to sign in and bring your saved chats in one step. Don’t share the code.'))}</div><div id="codeBig" hidden style="font-size:26px;font-weight:800;letter-spacing:3px;text-align:center;margin:14px 0;user-select:all"></div><div id="codeState" role="status" class="sub" style="margin:12px 0"></div><button id="codeCopyBtn" type="button" class="btn" data-act="codeCopy" style="display:none" hidden disabled>${X('Copy')}</button><button type="button" class="btn ghost" data-act="codeNew">${esc(codeWord('Выпустить новый код','Generate a new code'))}</button></div>`);
 const box=$('#codeBox'),state=$('#codeState'),big=$('#codeBig'),copy=$('#codeCopyBtn');
 const current=()=>box.isConnected&&codeSheetCurrent(owner,key);
 const show=()=>{
  big.textContent=fmtCode(c);big.hidden=false;box.__ready=c;copy.hidden=false;copy.style.display='';copy.disabled=false;
  state.textContent=codeWord('Действует до ','Valid until ')+limit;
 };
 const fail=(message)=>{
  if(codeSheetReady?.key===key)codeSheetReady=null;
  box.__ready=null;big.textContent='';big.hidden=true;copy.hidden=true;copy.style.display='none';copy.disabled=true;state.textContent=message;
 };
 if(ready)show();else state.textContent=codeWord('Готовим код и переписки…','Preparing your sign-in code and chats…');
 try{
  const status=await codeSheetPrepare(owner,a,key);
  if(!current()||status==='changed')return;
  if(status==='ready')show();
  else if(status==='unavailable')fail(codeWord('Этот код уже недоступен. Выпусти новый.','This code is no longer available. Generate a new one.'));
  else fail(window.arevAccount.word(status));
 }catch(e){if(current())fail(codeWord('Не удалось подготовить код. Проверь интернет и открой «Код входа» ещё раз.','Could not prepare the code. Check your connection and reopen Sign-in code.'))}
}
async function codeConsume(c,u){await codeWrite(c,{u,rev:1,used:1,t:Date.now()})}
async function codeRotate(msg){
 const owner=me,db=users();if(!db[owner]||codeNewBusy)return;
 db[owner].lc=genCode();db[owner].lcT=Date.now();saveUsers(db);
 if($('#codeBox'))void codeSheet();else void codePush();
 if(msg)toast(msg);
}
async function codeWatch(){
 if(!me||document.hidden||codeNewBusy||codeWatch.busy)return;
 const owner=me,a=users()[owner],c=a?.lc;
 if(!a||a.peer||a.bot||a.hash==='peer:')return;
 codeWatch.busy=true;
 try{
  if(!codeLeft(a)){await codeRotate();return}
  const r=await codeLast(c);
  if(r?.rev&&me===owner&&users()[owner]?.lc===c){await codeRotate()}
 }catch(e){}finally{codeWatch.busy=false}
}
async function codeRevoke(c){if(c){await codeFlights.get(c)?.catch(()=>{});await codeWrite(c,{u:me,rev:1,t:Date.now()})}}
async function codeReissue(){
 const owner=me,a=users()[owner],box=$('#codeBox');if(!a||codeNewBusy)return;
 codeNewBusy=true;codeSheetReady=null;if(box){box.__ready=null;$('#codeBig').hidden=true;$('#codeBig').textContent='';$('#codeCopyBtn').hidden=true;$('#codeCopyBtn').style.display='none';$('#codeCopyBtn').disabled=true;$('#codeState').textContent=codeWord('Меняем код…','Replacing code…')}
 try{
  await codeRevoke(a.lc);if(me!==owner||users()[owner]?.lc!==a.lc)return;
  const db=users();db[owner].lc=genCode();db[owner].lcT=Date.now();saveUsers(db);
  codeNewBusy=false;if(box?.isConnected)await codeSheet();else await codePush();
 }catch(e){if(box?.isConnected)$('#codeState').textContent=codeWord('Не удалось заменить код. Проверь интернет и попробуй снова.','Could not replace the code. Check your connection and try again.')}
 finally{codeNewBusy=false}
}
function codeCopy(){
 const box=$('#codeBox'),a=users()[me];if(!a||!codeLeft(a)||box?.__ready!==a.lc)return;
 const v=fmtCode(a.lc),ok=()=>toast(codeWord('Код скопирован','Sign-in code copied'));
 const fb=()=>{try{const r=document.createRange(),s=getSelection();r.selectNodeContents($('#codeBig'));s.removeAllRanges();s.addRange(r);if(document.execCommand('copy'))ok()}catch(e){}};
 if(navigator.clipboard?.writeText)navigator.clipboard.writeText(v).then(ok,fb);else fb();
}
async function login(cArg){
 if(arevAuthBusy)return;arevAuthBusy=true;
 const E=$('#lErr'),w=codeWord;const exp=w('Код уже использован или истёк. На старом устройстве открой новый код входа.','This code has been used or expired. Open a new sign-in code on the old device.');
 try{
  const c=normCode(typeof cArg==='string'?cArg:$('#lCode')?.value);
  if(c.length!==12){E.textContent=w('Введи 12 символов кода входа.','Enter the 12-character sign-in code.');return}
  E.textContent='';const proof=await arevCaptchaSolve('login');if(!proof)return;
  E.textContent=w('Проверяем код…','Checking code…');
  const topic=await codeTopic(c);
  const checked=await arevCaptchaPost('login',proof,{topic});
  let rec;
  try{rec=await codeFetch(c,checked.row)}catch(e){E.textContent=w('Не удалось прочитать запись кода. Выпусти новый код на старом устройстве.','Could not read the code record. Generate a new code on the old device.');return}
  if(!rec){
   try{await adSync()}catch(e){}
   const ac=ADS.ac&&Object.entries(ADS.ac).find(([u,v])=>v?.code===c&&v.exp>Date.now());
   if(ac){
    const a=users()[ac[0]];
    const s=a&&!a.peer&&a.ruid&&a.ruid===ac[1].uid?await window.arevAccount.state(ac[0],a,{fresh:true}):'missing';
    if(s!=='ok'){E.textContent=window.arevAccount.word(s);return}
    E.textContent='';localStorage.gLoginPend='1';await start(ac[0]);return
   }
   E.textContent=w('Код не найден на сервере. На старом устройстве открой «Код входа» и дождись «Код готов».','Code not found on the server. Open Sign-in code on the old device and wait for “Code is ready”.');return;
  }
  if(rec.rev||!Number.isFinite(rec.t)||rec.t+CODE_TTL<=Date.now()){E.textContent=exp;return}
  if(typeof rec.u!=='string'||!/^[a-z0-9_]{3,20}$/.test(rec.u)||rec.u===SYSU){E.textContent=exp;return}
  if(typeof rec.r!=='string'||!/^[-A-Za-z0-9_]{1,72}$/.test(rec.r)){E.textContent=exp;return}
  const known=users()[rec.u];
  if(known&&!known.peer&&known.ruid&&known.ruid!==rec.r){E.textContent=w('На устройстве есть данные другой регистрации с этим именем. Для входа используй чистый профиль приложения.','This device has data for a different registration with this name. Sign in from a fresh app profile.');return}

  const claim={ruid:rec.r,rt:Number(rec.rt)||0,publicId:rec.pid||(known?.ruid===rec.r?known.publicId:'')||'',publicName:rec.pn||(known?.ruid===rec.r?known.publicName:rec.u)};
  const check=await window.arevAccount.state(rec.u,claim,{fresh:true});
  if(check!=='ok'){E.textContent=window.arevAccount.word(check);return}
  if(!rec.history&&rec.historyReady!==1){
   E.textContent=w('В этом коде нет копии переписок. На устройстве, где чаты видны, открой «Код входа» и возьми свежий код.','This code was not prepared with chat history. Open Sign-in code on the device that has your chats and use a fresh code.');return
  }
  let history;
  if(rec.history){
   E.textContent=w('Загружаем переписки…','Loading your chats…');
   try{if(window.__memStorage)throw Error('Storage unavailable');await devKey()}
   catch(_){E.textContent=w('Хранилище недоступно. Код не использован.','Local storage is unavailable. The code has not been used.');return}
   try{history=await window.arevHistoryTransfer.fetch(rec.u,rec.r,rec.history)}catch(e){E.textContent=w('Не удалось загрузить переписки. Проверь интернет и попробуй войти ещё раз: код ещё не использован.','Could not load your chats. Check your connection and try again: the code has not been used.');return}
  }
  const latest=await codeLast(c,topic);
  if(!latest||latest.rev||latest.u!==rec.u||latest.r!==rec.r||latest.t!==rec.t||latest.t+CODE_TTL<=Date.now()){
   E.textContent=exp;return
  }
  if(latest.historyReady!==rec.historyReady||latest.history?.topic!==rec.history?.topic||latest.history?.key!==rec.history?.key){
   E.textContent=w('Копия переписок обновилась. Введи тот же код ещё раз.','The chat copy changed. Enter the same code again.');return
  }
  try{await codeConsume(c,rec.u)}catch(e){E.textContent=w('Не удалось подтвердить вход. Проверь интернет и попробуй снова.','Could not redeem the code. Check your connection and try again.');return}
  const db=users(),old=db[rec.u]||{};
  const gen=Number(rec.gs)||0;
  const generationSince=Number.isSafeInteger(gen)&&gen>0&&gen<=Date.now()+120000&&claim.publicId?gen:(old.ruid===rec.r?old.generationSince||0:0);
  db[rec.u]=Object.assign(old.ruid===rec.r?old:{},{publicId:claim.publicId,publicName:claim.publicName,nick:rec.n,salt:'',hash:'code:'+rec.u,fam:rec.f||'',bio:rec.b||'',ruid:rec.r,rt:claim.rt,generationSince,lc:'',lcT:0,t:Date.now()});
  saveUsers(db);E.textContent='';localStorage.gLoginPend='1';await start(rec.u,history);
 }catch(e){E.textContent=e?.message||w('Не удалось войти.','Sign-in failed.')}finally{arevAuthBusy=false}
}

/* Copy an existing encrypted history snapshot without replacing the active login. */
function historyImportSheet(){
 const owner=me,a=users()[owner];
 if(!owner||!a?.ruid||a.peer||regGate)return;
 openSheet(`<div class="bar" style="justify-content:space-between"><b>${esc(codeWord('Перенести переписки','Import chats'))}</b><button class="ibtn" type="button" data-act="close">${ic('close')}</button></div><form data-history-import><label for="historyImportCode" class="sub">${esc(codeWord('Введи свежий код входа с устройства, где видны переписки. Ты останешься в своём аккаунте.','Enter a fresh sign-in code from the device that has your chats. You will stay signed in.'))}</label><input id="historyImportCode" required maxlength="32" autocapitalize="characters" autocomplete="off" spellcheck="false"><div class="err" role="status" aria-live="polite"></div><button type="submit" class="btn">${esc(codeWord('Перенести','Import'))}</button></form>`);
}
async function historyImport(form){
 if(form.__busy)return;
 const owner=me,start=users()[owner],input=form.querySelector('input'),status=form.querySelector('[role=status]'),button=form.querySelector('button[type=submit]'),c=normCode(input.value);
 const current=()=>{
  const a=users()[owner];
  return form.isConnected&&me===owner&&!regGate&&a?.ruid===start?.ruid&&a?.publicId===start?.publicId;
 };
 const say=(ru,en)=>{if(current())status.textContent=codeWord(ru,en)};
 const restore=()=>say('На другом устройстве открой «Безопасность → Код входа» и выпусти новый код.','On your other device, open Security → Sign-in code and generate a new code.');
 if(!owner||!start?.ruid||start.peer||!current())return;
 if(c.length!==12){say('Введи 12 символов кода входа.','Enter the 12-character sign-in code.');return}
 if(c===start.lc){say('Нужен код с другого устройства, не с этого.','Use the code from the other device, not this one.');return}
 form.__busy=true;button.disabled=true;
 try{
  const proof=await arevCaptchaSolve('login');
  if(!proof||!current())return;
  say('Проверяем код…','Checking code…');
  const topic=await codeTopic(c);
  const checked=await arevCaptchaPost('login',proof,{topic});
  const rec=await codeFetch(c,checked.row);
  if(!current())return;
  if(!rec||rec.rev||!Number.isFinite(rec.t)||rec.t+CODE_TTL<=Date.now()){restore();return}
  if(rec.u!==owner||rec.r!==start.ruid||(start.publicId&&rec.pid!==start.publicId)){
   say('Код не от этого аккаунта.','This code belongs to a different account.');return
  }
  if(!rec.history){
   say('В этом коде нет переписок. Создай свежий код на устройстве, где они видны.','This code has no chat history. Create a fresh code on the device that has your chats.');return
  }
  const account=await window.arevAccount.state(owner,start,{fresh:true});
  if(!current())return;
  if(account!=='ok'){status.textContent=window.arevAccount.word(account);return}
  if(!DEVK){say('Хранилище недоступно. Открой ArevChat заново.','Local storage is unavailable. Reopen ArevChat.');return}
  say('Загружаем переписки…','Loading your chats…');
  const snapshot=await window.arevHistoryTransfer.fetch(owner,start.ruid,rec.history);
  if(!current())return;
  const latest=await codeLast(c,topic);
  if(!current())return;
  if(!latest||latest.rev||latest.u!==owner||latest.r!==start.ruid||latest.t!==rec.t||latest.t+CODE_TTL<=Date.now()||latest.history?.topic!==rec.history.topic){restore();return}
  await codeConsume(c,owner);
  if(!current())return;
  const saved=await window.arevHistoryTransfer.apply(owner,snapshot);
  if(!current())return;
  input.value='';
  if(saved){closeSheet();toast(codeWord('Переписки перенесены','Chats imported'));render()}
  else say('Не все переписки сохранились. Проверь свободное место и попробуй с новым кодом.','Not all chats were saved. Check available storage and retry with a fresh code.');
 }catch(_){say('Не удалось перенести переписки. Проверь интернет и попробуй с новым кодом.','Could not import chats. Check your connection and try a fresh code.')}
 finally{form.__busy=false;button.disabled=false}
}
document.addEventListener('click',e=>{
 const row=e.target.closest?.('[data-act="historyImport"]');if(!row)return;
 e.preventDefault();e.stopImmediatePropagation();historyImportSheet();
},true);
document.addEventListener('submit',e=>{
 if(!e.target.matches?.('[data-history-import]'))return;
 e.preventDefault();void historyImport(e.target);
},true);
