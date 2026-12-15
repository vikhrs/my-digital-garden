// Pin sender and recipient before the picker, permission dialog or storage work.
function mediaTarget(k=chat,reply=true){
 const owner=me;if(!owner||typeof k!=='string')return null;
 const parts=k.split('::');if(parts.length!==2||!parts.includes(owner))return null;
 const peer=peerOf(k);if(!peer||k!==ckey(owner,peer))return null;
 const db=users(),rp=reply&&k===chat?replyTo:null;
 return {owner,k,peer,ownId:db[owner]?.ruid||'',peerId:db[peer]?.ruid||'',rp,at:Date.now()};
}
function mediaAllowed(d,here=false){
 if(!d||me!==d.owner||regGate||(here&&(view!=='chat'||chat!==d.k)))return false;
 const db=users();
 return !!db[d.owner]&&(db[d.owner].ruid||'')===d.ownId&&(db[d.peer]?.ruid||'')===d.peerId&&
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
 if(blob.size>MEDIA_MAX){toast(t('tooBig'));return false}
 const id=uid(),mid='m'+id;
 try{await idbPut(mid,blob)}catch(e){mediaStoreError(d);return false}
 if(!mediaAllowed(d)){void mediaDiscard(mid);mediaCancelled(d);return false}
 if(!addMsg(d.k,{...info,id,from:d.owner,to:d.peer,text:'',mid,rp:d.rp||undefined,t:Date.now(),ok:false},false)){
  void mediaDiscard(mid);return false
 }
 if(view==='chat'&&chat===d.k){
  if(d.rp&&replyTo===d.rp)setReply(null);
  drawMsgs()
 }
 flushRelay();
 if(info.kind==='video'||info.kind==='circle')fillPrev(d.k,id,blob,d);
 return true
}
async function sendFile(f,d=mediaTarget()){
 if(!f?.size||!d)return false;
 if(!mediaAllowed(d)){mediaCancelled(d);return false}
 const type=f.type||'';
 if(!/^(image|video)\//.test(type))return mediaCommit(d,f,{kind:'file',name:f.name||'file',size:f.size});
 const isV=type.startsWith('video/');
 if(f.size>MEDIA_MAX*(isV?1:6)){toast(t('tooBig'));return false}
 let blob=f;
 try{if(!isV&&f.size>MEDIA_MAX)blob=await shrinkImg(f,3200)}catch(e){mediaStoreError(d);return false}
 return mediaCommit(d,blob,{kind:isV?'video':'image',prev:''})
}
function fillPrev(k,id,blob,d){
 vidPreview(blob).then(p=>{if(!p||!mediaAllowed(d))return;const a=msgs(k),x=a.find(y=>y.id===id);
 if(x&&!x.prev){x.prev=p;saveMsgs(k,a);if(view==='chat'&&chat===k)drawMsgs()}}).catch(()=>{})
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
 const atts=['voice','circle','photo','video','file'].filter(k=>schedAtt[k]).map(k=>[k,schedAtt[k].file]);
 if(!text&&!atts.length){er.textContent=X('Enter text or add an attachment');return}
 if(atts.some(([,f])=>!f?.size||f.size>MEDIA_MAX)){er.textContent=t('tooBig');return}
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
  saveSchedList(schedList().concat(entries));committed=true;
  closeSheet();toast(t('schedDone'));void checkSched();if(view==='chat')drawMsgs()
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
function schedLocalNote(){return AT('Отправка с этого устройства, пока ArevChat открыт. Если закрыть приложение, просроченные сообщения отправятся при следующем открытии.','Sent from this device while ArevChat is open. If you close it, overdue messages are sent the next time it opens.')}
function schedScopeOK(s){
 const d=s?.target;
 return !!(d?.ownId&&d.peerId&&d.k===s.chat&&mediaAllowed(d));
}
function schedStatus(s){
 if(!schedScopeOK(s))return schedReviewNote();
 return nickOf(s.target.peer)+' · '+(s.when<=Date.now()?AT('Ожидает отправки','Waiting to send'):schedHuman(s.when));
}
function cancelSched(id){
 const list=schedList(),s=list.find(x=>x.id===id);
 saveSchedList(list.filter(x=>x.id!==id));
 // Reclaim the draft only if it never entered the real chat queue.
 if(s?.mid&&!schedDispatching?.has(id)&&!msgs(s.chat).some(x=>x.id===id))void mediaDiscard(s.mid);
}
let schedCheckBusy=false;
const schedDispatching=new Set();
async function checkSched(){
 if(!me||!fam||!DEVK||document.hidden||schedCheckBusy)return;
 const owner=me,due=schedList().filter(s=>!s.sent&&Number.isFinite(s.when)&&s.when<=Date.now()).sort((a,b)=>a.when-b.when);
 if(!due.length)return;
 schedCheckBusy=true;
 try{
  for(const s of due){
   if(me!==owner||!fam||document.hidden)break;
   if(!schedScopeOK(s)||!schedList().some(x=>x.id===s.id&&x.when===s.when))continue;
   const k=s.target.k;
   if(schedDispatching.has(s.id))continue;
   schedDispatching.add(s.id);
   try{
    if(!msgs(k).some(x=>x.id===s.id)){
     const m={id:s.id,from:owner,to:s.target.peer,text:s.text||'',t:Date.now(),ok:false,sch:1};
     if(s.kind&&s.kind!=='text'){
      if(!s.mid||!await idbGet(s.mid))continue;
      if(me!==owner||!schedScopeOK(s)||!schedList().some(x=>x.id===s.id&&x.when===s.when))continue;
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
   finally{schedDispatching.delete(s.id)}
  }
 }finally{schedCheckBusy=false}
}
