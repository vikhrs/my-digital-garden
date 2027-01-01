'use strict';
(function(root){
 const jobs=new Map(),rand=()=>root.AreVVault.b64(crypto.getRandomValues(new Uint8Array(32)));
 function locked(user,fn,onBusy=null){
  if(navigator.locks?.request)return onBusy?navigator.locks.request('arev-session:'+user,{ifAvailable:true},lock=>lock?fn():onBusy()):navigator.locks.request('arev-session:'+user,fn);
  if(onBusy&&jobs.has(user))return Promise.resolve().then(onBusy);
  const old=jobs.get(user)||Promise.resolve(),job=old.catch(()=>{}).then(fn);jobs.set(user,job);return job.finally(()=>{if(jobs.get(user)===job)jobs.delete(user)});
 }
 function expiry(token){try{const p=JSON.parse(new TextDecoder().decode(root.AreVVault.un64(token.split('.')[1])));return Number.isFinite(p.exp)?p.exp*1000:NaN}catch{return NaN}}
 function due(token){return expiry(token)<Date.now()+120000}
 const request=(json,path,body,device,token,timeout=10000)=>json(path,{method:'POST',headers:{'Content-Type':'application/json','X-Arev-Device':device,...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)},timeout);
 function accepted(r,id){if(r?.sessionId!==id||typeof r.token!=='string'||!r.token||r.token.length>8192)throw Error('Invalid session response');return r.token}
 function make(json){
  async function run(user,access,{start=false,force=false,reset=false,nonBlocking=false}={}){
   // A frozen tab may hold this lock indefinitely. A still-fresh bearer is
   // safe to *attempt* to use because the server still verifies every route;
   // never attempt renewal, rotation, reset, or reads/writes of refresh state
   // without holding the lock. Expired and forced renewals retry instead.
   const onBusy=nonBlocking?()=>{if(!start&&!force&&!reset&&expiry(access)>=Date.now()+120000)return access;throw Object.assign(Error('Session refresh is busy'),{code:'session_lock_busy'})}:null;
   return locked(user,async()=>{
    const V=root.AreVVault,identity=await V.readIdentity(user);if(!identity?.device?.token)return access;
    let state=await V.readRefresh(user);
    if(reset&&state){await V.clearRefresh(user);state=null}
    if(state&&state.deviceId!==identity.device.id){await V.clearRefresh(user);state=null}
    if(!state&&!start)return access;
    if(!state){state={id:V.newId(),refresh:rand(),deviceId:identity.device.id,phase:'start'};await V.writeRefresh(user,state)}
    if(state.phase==='start'){
     try{const r=await request(json,'/v6/session/start',{id:state.id,refresh:state.refresh},identity.device.token,access);
      const token=accepted(r,state.id);await V.writeRefresh(user,{...state,phase:'ready',token});return token;
     }catch(e){
      if(e.httpStatus!==401)throw e;
      // The first response may have been lost before the old bearer expired.
      // Only a server-created, device-bound refresh record can recover it.
      if(!state.next){state={...state,next:rand()};await V.writeRefresh(user,state)}
      const r=await request(json,'/v6/session/renew',{id:state.id,refresh:state.refresh,next:state.next},identity.device.token);
      const token=accepted(r,state.id);await V.writeRefresh(user,{id:state.id,refresh:state.next,deviceId:state.deviceId,phase:'ready',token});return token;
     }
    }
    if(state.phase!=='ready'||typeof state.token!=='string')throw Error('Invalid refresh state');
    if(!state.next&&!due(state.token)&&(!force||state.token!==access))return state.token;
    // Keep the intended successor encrypted before the network call. If
    // the response disappears, the exact same rotation can be resumed.
    if(!state.next){state={...state,next:rand()};await V.writeRefresh(user,state)}
    let r;try{r=await request(json,'/v6/session/renew',{id:state.id,refresh:state.refresh,next:state.next},identity.device.token)}
    catch(e){const latest=await V.readRefresh(user);if(latest?.id===state.id&&latest.refresh!==state.refresh&&latest.token&&!due(latest.token))return latest.token;throw e}
    const token=accepted(r,state.id);await V.writeRefresh(user,{id:state.id,refresh:state.next,deviceId:state.deviceId,phase:'ready',token});return token;
   },onBusy);
  }
  async function revoke(user){
   if(!user)return;
   return locked(user,async()=>{
    const V=root.AreVVault,state=await V.readRefresh(user),identity=await V.readIdentity(user);if(!state||!identity?.device?.token)return;
    const value={id:state.id,refresh:state.refresh,...(state.next?{next:state.next}:{}),device:identity.device.token};
    await V.queueRevocation(user,value);
    try{await request(json,'/v6/session/end',{id:value.id,refresh:value.refresh,next:value.next},value.device,undefined,3500);await V.clearRevocation(user)}catch(e){if(e.code==='persistent_session_revoked')await V.clearRevocation(user)}
    await V.clearRefresh(user);
   });
  }
  async function flushRevocations(){const V=root.AreVVault;for(const r of await V.pendingRevocations())try{await request(json,'/v6/session/end',{id:r.id,refresh:r.refresh,next:r.next},r.device,undefined,3500);await V.clearRevocation(r.user)}catch(e){if(e.code==='persistent_session_revoked')await V.clearRevocation(r.user)}}
  return Object.freeze({run,revoke,flushRevocations,due});
 }
 root.AreVPersistentSession=Object.freeze({make});
})(globalThis);
