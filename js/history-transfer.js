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
 const fileLimit=50*1024*1024,transferLimit=128*1024*1024,fileChunk=96*1024;
 const safeMime=x=>{
  const v=String(x||'').split(';',1)[0].trim().toLowerCase();
  return /^(?:image\/(?:jpeg|png|gif|webp|avif|heic|heif|bmp)|video\/(?:webm|mp4|quicktime|3gpp)|audio\/(?:webm|ogg|mp4|mpeg|wav|aac|x-m4a|flac|3gpp))$/.test(v)?v:'application/octet-stream'
 };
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
 function collect(owner){
  const accounts=users(),uid=String(accounts[owner]?.ruid||'');
  const rooms=[];
  for(const k of new Set(chatIdx())){
   if(!own(owner,k))continue;
   const a=items(owner,k,msgs(k));if(!a.length)continue;
   const peer=k.split('::').find(u=>u!==owner)||owner;
   rooms.push([k,String(accounts[peer]?.nick||peer).slice(0,40),a,identity(accounts[peer],peer)])
  }
  const cutoffs=Object.fromEntries(Object.entries(arevHistoryMarks(owner)).filter(([k,t])=>own(owner,k)&&Number.isSafeInteger(t)&&t>0));
  return {v:1,owner,uid,rooms,cutoffs}
 }
 async function pack(owner,code){
  const snapshot=collect(owner),{uid,rooms,cutoffs}=snapshot;
  const account=window.arevAccountData?.capture(owner);
  if(!rooms.length&&!Object.keys(cutoffs).length&&!account)return null;
  if(account)snapshot.account=account;
  const encoded=await encode(snapshot);
  const sum=b64u(new Uint8Array(await crypto.subtle.digest('SHA-256',encoded.raw)));
  if(previous?.owner===owner&&previous.code===code&&previous.sum===sum)return previous.descriptor;
  const descriptor=await publish(encoded,()=>me===owner&&users()[owner]?.lc===code&&String(users()[owner]?.ruid||'')===uid);
  descriptor.rooms=rooms.length;
  if(rooms.some(r=>r[2].some(m=>!m.del&&typeof m.mid==='string'&&mediaId.test(m.mid))))descriptor.media={...newLocation(),v:2};
  previous={owner,uid,code,sum,descriptor,rooms};return descriptor
 }
 // Sign-in transfers account state only; chat restoration is a separate operation.
 async function packAccount(owner,code){
  const uid=String(users()[owner]?.ruid||'');const account=window.arevAccountData?.capture(owner);if(!account)return null;
  return publish(await encode({v:1,owner,uid,rooms:[],cutoffs:{},account}),()=>me===owner&&users()[owner]?.lc===code&&String(users()[owner]?.ruid||'')===uid)
 }
 function mediaMessage(k,m){
  return own(me,k)&&msgs(k).some(x=>x.id===m.id&&x.mid===m.mid&&x.from===m.from&&!x.del);
 }
 const mediaAad=(topic,label)=>enc.encode('arev-history-media-v2:'+topic+':'+JSON.stringify(label));
 async function publishMediaFile(blob,key,manifest,record,active){
  const suffix=hex(12),topic='fc_'+suffix,iv=crypto.getRandomValues(new Uint8Array(12));
  const ct=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:mediaAad(manifest,record)},key,await blob.arrayBuffer()));
  const bytes=new Uint8Array(iv.length+ct.length);bytes.set(iv);bytes.set(ct,12);
  const count=Math.ceil(bytes.length/fileChunk);
  for(let i=0;i<count;){
   const rows=[];
   while(rows.length<4&&i<count){
    rows.push({topic,msg:String(i).padStart(5,'0')+':'+b64u(bytes.subarray(i*fileChunk,(i+1)*fileChunk))});i++
   }
   if(!active())throw Error('Transfer stopped');
   await hedgedPost(JSON.stringify({action:'post',rows}),20000,[0])
  }
  return 'sbc:'+topic+':'+count
 }
 const sourceSlot=(u,r)=>'history-outgoing-media/v2/'+u+'/'+r;
 const sourceStatus=topic=>topic&&previous?.descriptor.media?.topic===topic?previous.phase||'sending':'';
 function setPhase(p,phase){
  p.phase=phase;
  try{document.dispatchEvent(new Event('arevSourceMedia'))}catch(_){}
 }
 async function saveSource(p){
  if(typeof guardWrite!=='function')return;
  const {owner,uid,descriptor,rooms,until,sent,left,phase}=p;
  try{await guardWrite(sourceSlot(owner,uid),{owner,uid,descriptor,rooms,until,sent,left,phase})}catch(_){}
 }
 async function resumePublishedMedia(){
  const owner=me,uid=String(users()[owner]?.ruid||'');
  if(!owner||!uid)return;
  let p=previous;
  if((!p||p.owner!==owner)&&typeof guardRead==='function'){
   try{
    p=await guardRead(sourceSlot(owner,uid));
    if(me!==owner||String(users()[owner]?.ruid||'')!==uid||p?.owner!==owner||p.uid!==uid||!Array.isArray(p.rooms)||p.descriptor?.media?.v!==2)return;
    if(p.until<=Date.now()){await guardWrite(sourceSlot(owner,uid),null);return}
    if(!previous||previous.owner!==owner)previous=p;
   }catch(_){return}
  }
  if(p?.descriptor?.media&&p.until>Date.now()&&p.phase!=='ready'&&p.phase!=='partial')return publishMedia(p.descriptor)
 }
 function publishMedia(d){
  const p=previous,m=d?.media;
  if(!p||m?.v!==2||p.descriptor.topic!==d.topic||p.descriptor.media?.key!==m.key)return;
  if(p.mediaTask||p.phase==='ready'||p.phase==='partial')return p.mediaTask;
  p.until=p.until||Date.now()+20*60*1000;
  p.left=Number.isSafeInteger(p.left)?p.left:transferLimit;
  p.sent=Array.isArray(p.sent)?p.sent:[];
  const active=()=>p===previous&&me===p.owner&&String(users()[p.owner]?.ruid||'')===p.uid&&Date.now()<p.until;
  const retryLater=()=>{
   if(!active()||typeof setTimeout!=='function'||typeof document==='undefined'||document.hidden)return;
   setTimeout(()=>{if(active()&&!document.hidden&&p.phase==='retry')void publishMedia(d)},9000)
  };
  setPhase(p,'sending');
  p.mediaTask=(async()=>{
   if(!active())return;
   const cachedRooms=p.rooms.map(([k,n,a])=>[k,n,a.filter(x=>!x.del&&typeof x.mid==='string'&&mediaId.test(x.mid)).map(({id,mid,from,t,kind,url,mime,guardMedia,to,size})=>({id,mid,from,t,kind,url,mime,guardMedia,to,size}))]);
   p.rooms=cachedRooms;
   await saveSource(p);
   const key=await loadKey(unb64u(m.key),'encrypt');
   const write=async value=>{
    const iv=crypto.getRandomValues(new Uint8Array(12));
    const ct=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:mediaAad(m.topic,'manifest')},key,enc.encode(JSON.stringify(value)));
    if(!active())throw Error('Transfer stopped');
    await hedgedPost(JSON.stringify({action:'post',rows:[{topic:m.topic,msg:b64u(iv)+'.'+b64u(new Uint8Array(ct))}]}),12000,[0])
   };
   const list=p.rooms.flatMap(([k,,a])=>a.map(x=>[k,x]));
   const priority=x=>x.kind==='video'?2:x.kind==='circle'?1:0;
   list.sort((a,b)=>priority(a[1])-priority(b[1])||(b[1].t||0)-(a[1].t||0));
   const seen=new Set(),sent=new Set(p.sent),unavailable=new Set(),retry=new Set();
   for(let pass=0;pass<2&&active();pass++){
    seen.clear();
    for(const [k,x] of list){
     if(!active())return;
     if(!mediaMessage(k,x)){retry.delete(x.mid);continue}
     if(sent.has(x.mid)||seen.has(x.mid)||unavailable.has(x.mid))continue;
     seen.add(x.mid);
     try{
      const cached=await idbGet(x.mid);
      const blob=cached||await recoverSourceFile(p.owner,k,x);
      if(!active())return;
      if(!mediaMessage(k,x))continue;
      if(!blob?.size||blob.size>fileLimit||blob.size>p.left||sent.size>=150){retry.delete(x.mid);unavailable.add(x.mid);continue}
      const mime=safeMime(blob.type||x.mime),label=[k,x.id,x.mid,x.from,mime,blob.size];
      const url=await publishMediaFile(blob,key,m.topic,label,()=>active()&&mediaMessage(k,x));
      if(!active())return;
      if(!mediaMessage(k,x))continue;
      await write({label,url});sent.add(x.mid);retry.delete(x.mid);
      p.sent=[...sent];p.left-=blob.size;await saveSource(p)
     }catch(_){if(active()&&mediaMessage(k,x))retry.add(x.mid)}
    }
    if(!retry.size)break
   }
   if(!active())return;
   if(retry.size){setPhase(p,'retry');await saveSource(p);retryLater();return}
   await write({done:1});setPhase(p,unavailable.size?'partial':'ready');await saveSource(p)
  })().catch(()=>{
   if(active()){setPhase(p,'retry');void saveSource(p);retryLater()}
  }).finally(()=>{p.mediaTask=null});
  return p.mediaTask
 }
 async function recoverSourceFile(owner,k,m){
  if(typeof mediaDurableUrl!=='function'||!mediaDurableUrl(m.url)||!mediaMessage(k,m))return null;
  const peer=k.split('::').find(u=>u!==owner)||owner;
  const r=await sbFileFetch(m.url);
  if(!mediaMessage(k,m))return null;
  if(r.status===404||r.status===410)return null;
  // A transient fetch, incomplete relay read, or temporarily unavailable key
  // must not mark this file permanently missing. The caller retries failures.
  if(!r.ok)throw Error('Source attachment could not be read');
  const bytes=new Uint8Array(await r.arrayBuffer());if(bytes.length>fileLimit+28)return null;
  if(!mediaMessage(k,m))return null;
  const raw=await guardDecryptMedia(bytes,m,peer);
  return raw?.byteLength?new Blob([raw],{type:safeMime(m.mime)}):null;
 }
 // The snapshot's media ID authenticates the download. An existing message
 // on this device may already use a different local cache ID for the same file.
 function localMediaTarget(owner,k,id,from){
  if(!own(owner,k))return null;
  const x=msgs(k).find(v=>v.id===id&&v.from===from&&!v.del);
  return x&&typeof x.mid==='string'&&mediaId.test(x.mid)?x:null;
 }
 async function recoverAvailable(owner,uid,k,id,from){
  const live=()=>me===owner&&String(users()[owner]?.ruid||'')===uid;
  if(!live())return false;
  const item=localMediaTarget(owner,k,id,from);
  if(!item||!item.url)return false;
  if(await idbGet(item.mid))return live()&&localMediaTarget(owner,k,id,from)?.mid===item.mid;
  const blob=await recoverSourceFile(owner,k,item);
  if(!blob?.size||!live()||localMediaTarget(owner,k,id,from)?.mid!==item.mid)return false;
  await idbPut(item.mid,blob);
  return live();
 }
 // Repair an attachment copied from another authenticated linked session.
 // Only request a known message in our own chat; a pair key protects the
 // file even when its original media key is unavailable on this device.
 async function missingLinked(owner,uid,r){
  if(me!==owner||String(users()[owner]?.ruid||'')!==uid||!r)return false;
  const item=localMediaTarget(owner,r.k,r.id,r.from);if(!item)return false;
  if(await idbGet(item.mid))return false;
  try{if(await recoverAvailable(owner,uid,r.k,r.id,r.from))return false}catch(_){}
  return true
 }
 async function shareLinked(owner,uid,p,r,live){
  if(!live()||!r||!topicPattern.test(p.topic)||!keyPattern.test(p.key))return null;
  const item=localMediaTarget(owner,r.k,r.id,r.from);if(!item)return null;
  const active=()=>live()&&me===owner&&String(users()[owner]?.ruid||'')===uid&&mediaMessage(r.k,item);
  const blob=await idbGet(item.mid)||await recoverSourceFile(owner,r.k,item);
  if(!active()||!blob?.size||blob.size>fileLimit)return null;
  const label=[r.k,item.id,item.mid,item.from,safeMime(blob.type||item.mime),blob.size];
  const key=await loadKey(unb64u(p.key),'encrypt');
  return {label,url:await publishMediaFile(blob,key,p.topic,label,active)}
 }
 async function acceptLinked(owner,uid,p,r,value,live){
  if(!live()||me!==owner||String(users()[owner]?.ruid||'')!==uid||!value)return false;
  const {label,url}=value;
  if(!Array.isArray(label)||label.length!==6)return false;
  const [k,id,mid,from,mime,size]=label;
  if(k!==r.k||id!==r.id||from!==r.from||!mediaId.test(mid)||safeMime(mime)!==mime||!Number.isSafeInteger(size)||size<1||size>fileLimit||!/^sbc:fc_[a-f0-9]{24}:[1-9][0-9]{0,3}$/.test(url)||Number(url.split(':').pop())!==Math.ceil((size+28)/fileChunk))return false;
  const item=localMediaTarget(owner,k,id,from);if(!item)return false;
  if(await idbGet(item.mid))return true;
  const response=await sbFileFetch(url);if(!response.ok)return false;
  const buf=new Uint8Array(await response.arrayBuffer());if(buf.byteLength!==size+28)return false;
  const key=await loadKey(unb64u(p.key),'decrypt');
  const clear=await crypto.subtle.decrypt({name:'AES-GCM',iv:buf.slice(0,12),additionalData:mediaAad(p.topic,label)},key,buf.slice(12));
  if(!live()||me!==owner||String(users()[owner]?.ruid||'')!==uid)return false;
  const target=localMediaTarget(owner,k,id,from);if(!target)return false;
  await idbPut(target.mid,new Blob([clear],{type:mime}));
  try{codeMediaRefresh(k,target.mid)}catch(_){}
  return true
 }
 async function receiveStream(owner,uid,m,s,interval,attempts,onFile){
  const live=()=>me===owner&&String(users()[owner]?.ruid||'')===uid;
  const key=await loadKey(unb64u(m.key),'decrypt'),rooms=new Set(s.rooms.map(r=>r[0]).filter(k=>own(owner,k)));
  let cursor=0,total=0,saved=0,done=false;
  const pending=new Map(),settled=new Set();
  for(let i=0;i<attempts&&live();i++){
   try{
    const rows=done?[]:await sbGet(m.topic,cursor,false,25,7000);
    for(const row of rows){
     if(+row.time<=cursor)continue;cursor=+row.time;
     try{
      const x=/^([A-Za-z0-9+/]{16})\.([A-Za-z0-9+/=]{1,2048})$/.exec(row.message);if(!x)continue;
      const value=JSON.parse(dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64u(x[1]),additionalData:mediaAad(m.topic,'manifest')},key,unb64u(x[2]))));
      if(value.done===1){done=true;continue}
      const {label,url}=value;if(!Array.isArray(label)||label.length!==6)continue;
      const [k,id,mid,from,mime,size]=label;
      const parts=/^sbc:fc_[a-f0-9]{24}:([1-9][0-9]{0,3})$/.exec(url);
      if(!rooms.has(k)||!messageId.test(id)||!mediaId.test(mid)||safeMime(mime)!==mime||!Number.isSafeInteger(size)||size<1||size>fileLimit||!parts||Number(parts[1])!==Math.ceil((size+28)/fileChunk)||settled.has(mid)||pending.size+settled.size>=150)continue;
      if(!pending.has(mid))pending.set(mid,{label,url,tries:0,retryAt:0});
     }catch(_){}
    }
   }catch(_){}
   for(const [mid,v] of pending){
    if(!live())return saved;
    if(Date.now()<v.retryAt)continue;
    const [k,id,,from,mime,size]=v.label,target=localMediaTarget(owner,k,id,from);
    if(!target||total+size>transferLimit){pending.delete(mid);settled.add(mid);continue}
    try{
     if(!await idbGet(target.mid)){
      const r=await sbFileFetch(v.url);if(!r.ok)throw Error('Media unavailable');
      const buf=await r.arrayBuffer();if(buf.byteLength!==size+28)throw Error('Wrong file length');
      const clear=await crypto.subtle.decrypt({name:'AES-GCM',iv:buf.slice(0,12),additionalData:mediaAad(m.topic,v.label)},key,buf.slice(12));
      if(!live())return saved;
      const latest=localMediaTarget(owner,k,id,from);
      if(latest){
       await idbPut(latest.mid,new Blob([clear],{type:mime}));
       total+=size;saved++;onFile?.(k,latest.mid)
      }
     }
     pending.delete(mid);settled.add(mid)
    }catch(_){v.tries++;v.retryAt=Date.now()+Math.min(15000,interval*2**Math.min(v.tries-1,4))}
   }
   if(done&&!pending.size)return saved;
   if(i+1<attempts)await new Promise(r=>setTimeout(r,interval))
  }
  return saved
 }
 async function receiveMedia(owner,uid,d,s,interval=2500,attempts=300,onFile){
  const m=d?.media;if(!s||!m||!topicPattern.test(m.topic)||!keyPattern.test(m.key))return 0;
  if(m.v===2)return receiveStream(owner,uid,m,s,interval,attempts,onFile);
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
  if(s.account&&window.arevAccountData&&!window.arevAccountData.apply(owner,s.account))throw Error('Wrong account state');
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
    else if(!old.del&&!m.del){
     const merged={...old};let changed=false;
     if((+m.ed||0)>(+old.ed||0)){merged.text=m.text;merged.ed=m.ed;changed=true}
     // Delivery/read flags are monotonic. Never replace a local media cache ID
     // or introduce a different media locator for an already stored message.
     for(const f of ['ok','dl','rd','r','s'])if(m[f]&&!old[f]){merged[f]=m[f];changed=true}
     if(changed)byId.set(m.id,merged)
    }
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
 window.arevHistoryTransfer=Object.freeze({pack,packAccount,collect,fetch:fetchHistory,apply,publishMedia,receiveMedia,resumePublishedMedia,sourceStatus,recoverAvailable,missingLinked,shareLinked,acceptLinked});
})();
