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
  if(m.kind==='text'&&active(s.q)&&s.v.pairs.includes(p)&&usable(s.q,p)){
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
    }else if(p.peer===m.from&&m.kind==='unlink'){s.v.pairs=s.v.pairs.filter(y=>y!==p);await persist(s);return}
   }
   p.cursor=seq
  }
  if(rows.length)await persist(s)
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
