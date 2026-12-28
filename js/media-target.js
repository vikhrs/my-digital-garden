// Video notes are viewed in a small circle. Encode for that display size
// instead of uploading a standard high-bitrate 720p video.
const CIRCLE_PROFILE=Object.freeze({
 side:720,fps:30,videoBitsPerSecond:2400000,audioBitsPerSecond:64000
});
const circleRecorderOptions=()=>({
 videoBitsPerSecond:CIRCLE_PROFILE.videoBitsPerSecond,
 audioBitsPerSecond:CIRCLE_PROFILE.audioBitsPerSecond
});
// Pin sender and recipient before the picker, permission dialog or storage work.
function mediaTarget(k=chat,reply=true){
 const owner=me;if(!owner||typeof k!=='string')return null;
 const parts=k.split('::');if(parts.length!==2||!parts.includes(owner))return null;
 const peer=peerOf(k);if(!peer||k!==ckey(owner,peer))return null;
 const db=users(),rp=reply&&k===chat?replyTo:null;
 return {owner,k,peer,ownId:db[owner]?.ruid||'',peerId:(window.AreVOriginalBindings?.active()?db[peer]?.publicId:db[peer]?.ruid)||'',rp,at:Date.now()};
}
function mediaAllowed(d,here=false){
 if(!d||me!==d.owner||regGate||(here&&(view!=='chat'||chat!==d.k)))return false;
 const db=users();
 return !!db[d.owner]&&(db[d.owner].ruid||'')===d.ownId&&((window.AreVOriginalBindings?.active()?db[d.peer]?.publicId:db[d.peer]?.ruid)||'')===d.peerId&&
  !window.arevAccount.hidden(d.peer,db[d.peer])&&canMessage(d.peer)&&arevHistoryAfter(d.k,d.at);
}
function mediaCancelled(d){
 if(d&&d.owner===me)toast(AT('Вложение не отправлено: чат больше недоступен.','Attachment not sent: this chat is no longer available.'));
}
function mediaStoreError(d){
 if(d?.owner===me)toast(AT('Не удалось сохранить вложение. Попробуйте ещё раз.','Could not save the attachment. Try again.'));
}
async function mediaDiscard(id){
 try{const d=await idb();d.transaction('m','readwrite').objectStore('m').delete(id)}catch(e){}
}
async function mediaCommit(d,blob,info){
 if(!blob?.size)return false;
 if(!mediaAllowed(d)){mediaCancelled(d);return false}
 const migrated=window.AreVOriginalBindings?.active();
 if(blob.size>(migrated?52428800:MEDIA_MAX)){toast(t('tooBig'));return false}
 const id=uid(),mid='m'+id;
 try{await idbPut(mid,blob)}catch(e){mediaStoreError(d);return false}
 if(!mediaAllowed(d)){void mediaDiscard(mid);mediaCancelled(d);return false}
 if(!addMsg(d.k,{...info,size:blob.size,id,from:d.owner,to:d.peer,text:'',mid,rp:d.rp||undefined,t:Date.now(),ok:false},false)){
  void mediaDiscard(mid);return false
 }
 window.arevSentSound?.arm(d.owner,d.peer,id,'media');
 if(d.peer===d.owner)window.arevSentSound?.confirmed(d.owner,d.peer,id);
 if(view==='chat'&&chat===d.k){
  if(d.rp&&replyTo===d.rp)setReply(null);
  drawMsgs()
 }
 if(migrated&&d.peer===d.owner&&window.AreVOriginalFavorites?.active()){const a=msgs(d.k),m=a.find(x=>x.id===id);if(m){m.ok=false;m.dl=false;saveMsgs(d.k,a);void window.AreVOriginalFavorites.active().save(m).catch(e=>toast(e.message))}}else if(migrated&&d.peer!==d.owner){void migrated.media(d.k,id,blob,{kind:info.kind,circle:info.kind==='circle'}).catch(e=>{if(me===d.owner)toast(e.message||t('tooBig'))})}else if(!migrated)flushRelay();
 if(!info.prev&&(info.kind==='video'||info.kind==='circle'))fillPrev(d.k,id,blob,d);
 return true
}
async function sendFile(f,d=mediaTarget(),poster=''){
 if(!f?.size||!d)return false;
 if(!mediaAllowed(d)){mediaCancelled(d);return false}
 const type=f.type||'';
 if(!/^(image|video)\//.test(type))return mediaCommit(d,f,{kind:'file',name:f.name||'file',size:f.size});
 const isV=type.startsWith('video/');
 if(f.size>MEDIA_MAX*(isV?1:6)){toast(t('tooBig'));return false}
 let blob=f;
 try{if(!isV&&f.size>MEDIA_MAX)blob=await shrinkImg(f,3200)}catch(e){mediaStoreError(d);return false}
 return mediaCommit(d,blob,{kind:isV?'video':'image',prev:isV?poster:''})
}
function fillPrev(k,id,blob,d){
 vidPreview(blob).then(p=>{if(!p||!mediaAllowed(d))return;const a=msgs(k),x=a.find(y=>y.id===id);
 if(x&&!x.prev){x.prev=p;saveMsgs(k,a);
  if(view==='chat'&&chat===k){
   const b=[...document.querySelectorAll('#ml [data-mid]')].find(el=>el.dataset.id===id);
   if(b)arevShowVideoStill(b.querySelector('.arev-video-tile,.mdefer'),p);
  }
 }}).catch(()=>{})
}
const mediaPicks=new WeakMap(),mediaMenus=new WeakMap();
function mediaPicker(input,d){
 if(!input||!mediaAllowed(d,true)){mediaCancelled(d);return}
 // A fresh input keeps delayed native chooser results tied to their own request.
 const i=input.cloneNode();input.replaceWith(i);mediaPicks.set(i,d);i.click()
}
async function mediaPickerResult(i){
 const d=mediaPicks.get(i);mediaPicks.delete(i);
 const files=Array.from(i.files||[]);i.value='';
 if(!d)return;
 for(const f of files){if(!mediaAllowed(d)){mediaCancelled(d);break}await sendFile(f,d)}
}
async function saveSched(){
 const er=$('#schedErr'),d=schedTarget;if(!er||schedSaving)return;
 if(!mediaAllowed(d,true)){mediaCancelled(d);return}
 if(!d.ownId||!d.peerId){er.textContent=schedReviewNote();return}
 if(schedRec){er.textContent=X('Stop the recording first');return}
 const when=new Date($('#schedWhen').value).getTime();if(!when||when<=Date.now()){er.textContent=X('Choose a future date and time');return}
 let text=(($('#schedText')||{}).value||'').trim();if(!hasContent(text))text='';
 const atts=[...(schedAtt.gallery||[]).map(({kind,file})=>[kind,file]),...['voice','circle','file'].filter(k=>schedAtt[k]).map(k=>[k,schedAtt[k].file])];
 if(!text&&!atts.length){er.textContent=X('Enter text or add an attachment');return}
 if(atts.some(([,f])=>!f?.size||f.size>(window.AreVOriginalBindings?.active()?52428800:MEDIA_MAX))){er.textContent=t('tooBig');return}
 schedSaving=true;const entries=[],stored=[];let n=0,committed=false;
 const current=()=>schedTarget===d&&$('#schedErr')===er&&mediaAllowed(d,true);
 try{
  if(text)entries.push({id:uid(),chat:d.k,kind:'text',text,mid:'',when:when+(n++),created:Date.now()});
  for(const [kind,f] of atts){
   if(!current())return;
   const id=uid(),mid='m'+id;await idbPut(mid,f);stored.push(mid);
   entries.push({id,chat:d.k,kind,text:'',mid,name:f.name||'',when:when+(n++),created:Date.now()})
  }
  if(!current())return;
  const target={owner:d.owner,k:d.k,peer:d.peer,ownId:d.ownId,peerId:d.peerId,at:d.at};
  entries.forEach(s=>s.target=target);
  if(window.AreVOriginalBindings?.active()&&(d.peer===d.owner||when>Date.now()+7*86400000)){er.textContent=AT('Выберите другой чат и дату в ближайшие 7 дней.','Choose another chat and a date within 7 days.');return}
  saveSchedList(schedList().concat(entries));committed=true;
  if(window.AreVOriginalBindings?.active()){await checkSched();if(current()){const pending=schedList().filter(s=>entries.some(x=>x.id===s.id));if(pending.some(s=>!s.vivoCid)){closeSheet();toast(AT('Не все сообщения подтверждены сервером. Проверьте расписание.','Not all messages were confirmed by server. Check scheduled messages.'))}else{closeSheet();toast(t('schedDone'))}}}else{closeSheet();toast(t('schedDone'));void checkSched()}if(view==='chat')drawMsgs()
 }catch(e){if(current())er.textContent=AT('Не удалось сохранить сообщение. Попробуйте ещё раз.','Could not save this message. Try again.')}
 finally{if(!committed)stored.forEach(id=>void mediaDiscard(id));schedSaving=false}
}

// A generation belongs to exactly one scheduled preview, including its permission request.
function stopCapture(stream){
 for(const track of stream?.getTracks?.()||[])try{track.stop()}catch(e){}
}
function schedCaptureCurrent(d,tab,epoch){
 return !!d&&schedTarget===d&&schedTab===tab&&schedCaptureEpoch===epoch&&!!$('#schedBody')&&mediaAllowed(d,true);
}
function closeScheduledCapture(){if($('#schedBody'))closeSheet()}
async function schedOpenStream(d,tab,epoch){
 const ok=()=>schedCaptureCurrent(d,tab,epoch)&&schedCamOn;
 if(!ok())return;
 stopCapture(schedStream);schedStream=null;
 const facing=schedFacing,aud=tab==='video'?voiceAC():false;
 let s;
 try{s=await camGetExact(facing,false,aud)}catch(e){if(!ok())return;s=await camGet(facing,false,aud)}
 if(!ok()){stopCapture(s);return}
 if(facing==='user')try{s=mirrorStream(s)}catch(e){}
 schedStream=s;
 const el=$('#schedPrev');if(el){el.srcObject=s;el.play().catch(()=>{})}
}
async function schedCamOpen(){
 const d=schedTarget,tab=schedTab;if(!schedCaptureCurrent(d,tab,schedCaptureEpoch))return;
 schedLiveStop();schedCamOn=true;drawSchedBody();
 const epoch=schedCaptureEpoch,ok=()=>schedCaptureCurrent(d,tab,epoch)&&schedCamOn;
 try{
  if(tab==='circle'){
   const pipe=await circleStart(null,ok);
   if(!ok()){pipe.stop();return}
   schedPipe=pipe;pipe.attach($('#schedPrev'))
  }else{schedFacing='environment';await schedOpenStream(d,tab,epoch)}
 }catch(e){if(ok()){schedLiveStop();drawSchedBody();toast(t('noMedia'))}}
}
async function schedFlip(){
 if(schedRec)return;
 const d=schedTarget,tab=schedTab;
 if(!schedCaptureCurrent(d,tab,schedCaptureEpoch))return;
 if(schedPipe){await schedPipe.flip();return}
 const epoch=++schedCaptureEpoch,old=schedFacing;
 schedFacing=old==='user'?'environment':'user';
 try{await schedOpenStream(d,tab,epoch)}
 catch(e){
  if(!schedCaptureCurrent(d,tab,epoch))return;
  schedFacing=old;toast(t('noMedia'));try{await schedOpenStream(d,tab,epoch)}catch(_){}
 }
}
function schedReviewNote(){return AT('Получатель не подтверждён','Recipient not verified')}
function schedLocalNote(){if(window.AreVOriginalBindings?.active())return AT('После подтверждения сервером сообщение отправится даже при закрытом ArevChat.','After server confirmation, messages send even when ArevChat is closed.');return AT('Отправка с этого устройства, пока ArevChat открыт. Если закрыть приложение, просроченные сообщения отправятся при следующем открытии.','Sent from this device while ArevChat is open. If you close it, overdue messages are sent the next time it opens.')}
function schedScopeOK(s){
 const d=s?.target;
 return !!(d?.ownId&&d.peerId&&d.k===s.chat&&mediaAllowed(d));
}
function schedStatus(s){
 if(!schedScopeOK(s))return schedReviewNote();
 if(s.failed==='missing_attachment')return schedMissingNote();
 if(window.AreVOriginalBindings?.active())return s.vivoCid?nickOf(s.target.peer)+' · '+schedHuman(s.when):AT('Ожидает подтверждения сервера','Waiting for server confirmation');
 if(schedHandedOff(s))return AT('Передано на отправку','Handed off for sending');
 return nickOf(s.target.peer)+' · '+(s.when<=Date.now()?AT('Ожидает отправки','Waiting to send'):schedHuman(s.when));
}
function schedHandedOff(s){
 return !!s&&(!!s.sent||msgs(s.chat).some(x=>x.id===s.id&&x.from===me&&x.sch));
}
const schedMissingNote=()=>AT('Файл недоступен. Прикрепите его заново.','File unavailable. Attach it again.');
const schedTooLate=()=>AT('Сообщение уже передано на отправку. Отменить его здесь нельзя.','This message was already handed off and cannot be cancelled here.');
function markScheduledMissing(id,mid){
 const entries=schedList(),s=entries.find(x=>x.id===id&&x.mid===mid);
 if(!s||s.failed||schedHandedOff(s))return;
 s.failed='missing_attachment';saveSchedList(entries);
 const root=$('#sheetBox');
 const status=root?.querySelector('#svStatus');
 if(status?.dataset.scheduleId===id){
  status.textContent=schedStatus(s);
  root.querySelector('[data-act="schedNow"]')?.remove()
 }
 // Refresh only an open list containing this exact draft, not an unrelated sheet.
 if([...root?.querySelectorAll('[data-act="schedView"]')||[]].some(el=>el.dataset.sid===id))schedSheet()
}
function cancelSched(id){
 const list=schedList(),s=list.find(x=>x.id===id);
 if(!s)return 'gone';
 // addMsg() is a synchronous boundary: once present, any send loop may transmit it.
 if(schedHandedOff(s))return 'handed_off';
 saveSchedList(list.filter(x=>x.id!==id));
 if(s.mid)void mediaDiscard(s.mid);
 return 'cancelled';
}
async function cancelScheduledAction(id){
 if(window.AreVOriginalBindings?.active())return vivoScheduleAction(id,false);
 try{
  const result=cancelSched(id);
  if(result==='handed_off'){toast(schedTooLate());return}
  if(result==='gone'){toast(AT('Сообщения больше нет в расписании.','This message is no longer scheduled.'));return}
  closeSheet();if(view==='chat')drawMsgs();toast(AT('Отправка отменена','Sending cancelled'))
 }catch(e){toast(AT('Не удалось отменить отправку. Попробуйте ещё раз.','Could not cancel sending. Try again.'))}
}
async function sendScheduledNow(id){
 if(window.AreVOriginalBindings?.active())return vivoScheduleAction(id,true);
 const list=schedList(),s=list.find(x=>x.id===id);if(!s)return;
 if(schedHandedOff(s)){toast(schedTooLate());return}
 if(s.failed){toast(schedMissingNote());return}
 if(!schedScopeOK(s)){toast(schedReviewNote());return}
 s.when=Date.now()-1;saveSchedList(list);closeSheet();void checkSched();
}
let scheduledPreviewUrl='';
function releaseScheduledPreview(){
 if(scheduledPreviewUrl){try{URL.revokeObjectURL(scheduledPreviewUrl)}catch(e){}scheduledPreviewUrl=''}
}
async function schedView(id){
 const s=schedList().find(x=>x.id===id),owner=me,ownId=users()[me]?.ruid||'';
 if(!s)return;
 const eligible=schedScopeOK(s)&&!s.failed&&!schedHandedOff(s);
 const note=s.failed?schedMissingNote():schedHandedOff(s)?schedTooLate():AT(
  'Получатель не подтверждён. Это сообщение не отправится автоматически. Откройте нужный чат и создайте новое.',
  'Recipient not verified. This message will not send automatically. Open the intended chat and create a new one.');
 openSheet(`<div class="bar" style="justify-content:space-between"><b>${X('Scheduled')}</b><button class="ibtn" data-act="close">${ic('close')}</button></div><div class="sub" id="svStatus" data-schedule-id="${esc(s.id)}">${esc(schedStatus(s))}</div><div id="svBody">${s.kind==='text'?`<div class="bubble me">${esc(s.text)}</div>`:s.failed?`<div class="sub">${esc(schedMissingNote())}</div>`:'<div class="sub">'+X('Loading…')+'</div>'}</div>${eligible?`<button class="btn" data-act="schedNow" data-id="${esc(s.id)}">${X('Send now')}</button>`:`<div class="sub">${esc(note)}</div>`}${schedHandedOff(s)?'':`<button class="btn ghost" data-act="schedCancel" data-id="${esc(s.id)}">${X('Cancel sending')}</button>`}`);
 if(s.kind==='text'||s.failed)return;
 const b=$('#svBody');
 const current=()=>b&&$('#svBody')===b&&me===owner&&(users()[owner]?.ruid||'')===ownId&&schedList().some(x=>x.id===id&&x.mid===s.mid);
 try{
  const blob=s.mid?await idbGet(s.mid):null;
  if(!current())return;
  if(!blob?.size){markScheduledMissing(id,s.mid);if(current())b.textContent=schedMissingNote();return}
  if(s.kind==='file'){b.innerHTML='<div class="mfile">📄 <b>'+esc(s.name||'file')+'</b></div>';return}
  releaseScheduledPreview();const u=scheduledPreviewUrl=URL.createObjectURL(blob);
  b.innerHTML=s.kind==='voice'?`<audio controls src="${u}" style="width:100%"></audio>`:s.kind==='photo'?`<img src="${u}" class="slive" style="object-fit:contain">`:s.kind==='circle'?`<video class="sprev" src="${u}" playsinline loop onclick="this.paused?this.play():this.pause()"></video>`:`<video src="${u}" controls playsinline class="slive" style="object-fit:contain"></video>`;
 }catch(e){if(current())b.textContent=AT('Не удалось открыть вложение. Попробуйте ещё раз.','Could not open the attachment. Try again.')}
}
let vivoScheduleBusy=false;
async function vivoScheduleAction(id,sendNow){if(vivoScheduleBusy)return toast(AT('Подождите подтверждения сервера','Wait for server confirmation'));const tr=window.AreVOriginalBindings?.transport(),s=schedList().find(x=>x.id===id);if(!tr||!s)return;vivoScheduleBusy=true;try{if(!s.vivoCid&&!sendNow){const cid=await tr.clientId({id:s.target.peerId},s.id);await tr.request('/v6/messages/cancel',{clientId:cid,ifMissing:true});if(tr!==window.AreVOriginalBindings.transport())return;saveSchedList(schedList().filter(x=>x.id!==id));if(s.mid)void mediaDiscard(s.mid);closeSheet();if(view==='chat')drawMsgs();toast(AT('Отправка отменена','Sending cancelled'));return}if(!s.vivoCid){const blob=s.mid?await idbGet(s.mid):null,r=await window.AreVOriginalBindings.active().schedule(s,blob);if(tr!==window.AreVOriginalBindings.transport())return;s.vivoCid=r.clientId;s.vivoId=r.id;saveSchedList(schedList().map(x=>x.id===id?s:x))}await tr.request(sendNow?'/v6/messages/send-now':'/v6/messages/cancel',{clientId:s.vivoCid});if(tr!==window.AreVOriginalBindings.transport())return;if(sendNow)await vivoScheduleMaterialize(s,Date.now());else{saveSchedList(schedList().filter(x=>x.id!==id));if(s.mid)void mediaDiscard(s.mid)}closeSheet();if(view==='chat')drawMsgs();toast(sendNow?AT('Сообщение отправляется','Sending message'):AT('Отправка отменена','Sending cancelled'))}catch{toast(AT('Сервер не подтвердил действие. Проверьте расписание.','Server did not confirm the action. Check scheduled messages.'))}finally{vivoScheduleBusy=false}}
async function vivoScheduleMaterialize(s,ts){const k=s.chat,a=msgs(k);if(!a.some(m=>m.id===s.id||m.vivoCid===s.vivoCid)){const m={id:s.id,vivoId:s.vivoId,vivoCid:s.vivoCid,from:me,to:s.target.peer,text:s.text||'',t:ts,ok:true,dl:false};if(s.mid)Object.assign(m,{mid:s.mid,kind:s.kind==='photo'?'image':s.kind,name:s.name||'Attachment'});addMsg(k,m,false);if(!await persistMsgs(k))throw Error('Scheduled message not saved')}saveSchedList(schedList().filter(x=>x.id!==s.id));if(view==='chat'&&chat===k)drawMsgs();if(view==='chats')drawChatList()}
async function vivoScheduleSync(){if(vivoScheduleBusy)return;const tr=window.AreVOriginalBindings?.transport(),bridge=window.AreVOriginalBindings?.active();if(!tr||!bridge)return;vivoScheduleBusy=true;try{for(const s of schedList()){if(tr!==window.AreVOriginalBindings.transport())return;if(!schedScopeOK(s))continue;try{if(!s.vivoCid){if(s.failed)continue;const blob=s.mid?await idbGet(s.mid):null;if(s.mid&&!blob?.size){markScheduledMissing(s.id,s.mid);continue}const r=await bridge.schedule(s,blob);if(tr!==window.AreVOriginalBindings.transport())return;s.vivoCid=r.clientId;s.vivoId=r.id;saveSchedList(schedList().map(x=>x.id===s.id?s:x))}const status=(await tr.request('/v6/messages/status',{ids:[s.vivoCid]})).statuses?.[s.vivoCid];if(tr!==window.AreVOriginalBindings.transport())return;if(['queued','delivered','read'].includes(status))await vivoScheduleMaterialize(s,s.when)}catch(e){if(tr!==window.AreVOriginalBindings.transport())return}}}finally{vivoScheduleBusy=false}}
let schedCheckBusy=false;
async function checkSched(){
 if(window.AreVOriginalBindings?.active())return vivoScheduleSync();
 if(!me||!fam||!DEVK||document.hidden||schedCheckBusy)return;
 const owner=me,due=schedList().filter(s=>!s.sent&&!s.failed&&Number.isFinite(s.when)&&s.when<=Date.now()).sort((a,b)=>a.when-b.when);
 if(!due.length)return;
 schedCheckBusy=true;
 try{
  for(const s of due){
   if(me!==owner||!fam||document.hidden)break;
   if(!schedScopeOK(s)||!schedList().some(x=>x.id===s.id&&x.when===s.when))continue;
   const k=s.target.k;
   try{
    if(!msgs(k).some(x=>x.id===s.id)){
     const m={id:s.id,from:owner,to:s.target.peer,text:s.text||'',t:Date.now(),ok:false,sch:1};
     if(s.kind&&s.kind!=='text'){
      const blob=s.mid?await idbGet(s.mid):null;
      if(me!==owner||!schedScopeOK(s)||!schedList().some(x=>x.id===s.id&&x.when===s.when&&!x.failed))continue;
      if(!blob?.size){markScheduledMissing(s.id,s.mid);continue}
      m.kind=s.kind==='photo'?'image':s.kind;m.mid=s.mid;if(s.kind==='file')m.name=s.name||'file';
     }
     if(!addMsg(k,m,false))continue;
    }
    await persistMsgs(k);
    if(me!==owner)break;
    if(!schedScopeOK(s)||!msgs(k).some(x=>x.id===s.id))continue;
    saveSchedList(schedList().filter(x=>x.id!==s.id));
    if(view==='chat'&&chat===k)drawMsgs();
    if(view==='chats')drawChatList();
    flushRelay()
   }catch(e){if(me===owner)mediaStoreError(s.target)}
  }
 }finally{schedCheckBusy=false}
}
