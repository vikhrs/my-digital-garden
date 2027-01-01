/* Data-only bindings for the original profile, privacy and chat settings controls. */
'use strict';
(function(root){
 function create(transport,host){if(!transport?.profile?.id||!host?.peerId)throw Error('Verified settings session required');let tail=Promise.resolve(),chatTail=Promise.resolve(),closed=false;const active=()=>{if(closed)throw Error('Settings session closed')};const serial=fn=>{active();const run=tail.catch(()=>{}).then(async()=>{active();return fn()});tail=run;return run};const req=(p,b,o)=>{active();return transport.request(p,b,o)};const chatSerial=fn=>{active();const run=chatTail.catch(()=>{}).then(async()=>{active();return fn()});chatTail=run;return run};
  async function peerId(username){active();const id=await host.peerId(username);if(id)return id;return (await transport.lookup(username)).id}
  async function privacy(kind,value){if(!['msg','seen'].includes(kind)||!['all','contacts','none'].includes(value))throw Error('Invalid privacy preference');return serial(async()=>{const old=await req('/v6/settings');const next={...old,...(kind==='msg'?{whoCanMessage:value}:{lastSeen:value!=='none',lastSeenMode:value})};return req('/v6/settings',next)})}
  async function chatPref(username,kind,value){if(!['pinned','archived','muted'].includes(kind)||typeof value!=='boolean')throw Error('Invalid chat preference');return chatSerial(async()=>{const id=await peerId(username),r=await req('/v6/chat/preferences',undefined,{priority:true}),old=(r.items||[]).find(x=>x.chat===id)||{};const next={id,pinned:!!old.pinned,archived:!!old.archived,muted:!!old.muted,[kind]:value};return req('/v6/chat/preferences',next,{priority:true})})}
  async function block(username,flag){if(typeof flag!=='boolean')throw Error('Invalid block preference');return serial(async()=>req('/v6/block',{id:await peerId(username),blocked:flag}))}
  async function profile(details,previous){if(typeof details?.displayName!=='string'||!details.displayName.trim()||details.displayName.length>60||typeof details.bio!=='string'||details.bio.length>240)throw Error('Invalid profile');return serial(async()=>{
   const {birthday,location,cover,...base}=details,baseChanged=!previous||base.displayName!==previous.displayName||base.bio!==previous.bio||base.avatar!==undefined&&base.avatar!==previous.avatar;
   const extraChanged=[['birthday',birthday],['location',location],['cover',cover]].some(([k,v])=>v!==undefined&&(!previous||v!==previous[k]));
   // The two writes touch separate server tables. A complete extra payload needs no preliminary read.
   const baseWrite=baseChanged?req('/v6/profile/details',base):Promise.resolve({displayName:base.displayName,bio:base.bio});
   const extraWrite=extraChanged?(async()=>{const old=birthday===undefined||location===undefined||cover===undefined?await req('/v6/profile/details'):{};return req('/v6/profile/extra',{birthday:birthday??old.birthday??'',location:location??old.location??'',cover:cover??old.cover??''})})():Promise.resolve({birthday,location,cover});
   // Let both writes settle before letting a retry begin; do not report success on partial failure.
   const [a,b]=await Promise.allSettled([baseWrite,extraWrite]);active();if(a.status==='rejected')throw a.reason;if(b.status==='rejected')throw b.reason;return {...a.value,...b.value}
  })}
  async function hydrate(){return serial(async()=>{const [settings,details,chatPrefs,blocks]=await Promise.all([req('/v6/settings'),req('/v6/profile/details'),req('/v6/chat/preferences'),req('/v6/blocks')]);active();return {settings,details,chatPrefs:chatPrefs.items,blocks:blocks.users}})}
  return Object.freeze({privacy,chatPref,block,profile,hydrate,close(){closed=true}})
 }
 const api=Object.freeze({create});if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.AreVOriginalSettings=api;
})(globalThis);
