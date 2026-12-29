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
  const ok=await codePush(true,()=>window.arevHistoryTransfer.packAccount(owner,a.lc),true);
  if(!codeSheetCurrent(owner,key))return 'changed';
  if(!ok?.ready)return typeof ok==='string'?ok:'unavailable';
  codeSheetReady={key,until:Date.now()+10000,mediaTopic:ok.mediaTopic};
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
async function codeDec(c,msg,key){const p=String(msg).split('.');if(p.length!==2)throw Error('invalid code record');const pt=await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64u(p[0])},key||await codeKey(c),unb64u(p[1]));return JSON.parse(new TextDecoder().decode(pt))}
async function codeFetch(c,row){return row?codeDec(c,row.msg):null}
async function codeLast(c,topic,key){const [ev]=await sbGet(topic||await codeTopic(c),0,true,1,6500);return ev?codeDec(c,ev.message,key):null}
async function codeWrite(c,record,topic,key){const iv=crypto.getRandomValues(new Uint8Array(12)),ct=await crypto.subtle.encrypt({name:'AES-GCM',iv},key||await codeKey(c),new TextEncoder().encode(JSON.stringify(record)));
 await hedgedPost(JSON.stringify({action:'post',rows:[{topic:topic||await codeTopic(c),msg:b64u(iv)+'.'+b64u(ct)}]}),9500,[0])}
async function codePush(strict,prepareHistory,separateBackup=false){
 // A code already shown to the user names an immutable history snapshot.
 // Do not create codes in background or rewrite a published record.
 const owner=me,a=users()[owner],c=a?.lc;
 if(typeof prepareHistory!=='function'||codeNewBusy||!owner||!c||!codeLeft(a))return false;
 let run=codeFlights.get(c);
 if(!run){
  run=(async()=>{
   // The preflight is read-only. Overlap it with account verification and
   // use one ephemeral derived key for all reads and the write in this flight.
   const accountCheck=window.arevAccount.state(owner,a,{fresh:true});
   const keyTask=codeKey(c);
   const lookup=codeTopic(c).then(async topic=>{
    const rowTask=sbGet(topic,0,true,1,6500);
    const [key,[row]]=await Promise.all([keyTask,rowTask]);
    return {topic,key,last:row?await codeDec(c,row.message,key):null};
   });
   void keyTask.catch(()=>{});void lookup.catch(()=>{});
   const account=await accountCheck;
   if(account!=='ok')return account;
   const {topic,key,last}=await lookup;
   const still=()=>codeSheetCurrent(owner,codeSheetKey(owner,a));
   if(!still()||last?.rev)return false;
   if(last&&(last.u!==owner||last.t!==a.lcT||last.r!==a.ruid))return false;
   if(last?.history||last?.historyReady===1){void window.arevHistoryTransfer.publishMedia(last.history);return {ready:true,mediaTopic:last.history?.media?.topic}}
   const [history,link]=await Promise.all([
    prepareHistory(),
    window.arevLinkedText?.issue(owner,a.ruid||'',a.lcT).catch(()=>null)
   ]);
   if(!still())return false;
   const current=users()[owner];
   const rec={u:owner,n:current.nick||owner,f:current.fam||'',b:String(current.bio||'').slice(0,200),t:a.lcT,r:a.ruid||'',rt:current.rt||0,pid:current.publicId||'',pn:current.publicName||owner,gs:arevGenerationSince(owner)||undefined,historyReady:1,history:history||null,...(separateBackup?{separateBackup:1}:{}),...(link?{link}:{})};
   const beforeWrite=await codeLast(c,topic,key);
   if(!still()||beforeWrite?.rev||beforeWrite?.history||beforeWrite?.historyReady===1)return false;
   if(beforeWrite&&(beforeWrite.u!==owner||beforeWrite.r!==a.ruid||beforeWrite.t!==a.lcT))return false;
   await codeWrite(c,rec,topic,key);
   const confirmed=await codeLast(c,topic,key);
   const ready=still()&&confirmed?.u===owner&&confirmed.r===a.ruid&&confirmed.t===a.lcT&&!confirmed.rev&&confirmed.historyReady===1&&confirmed.history?.topic===rec.history?.topic&&confirmed.history?.key===rec.history?.key;
   if(ready)void window.arevHistoryTransfer.publishMedia(history);
   return ready?{ready:true,mediaTopic:history?.media?.topic}:false;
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
function codeRow(){const a=users()[me]||{};return row('lock','#34c759',X('Sign-in code'),a.lc&&codeLeft(a)?X('Valid for another')+' '+codeMin(codeLeft(a))+' '+X('min'):X('Tap to create'),'codeSheet')}
const codeWord=(ru,en)=>arevCaptchaWord(ru,en);
async function codeSheet(){
 const owner=me,db=users(),a=db[owner];if(!a)return;
 if(codeNewBusy)return;
 if(!codeLeft(a)){a.lc=genCode();a.lcT=Date.now();saveUsers(db)}
 const c=a.lc,key=codeSheetKey(owner,a);
 const limit=new Date(a.lcT+CODE_TTL).toLocaleTimeString(lang==='ru'?'ru-RU':undefined,{hour:'2-digit',minute:'2-digit'});
 const ready=codeSheetReady?.key===key&&codeSheetReady.until>Date.now();
 openSheet(`<div class="bar" style="justify-content:space-between"><b>${X('Sign-in code')}</b><button class="ibtn" data-act="close">${ic('close')}</button></div><div id="codeBox"><div class="sub">${esc(codeWord('Введи этот одноразовый код на другом устройстве. Никому его не сообщай.','Enter this one-time code on your other device. Don’t share it.'))}</div><div id="codeBig" hidden style="font-size:26px;font-weight:800;letter-spacing:3px;text-align:center;margin:14px 0;user-select:all"></div><div id="codeState" role="status" class="sub" style="margin:12px 0"></div><button id="codeCopyBtn" type="button" class="btn" data-act="codeCopy" style="display:none" hidden disabled>${X('Copy')}</button><div id="codeMediaState" class="sub" role="status" hidden></div><button type="button" class="btn ghost" data-act="codeNew">${esc(codeWord('Выпустить новый код','Generate a new code'))}</button></div>`);
 const box=$('#codeBox'),state=$('#codeState'),big=$('#codeBig'),copy=$('#codeCopyBtn');
 const current=()=>box.isConnected&&codeSheetCurrent(owner,key);
 const show=()=>{
  big.textContent=fmtCode(c);big.hidden=false;box.__ready=c;copy.hidden=false;copy.style.display='';copy.disabled=false;
  state.textContent=codeWord('Действует до ','Valid until ')+limit;
  box.dataset.mediaTopic=codeSheetReady?.mediaTopic||'';updateSourceMediaStatus();
 };
 const fail=(message)=>{
  if(codeSheetReady?.key===key)codeSheetReady=null;
  box.__ready=null;big.textContent='';big.hidden=true;copy.hidden=true;copy.style.display='none';copy.disabled=true;state.textContent=message;
 };
 if(ready)show();else state.textContent=codeWord('Готовим код…','Preparing your sign-in code…');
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
 if($('#codeBox')){const box=$('#codeBox');box.__ready=null;$('#codeBig').hidden=true;$('#codeCopyBtn').style.display='none';$('#codeState').textContent=codeWord('Код больше не действует.','This code is no longer active.')}else void codePush();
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
async function codeRevoke(c){if(c){await codeFlights.get(c)?.catch(()=>{});const [topic,key]=await Promise.all([codeTopic(c),codeKey(c)]);const old=await codeLast(c,topic,key).catch(()=>null);await codeWrite(c,{u:me,rev:1,t:Date.now()},topic,key);if(old?.link)void window.arevLinkedText?.discard(old.link).catch(()=>{})}}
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
   E.textContent=w('Код не найден на сервере. На старом устройстве открой «Код входа» и дождись, пока появится код.','Code not found on the server. Open Sign-in code on the old device and wait for the code to appear.');return;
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
  if(latest.historyReady!==rec.historyReady||latest.history?.topic!==rec.history?.topic||latest.history?.key!==rec.history?.key||JSON.stringify(latest.link??null)!==JSON.stringify(rec.link??null)){
   E.textContent=w('Копия переписок обновилась. Введи тот же код ещё раз.','The chat copy changed. Enter the same code again.');return
  }
  try{await codeConsume(c,rec.u)}catch(e){E.textContent=w('Не удалось подтвердить вход. Проверь интернет и попробуй снова.','Could not redeem the code. Check your connection and try again.');return}
  const db=users(),old=db[rec.u]||{};
  const gen=Number(rec.gs)||0;
  const generationSince=Number.isSafeInteger(gen)&&gen>0&&gen<=Date.now()+120000&&claim.publicId?gen:(old.ruid===rec.r?old.generationSince||0:0);
  db[rec.u]=Object.assign(old.ruid===rec.r&&!old.peer&&!old.bot&&!old.sys?old:{},{publicId:claim.publicId,publicName:claim.publicName,nick:rec.n,salt:'',hash:'code:'+rec.u,fam:rec.f||'',bio:rec.b||'',ruid:rec.r,rt:claim.rt,generationSince,lc:'',lcT:0,t:Date.now()});
  saveUsers(db);
  let mediaJob;
  if(history&&rec.history?.media)try{mediaJob=await rememberCodeMedia(rec.u,rec.r,rec.history,history)}catch(_){}
  E.textContent='';localStorage.gLoginPend='1';await start(rec.u,history);
  if(rec.link)try{await window.arevLinkedText?.accept(rec.u,rec.r,rec.link)}catch(_){}
  if(mediaJob)runCodeMedia(mediaJob,history);
  // Google Drive restore is voluntary and starts only from the user's menu or settings.
 }catch(e){E.textContent=e?.message||w('Не удалось войти.','Sign-in failed.')}finally{arevAuthBusy=false}
}


// Backup is a complete on-demand snapshot in the user's own Google Drive.
let backupBusy=false;
function backupRow(){return row('lock','#34c759',esc(codeWord('Резервная копия','Backup')),esc(codeWord('Сохранить чаты и вложения в Google Drive','Save chats and attachments to Google Drive')),'backupSheet')+row('lock','#34c759',esc(codeWord('Восстановить из Google Drive','Restore from Google Drive')),esc(codeWord('Переписки и вложения','Chats and attachments')),'backupMenu')}
function backupSize(n){n=Number(n);return n>0?(n>=1048576?(n/1048576).toFixed(1)+' MB':Math.max(1,Math.round(n/1024))+' KB'):''}
function backupLastText(b){return b?.savedAt?new Date(b.savedAt).toLocaleString()+(backupSize(b.bytes)?' · '+backupSize(b.bytes):''):codeWord('Нет данных на этом устройстве','No backup details on this device')}
function backupAction(id,act,label){return `<button type="button" class="arev-backup-primary" id="${id}" data-act="${act}">${esc(label)}</button>`}
function backupMenu(){window.arevBackup?.preload();openSheet(`<div id="backupMenuBox" class="arev-backup-panel"><div class="bar" style="justify-content:space-between"><b>${esc(codeWord('Восстановление','Restore'))}</b><button class="ibtn" data-act="close">${ic('close')}</button></div><div class="arev-backup-summary"><div class="arev-backup-badge">Google Drive</div><h3>${esc(codeWord('Восстановить переписки','Restore your chats'))}</h3><div class="sub">${esc(codeWord('Выбери Google-аккаунт с копией и введи свой пароль шифрования. Новые чаты не удаляются.','Choose the Google account containing your backup and enter your encryption password. New chats are not deleted.'))}</div></div><div id="backupMenuStatus" class="arev-backup-status" role="status" aria-live="polite"></div>${backupAction('backupMenuBtn','backupEnter',codeWord('Восстановить из Google Drive','Restore from Google Drive'))}</div>`)}
// A manual restore starts directly from the menu. Never open a second sheet;
// when Google's window closes, this exact menu is still present.
async function backupRestoreFromMenu(){if(backupBusy||!me)return;const box=$('#backupMenuBox'),line=$('#backupMenuStatus'),owner=me;if(!box||!line)return;backupBusy=true;const btn=$('#backupMenuBtn');if(btn){btn.disabled=true;btn.setAttribute('aria-busy','true')}line.textContent=codeWord('Подключаем Google Drive…','Connecting Google Drive…');try{const r=await window.arevBackup.restore((...v)=>backupProgress(line,...v));if(me!==owner)return;try{render();updateNavBadge()}catch(_){}if(box.isConnected){line.textContent=codeWord('Восстановлено чатов: ','Chats restored: ')+r.rooms+' · '+codeWord('Вложений: ','Attachments: ')+r.files;toast(codeWord('Резервная копия восстановлена.','Backup restored.'))}}catch(e){if(box.isConnected&&me===owner)line.textContent=e?.message==='google_cancelled'?'':backupError(e)}finally{backupBusy=false;if(btn?.isConnected){btn.disabled=false;btn.removeAttribute('aria-busy')}}}
function backupSheet(restore=false,offerSkip=restore){
 if(!me)return;window.arevBackup?.preload();const title=restore?codeWord('Восстановление','Restore'):codeWord('Резервная копия','Chat backup');
 const info=restore?codeWord('Выбери тот же Google-аккаунт и введи пароль копии. Старое устройство не требуется.','Choose the same Google account and enter the backup password. Your old device is not required.'):codeWord('Сохраняются переписки, фотографии, видео, кружки, голосовые и файлы. Копия зашифрована и хранится в твоём Google Drive, а не на сервере ArevChat.','Chats, photos, videos, circles, voice messages and files are included. Your encrypted backup is stored in your Google Drive, not on ArevChat servers.');
 openSheet(`<div class="arev-backup-panel"><div class="bar" style="justify-content:space-between"><b>${esc(title)}</b><button class="ibtn" data-act="close">${ic('close')}</button></div><div id="backupBox"><div class="arev-backup-summary"><div class="arev-backup-badge">Google Drive</div><h3>${esc(codeWord('Копия переписок','Chat backup'))}</h3><div class="sub">${esc(info)}</div><div class="arev-backup-meta"><span>${esc(codeWord('Последняя известная копия','Last known backup'))}</span><strong id="backupLast">${esc(backupLastText(null))}</strong></div><div class="arev-backup-meta"><span>${esc(codeWord('Режим','Mode'))}</span><strong>${esc(codeWord('Вручную','Manual'))}</strong></div><div class="arev-backup-meta"><span>${esc(codeWord('Защита','Protection'))}</span><strong>${esc(codeWord('Сквозное шифрование','End-to-end encryption'))}</strong></div></div><div class="arev-backup-status" id="backupStatus" role="status" aria-live="polite"></div>${restore?backupAction('backupRestoreBtn','backupRestore',codeWord('Восстановить из Google Drive','Restore from Google Drive')):backupAction('backupGet','backupCreate',codeWord('Создать резервную копию','Back up now'))}${restore&&offerSkip?`<button type="button" class="arev-backup-secondary" id="backupSkip" data-act="close">${esc(codeWord('Пропустить','Skip'))}</button>`:''}</div></div>`);
 const box=$('#backupBox'),owner=me;window.arevBackup.current().then(b=>{if(box?.isConnected&&me===owner&&!backupBusy){$('#backupLast').textContent=backupLastText(b)}}).catch(()=>{})
}
function backupError(e){const k=e?.message;if(/exceeds 256 MiB|Original history is too large|Backup file is too large/i.test(k||''))return codeWord('Копия слишком большая для текущего лимита браузера (128 МиБ истории, 256 МиБ зашифрованного файла). Прежняя копия не заменена.','The backup exceeds the current browser limit (128 MiB of history, 256 MiB encrypted). The previous backup was not replaced.');if(/Incorrect passphrase|damaged backup/i.test(k||''))return codeWord('Неверный пароль копии или файл повреждён. Проверь пароль, заданный при создании.','Incorrect backup password or damaged file. Check the password you chose when creating it.');if(k==='wrong_account'||/belongs to another/i.test(k||''))return codeWord('Эта копия принадлежит другому аккаунту ArevChat.','This backup belongs to another ArevChat account.');return k==='google_cancelled'?codeWord('',''):k==='google_loading'?codeWord('Google ещё загружается. Нажми кнопку ещё раз.','Google is loading. Try again.'):k==='google_auth'?codeWord('Подключи нужный Google-аккаунт и разреши доступ к резервным копиям.','Connect the correct Google account and grant backup access.'):k==='android_google_update'?codeWord('Для резервной копии нужна новая версия APK. Пока можно использовать браузер.','An updated APK is required for backups. The browser is available for now.'):k==='storage_full'?codeWord('Недостаточно места в Google Drive для полной копии. Предыдущая копия сохранена.','Not enough Google Drive storage for a complete backup. Your previous backup is preserved.'):k==='missing_media'?codeWord('Некоторые вложения недоступны на этом устройстве. Полная копия не создана.','Some attachments are missing on this device. No incomplete backup was issued.'):k==='pending_messages'?codeWord('Дождись отправки сообщений и попробуй снова.','Wait for pending messages to send and try again.'):k==='verified_device_required'?codeWord('Войди в подтверждённый аккаунт ArevChat.','Sign into a verified ArevChat account.'):k==='no_backup'?codeWord('Резервная копия не найдена. Проверь, что выбрал тот же Google-аккаунт.','Backup not found. Make sure you selected the same Google account.'):k==='restore_first'?codeWord('В Google Drive уже есть переписки. Сначала восстанови их на этом устройстве, чтобы не потерять прежнюю копию.','Google Drive already contains chats. Restore them on this device first to keep your previous backup safe.'):codeWord('Не удалось завершить. Проверь интернет и свободное место, затем повтори.','Could not finish. Check your connection and free storage, then retry.')}
function backupProgress(line,stage,i,n){if(!line?.isConnected)return;const labels={lookup:codeWord('Ищем последнюю копию…','Finding latest backup…'),collect:codeWord('Собираем и шифруем чаты и вложения…','Collecting and encrypting chats and media…'),restore:codeWord('Восстанавливаем чаты и вложения…','Restoring chats and media…'),upload:codeWord('Загрузка в Google Drive','Uploading to Google Drive'),download:codeWord('Загрузка копии','Downloading backup')};line.textContent=labels[stage]||'';if((stage==='upload'||stage==='download')&&n>0){const pct=Math.min(100,Math.max(0,Math.round(i/n*100))),bar=document.createElement('progress');bar.max=100;bar.value=pct;bar.setAttribute('aria-label',line.textContent);line.append(document.createTextNode(' · '+pct+'%'),bar)}}
async function backupCreate(){if(backupBusy||!me)return;const box=$('#backupBox'),line=$('#backupStatus'),owner=me,btn=$('#backupGet');if(!box||!btn)return;backupBusy=true;btn.disabled=true;btn.setAttribute('aria-busy','true');line.textContent=codeWord('Подключаем Google Drive…','Connecting Google Drive…');try{const b=await window.arevBackup.create((...v)=>backupProgress(line,...v));if(box.isConnected&&me===owner){line.textContent=codeWord('Резервная копия сохранена.','Backup saved.');$('#backupLast').textContent=backupLastText(b)}}catch(e){if(box.isConnected&&me===owner)line.textContent=backupError(e)}finally{backupBusy=false;if(btn.isConnected){btn.disabled=false;btn.removeAttribute('aria-busy')}}}
async function backupRestore(){if(backupBusy||!me)return;const box=$('#backupBox'),line=$('#backupStatus'),owner=me,btn=$('#backupRestoreBtn');if(!box||!btn)return;$('#backupSkip')?.remove();backupBusy=true;btn.disabled=true;btn.setAttribute('aria-busy','true');line.textContent=codeWord('Ищем резервную копию в Google Drive…','Finding Google Drive backup…');try{const r=await window.arevBackup.restore((...v)=>backupProgress(line,...v));if(me!==owner)return;try{render();updateNavBadge()}catch(_){}if(box.isConnected){line.textContent=codeWord('Восстановлено чатов: ','Chats restored: ')+r.rooms+' · '+codeWord('Вложений: ','Attachments: ')+r.files;toast(codeWord('Резервная копия восстановлена.','Backup restored.'))}}catch(e){if(box.isConnected&&me===owner)line.textContent=backupError(e)}finally{backupBusy=false;if(btn.isConnected){btn.disabled=false;btn.removeAttribute('aria-busy')}}}

// Chat data is a single entry point for the existing verified backup and pairing workflows.
function dataWord(ru,en,hy,el,ar){return ({ru,en,hy,el,ar})[lang]||en}
const dataTitle=()=>dataWord('Переписки и данные','Chats and data','Զրույցներ և տվյալներ','Συνομιλίες και δεδομένα','الدردشات والبيانات');
const storageTitle=()=>dataWord('Облачное хранилище','Cloud storage','Ամպային պահոց','Αποθήκευση στο cloud','التخزين السحابي');
const transferTitle=()=>dataWord('Перенос чатов','Transfer chats','Զրույցների տեղափոխում','Μεταφορά συνομιλιών','نقل الدردشات');
function dataEntry(icon,title,subtitle,act){const icons={backup:'<path d="M7 17H6a4 4 0 0 1-.7-7.9A7 7 0 0 1 19 10a3.5 3.5 0 0 1-.5 7H17"/><path d="M12 19V9m-4 4 4-4 4 4"/>',cloud:'<path d="M6 17a4 4 0 0 1-.7-7.9A7 7 0 0 1 19 10a3.5 3.5 0 0 1-.5 7H6Z"/>',transfer:'<rect x="4" y="3" width="11" height="18" rx="2"/><path d="M9 17h1m4-8h8m-3-3 3 3-3 3"/>'};return `<button type="button" class="arev-data-entry" data-act="${act}"><span class="arev-data-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${icons[icon]}</svg></span><span class="arev-data-entry-text"><b data-nt>${esc(title)}</b><small data-nt>${esc(subtitle)}</small></span><span class="arev-data-chevron" aria-hidden="true">›</span></button>`}
function dataHeader(title){return `<div class="bar" style="justify-content:space-between"><button class="ibtn" data-act="chatData" aria-label="${esc(codeWord('Назад','Back'))}">‹</button><b data-nt>${esc(title)}</b><button class="ibtn" data-act="close">${ic('close')}</button></div>`}
function chatDataSheet(){if(!me)return;window.arevBackup?.preload();openSheet(`<div class="arev-backup-panel"><div class="bar" style="justify-content:space-between"><b data-nt>${esc(dataTitle())}</b><button class="ibtn" data-act="close">${ic('close')}</button></div><div class="arev-data-list">${dataEntry('backup',dataWord('Резервная копия чатов','Chat backup','Զրույցների պահուստավորում','Αντίγραφο ασφαλείας συνομιλιών','نسخ الدردشات احتياطيًا'),codeWord('Создание зашифрованной копии','Create an encrypted backup'),'backupSheet')}${dataEntry('backup',dataWord('Восстановление','Restore','Վերականգնում','Επαναφορά','الاستعادة'),codeWord('Из Google Drive','From Google Drive'),'backupMenu')}${dataEntry('cloud',storageTitle(),codeWord('Свободное место и размер копии','Free space and backup size'),'dataStorage')}${dataEntry('transfer',transferTitle(),codeWord('На другое устройство без Google Drive','To another device without Google Drive'),'dataTransfer')}</div></div>`)}
function dataSize(n){if(n==null||!Number.isFinite(Number(n)))return codeWord('Недоступно','Unavailable');n=Number(n);const units=lang==='ru'?['Б','КБ','МБ','ГБ','ТБ']:['B','KB','MB','GB','TB'];let i=0;while(n>=1000&&i<units.length-1){n/=1000;i++}return n.toLocaleString(lang==='ru'?'ru-RU':'en',{maximumFractionDigits:i===0?0:2})+' '+units[i]}
function storageSheet(){if(!me)return;window.arevBackup?.preload();openSheet(`<div class="arev-backup-panel" id="dataStoragePanel">${dataHeader(storageTitle())}<div class="arev-backup-summary"><div class="arev-backup-badge">Google Drive</div><h3>${esc(codeWord('Место в Google-аккаунте','Google account storage'))}</h3><div class="sub">${esc(codeWord('Выбери Google-аккаунт, чтобы увидеть его реальный объём, свободное место и копии ArevChat.','Select your Google account to view actual capacity, free space and ArevChat backups.'))}</div><div id="dataStorageReport" aria-live="polite"></div></div><div id="dataStorageStatus" class="arev-backup-status" role="status"></div>${backupAction('dataStorageCheck','dataStorageCheck',codeWord('Проверить хранилище','Check storage'))}</div>`)}
async function checkDataStorage(){const panel=$('#dataStoragePanel'),button=$('#dataStorageCheck'),status=$('#dataStorageStatus'),report=$('#dataStorageReport'),owner=me;if(!panel||!button||!status||!report||button.disabled)return;button.disabled=true;button.setAttribute('aria-busy','true');status.textContent=codeWord('Подключаем Google Drive…','Connecting Google Drive…');report.replaceChildren();try{const info=await window.AreVOriginalBackupUI.inspectStorage();if(!panel.isConnected||me!==owner)return;const add=(label,value)=>{const x=document.createElement('div'),l=document.createElement('span'),v=document.createElement('strong');x.className='arev-backup-meta';l.textContent=label;v.textContent=value;x.append(l,v);report.append(x)};const q=info.quota,files=info.files;if(q?.account)add(codeWord('Google-аккаунт','Google account'),q.account);if(q&&q.used!==null){if(q.limit!==null&&q.limit>0){const meter=document.createElement('progress');meter.className='arev-storage-meter';meter.max=q.limit;meter.value=Math.min(q.used,q.limit);meter.setAttribute('aria-label',codeWord('Использовано места','Storage used'));report.append(meter);add(codeWord('Занято','Used'),dataSize(q.used)+' / '+dataSize(q.limit));add(codeWord('Свободно','Free'),dataSize(Math.max(0,q.limit-q.used)))}else{add(codeWord('Занято','Used'),dataSize(q.used));add(codeWord('Лимит','Limit'),codeWord('Google не указал лимит','Google did not report a limit'))}}else add(codeWord('Квота Google','Google quota'),codeWord('Недоступна','Unavailable'));if(files!==null){const latest=files[0],sizes=files.map(f=>f.size==null?null:Number(f.size));add(codeWord('Последняя копия','Latest backup'),latest?new Date(latest.modifiedTime).toLocaleString():codeWord('Нет копии','No backup'));if(latest)add(codeWord('Размер копии','Backup size'),dataSize(latest.size));if(files.length>1){add(codeWord('Копий ArevChat','ArevChat backups'),String(files.length));add(codeWord('Размер всех копий','Total backup size'),sizes.every(x=>Number.isFinite(x))?dataSize(sizes.reduce((a,b)=>a+b,0)):codeWord('Недоступно','Unavailable'))}}else add(codeWord('Копия ArevChat','ArevChat backup'),codeWord('Не удалось проверить','Could not check'));status.textContent=codeWord('Данные получены из Google Drive.','Data received from Google Drive.');button.textContent=codeWord('Проверить другой аккаунт','Check another account')}catch(e){if(panel.isConnected&&me===owner)status.textContent=backupError(e)}finally{if(button.isConnected){button.disabled=false;button.removeAttribute('aria-busy')}}}
function transferDataSheet(){if(!me)return;openSheet(`<div id="dataTransferPanel" class="arev-backup-panel">${dataHeader(transferTitle())}<div class="arev-backup-summary"><div class="arev-backup-badge">${esc(codeWord('Без Google Drive','No Google Drive'))}</div><h3>${esc(codeWord('На новый телефон','To a new phone'))}</h3><ol class="arev-transfer-steps"><li>${esc(codeWord('На новом устройстве открой ArevChat и войди в тот же Google-аккаунт.','On the new device, open ArevChat and sign into the same Google account.'))}</li><li>${esc(codeWord('Нажми «Перенести чаты». На экране появится код.','Tap Transfer chats. A code will appear.'))}</li><li>${esc(codeWord('Здесь проверь запрос и сравни код на обоих устройствах.','Check the request here and match the code on both devices.'))}</li></ol><div class="sub">${esc(codeWord('История передаётся в зашифрованном виде через наш сервер, до 32 МиБ. Для больших копий используй Google Drive.','History is transferred encrypted through our server, up to 32 MiB. Use Google Drive for larger backups.'))}</div></div><div id="dataTransferRequests" class="arev-data-list"></div><div id="linkedTextStatus" class="arev-backup-status" aria-live="polite"></div>${backupAction('dataTransferCheck','dataTransferCheck',codeWord('Проверить запросы','Check requests'))}</div>`);void checkTransferRequests()}
async function checkTransferRequests(){const panel=$('#dataTransferPanel'),button=$('#dataTransferCheck'),status=$('#linkedTextStatus'),list=$('#dataTransferRequests'),t=window.AreVOriginalBindings?.transport();if(!panel||!button||button.disabled||!status||!list)return;if(!t){status.textContent=backupError(Error('verified_device_required'));return}button.disabled=true;button.setAttribute('aria-busy','true');status.textContent=codeWord('Проверяем запросы…','Checking requests…');list.replaceChildren();try{const result=await t.request('/v6/device/link/pending');if(!panel.isConnected||window.AreVOriginalBindings?.transport()!==t)return;const requests=result.requests||[];status.textContent=requests.length?codeWord('Сравни код перед подтверждением.','Match the code before approving.'):codeWord('Нет запросов. Начни перенос на новом устройстве.','No requests. Start the transfer on the new device.');for(const pending of requests){const card=document.createElement('div'),label=document.createElement('b'),code=document.createElement('strong'),approve=document.createElement('button');card.className='arev-backup-summary';label.textContent=pending.label;code.className='arev-transfer-code';code.textContent=pending.code;approve.className='arev-backup-primary';approve.textContent=codeWord('Подтвердить перенос','Approve transfer');approve.onclick=async()=>{if(button.disabled||window.AreVOriginalBindings?.transport()!==t)return;button.disabled=true;list.querySelectorAll('button').forEach(b=>b.disabled=true);try{const ok=await window.AreVOriginalBackupUI.approveDevice(pending);if(ok&&panel.isConnected){status.textContent=codeWord('Перенос отправлен.','Transfer sent.');toast(codeWord('Перенос подтверждён','Transfer approved'));card.remove()}}catch(e){if(panel.isConnected)status.textContent=e.message}finally{if(panel.isConnected){button.disabled=false;list.querySelectorAll('button').forEach(b=>b.disabled=false)}}};card.append(label,code,approve);list.append(card)}}catch(e){if(panel.isConnected)status.textContent=backupError(e)}finally{if(panel.isConnected){button.disabled=false;button.removeAttribute('aria-busy')}}}

let codeMediaJob=null;
const codeMediaSlot=(u,r)=>'history-media-v2/'+u+'/'+r;
const codeMediaRefresh=(k,mid)=>{
 if(typeof view==='undefined'||view!=='chat'||(k&&chat!==k)||!$('#ml'))return;
 const pane=$('#ml');
 for(const b of pane.querySelectorAll('[data-mid]')){
  if(mid&&b.dataset.mid!==mid)continue;
  const deferred=b.querySelector('.mdefer');
  if(deferred){const holder=document.createElement('div');holder.className='mph';deferred.replaceWith(holder)}
 }
 pane.__h=null;drawMsgs()
};
async function rememberCodeMedia(u,r,d,s){
 const job={u,r,d,rooms:s.rooms.map(a=>[a[0]]),until:Date.now()+CODE_TTL};
 if(d.media.v===2&&typeof guardWrite==='function')try{await guardWrite(codeMediaSlot(u,r),job)}catch(_){}
 return job
}
function runCodeMedia(job,s={rooms:job.rooms}){
 if(me!==job.u||users()[job.u]?.ruid!==job.r||job.until<=Date.now()||codeMediaJob===job.d?.media?.topic)return;
 const topic=job.d?.media?.topic;if(!topic)return;
 codeMediaJob=topic;
 void window.arevHistoryTransfer.receiveMedia(job.u,job.r,job.d,s,undefined,undefined,codeMediaRefresh)
  .then(n=>{if(n&&me===job.u)codeMediaRefresh()})
  .catch(()=>{}).finally(()=>{if(codeMediaJob===topic)codeMediaJob=null})
}
async function retryCodeAttachment(k,id,from){
 const owner=me,registration=users()[owner]?.ruid;
 if(!owner||!registration)return false;
 void resumeCodeMedia();
 try{
  if(await window.arevHistoryTransfer.recoverAvailable(owner,registration,k,id,from)){
   if(me===owner&&users()[owner]?.ruid===registration)codeMediaRefresh(k);
   return true
  }
 }catch(_){}
 return false
}
async function resumeCodeMedia(){
 const u=me,r=users()[u]?.ruid;if(!u||!r||typeof guardRead!=='function')return;
 try{const job=await guardRead(codeMediaSlot(u,r));if(job?.u===u&&job.r===r&&Array.isArray(job.rooms)){if(job.until>Date.now())runCodeMedia(job);else await guardWrite(codeMediaSlot(u,r),null)}}catch(_){}
}


function updateSourceMediaStatus(){
 const box=$('#codeBox'),line=$('#codeMediaState');if(!box||!line)return;
 const phase=window.arevHistoryTransfer.sourceStatus(box.dataset.mediaTopic);
 line.hidden=!phase;
 line.textContent=phase==='ready'?codeWord('Вложения готовы. Можно открыть сайт.','Attachments ready. You can open the website.'):
  phase==='partial'?codeWord('Доступные вложения отправлены. Некоторые не удалось перенести.','Available attachments sent. Some files could not be transferred.'):
  phase==='retry'?codeWord('Перенос прервался. Оставь приложение открытым: оно попробует снова.','Transfer interrupted. Keep the app open to retry.'):
  phase?codeWord('Отправляем вложения…','Sending attachments…'):'';
}
document.addEventListener('arevSourceMedia',updateSourceMediaStatus);
const resumeCodeAttachments=()=>{if(!document.hidden){void resumeCodeMedia();void window.arevHistoryTransfer.resumePublishedMedia()}};
document.addEventListener('visibilitychange',resumeCodeAttachments);
if(typeof addEventListener==='function'){
 addEventListener('online',resumeCodeAttachments);addEventListener('pageshow',resumeCodeAttachments);
}
