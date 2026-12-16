/* Pilot adapter: server allowlist remains authoritative. */
const AREV_SCHEDULED_DEFAULT_TOPIC='af_d36b471cee54e0072a7d711f145a0d836575a3b0';
const AREV_SCHED_BUCKET='arevchat-scheduled-v1',AREV_SCHED_MEDIA_MAX=6*1024*1024;
const arevSchedPath=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.bin$/;
function arevSchedMediaSig(o,path){return {t:'scheduled-media-v1',id:o.id,from:o.from,to:o.to,kind:o.kind,
 mime:o.mime,name:o.name,ts:o.ts,guardMedia:!!o.guardMedia,path}}
async function arevSchedDownload(url){
 const path=url.slice(4);
 if(!arevSchedPath.test(path))throw Error('invalid scheduled file');
 const owner=me,uid=users()[owner]?.publicId;
 const {data,error}=await getSupabase().auth.getSession();
 if(!owner||me!==owner||!uid||error||data?.session?.user?.id!==uid||!data.session.access_token)throw Error('session changed');
 const response=await fetch(SB_URL+'/storage/v1/object/authenticated/'+AREV_SCHED_BUCKET+'/'+path,{
  headers:{apikey:SB_KEY,authorization:'Bearer '+data.session.access_token},cache:'no-store',signal:AbortSignal.timeout(30000)});
 if(me!==owner||users()[owner]?.publicId!==uid)throw Error('session changed');
 return response
}
async function arevSchedMediaValid(o,url){
 const privateMedia=typeof url==='string'&&url.startsWith('asd:');
 if(!privateMedia)return !o?.scheduledMedia;
 const path=url.slice(4);
 if(o?.scheduledMedia!==1||!arevSchedPath.test(path)||path.split('/')[1]!==o.id+'.bin')return false;
 const sender=users()[o.from]?.publicId;
 if(sender&&path.split('/')[0]!==sender)return false;
 return verifyPayload(o.from,arevSchedMediaSig(o,path),o.sg)
}
const arevScheduledServer=(()=>{
 const eligibleLocal=(d,relay)=>!!d?.ownId&&!!d?.peerId&&d.owner!==d.peer&&
  relay?.topic===AREV_SCHEDULED_DEFAULT_TOPIC&&relay===fam&&mediaAllowed(d,true);
 async function prepare(d,text,dueMs,attachment=null,stillOpen=()=>true){
  const relay=fam,value=String(text||'').trim();
  if(!eligibleLocal(d,relay)||(!attachment&&!hasContent(value))||value.length>1500||!Number.isSafeInteger(dueMs)||
     dueMs<Date.now()+15000||dueMs>Date.now()+7*86400000)throw Error('schedule unavailable');
  const db=users(),fromId=db[d.owner]?.publicId,toId=db[d.peer]?.publicId;
  if(!window.arevAccount.uuid(fromId)||!window.arevAccount.uuid(toId)||
     db[d.owner]?.publicName!==d.owner||db[d.peer]?.publicName!==d.peer)
   throw Error('Verified sender and recipient required');
  const current=()=>stillOpen()&&eligibleLocal(d,relay)&&users()[d.owner]?.publicId===fromId&&users()[d.peer]?.publicId===toId;
  const sb=getSupabase();
  const [verified,peer]=await Promise.all([sb.auth.getUser(),window.arevAccount.profile(d.peer)]);
  if(!current()||verified.error||verified.data?.user?.id!==fromId||peer.state!=='ok'||peer.id!==toId)
   throw Error('Verified sender and recipient required');
  const id=crypto.randomUUID(),identity={p_id:id,p_from:d.owner,p_to:d.peer,p_sender:fromId,p_recipient:toId,p_due:new Date(dueMs).toISOString()};
  const check=()=>{if(!current())throw Error('Chat session changed')};
  let wrapped;
  if(attachment){
   const {kind,file}=attachment;
   if(!file?.size||file.size>AREV_SCHED_MEDIA_MAX||!['file','photo','video','voice','circle'].includes(kind))throw Error('invalid attachment');
   const record=guardOwner(d.peer)?await guardRecord(d.owner,d.peer):null;check();
   const key=record?await guardCryptoKey(d.peer,record,'attachment'):await chatKey(d.peer);check();
   const iv=crypto.getRandomValues(new Uint8Array(12)),plain=await file.arrayBuffer();check();
   const algo=record?{name:'AES-GCM',iv,additionalData:guardAad('attachment',d.owner,d.peer,id)}:{name:'AES-GCM',iv};
   const ct=await crypto.subtle.encrypt(algo,key,plain);new Uint8Array(plain).fill(0);check();
   const path=fromId+'/'+id+'.bin',body=new Blob([iv,ct],{type:'application/octet-stream'});
   const message={t:'media',id,from:d.owner,to:d.peer,kind:kind==='photo'?'image':kind,
    mime:String(file.type||'application/octet-stream').slice(0,120),name:String(file.name||'').slice(0,200),
    ts:dueMs,nick:nickOf(d.owner),fbk:0,guardMedia:!!record,scheduledMedia:1};
   message.sg=await signPayload(arevSchedMediaSig(message,path));check();
   wrapped=await guardWrap(message,record);check();
   const c=new AbortController(),timer=setTimeout(()=>c.abort(),12000);
   try{
    const {data,error}=await sb.rpc('arev_delayed_reserve_media_v1',identity).abortSignal(c.signal);
    if(error||data!==path)throw Error('upload not authorized');
   }finally{clearTimeout(timer)}
   check();
   const {data,error}=await sb.auth.getSession();check();
   if(error||data?.session?.user?.id!==fromId||!data.session.access_token)throw Error('session changed');
   const upload=await fetch(SB_URL+'/storage/v1/object/'+AREV_SCHED_BUCKET+'/'+path,{
    method:'POST',headers:{apikey:SB_KEY,authorization:'Bearer '+data.session.access_token,
     'Content-Type':'application/octet-stream','x-upsert':'false'},
    body,signal:AbortSignal.timeout(60000)});
   check();if(!upload.ok)throw Error('upload not confirmed');
  }else{
   const et=await encText(d.peer,value);check();
   const base={t:'msg',id,from:d.owner,to:d.peer,et,ts:dueMs};
   const sg=await signPayload(base);check();
   wrapped=await guardWrap({...base,sg,nick:nickOf(d.owner),fbk:0});check();
  }
  const sealed=await seal(wrapped);check();
  return Object.freeze({...identity,p_sealed:sealed})
 }
 async function request(name,payload){
  const sb=getSupabase();
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
  let data,error;
  try{({data,error}=await sb.rpc('arev_delayed_'+name+'_v1',payload).abortSignal(controller.signal))}
  finally{clearTimeout(timer)}
  if(error)throw Error('Schedule not confirmed');
  if(!['waiting','delivered','cancelled','failed','missing'].includes(data))throw Error('Schedule not confirmed');
  return data;
 }
 return Object.freeze({prepare,enqueue:(ticket,media=false)=>request(media?'queue_media':'queue',ticket),
  cancel:id=>request('cancel',{p_id:id}),status:id=>request('status',{p_id:id})});
})();

// A server draft is never handed to the device timer. Keep the exact encrypted
// ticket before the first network request, including if its response is lost.
const serverSchedOps=new Set();
let serverSchedPollAt=0,serverSchedPolling=false;
const serverSchedStates=['uncertain','waiting','delivered','failed','cancelled'];
function serverSchedNote(state){
 return ({
  uncertain:AT('Сервер пока не подтвердил отправку','Server has not confirmed the schedule'),
  waiting:AT('Запланировано на сервере','Scheduled on the server'),
  delivered:AT('Отправлено сервером','Sent by the server'),
  failed:AT('Сервер не отправил сообщение','The server did not send the message'),
  cancelled:AT('Отправка отменена','Sending cancelled')
 })[state]||'';
}
function serverSchedFind(id){return schedList().find(s=>s.id===id&&s.server===1)}
function serverSchedActive(owner,d){return owner===me&&schedScopeOK(d)}
function serverSchedUpdate(owner,id,status,cancelling){
 if(me!==owner||!serverSchedStates.includes(status))return false;
 const a=schedList(),s=a.find(s=>s.id===id&&s.server===1);
 if(!s||!serverSchedActive(owner,s))return false;
 if(s.serverState==='cancelled'||s.serverState==='delivered'||s.serverState==='failed')return false;
 if(s.serverState===status&&!!s.cancelling===!!cancelling)return false;
 s.serverState=status;s.cancelling=!!cancelling;
 if(['delivered','cancelled','failed'].includes(status)){delete s.ticket;delete s.cancelling}
 saveSchedList(a);
 if(view==='chat'&&chat===s.chat)drawMsgs();
 const box=$('#svStatus');
 if(box?.dataset.scheduleId===id){box.textContent=schedStatus(s);
  if(!['uncertain','waiting'].includes(status)){
   $('#sheetBox')?.querySelector('[data-act="schedCancel"]')?.remove();
   $('#sheetBox')?.querySelector('[data-act="schedRetry"]')?.remove();
  }
 }
 return true;
}
async function serverSchedSave(d,text,when,current,attachment=null){
 const owner=d.owner;
 const ticket=await arevScheduledServer.prepare(d,text,when,attachment,current);
 if(!current())return 'abandoned';
 const entry={id:ticket.p_id,chat:d.k,kind:attachment?.kind||'text',text,mid:'',name:attachment?.file?.name||'',when,created:Date.now(),
  target:d,server:1,serverState:'uncertain',ticket};
 saveSchedList(schedList().concat(entry));
 // Close before awaiting RPC so a later result cannot close an unrelated sheet.
 closeSheet();if(view==='chat')drawMsgs();
 return serverSchedAction(entry.id,'queue');
}
async function serverSchedAction(id,action,report=true){
 const owner=me,s=serverSchedFind(id);
 if(!s||!serverSchedActive(owner,s)||serverSchedOps.has(id))return 'ignored';
 if(!['uncertain','waiting'].includes(s.serverState))return s.serverState;
 if(action==='queue'&&(s.serverState!=='uncertain'||s.cancelling||!s.ticket))return 'ignored';
 if(!['queue','cancel','status'].includes(action))return 'ignored';
 serverSchedOps.add(id);
 try{
  if(action==='cancel')serverSchedUpdate(owner,id,s.serverState,true);
  const state=action==='queue'?await arevScheduledServer.enqueue(s.ticket,s.kind!=='text'):
    action==='cancel'?await arevScheduledServer.cancel(id):await arevScheduledServer.status(id);
  if(!serverSchedActive(owner,s))return 'ignored';
  // With an ambiguous enqueue, a 'missing' reply never proves it won't arrive.
  if(state==='missing'){
   if(report)toast(serverSchedNote('uncertain'));
   return 'uncertain';
  }
  serverSchedUpdate(owner,id,state,action==='cancel'||s.cancelling);
  if(report)toast(serverSchedNote(state));
  return state;
 }catch(e){if(report&&serverSchedActive(owner,s))toast(serverSchedNote('uncertain'));return 'uncertain'}
 finally{serverSchedOps.delete(id)}
}
async function serverSchedRefresh(){
 if(!me||document.hidden||serverSchedPolling||Date.now()<serverSchedPollAt)return;
 const owner=me;
 const rows=schedList().filter(s=>s.server===1&&serverSchedActive(owner,s)&&
  (s.serverState==='uncertain'||s.serverState==='waiting'&&s.when<=Date.now()));
 if(!rows.length)return;
 serverSchedPolling=true;serverSchedPollAt=Date.now()+30000;
 try{
  for(const s of rows){
   if(me!==owner||document.hidden)break;
   // Cancellation requests can be repeated after a dropped response, never queue.
   await serverSchedAction(s.id,s.cancelling?'cancel':'status',false)
  }
 }finally{serverSchedPolling=false}
}
