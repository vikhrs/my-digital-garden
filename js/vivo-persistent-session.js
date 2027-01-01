'use strict';
(function(root){
 const rand=()=>root.AreVVault.b64(crypto.getRandomValues(new Uint8Array(32)));
 function expiry(token){try{const p=JSON.parse(new TextDecoder().decode(root.AreVVault.un64(token.split('.')[1])));return Number.isFinite(p.exp)?p.exp*1000:NaN}catch{return NaN}}
 function due(token){return expiry(token)<Date.now()+120000}
 const request=(json,path,body,device,token,timeout=10000)=>json(path,{method:'POST',headers:{'Content-Type':'application/json','X-Arev-Device':device,...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)},timeout);
 function accepted(r,id){if(r?.sessionId!==id||typeof r.token!=='string'||!r.token||r.token.length>8192)throw Error('Invalid session response');return r.token}
 const changed=()=>Object.assign(Error('Session changed during refresh'),{code:'session_retry'});
 function make(json){
  const renewals=new Map();
  // The encrypted vault is the authority for selecting one successor. A
  // suspended page cannot hold a lock across the HTTP request. Concurrent
  // tabs repeat exactly the same server-side idempotent rotation.
  async function transaction(user,access,{start=false,force=false,reset=false}={}){
   const V=root.AreVVault,identity=await V.readIdentity(user);if(!identity?.device?.token)return access;
   for(let attempt=0;attempt<12;attempt++){
    let snap=await V.refreshSnapshot(user),state=snap.value;
    if(state?.phase==='revoking')throw changed();
    if(reset||state&&state.deviceId!==identity.device.id){
     if(!start)return access;
     const replacement={id:V.newId(),refresh:rand(),deviceId:identity.device.id,phase:'start'};
     if(!await V.compareRefresh(user,snap.row,replacement)){reset=false;continue}
     reset=false;continue;
    }
    if(!state){
     if(!start)return access;
     if(!await V.compareRefresh(user,snap.row,{id:V.newId(),refresh:rand(),deviceId:identity.device.id,phase:'start'}))continue;
     continue;
    }
    if(state.phase!=='start'&&(state.phase!=='ready'||typeof state.token!=='string'))throw Error('Invalid refresh state');
    if(state.phase==='ready'&&!state.next&&!due(state.token)&&(!force||state.token!==access))return state.token;
    // Start is retried with the same id and secret; a 401 can represent a
    // lost start response. In that case select a successor durably first.
    if(state.phase==='start'&&!state.next){
     try{
      const r=await request(json,'/v6/session/start',{id:state.id,refresh:state.refresh},identity.device.token,access);
      const token=accepted(r,state.id);
      if(await V.compareRefresh(user,snap.row,{...state,phase:'ready',token}))return token;
      const latest=await V.refreshSnapshot(user);if(!latest.value||latest.value.phase==='revoking'||latest.value.id!==state.id)throw changed();
      continue;
     }catch(e){
      const latest=await V.refreshSnapshot(user);
      if(latest.row?.iv!==snap.row?.iv||latest.row?.data!==snap.row?.data){if(!latest.value||latest.value.phase==='revoking'||latest.value.id!==state.id)throw changed();continue;}
      if(e.httpStatus!==401)throw e;
     }
    }
    if(!state.next){
     if(!await V.compareRefresh(user,snap.row,{...state,next:rand()}))continue;
     continue;
    }
    let r;
    try{r=await request(json,'/v6/session/renew',{id:state.id,refresh:state.refresh,next:state.next},identity.device.token)}
    catch(e){
     const latest=await V.refreshSnapshot(user);
     if(latest.row?.iv!==snap.row?.iv||latest.row?.data!==snap.row?.data){if(!latest.value||latest.value.phase==='revoking'||latest.value.id!==state.id)throw changed();continue;}
     throw e;
    }
    const token=accepted(r,state.id);
    if(await V.compareRefresh(user,snap.row,{id:state.id,refresh:state.next,deviceId:state.deviceId,phase:'ready',token}))return token;
    // Never overwrite a newer rotation or resurrect a signed-out session.
    const latest=await V.refreshSnapshot(user);
    if(!latest.value||latest.value.phase==='revoking'||latest.value.id!==state.id)throw changed();
   }
   throw changed();
  }
  function run(user,access,options={}){
   if(options.start||options.reset)return transaction(user,access,options);
   const key=user+'|'+(options.force?'force':'normal'),existing=renewals.get(key);if(existing)return existing;
   const job=transaction(user,access,options);renewals.set(key,job);
   return job.finally(()=>{if(renewals.get(key)===job)renewals.delete(key)});
  }
  async function revoke(user){
   if(!user)return;
   const V=root.AreVVault,identity=await V.readIdentity(user);if(!identity?.device?.token)return;
   for(let attempt=0;attempt<12;attempt++){
    const snap=await V.refreshSnapshot(user),state=snap.value;if(!state)return;
    const value={id:state.id,refresh:state.refresh,...(state.next?{next:state.next}:{}),device:identity.device.token};
    if(state.phase!=='revoking'){
     if(!await V.compareRefresh(user,snap.row,{...state,phase:'revoking'},value))continue;
     continue;
    }
    try{await request(json,'/v6/session/end',{id:value.id,refresh:value.refresh,next:value.next},value.device,undefined,3500);await V.clearRevocation(user)}catch(e){if(e.code==='persistent_session_revoked')await V.clearRevocation(user)}
    await V.compareRefresh(user,snap.row,null);return;
   }
   throw changed();
  }
  async function flushRevocations(){const V=root.AreVVault;for(const r of await V.pendingRevocations())try{await request(json,'/v6/session/end',{id:r.id,refresh:r.refresh,next:r.next},r.device,undefined,3500);await V.clearRevocation(r.user);const snap=await V.refreshSnapshot(r.user);if(snap.value?.id===r.id&&snap.value?.phase==='revoking')await V.compareRefresh(r.user,snap.row,null)}catch(e){if(e.code==='persistent_session_revoked'){await V.clearRevocation(r.user);const snap=await V.refreshSnapshot(r.user);if(snap.value?.id===r.id&&snap.value?.phase==='revoking')await V.compareRefresh(r.user,snap.row,null)}}}
  return Object.freeze({run,revoke,flushRevocations,due});
 }
 root.AreVPersistentSession=Object.freeze({make});
})(globalThis);
