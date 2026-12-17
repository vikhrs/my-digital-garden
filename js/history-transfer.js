'use strict';
(()=>{
 const username=/^[a-z0-9_]{3,20}$/,messageId=/^[A-Za-z0-9_.:-]{1,150}$/;
 const registration=/^[-A-Za-z0-9_]{1,72}$/;
 const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
 // Only public points (never private identity keys) carried by a known registration.
 const peerPublic=/^B[A-Za-z0-9+/]{86}=\.B[A-Za-z0-9+/]{86}=$/;
 const identity=(p,u)=>({
  ...(typeof p?.ruid==='string'&&registration.test(p.ruid)&&typeof p.ek==='string'&&peerPublic.test(p.ek)?{ek:p.ek}:{}),
  ...(typeof p?.ruid==='string'&&registration.test(p.ruid)?{ruid:p.ruid}:{}),
  ...(Number.isSafeInteger(p?.rt)&&p.rt>0&&p.rt<=Date.now()+300000?{rt:p.rt}:{}),
  ...(typeof p?.publicId==='string'&&uuid.test(p.publicId)?{publicId:p.publicId.toLowerCase(),publicName:username.test(p.publicName||'')?p.publicName:u}:{})
 });
 const hex=(n)=>Array.from(crypto.getRandomValues(new Uint8Array(n)),x=>x.toString(16).padStart(2,'0')).join('');
 const chunk=18000,cap=8*1024*1024,expanded=32*1024*1024;
 const mediaCap=4*1024*1024,mediaId=/^[A-Za-z0-9_.:-]{1,150}$/;
 const safeMime=x=>/^(?:image\/(?:jpeg|png|gif|webp|avif)|video\/(?:webm|mp4|quicktime)|audio\/(?:webm|ogg|mp4|mpeg|wav|aac|x-m4a|flac))$/i.test(x)?x.toLowerCase():'application/octet-stream';
 async function packMedia(rooms){
  const files=[],seen=new Set();let left=mediaCap;
  const list=rooms.flatMap(r=>r[2].filter(m=>!m.del&&typeof m.mid==='string'&&mediaId.test(m.mid))).sort((a,b)=>(b.t||0)-(a.t||0));
  for(const m of list){
   if(seen.has(m.mid))continue;seen.add(m.mid);
   try{const b=await idbGet(m.mid);if(!b?.size||b.size>left)continue;
    files.push([m.mid,safeMime(b.type),b64u(new Uint8Array(await b.arrayBuffer()))]);left-=b.size;
   }catch(_){}
   if(left===0||files.length>=100)break
  }
  return files
 }
 const enc=new TextEncoder(),dec=new TextDecoder('utf-8',{fatal:true});
 const bound=async(stream,max)=>{
  const reader=stream.getReader(),pieces=[];let n=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>max)throw Error('History is too large');pieces.push(value)}}catch(e){await reader.cancel();throw e}
  const out=new Uint8Array(n);let off=0;for(const p of pieces){out.set(p,off);off+=p.length}return out
 };
 const own=(owner,k)=>{
  if(typeof k!=='string')return false;
  const a=k.split('::');return a.length===2&&a.every(u=>username.test(u)||u===SYSU)&&a.includes(owner)&&ckey(...a)===k;
 };
 const items=(owner,k,ms)=>{
  if(!Array.isArray(ms))return [];
  const participants=k.split('::');
  return ms.filter(m=>m&&typeof m.id==='string'&&messageId.test(m.id)&&participants.includes(m.from)&&
   (m.from!==owner||m.ok||m.del||m.kind==='call'||m.fav)&&!m.sch);
 };
 const aad=(topic,i,count)=>enc.encode('arev-history-v1:'+topic+':'+i+':'+count);
 const loadKey=(raw,op)=>crypto.subtle.importKey('raw',raw,'AES-GCM',false,[op]);
 const topicPattern=/^hist_[a-f0-9]{40}$/,keyPattern=/^[A-Za-z0-9+/]{43}=$/;
 const newLocation=()=>({topic:'hist_'+hex(20),key:b64u(crypto.getRandomValues(new Uint8Array(32)))});
 async function encode(value){
  const raw=enc.encode(JSON.stringify(value));
  if(raw.length>expanded)throw Error('History is too large');
  const zip=typeof CompressionStream!=='undefined';
  const body=zip?await bound(new Blob([raw]).stream().pipeThrough(new CompressionStream('gzip')),cap):raw;
  if(body.length>cap)throw Error('History is too large');
  return {raw,body,zip}
 }
 async function publish({body,zip},active){
  const {topic,key:secret}=newLocation(),key=await loadKey(unb64u(secret),'encrypt'),count=Math.ceil(body.length/chunk);
  for(let i=0;i<count;){
   if(!active())throw Error('Account changed');
   const rows=[];
   while(rows.length<5&&i<count){
    const iv=crypto.getRandomValues(new Uint8Array(12));
    const ct=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(topic,i,count)},key,body.subarray(i*chunk,(i+1)*chunk));
    rows.push({topic,msg:i+'.'+b64u(iv)+'.'+b64u(new Uint8Array(ct))});i++
   }
   if(!active())throw Error('Account changed');
   await hedgedPost(JSON.stringify({action:'post',rows}),12000,[0]);
  }
  if(!active())throw Error('Account changed');
  return {v:1,topic,key:secret,count,zip}
 }
 let previous=null;
 async function pack(owner,code){
  const accounts=users(),uid=String(accounts[owner]?.ruid||'');
  const rooms=[];
  for(const k of new Set(chatIdx())){
   if(!own(owner,k))continue;
   const a=items(owner,k,msgs(k));if(!a.length)continue;
   const peer=k.split('::').find(u=>u!==owner)||owner;
   rooms.push([k,String(accounts[peer]?.nick||peer).slice(0,40),a,identity(accounts[peer],peer)])
  }
  const cutoffs=Object.fromEntries(Object.entries(arevHistoryMarks(owner)).filter(([k,t])=>own(owner,k)&&Number.isSafeInteger(t)&&t>0));
  if(!rooms.length&&!Object.keys(cutoffs).length)return null;
  const snapshot={v:1,owner,uid,rooms,cutoffs};
  const encoded=await encode(snapshot);
  const sum=b64u(new Uint8Array(await crypto.subtle.digest('SHA-256',encoded.raw)));
  if(previous?.owner===owner&&previous.code===code&&previous.sum===sum)return previous.descriptor;
  const descriptor=await publish(encoded,()=>me===owner&&users()[owner]?.lc===code&&String(users()[owner]?.ruid||'')===uid);
  descriptor.rooms=rooms.length;
  if(rooms.some(r=>r[2].some(m=>!m.del&&typeof m.mid==='string'&&mediaId.test(m.mid))))descriptor.media=newLocation();
  previous={owner,uid,code,sum,descriptor,rooms};return descriptor
 }
 function publishMedia(d){
  const p=previous,m=d?.media;
  if(!p||!m||p.descriptor.topic!==d.topic||p.descriptor.media?.key!==m.key)return;
  if(p.mediaTask)return p.mediaTask;
  const end=Date.now()+120000,active=()=>me===p.owner&&String(users()[p.owner]?.ruid||'')===p.uid&&Date.now()<end;
  p.mediaTask=(async()=>{
   if(!active())return;
   const files=await packMedia(p.rooms);
   if(!active())return;
   const fileRef=files.length?await publish(await encode({v:1,owner:p.owner,uid:p.uid,rooms:[],files}),active):null;
   const iv=crypto.getRandomValues(new Uint8Array(12)),key=await loadKey(unb64u(m.key),'encrypt');
   const ct=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(m.topic,0,0)},key,enc.encode(JSON.stringify({ref:fileRef})));
   if(active())await hedgedPost(JSON.stringify({action:'post',rows:[{topic:m.topic,msg:b64u(iv)+'.'+b64u(new Uint8Array(ct))}]}),12000,[0]);
  })().catch(()=>{p.mediaTask=null});
  return p.mediaTask
 }
 async function receiveMedia(owner,uid,d,s,interval=2500,attempts=48){
  const m=d?.media;if(!s||!m||!topicPattern.test(m.topic)||!keyPattern.test(m.key))return 0;
  const live=()=>me===owner&&String(users()[owner]?.ruid||'')===uid;
  const key=await loadKey(unb64u(m.key),'decrypt');
  for(let i=0;i<attempts&&live();i++){
   try{
    const [row]=await sbGet(m.topic,0,true,1,7000);
    if(!live())return 0;
    if(row){
     const x=/^([A-Za-z0-9+/]{16})\.([A-Za-z0-9+/=]{1,2048})$/.exec(row.message);
     if(x){
      const value=JSON.parse(dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64u(x[1]),additionalData:aad(m.topic,0,0)},key,unb64u(x[2]))));
      if(!value.ref)return 0;
      const data=await fetchHistory(owner,uid,value.ref);if(!live())return 0;
      const rooms=s.rooms.filter(r=>Array.isArray(r)&&own(owner,r[0])).map(r=>r[0]);
      return await storeFiles(owner,uid,rooms,data.files)
     }
    }
   }catch(_){}
   if(i+1<attempts)await new Promise(r=>setTimeout(r,interval))
  }
  return 0
 }
 async function fetchHistory(owner,uid,d){
  if(d?.v!==1||!/^hist_[a-f0-9]{40}$/.test(d.topic)||!Number.isInteger(d.count)||d.count<1||d.count>Math.ceil(cap/chunk)||!/^[-A-Za-z0-9+/]{43}=$/.test(d.key))throw Error('Invalid history record');
  const key=await loadKey(unb64u(d.key),'decrypt'),parts=new Map();
  let cursor=0,total=0;
  for(let pg=0;pg<Math.ceil(d.count/50)+5&&parts.size<d.count;pg++){
   const rows=await sbGet(d.topic,cursor,false,50,9000);
   for(const row of rows){
    if(+row.time<=cursor)continue;cursor=+row.time;
    const match=/^(\d{1,4})\.([A-Za-z0-9+/]{16})\.([A-Za-z0-9+/=]+)$/.exec(row.message);
    if(!match||match[3].length>Math.ceil((chunk+16)/3)*4)continue;
    const i=+match[1];if(i>=d.count||parts.has(i))continue;
    try{const p=new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64u(match[2]),additionalData:aad(d.topic,i,d.count)},key,unb64u(match[3])));parts.set(i,p);total+=p.length}catch(_){}
   }
   if(rows.length<50)break
  }
  if(parts.size!==d.count||total>cap)throw Error('Incomplete history');
  const blobs=Array.from({length:d.count},(_,i)=>parts.get(i));
  const blob=new Blob(blobs);
  const bytes=d.zip?await bound(blob.stream().pipeThrough(new DecompressionStream('gzip')),expanded):new Uint8Array(await blob.arrayBuffer());
  const s=JSON.parse(dec.decode(bytes));
  if(s?.v!==1||s.owner!==owner||s.uid!==String(uid||'')||!Array.isArray(s.rooms))throw Error('Wrong history owner');
  return s
 }
 async function apply(owner,s,report){
  if(me!==owner||s?.owner!==owner||String(users()[owner]?.ruid||'')!==s.uid)return;
  if(s.cutoffs&&typeof s.cutoffs==='object')for(const [k,t] of Object.entries(s.cutoffs))if(arevHistoryOwner(k,owner))wipeChat(k,t);
  const idx=new Set(chatIdx()),accounts=users(),touched=[];
  for(const r of s.rooms){
   if(!Array.isArray(r)||!own(owner,r[0]))continue;
   const [k,n,incoming,metadata]=r,history=arevHistoryFilter(k,items(owner,k,incoming));if(!history.length)continue;
   const peer=k.split('::').find(u=>u!==owner)||owner;
   if(peer!==owner&&peer!==SYSU){
    const incomingIdentity=identity(metadata,peer),cached=Object.hasOwn(accounts,peer)?accounts[peer]:null;
    // Preserve the account generation needed to distinguish a removed
    // registration from a later, valid user with the same handle.
    if(cached&&((cached.ruid&&incomingIdentity.ruid&&cached.ruid!==incomingIdentity.ruid)||
       (cached.publicId&&incomingIdentity.publicId&&String(cached.publicId).toLowerCase()!==incomingIdentity.publicId)))continue;
    if(!cached)Object.defineProperty(accounts,peer,{value:{...incomingIdentity,nick:String(n||peer).slice(0,40),peer:true,hash:'peer:',t:Date.now()},enumerable:true,writable:true,configurable:true});
    else if(cached.peer){
     if(!cached.ruid&&incomingIdentity.ruid)cached.ruid=incomingIdentity.ruid;
     if(!cached.rt&&incomingIdentity.rt)cached.rt=incomingIdentity.rt;
     if(!cached.ek&&incomingIdentity.ek&&cached.ruid===incomingIdentity.ruid)cached.ek=incomingIdentity.ek;
     if(!cached.publicId&&incomingIdentity.publicId){cached.publicId=incomingIdentity.publicId;cached.publicName=incomingIdentity.publicName}
    }
   }
   const byId=new Map(msgs(k).map(m=>[m.id,m]));
   for(const m of history){
    const old=byId.get(m.id);if(!old){byId.set(m.id,m);continue}
    if(old.from!==m.from)continue;
    if((+m.del||0)>(+old.del||0))byId.set(m.id,{...old,del:m.del});
    else if(!old.del&&!m.del&&(+m.ed||0)>(+old.ed||0))byId.set(m.id,{...old,text:m.text,ed:m.ed})
   }
   MEM[k]=[...byId.values()].sort((a,b)=>(a.t||0)-(b.t||0));idx.add(k);touched.push(k)
  }
  saveUsers(accounts);saveIdx([...idx]);
  await storeFiles(owner,s.uid,touched,s.files);
  // Use the device's encrypted message store. No write to the legacy backup here.
  const stored=await Promise.allSettled(touched.map(k=>persistMsgs(k)));
  const saved=stored.filter(r=>r.status==='fulfilled'&&r.value!==false).length;
  if(typeof report==='function')report({rooms:touched.length,stored:saved});
  return saved===touched.length
 }
 async function storeFiles(owner,uid,rooms,files){
  const allowed=new Set(rooms.flatMap(k=>msgs(k).filter(m=>!m.del&&typeof m.mid==='string'&&mediaId.test(m.mid)).map(m=>m.mid)));
  let saved=0;
  if(Array.isArray(files)){
   let left=mediaCap;
   for(const file of files.slice(0,100)){
    if(me!==owner||String(users()[owner]?.ruid||'')!==uid)break;
    if(!Array.isArray(file))continue;
    const [mid,mime,encoded]=file;
    if(!allowed.has(mid)||typeof encoded!=='string'||encoded.length>Math.ceil(left/3)*4)continue;
    try{
     if(await idbGet(mid))continue;
     const bytes=unb64u(encoded);if(!bytes.length||bytes.length>left||me!==owner||String(users()[owner]?.ruid||'')!==uid)continue;
     await idbPut(mid,new Blob([bytes],{type:safeMime(mime)}));left-=bytes.length;saved++;
    }catch(_){}
   }
  }
  return saved
 }
 window.arevHistoryTransfer=Object.freeze({pack,fetch:fetchHistory,apply,publishMedia,receiveMedia});
})();
