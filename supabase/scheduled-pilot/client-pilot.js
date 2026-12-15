/* Staging-only adapter. Do not include in production before enrolling a pilot. */
const AREV_SCHEDULED_DEFAULT_TOPIC='af_d36b471cee54e0072a7d711f145a0d836575a3b0';
const arevScheduledServer=(()=>{
 const eligibleLocal=(d,relay)=>!!d?.ownId&&!!d?.peerId&&d.owner!==d.peer&&
  relay?.topic===AREV_SCHEDULED_DEFAULT_TOPIC&&relay===fam&&mediaAllowed(d,true);
 async function prepare(d,text,dueMs){
  const relay=fam,value=String(text||'').trim();
  if(!eligibleLocal(d,relay)||!hasContent(value)||value.length>1500||!Number.isSafeInteger(dueMs)||
     dueMs<Date.now()+15000||dueMs>Date.now()+7*86400000)throw Error('schedule unavailable');
  const db=users(),fromId=db[d.owner]?.publicId,toId=db[d.peer]?.publicId;
  if(!window.arevAccount.uuid(fromId)||!window.arevAccount.uuid(toId)||
     db[d.owner]?.publicName!==d.owner||db[d.peer]?.publicName!==d.peer)
   throw Error('Verified sender and recipient required');
  const current=()=>eligibleLocal(d,relay)&&users()[d.owner]?.publicId===fromId&&users()[d.peer]?.publicId===toId;
  const sb=getSupabase();
  const [verified,peer]=await Promise.all([sb.auth.getUser(),window.arevAccount.profile(d.peer)]);
  if(!current()||verified.error||verified.data?.user?.id!==fromId||peer.state!=='ok'||peer.id!==toId)
   throw Error('Verified sender and recipient required');
  const id=crypto.randomUUID(),et=await encText(d.peer,value);
  if(!current())throw Error('Chat session changed');
  const base={t:'msg',id,from:d.owner,to:d.peer,et,ts:dueMs};
  const sg=await signPayload(base);
  if(!current())throw Error('Chat session changed');
  const wrapped=await guardWrap({...base,sg,nick:nickOf(d.owner),fbk:0});
  if(!current())throw Error('Chat session changed');
  const sealed=await seal(wrapped);
  if(!current())throw Error('Chat session changed');
  // Keep this exact payload (including due time and ciphertext) for retries.
  return Object.freeze({p_id:id,p_from:d.owner,p_to:d.peer,p_sender:fromId,p_recipient:toId,p_due:new Date(dueMs).toISOString(),p_sealed:sealed})
 }
 async function request(name,payload){
  const {data,error}=await getSupabase().rpc('arev_delayed_'+name+'_v1',payload);
  if(error)throw Error('Schedule not confirmed');
  if(!['waiting','delivered','cancelled','failed','missing'].includes(data))throw Error('Schedule not confirmed');
  return data;
 }
 return Object.freeze({prepare,enqueue:ticket=>request('queue',ticket),
  cancel:id=>request('cancel',{p_id:id}),status:id=>request('status',{p_id:id})});
})();
