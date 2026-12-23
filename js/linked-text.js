'use strict';
(()=>{
 const enc=new TextEncoder(),dec=new TextDecoder('utf-8',{fatal:true});
 const topicRx=/^hist_[a-f0-9]{40}$/,secretRx=/^[A-Za-z0-9+/]{43}=$/,didRx=/^d[a-z0-9]{8,40}$/;
 const nameRx=/^[a-z0-9_]{3,20}$/,idRx=/^[A-Za-z0-9_.:-]{1,150}$/;
 const day=86400000,states=new Map(),writers=new WeakMap();
 const scope=()=>me&&users()[me]?.ruid?[me,String(users()[me].ruid),devId()]:null;
 const slot=q=>'linked-text/v1/'+JSON.stringify(q);
 const active=q=>{const s=scope();return !!s&&s.every((x,i)=>x===q[i])};
 const revoked=(q,p)=>p.peer&&Number(J('gDevGone_'+q[0],{})[p.peer]||0)>=p.t;
 const valid=d=>d?.v===1&&typeof d.topic==='string'&&topicRx.test(d.topic)&&typeof d.key==='string'&&secretRx.test(d.key)&&typeof d.issuer==='string'&&didRx.test(d.issuer)&&Number.isSafeInteger(d.t)&&d.t>0;
 const usable=(q,p)=>valid(p)&&!revoked(q,p)&&(p.peer||Date.now()-p.t<7*day);
 const clone=x=>JSON.parse(JSON.stringify(x));
 async function state(q){
  if(!q||!active(q))return null;
  const k=slot(q);
  if(!states.has(k)){
   const pending=guardRead(k).then(data=>{
    const v=data&&Array.isArray(data.pairs)&&Array.isArray(data.out)?data:{pairs:[],out:[]};
    return {q,v,w:Promise.resolve(),flight:null}
   });
   states.set(k,pending);void pending.catch(()=>{if(states.get(k)===pending)states.delete(k)})
  }
  return states.get(k)
 }
 function persist(s){
  const value=clone(s.v);
  const w=s.w.catch(()=>{}).then(()=>guardWrite(slot(s.q),value));
  s.w=w;return w.then(()=>{try{document.dispatchEvent(new Event('arevLinkedTextState'))}catch(_){}})
 }
 function shape(p){const {v,topic,key,issuer,t}=p;return {v,topic,key,issuer,t}}
 async function issue(owner,uid,issuedAt){
  const s=await state(scope());if(!s||!active(s.q)||s.q[0]!==owner||s.q[1]!==uid)return null;
  const old=s.v.pairs.find(p=>p.issuer===s.q[2]&&p.t===issuedAt&&!p.peer&&usable(s.q,p));if(old)return shape(old);
  s.v.pairs=s.v.pairs.filter(p=>usable(s.q,p)).slice(-11);
  const p={v:1,topic:'hist_'+Array.from(crypto.getRandomValues(new Uint8Array(20)),b=>b.toString(16).padStart(2,'0')).join(''),key:b64u(crypto.getRandomValues(new Uint8Array(32))),issuer:s.q[2],t:issuedAt,cursor:0,peer:''};
  s.v.pairs.push(p);await persist(s);return active(s.q)?shape(p):null
 }
 // The descriptor is carried only inside the existing encrypted, one-use code.
 async function accept(owner,uid,d){
  if(!valid(d)||Date.now()-d.t>20*60000||d.t>Date.now()+60000)return false;
  const s=await state(scope());if(!s||!active(s.q)||s.q[0]!==owner||s.q[1]!==uid||d.issuer===s.q[2])return false;
  let p=s.v.pairs.find(x=>x.topic===d.topic);
  if(!p){
   p={...shape(d),cursor:0,peer:d.issuer,join:true,joinedAt:Math.max(d.t,Date.now())};if(revoked(s.q,p))return false;
   s.v.pairs=s.v.pairs.filter(x=>usable(s.q,x)&&x.peer!==d.issuer).slice(-11);s.v.pairs.push(p);
   await persist(s)
  }
  void tick().catch(()=>{});return true
 }
 async function discard(d){
  if(!valid(d))return;const s=await state(scope());if(!s||!active(s.q))return;
  const count=s.v.pairs.length;s.v.pairs=s.v.pairs.filter(p=>p.topic!==d.topic||p.peer);
  if(s.v.pairs.length!==count)await persist(s)
 }
 const aad=(q,p)=>enc.encode(JSON.stringify(['ArevChat linked text v1',q[0],q[1],p.topic]));
 async function post(s,p,m){
  if(!active(s.q)||!s.v.pairs.includes(p)||!usable(s.q,p)||!p.peer)return;
  const iv=crypto.getRandomValues(new Uint8Array(12)),key=await crypto.subtle.importKey('raw',unb64u(p.key),'AES-GCM',false,['encrypt']);
  const ct=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(s.q,p)},key,enc.encode(JSON.stringify({...m,from:s.q[2],to:p.peer})));
  if(!active(s.q)||!s.v.pairs.includes(p)||!usable(s.q,p))return;
  await hedgedPost(JSON.stringify({action:'post',rows:[{topic:p.topic,msg:b64u(iv)+'.'+b64u(new Uint8Array(ct))}]}),9000,[0]);
  if((m.kind==='text'||m.kind==='state-part'&&m.i===m.n-1||m.kind==='media-file')&&active(s.q)&&s.v.pairs.includes(p)&&usable(s.q,p)){
   try{window.__arevLinkedCommit?.()}catch(_){}
  }
  return true
 }
 async function read(s,p){
  const rows=await sbGet(p.topic,p.cursor||0,false,65,5500);
  const key=await crypto.subtle.importKey('raw',unb64u(p.key),'AES-GCM',false,['decrypt']);
  for(const row of rows){
   if(!active(s.q)||!s.v.pairs.includes(p)||!usable(s.q,p))return;
   const seq=Number(row.time);if(!Number.isSafeInteger(seq)||seq<=(p.cursor||0))continue;
   const x=/^([A-Za-z0-9+/]{16})\.([A-Za-z0-9+/=]{1,16000})$/.exec(row.message);let m;
   if(x)try{m=JSON.parse(dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64u(x[1]),additionalData:aad(s.q,p)},key,unb64u(x[2]))))}catch(_){}
   if(m?.to===s.q[2]&&typeof m.from==='string'&&didRx.test(m.from)&&m.from!==s.q[2]){
    if(m.kind==='join'&&!p.peer&&p.issuer===s.q[2]&&m.t>=p.t&&m.t<=p.t+20*60000&&!revoked(s.q,{...p,peer:m.from})){
     p.peer=m.from;p.confirmed=true;s.v.pairs=s.v.pairs.filter(y=>y===p||y.peer!==m.from||y.t>p.t);
     if(s.v.pairs.some(y=>y!==p&&y.peer===m.from&&y.t>p.t))s.v.pairs=s.v.pairs.filter(y=>y!==p)
    }else if(p.peer===m.from&&m.kind==='link-ack'){p.confirmed=true
    }else if(p.peer===m.from&&m.kind==='text'){
     p.confirmed=true
     // Don't advance the durable cursor if local history cannot be written.
     if(!await apply(s,p,m))return
    }else if(p.peer===m.from&&m.kind==='state-ready'&&m.v===1){
     p.accountPeer=true;
    }else if(p.peer===m.from&&m.kind==='state-retry'&&m.v===1){
     if(Date.now()-(p.stateRetryAt||0)>120000){
      p.accountSent={};p.historySent={};p.stateRetryAt=Date.now();
     }
    }else if(p.peer===m.from&&m.kind==='state-part'&&p.accountPeer){
     if(!await receiveState(s,p,m))return;
    }else if(p.peer===m.from&&m.kind==='media-ask'&&p.accountPeer){
     const r=m.request;if(validMediaRequest(s.q,r)){
      p.mediaWanted=p.mediaWanted||{};
      if(Object.keys(p.mediaWanted).length<20||p.mediaWanted[r.key])p.mediaWanted[r.key]=r;
     }
    }else if(p.peer===m.from&&m.kind==='media-file'&&p.accountPeer){
     const req=p.mediaAsked?.[m.request?.key];
     if(req&&validMediaRequest(s.q,m.request)&&JSON.stringify(req.request)===JSON.stringify(m.request)){
      if(m.value){
       // Save the descriptor before moving the cursor; the background
       // receiver can retry a transient download without losing the offer.
       req.value=m.value;
      }else req.at=Date.now();
     }
    }else if(p.peer===m.from&&m.kind==='unlink'){s.v.pairs=s.v.pairs.filter(y=>y!==p);await persist(s);return}
   }
   p.cursor=seq
  }
  if(rows.length)await persist(s)
 }
 // Own-device state frames are encrypted with the one-time-code pair key.
 // Existing clients negotiate support; no profile/history is sent to an
 // unrelated peer or a revoked session. Chunking keeps relay rows bounded.
 const stateChunk=6000,stateMax=4*1024*1024;
 const stamp=e=>e.t+':'+e.d;
 function fingerprint(o){
  const t=JSON.stringify(o);let a=2166136261,b=0x9e3779b9;
  for(let i=0;i<t.length;i++){a=Math.imul(a^t.charCodeAt(i),16777619);b=Math.imul(b^t.charCodeAt(i),2246822519)}
  return (a>>>0).toString(36)+':'+(b>>>0).toString(36)+':'+t.length
 }
 async function sendState(s,p){
  if(!window.arevAccountData||!p.peer||p.join||!p.confirmed||!active(s.q))return;
  const owner=s.q[0];
  // A previously linked legacy session may have no Auth JWT. Resolve
  // the public UUID only after confirming this exact encrypted device link.
  // Then request a replay instead of leaving the session's empty view stuck.
  if(!users()[owner]?.publicId&&window.arevAccount?.bindLinkedPublic&&Date.now()-(s.bindAt||0)>15000){
   s.bindAt=Date.now();
   const still=()=>active(s.q)&&s.v.pairs.includes(p)&&usable(s.q,p)&&!revoked(s.q,p)&&p.confirmed;
   if(await window.arevAccount.bindLinkedPublic(owner,users()[owner],p.t,still)){
    p.accountSent={};p.historySent={};p.accountHello=false;p.needsReplay=true;
    await persist(s);try{void window.__ensureMine?.()}catch(_){}
   }
  }
  if(!p.accountHello){
   if(await post(s,p,{kind:'state-ready',v:1})){p.accountHello=true;await persist(s)}
  }
  if(!p.accountPeer||!active(s.q)||revoked(s.q,p))return;
  if(p.needsReplay&&await post(s,p,{kind:'state-retry',v:1})){p.needsReplay=false;await persist(s)}
  const account=window.arevAccountData.capture(s.q[0]);if(!account)return;
  const sent=p.accountSent||{},delta={};let size=0;
  for(const [k,e] of Object.entries(account.entries)){
   if(sent[k]===stamp(e))continue;
   const l=enc.encode(JSON.stringify([k,e])).length;if(size&&size+l>350000)break;
   delta[k]=e;size+=l
  }
  const h=window.arevHistoryTransfer?.collect(s.q[0]),hs=p.historySent||{},history={v:1,owner:s.q[0],uid:s.q[1],rooms:[],cutoffs:{}},next={};
  if(h){
   for(const [k,t] of Object.entries(h.cutoffs))if(hs['cut:'+k]!==String(t)){history.cutoffs[k]=t;next['cut:'+k]=String(t)}
   for(const [k,n,ms,meta] of h.rooms){
    const peer=k.split('::').find(u=>u!==s.q[0]);
    // Keep the separate chat-guard policy intact, just as live text does.
    if(peer&&peer!==SYSU&&await guardRecord(s.q[0],peer))continue;
    const batch=[];
    for(const m of ms){
     // Never backfill pre-link history automatically. Use Backup code.
     if(!Number.isFinite(m.t)||m.t<p.t)continue;
     const mk=k+'|'+m.id,sig=fingerprint(m);
     if(hs[mk]===sig)continue;
     const l=enc.encode(JSON.stringify(m)).length;if(l>stateMax/2)continue;
     if(size+l>600000&&size)break;
     next[mk]=sig;batch.push(m);size+=l
    }
    if(batch.length)history.rooms.push([k,n,batch,meta])
   }
  }
  if(!Object.keys(delta).length&&!Object.keys(next).length)return;
  const value={v:1,account:{...account,entries:delta},history},bytes=enc.encode(JSON.stringify(value));
  // Avoid a giant upload blocking the linked-device channel. Existing
  // history code still supports large full-history login snapshots.
  if(bytes.length>stateMax)return;
  const data=b64u(bytes),batch=b64u(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))),n=Math.ceil(data.length/stateChunk);
  for(let i=0;i<n;i++){
   if(!await post(s,p,{kind:'state-part',v:1,batch,i,n,data:data.slice(i*stateChunk,(i+1)*stateChunk)}))return
  }
  p.accountSent={...sent,...Object.fromEntries(Object.entries(delta).map(([k,e])=>[k,stamp(e)]))};
  p.historySent={...hs,...next};
  await persist(s)
 }
 async function receiveState(s,p,m){
  if(!window.arevAccountData||!active(s.q)||revoked(s.q,p))return true;
  if(m.v!==1||!secretRx.test(m.batch||'')||!Number.isInteger(m.i)||!Number.isInteger(m.n)||m.i<0||m.i>=m.n||m.n>Math.ceil(stateMax*4/3/stateChunk)+1||typeof m.data!=='string'||m.data.length>stateChunk||!/^[A-Za-z0-9+/=]+$/.test(m.data))return true;
  let part=p.accountReceiving;
  if(!part||part.batch!==m.batch||part.n!==m.n)part=p.accountReceiving={batch:m.batch,n:m.n,pieces:{}};
  part.pieces[m.i]=m.data;
  if(Object.keys(part.pieces).length!==m.n)return true;
  let v;
  try{
   const bytes=unb64u(Array.from({length:m.n},(_,i)=>part.pieces[i]).join(''));
   if(bytes.length>stateMax||b64u(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)))!==m.batch){delete p.accountReceiving;return true}
   v=JSON.parse(dec.decode(bytes))
  }catch(_){delete p.accountReceiving;return true}
  if(v?.v!==1||!active(s.q)||revoked(s.q,p))return true;
  // An older code-only session may not yet carry the canonical UUID.
  // The pair is already authenticated by the encrypted one-time sign-in
  // code and registration-bound AAD. Bind only to the current server
  // profile, never to an arbitrary username or a different registration.
  const a=users()[s.q[0]],remote=v.account?.q;
  if(!a?.publicId&&Array.isArray(remote)&&remote[0]===s.q[0]&&remote[1]===s.q[1]&&typeof remote[2]==='string'&&window.arevAccount?.profile){
   let check;try{check=await window.arevAccount.profile(s.q[0])}catch(_){}
   if(livePair()&&check?.state==='ok'&&check.id===remote[2]&&!users()[s.q[0]]?.publicId){
    const db=users(),current=db[s.q[0]];
    if(current?.ruid===s.q[1]){current.publicId=check.id;current.publicName=s.q[0];saveUsers(db);void window.__ensureMine?.()}
   }
  }
  function livePair(){return active(s.q)&&s.v.pairs.includes(p)&&!revoked(s.q,p)}
  if(!livePair())return true;
  if(!window.arevAccountData.apply(s.q[0],v.account)){
   // An incompatible or not-yet-verified state must not block ordinary
   // linked messages behind it in the durable mailbox.
   if(await post(s,p,{kind:'state-retry',v:1}))delete p.accountReceiving;
   return true
  }
  p.accountSent={...(p.accountSent||{}),...Object.fromEntries(Object.entries(v.account.entries).filter(([,e])=>e&&Number.isSafeInteger(e.t)&&typeof e.d==='string').map(([k,e])=>[k,stamp(e)]))};
  const h=v.history;
  if(h&&h.owner===s.q[0]&&h.uid===s.q[1]&&Array.isArray(h.rooms)){
   // A device can refuse guarded conversations even if its counterpart
   // doesn't have the same chat guard configured.
   const rooms=[];
   for(const r of h.rooms){
    if(!Array.isArray(r)||typeof r[0]!=='string')continue;
    const peer=r[0].split('::').find(u=>u!==s.q[0]);
    if(peer&&peer!==SYSU&&await guardRecord(s.q[0],peer))continue;
    rooms.push([r[0],r[1],Array.isArray(r[2])?r[2].filter(m=>Number.isFinite(m?.t)&&m.t>=p.t):[],r[3]])
   }
   const cutoffs={};
   for(const [k,t] of Object.entries(h.cutoffs||{})){
    const peer=k.split('::').find(u=>u!==s.q[0]);
    if(peer&&peer!==SYSU&&await guardRecord(s.q[0],peer))continue;
    cutoffs[k]=t
   }
   if(!active(s.q)||revoked(s.q,p))return true;
   if(!await window.arevHistoryTransfer.apply(s.q[0],{...h,rooms,cutoffs}))return false;
   p.historySent=p.historySent||{};
   for(const [k,t] of Object.entries(cutoffs))p.historySent['cut:'+k]=String(t);
   for(const [k,,ms] of rooms)if(Array.isArray(ms))for(const m of ms)if(m&&typeof m.id==='string')p.historySent[k+'|'+m.id]=fingerprint(m);
   try{for(const k of new Set([...rooms.map(r=>r[0]),...Object.keys(cutoffs)]))mirrorRedraw(k);if(typeof updateNavBadge==='function')updateNavBadge()}catch(_){}
  }
  delete p.accountReceiving;return true
 }
 const mediaBusy=new WeakMap(),mediaScan=new WeakMap();
 function validMediaRequest(q,r){
  if(!r||typeof r.k!=='string'||!idRx.test(r.id||'')||!nameRx.test(r.from||'')&&r.from!==SYSU)return false;
  const names=r.k.split('::');return names.length===2&&names.includes(q[0])&&names.includes(r.from)&&names.every(u=>nameRx.test(u)||u===SYSU)&&ckey(...names)===r.k&&r.key===JSON.stringify([r.k,r.id,r.from])
 }
 function mediaTick(s,p){
  if(!users()[s.q[0]]?.publicId||!window.arevHistoryTransfer?.missingLinked||!p.accountPeer||!p.peer||!p.confirmed||mediaBusy.has(p))return;
  const live=()=>active(s.q)&&s.v.pairs.includes(p)&&usable(s.q,p)&&!revoked(s.q,p);
  const allowed=async r=>{const message=msgs(r.k).find(m=>m.id===r.id&&m.from===r.from&&!m.del);if(!message||!Number.isFinite(message.t)||message.t<p.t)return false;const peer=r.k.split('::').find(u=>u!==s.q[0]);return !peer||peer===SYSU||!await guardRecord(s.q[0],peer)};
  const task=(async()=>{
   if(!live())return;
   // Only one transfer per pair at a time. Existing sign-in attachment
   // streaming takes priority, so it doesn't upload the same file twice.
   if(typeof codeMediaJob!=='undefined'&&codeMediaJob)return;
   p.mediaWanted=p.mediaWanted||{};p.mediaAsked=p.mediaAsked||{};
   const waiting=Object.values(p.mediaAsked).find(x=>x.value);
   if(waiting&&(!await allowed(waiting.request)||Date.now()-waiting.at>600000)){
    delete p.mediaAsked[waiting.request.key];await persist(s);return
   }
   if(waiting&&await allowed(waiting.request)){
    try{if(await window.arevHistoryTransfer.acceptLinked(s.q[0],s.q[1],p,waiting.request,waiting.value,live)){
     delete p.mediaAsked[waiting.request.key];await persist(s);return
    }}catch(_){}
    // Keep the offer for retry; don't request another upload.
    return
   }
   const wanted=Object.values(p.mediaWanted)[0];
   if(wanted){
    if(await allowed(wanted)&&live()){
     let value;try{value=await window.arevHistoryTransfer.shareLinked(s.q[0],s.q[1],p,wanted,live)}catch(_){return}
     if(!live()||!await post(s,p,{kind:'media-file',request:wanted,value:value||null}))return
    }
    delete p.mediaWanted[wanted.key];await persist(s);return
   }
   const now=Date.now(),scan=mediaScan.get(p)||{at:0,offset:0};if(now-scan.at<10000)return;
   scan.at=now;mediaScan.set(p,scan);
   const rows=window.arevHistoryTransfer.collect(s.q[0]).rooms.flatMap(([k,,ms])=>ms.filter(m=>m.mid&&!m.del&&Number.isFinite(m.t)&&m.t>=p.t).map(m=>({k,id:m.id,from:m.from,key:JSON.stringify([k,m.id,m.from])})));
   if(!rows.length)return;
   const n=Math.min(12,rows.length);
   for(let i=0;i<n&&live();i++){
    const r=rows[(scan.offset++)%rows.length],old=p.mediaAsked[r.key];
    if(!validMediaRequest(s.q,r)||old&&(old.value||now-old.at<120000)||!await allowed(r))continue;
    let missing=false;try{missing=await window.arevHistoryTransfer.missingLinked(s.q[0],s.q[1],r)}catch(_){}
    if(!missing){if(old){delete p.mediaAsked[r.key];await persist(s)}continue}
    if(!live())return;
    if(Object.keys(p.mediaAsked).length>100){for(const [k,v] of Object.entries(p.mediaAsked))if(!v.value&&now-v.at>600000)delete p.mediaAsked[k]}
    if(await post(s,p,{kind:'media-ask',request:r})){p.mediaAsked[r.key]={request:r,at:now};await persist(s)}
    return
   }
  })().catch(()=>{}).finally(()=>mediaBusy.delete(p));mediaBusy.set(p,task)
 }
 async function ordinary(q,u){
  if(!active(q)||typeof u!=='string'||!nameRx.test(u)||u===q[0]||u===SYSU||window.arevAccount.hidden(u,users()[u]))return false;
  return !await guardRecord(q[0],u)
 }
 async function apply(s,p,m){
  const q=s.q,owner=q[0],u=m.contact;
  if(typeof u!=='string'||!nameRx.test(u)||typeof m.id!=='string'||!idRx.test(m.id)||typeof m.text!=='string'||m.text.length>1500||!hasContent(m.text)||!Number.isSafeInteger(m.t)||m.t<p.t||m.t>Date.now()+300000)return true;
  if(m.direction!=='out'&&m.direction!=='in')return true;
  if(!await ordinary(q,u)||!active(q)||!s.v.pairs.includes(p)||revoked(q,p))return true;
  const a=users()[u];if(m.generation&&a?.ruid&&m.generation!==a.ruid)return true;
  const k=ckey(owner,u);if(!arevHistoryAfter(k,m.t))return true;
  if(!msgs(k).some(x=>x.id===m.id)){
   mirrorEnsure(u);
   if(m.direction==='in'&&!allowIn(u))return true;
   if(!addMsg(k,{id:m.id,from:m.direction==='out'?owner:u,to:m.direction==='out'?u:owner,text:m.text,t:m.t,ok:true},false))return true;
  }
  if(await persistMsgs(k)===false)return false;
  if(!active(q))return false;
  mirrorRedraw(k);if(typeof updateNavBadge==='function')updateNavBadge();return true
 }
 async function record(k,m,direction){
  const q=scope();if(!q||!m?.id||!m.text||m.kind||m.mid||m.sys||m.err||m.del||m.text.charCodeAt(0)===0x2063||!hasContent(m.text))return;
  const u=k.split('::').find(x=>x!==q[0]);
  if(!await ordinary(q,u))return;
  const s=await state(q);if(!s||!active(q))return;
  const body={kind:'text',id:m.id,contact:u,generation:users()[u]?.ruid||'',direction,t:m.t,text:m.text.slice(0,1500)};
  const targets=s.v.pairs.filter(p=>usable(q,p)&&body.t>=p.t).map(p=>p.topic);
  if(!targets.length)return;
  if(!s.v.out.some(a=>a.m.id===body.id&&a.m.contact===u&&a.m.direction===direction)){
   s.v.out.push({m:body,targets});s.v.out=s.v.out.filter(a=>Date.now()-a.m.t<7*day).slice(-300);await persist(s)
  }
  for(const p of s.v.pairs)if(targets.includes(p.topic)&&p.peer&&!p.join)void flushPair(s,p).catch(()=>{});
  void tick(true).catch(()=>{})
 }
 function flushPair(s,p){
  if(!p.peer||p.join)return Promise.resolve();
  if(writers.has(p))return writers.get(p);
  const task=writePair(s,p).finally(()=>writers.delete(p));
  writers.set(p,task);return task
 }
 async function writePair(s,p){
  if(!p.peer||p.join)return;
  for(const a of s.v.out.filter(a=>a.targets.includes(p.topic)).slice(0,25)){
   if(!active(s.q))return;
   if(await ordinary(s.q,a.m.contact)&&await post(s,p,a.m)){
    a.targets=a.targets.filter(t=>t!==p.topic);await persist(s)
   }
  }
 }
 async function tick(urgent=false){
  const s=await state(scope());if(!s||!active(s.q))return;
  if(s.flight){if(urgent)s.again=true;return s.flight}
  if(!s.v.pairs.length)return;
  s.flight=(async()=>{
   const before=s.v.pairs.length;s.v.pairs=s.v.pairs.filter(p=>usable(s.q,p));
   if(before!==s.v.pairs.length)await persist(s);
   await Promise.all(s.v.pairs.map(async p=>{
    try{
     if(p.join&&await post(s,p,{kind:'join',t:p.joinedAt||p.t})){p.join=false;await persist(s)}
     const hadPeer=!!p.peer;
     // A paired sender needn't wait on a mailbox fetch before sending.
     if(hadPeer)await flushPair(s,p);
     await read(s,p);
     if(!p.peer||p.join)return;
     if(p.issuer===s.q[2]&&!p.acked&&await post(s,p,{kind:'link-ack'})){p.acked=true;p.confirmed=true;await persist(s)}
     if(!hadPeer)await flushPair(s,p);
     await sendState(s,p);mediaTick(s,p);
    }catch(_){}
   }));
   const topics=new Set(s.v.pairs.map(p=>p.topic)),remaining=s.v.out.filter(a=>a.targets.some(t=>topics.has(t))&&Date.now()-a.m.t<7*day);
   if(remaining.length!==s.v.out.length){s.v.out=remaining;await persist(s)}
  })().finally(()=>{
   s.flight=null;
   if(s.again){s.again=false;if(active(s.q))void tick().catch(()=>{})}
  });return s.flight
 }
 async function revoke(id){
  const s=await state(scope());if(!s||!active(s.q)||!didRx.test(id))return;
  s.v.pairs=s.v.pairs.filter(p=>p.peer!==id);await persist(s)
 }
 async function status(){
  const s=await state(scope());if(!s||!active(s.q))return {confirmed:false,waiting:false};
  const pairs=s.v.pairs.filter(p=>usable(s.q,p));
  return {confirmed:pairs.some(p=>p.peer&&p.confirmed),waiting:pairs.some(p=>!p.confirmed)}
 }
 let commitAt=0,commitTimer=null;
 function wakeCommit(){
  if(document.hidden)return;
  const now=Date.now(),wait=250-(now-commitAt);
  if(commitTimer!==null)return;
  if(wait<=0){commitAt=now;void tick(true).catch(()=>{});return}
  commitTimer=setTimeout(()=>{commitTimer=null;wakeCommit()},wait);
 }
 const wakeSeen=new Map();let wakeAt=0,wakeTimer=null;
 function wake(id){
  if(typeof id!=='string'||!idRx.test(id)||document.hidden||wakeSeen.has(id))return;
  if(wakeSeen.size>=150)wakeSeen.delete(wakeSeen.keys().next().value);
  wakeSeen.set(id,1);
  // A normal ArevChat relay broadcast can precede the encrypted own-device
  // copy by one network round trip. Coalesce hints, with one trailing check.
  const owner=me,now=Date.now();
  if(now-wakeAt>=750){wakeAt=now;void tick(true).catch(()=>{})}
  if(!wakeTimer)wakeTimer=setTimeout(()=>{
   wakeTimer=null;if(me===owner&&!document.hidden)void tick(true).catch(()=>{})
  },500)
 }
 window.arevLinkedText=Object.freeze({issue,accept,discard,record,tick,revoke,status,wake,wakeCommit});
 window.__arevResumeSync=()=>{void tick(true).catch(()=>{});if(typeof pull==='function')void pull(true)};
 if(typeof setInterval==='function')setInterval(()=>{if(!document.hidden)void tick().catch(()=>{})},3500);
 const resume=()=>{if(!document.hidden)void tick(true).catch(()=>{})};
 document.addEventListener('visibilitychange',resume);
 if(typeof addEventListener==='function'){
  addEventListener('online',resume);
  addEventListener('pageshow',resume);
  addEventListener('focus',resume)
 }
})();
