/* Data layer for the exact ArevChat source at afe43c8. No rendering, shared topics or Supabase access. */
'use strict';
(function(root){
 const te=new TextEncoder(),td=new TextDecoder('utf-8',{fatal:true});
 const namePattern=/^[a-z0-9_]{3,20}$/,searchPattern=/^[a-z0-9_]{1,20}$/;
 const normalizeName=s=>typeof s==='string'?s.normalize('NFKC').replace(/[\u200b-\u200f\u202a-\u202e\u2060\u2066-\u2069\ufeff]/g,'').trim().replace(/^@/,'').trim().toLowerCase():'';
 const b64=bytes=>{let s='';const a=new Uint8Array(bytes);for(let i=0;i<a.length;i+=8192)s+=String.fromCharCode(...a.subarray(i,i+8192));return btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')};
 const un64=s=>{if(typeof s!=='string'||!/^[A-Za-z0-9_-]+$/.test(s))throw Error('Invalid envelope');return Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0))};
 function publicKey(j){if(j?.kty!=='EC'||j.crv!=='P-256'||!(/^[A-Za-z0-9_-]{43}$/.test(j.x)&&/^[A-Za-z0-9_-]{43}$/.test(j.y)))throw Error('Invalid peer key');return {kty:'EC',crv:'P-256',x:j.x,y:j.y}}
 const fingerprint=j=>JSON.stringify(publicKey(j));
 const aad=(from,to,id)=>te.encode(JSON.stringify(['e1',from,to,id]));
 async function derive(privateKey,remote,ownId,peerId){const pub=await crypto.subtle.importKey('jwk',publicKey(remote),{name:'ECDH',namedCurve:'P-256'},false,[]),bits=await crypto.subtle.deriveBits({name:'ECDH',public:pub},privateKey,256),material=await crypto.subtle.importKey('raw',bits,'HKDF',false,['deriveKey']);return crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt:te.encode('arevchat-e1'),info:te.encode(JSON.stringify([ownId,peerId].sort()))},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])}
 async function encrypt(key,from,to,id,text){const iv=crypto.getRandomValues(new Uint8Array(12));return 'e1.'+b64(iv)+'.'+b64(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(from,to,id)},key,te.encode(text)))}
 async function decrypt(key,msg){const p=String(msg.ciphertext).split('.');if(p.length!==3||p[0]!=='e1'||un64(p[1]).length!==12)throw Error('Invalid envelope');return td.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:un64(p[1]),additionalData:aad(msg.from,msg.to,msg.clientId)},key,un64(p[2])))}
 function open({profile,identity,request,store}){
  if(!profile?.id||!namePattern.test(profile.username)||!identity?.privateKey||!identity?.device?.token||typeof request!=='function'||!store?.get||!store?.put)throw Error('Verified session and device are required');
  const id=profile.id,token=identity.device.token,cache=new Map(),flights=new Map();let closed=false,fastPeer=false;
  const assertActive=()=>{if(closed)throw Error('Session closed')};
  // Safari on mobile can have a small per-origin HTTP connection pool.
  // Two realtime waits already occupy connections, so passive profile/status,
  // favorites and receipt requests must not consume every remaining slot.
  // Only the passive lane is bounded; an explicit send (including its verified
  // recipient lookup) and call signaling continue without waiting for it.
  const nav=root.navigator,appleMobile=/iPad|iPhone|iPod/i.test(nav?.userAgent||'')||(/Mac/i.test(nav?.platform||'')&&nav?.maxTouchPoints>1);
  const mobileClient=appleMobile||/Android/i.test(nav?.userAgent||'');
  const passiveQueue=[];let passiveActive=0;
  function pumpPassive(){
   if(closed)return;
   while(passiveActive<2&&passiveQueue.length){const item=passiveQueue.shift();item.signal?.removeEventListener('abort',item.cancel);if(item.signal?.aborted){item.reject(Object.assign(Error('Request aborted'),{name:'AbortError'}));continue}passiveActive++;
    void Promise.resolve().then(item.run).then(item.resolve,item.reject).finally(()=>{passiveActive--;pumpPassive()})
   }
  }
  function passive(run,signal,urgent=false){
   return new Promise((resolve,reject)=>{const item={run,signal,resolve,reject,cancel:()=>{const i=passiveQueue.indexOf(item);if(i>=0)passiveQueue.splice(i,1);reject(Object.assign(Error('Request aborted'),{name:'AbortError'}))}};
    if(signal?.aborted)return item.cancel();if(passiveQueue.length>=48)return reject(Object.assign(Error('Request queue busy'),{code:'local_request_busy'}));signal?.addEventListener('abort',item.cancel,{once:true});item.urgent=urgent;const at=urgent?passiveQueue.findIndex(x=>!x.urgent):-1;if(at>=0)passiveQueue.splice(at,0,item);else passiveQueue.push(item);pumpPassive()})
  }
  async function req(path,body,options={}){assertActive();if(!/^\/v6\/[a-z0-9/-]+$/.test(path))throw Error('Unsupported request');
   const receipt=['/v6/messages/ack','/v6/messages/read','/v6/messages/status'].includes(path);
   const run=async()=>{assertActive();const started=Date.now();const r=await request(path,body,token,receipt?{...options,priority:true}:options);assertActive();
    const info=root.AreVConnectionInfo;if(info){if(path==='/v6/messages/send'&&body?.kind==='message')info.sendHttpMs=Date.now()-started;else if(path==='/v6/messages/status'&&body?.presence)info.presenceHttpMs=Date.now()-started}
    return r};
   const interactive=receipt||options.priority===true||options.keepalive===true||['/v6/messages/wait-call','/v6/messages/wait-chat','/v6/messages/poll','/v6/call/config'].includes(path);
   return mobileClient&&!interactive?passive(run,options.signal,['/v6/messages/ack','/v6/messages/read'].includes(path)):run()
  }
  async function peer(p,fresh=false){assertActive();if(!p?.id||p.id===id||!namePattern.test(p.username))throw Error('Invalid peer');const sig=fingerprint(p.publicKey),key=id+'|peer|'+p.id,old=await store.get(key);if(old&&old!==sig)throw Object.assign(Error('Peer key changed; verification required'),{code:'peer_key_changed'});if(!old)await store.put(key,sig);assertActive();const existing=cache.get(p.id);if(existing&&existing.sig!==sig)throw Object.assign(Error('Peer key changed; verification required'),{code:'peer_key_changed'});const verifiedAt=fresh?Date.now():existing?.verifiedAt||0;cache.set(p.id,{sig,profile:p,key:existing?.key,verifiedAt});const local={id:p.id,username:p.username,name:p.name||p.username,publicKey:publicKey(p.publicKey),compact:true,verifiedAt};if(fastPeer&&(fresh&&Date.now()-(existing?.verifiedAt||0)>10000||!existing||existing.profile.username!==local.username||existing.profile.name!==local.name||!await store.get(id+'|peer-profile|'+p.id)))await store.put(id+'|peer-profile|'+p.id,local);assertActive();return p}
  // At most one read-only directory prefetch. The result is session-local,
  // short-lived, and cannot pin a key until the user actually chooses it.
  let directoryPrepared=null;
  function prefetchLookup(username,expectedId){
   username=normalizeName(username);if(!namePattern.test(username)||typeof expectedId!=='string'||!expectedId||closed)return Promise.resolve(false);
   const now=Date.now(),old=directoryPrepared;
   if(old&&old.username===username&&old.id===expectedId&&(old.done?now-old.done<1800:now-old.started<8000))return old.promise.then(()=>true,()=>false);
   if(old&&!old.done&&now-old.started<8000)return Promise.resolve(false);
   const row={username,id:expectedId,started:now,done:0,promise:null};directoryPrepared=row;
   row.promise=req('/v6/profiles/lookup',{username},{priority:true}).then(p=>{assertActive();if(!p||p.username!==username||p.id!==expectedId)throw Error('Unexpected profile identity');return p}).finally(()=>{row.done=Date.now()});
   return row.promise.then(()=>true,()=>false);
  }
  async function lookup(username,options){
   username=normalizeName(username);if(!namePattern.test(username))throw Error('Invalid username');
   const row=directoryPrepared,now=Date.now(),use=options?.reusePrepared===true&&row?.username===username&&row.id===options.expectedId&&(row.done?now-row.done<1800:now-row.started<8000);
   let p;if(use){directoryPrepared=null;p=await row.promise}else p=await req('/v6/profiles/lookup',{username},options);
   assertActive();if(p?.username!==username||options?.expectedId&&p.id!==options.expectedId)throw Error('Unexpected profile identity');return peer(p,true)
  }
  async function search(prefix){prefix=normalizeName(prefix);if(!searchPattern.test(prefix))return [];const r=await req('/v6/profiles/search',{prefix},{priority:true});if(!Array.isArray(r.profiles))throw Error('Invalid search response');const out=[],seen=new Set();for(const p of r.profiles.slice(0,24)){if(!p?.id||p.id===id||!namePattern.test(p.username)||!p.username.includes(prefix)||seen.has(p.username))continue;try{publicKey(p.publicKey)}catch{continue}seen.add(p.username);out.push(p)}assertActive();Object.defineProperties(out,{refine:{value:r.refine===true},directoryVersion:{value:typeof r.refine==='boolean'?2:1}});return out}
  async function byId(pid,options){const data=await req('/v6/profiles/peer',{id:pid},options);if(data?.id!==pid)throw Error('Unexpected profile identity');return peer(data,true)}

  async function recipient(pid){assertActive();if(fastPeer){const cached=cache.get(pid),p=cached?.profile||await store.get(id+'|peer-profile|'+pid),at=cached?.verifiedAt||p?.verifiedAt||0;if(p?.id===pid&&namePattern.test(p.username)&&at<=Date.now()&&Date.now()-at<120000&&await store.get(id+'|peer|'+pid)===fingerprint(p.publicKey)){assertActive();return p}}return byId(pid,{priority:true})}
  async function keyFor(p){await peer(p);const c=cache.get(p.id);if(!c.key)c.key=derive(identity.privateKey,p.publicKey,id,p.id);return c.key}
  // Compare public identity fingerprints, not encryption secrets. Both clients
  // independently hash the same account-ID/key pairs in canonical order.
  async function safetyNumber(pid){
   assertActive();if(typeof pid!=='string'||!pid||pid===id)throw Error('Invalid peer');
   const p=await req('/v6/profiles/peer',{id:pid});
   if(p?.id!==pid)throw Error('Unexpected profile identity');
   // Use exactly the public identity keys accepted by the existing encrypted
   // transport. Never reset a pin or accept changed identity here.
   await keyFor(p);
   const own=publicKey(identity.publicKey||profile.publicKey||{});
   await crypto.subtle.importKey('jwk',own,{name:'ECDH',namedCurve:'P-256'},false,[]);
   const pairs=[[id,own],[p.id,publicKey(p.publicKey)]].sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0);
   const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',te.encode(JSON.stringify(['arevchat-safety-number-v1',pairs]))));
   let n=0n;for(const byte of digest)n=(n<<8n)+BigInt(byte);
   const code=(n%10n**60n).toString().padStart(60,'0'),key=id+'|safety-v1|'+p.id;
   const record=await store.get(key);assertActive();
   const verifiedAt=record?.code===code&&Number.isSafeInteger(record.verifiedAt)&&record.verifiedAt>0&&record.verifiedAt<=Date.now()?record.verifiedAt:null;
   return Object.freeze({peerId:p.id,username:p.username,code,verifiedAt});
  }
  async function verifySafetyNumber(pid,supplied,expectedCode){
   // A check is explicit and local. Re-fetch the current pinned key before
   // marking anything verified, including after a reconnect or key rotation.
   const clean=typeof supplied==='string'?supplied.replace(/\s/g,''):'';
   if(!/^\d{60}$/.test(clean)||!/^\d{60}$/.test(expectedCode||''))throw Error('Invalid safety number');
   const info=await safetyNumber(pid);
   if(info.code!==expectedCode)throw Error('Verification code changed');
   if(clean!==info.code){
    assertActive();await store.put(id+'|safety-v1|'+info.peerId,{code:info.code,verifiedAt:null});assertActive();
    return Object.freeze({matches:false});
   }
   assertActive();const verifiedAt=Date.now();
   await store.put(id+'|safety-v1|'+info.peerId,{code:info.code,verifiedAt});assertActive();
   return Object.freeze({matches:true,verifiedAt});
  }
  async function clientId(p,localId,kind='message'){assertActive();return b64(await crypto.subtle.digest('SHA-256',te.encode(JSON.stringify(['arev-original',id,p.id,localId,kind]))))}
  // Lock only creation of the reusable encrypted packet. The authenticated
  // network POST is idempotent and cannot keep another tab's local lock held.
  async function deliver(p,localId,text,{kind='message',deliverAt}={}){assertActive();if(!['message','event','invite','signal'].includes(kind)||typeof text!=='string'||!text||typeof localId!=='string'||!localId||localId.length>200)throw Error('Invalid message');if(deliverAt!==undefined&&kind!=='message')throw Error('Invalid schedule');const cid=await clientId(p,localId,kind);if(flights.has(cid))return flights.get(cid);const prepare=async()=>{assertActive();const slot=id+'|out|'+cid,hash=b64(await crypto.subtle.digest('SHA-256',te.encode(JSON.stringify([text,kind,deliverAt]))));let packet=await store.get(slot);if(packet&&packet.hash!==hash)throw Error('Local message identifier conflict');if(!packet){let mediaId=null;if(kind==='message'&&text.startsWith('@arev5:')){try{const x=JSON.parse(text.slice(7));if(x?.type==='media'&&/^[A-Za-z0-9_-]{16,80}$/.test(x.id))mediaId=x.id}catch{}}const ciphertext=await encrypt(await keyFor(p),id,p.id,cid,text);packet={hash,body:{to:p.id,clientId:cid,ciphertext,kind,...(mediaId?{mediaId}:{}),...(deliverAt!==undefined?{deliverAt}:{})}};await store.put(slot,packet)}assertActive();return packet};const job=async()=>{const packet=await (root.AreVTabSync?.locked?root.AreVTabSync.locked('outbox:'+id+':'+cid,prepare):prepare());try{return {...await req('/v6/messages/send',fastPeer?{...packet.body,recipientKey:publicKey(p.publicKey),recipientName:p.username}:packet.body,{priority:true}),clientId:cid}}catch(e){if(e?.code!=='peer_name_changed')throw e;const renewed=await byId(p.id,{priority:true});throw Object.assign(Error('Contact username changed. Retrying.'),{code:'peer_name_changed',freshPeer:renewed})}};const promise=job();flights.set(cid,promise);try{return await promise}finally{flights.delete(cid)}}
  async function prepareControl(p,localId,text){assertActive();if(typeof text!=='string'||text.length>1024||!text.startsWith('@arev5:'))throw Error('Invalid call end');const cid=await clientId(p,localId,'signal'),ciphertext=await encrypt(await keyFor(p),id,p.id,cid,text);const packet={to:p.id,clientId:cid,ciphertext,kind:'signal',...(fastPeer?{recipientKey:publicKey(p.publicKey),recipientName:p.username}:{})};assertActive();return ()=>req('/v6/messages/send',packet,{keepalive:true})}
  const mediaAad=(from,to,id,index)=>te.encode(JSON.stringify(['media-v1',from,to,id,index]));
  const safeMime=m=>/^(image\/(jpeg|png|gif|webp|avif)|video\/(mp4|webm|ogg)|audio\/(mpeg|mp4|webm|ogg|wav|aac))$/i.test(m)?m.toLowerCase():'application/octet-stream';
  async function uploadMedia(p,file,localId,{circle=false,onProgress=()=>{},deliverAt}={}){assertActive();if(!(file instanceof Blob)||file.size<1||file.size>52428800||typeof localId!=='string'||!localId||localId.length>200)throw Error('Invalid attachment');const mediaId=b64(await crypto.subtle.digest('SHA-256',te.encode(JSON.stringify(['arev-original-media',id,p.id,localId])))),total=Math.ceil(file.size/131072),key=await keyFor(p);await req('/v6/media/start',{id:mediaId,to:p.id,total,bytes:file.size,...(deliverAt!==undefined?{deliverAt}:{})});let done=0;const upload=async index=>{assertActive();const slot=id+'|media|'+mediaId+'|'+index,bytes=await file.slice(index*131072,(index+1)*131072).arrayBuffer(),hash=b64(await crypto.subtle.digest('SHA-256',bytes));let stored=await store.get(slot);if(stored&&stored.hash!==hash)throw Error('Attachment identifier conflict');if(!stored){const iv=crypto.getRandomValues(new Uint8Array(12));stored={hash,data:'m1.'+b64(iv)+'.'+b64(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:mediaAad(id,p.id,mediaId,index)},key,bytes))};await store.put(slot,stored)}await req('/v6/media/chunk',{id:mediaId,index,data:stored.data});onProgress(++done/total)};for(let first=0;first<total;first+=4){const results=await Promise.allSettled(Array.from({length:Math.min(4,total-first)},(_,i)=>upload(first+i)));const failed=results.find(r=>r.status==='rejected');if(failed)throw failed.reason}return '@arev5:'+JSON.stringify({v:5,type:'media',id:mediaId,bytes:file.size,total,mime:safeMime(file.type.split(';')[0]),name:String(file.name||'Attachment').slice(0,160),circle:!!circle})}
  async function downloadMedia(msg){assertActive();if(![msg.from,msg.to].includes(id)||!msg.text?.startsWith('@arev5:'))throw Error('Invalid attachment');const x=JSON.parse(msg.text.slice(7));if(x?.v!==5||x.type!=='media'||!/^[A-Za-z0-9_-]{16,80}$/.test(x.id)||!Number.isInteger(x.bytes)||x.bytes<1||x.bytes>52428800||x.total!==Math.ceil(x.bytes/131072))throw Error('Invalid attachment');const pid=msg.from===id?msg.to:msg.from,p=cache.get(pid)?.profile===msg.peer&&msg.peer?.id===pid?msg.peer:await byId(pid),key=await keyFor(p),parts=[];const download=async index=>{assertActive();const stored=await store.get(id+'|media|'+x.id+'|'+index),data=stored?.data||(await req('/v6/media/get',{id:x.id,index})).data;const v=String(data).split('.');if(v.length!==3||v[0]!=='m1'||un64(v[1]).length!==12)throw Error('Invalid attachment envelope');const bytes=await crypto.subtle.decrypt({name:'AES-GCM',iv:un64(v[1]),additionalData:mediaAad(msg.from,msg.to,x.id,index)},key,un64(v[2]));if(bytes.byteLength!==Math.min(131072,x.bytes-index*131072))throw Error('Invalid attachment size');return bytes};for(let first=0;first<x.total;first+=4){parts.push(...await Promise.all(Array.from({length:Math.min(4,x.total-first)},(_,i)=>download(first+i))))}assertActive();return new Blob(parts,{type:safeMime(x.mime||'')})}
  // The delivery queue may contain an expired peer, an unreadable envelope,
  // or a local write failure. None of those should stop delivery of unrelated
  // messages. Never ACK failed/unverified envelopes; retry them separately.
  const failedIncomingLanes=new Map(),receiptQueue=new Map(),receiptDone=new Map();let receiptTimer=null,receiptActive=0;
  const receiptAuthDenied=e=>['device_revoked_or_invalid','device_required','account_suspended','persistent_session_revoked'].includes(e?.code)||e?.httpStatus===401||e?.status===401||e?.message==='API: HTTP 401';
  // Delivery receipts are retried separately after the encrypted message has
  // durably committed. A slow receipt must not stop the next inbox wait or
  // report a message already on screen as an incoming failure.
  function pumpReceipts(){
   if(closed)return;clearTimeout(receiptTimer);receiptTimer=null;
   const now=Date.now();for(const [id,at] of receiptDone)if(now-at>60000)receiptDone.delete(id);
   for(const item of receiptQueue.values()){
    if(receiptActive>=4)break;if(item.running||item.retryAt>now)continue;
    item.running=true;receiptActive++;
    void req('/v6/messages/ack',{id:item.id,localStored:true}).then(()=>{if(closed)return;receiptQueue.delete(item.id);receiptDone.set(item.id,Date.now());while(receiptDone.size>512)receiptDone.delete(receiptDone.keys().next().value)},e=>{if(closed)return;if(receiptAuthDenied(e)){receiptQueue.delete(item.id);void Promise.resolve().then(()=>item.onError?.(e)).catch(()=>{});return}if(e?.httpStatus===404||e?.status===404){receiptQueue.delete(item.id);return}item.attempts++;item.retryAt=Date.now()+Math.min(30000,1000*2**Math.min(item.attempts-1,5))}).finally(()=>{item.running=false;receiptActive--;if(!closed)pumpReceipts()});
   }
   if(receiptActive<4){const waiting=[...receiptQueue.values()].filter(item=>!item.running);if(waiting.length)receiptTimer=setTimeout(pumpReceipts,Math.max(25,Math.min(...waiting.map(item=>item.retryAt))-Date.now()))}
  }
  function queueReceipt(id,onError){if(receiptDone.has(id)||receiptQueue.has(id))return true;if(receiptQueue.size>=256)return false;receiptQueue.set(id,{id,onError,attempts:0,retryAt:Date.now(),running:false});pumpReceipts();return true}
  async function poll(onMessage,onFailure,options={}){
   if(typeof onMessage!=='function')throw Error('A durable incoming message handler is required');
   const lane=options.lane||'all',path=lane==='call'?'/v6/messages/wait-call':lane==='chat'?'/v6/messages/wait-chat':'/v6/messages/poll';let failedIncoming=failedIncomingLanes.get(lane);if(!failedIncoming){failedIncoming=new Map();failedIncomingLanes.set(lane,failedIncoming)}
   const r=await req(path,undefined,{signal:options.signal});if(!Array.isArray(r.messages))throw Error('Invalid message response');if(typeof options.onMeta==='function')void Promise.resolve(options.onMeta(r)).catch(()=>{});
   const reporting=typeof onFailure==='function',background=options.backgroundAcks===true,seen=new Set(r.messages.map(m=>m?.id));for(const key of failedIncoming.keys())if(!seen.has(key))failedIncoming.delete(key);
   let count=0,pending=0,firstError,denial;const acks=[];
   const failed=(e,key,previous)=>{assertActive();if(['device_revoked_or_invalid','device_required','account_suspended','persistent_session_revoked'].includes(e?.code)||e?.httpStatus===401||e?.status===401||e?.message==='API: HTTP 401'){denial=e;return}pending++;if(!firstError)firstError=e;if(reporting&&typeof key==='string'){const attempts=(previous?.attempts||0)+1;failedIncoming.set(key,{attempts,retryAt:Date.now()+Math.min(30000,1000*2**Math.min(5,attempts-1))})}};
   const flushAcks=async()=>{await Promise.allSettled(acks.splice(0));if(denial)throw denial};
   const batch=lane==='all'?[...r.messages].sort((a,b)=>Number(['invite','signal'].includes(b.kind))-Number(['invite','signal'].includes(a.kind))):r.messages;
   for(const m of batch){
    assertActive();const key=m?.id,previous=failedIncoming.get(key);
    if(background&&(receiptQueue.has(key)||receiptDone.has(key))){failedIncoming.delete(key);continue}if(reporting&&previous?.retryAt>Date.now()){pending++;continue}
    try{
     if(!m?.id||!m.clientId||!m.from||m.to!==id||m.from===id)throw Error('Unrelated message rejected');
     const localStarted=Date.now(),inline=r.peers&&Object.hasOwn(r.peers,m.from)?r.peers[m.from]:null;if(inline&&inline.id!==m.from)throw Error('Unexpected profile identity');const p=inline?await peer(inline,true):await byId(m.from,{priority:true}),text=await decrypt(await keyFor(p),m);assertActive();
     await onMessage({...m,peer:p,text});assertActive();if(root.AreVConnectionInfo&&m.kind==='message')root.AreVConnectionInfo.recvLocalMs=Date.now()-localStarted;
     if(background&&queueReceipt(m.id,options.onAckError)){failedIncoming.delete(key);count++;continue}
     // The default API still waits for confirmed ACKs. Even in this mode,
     // acknowledge a bounded batch concurrently, after local storage.
     const ack=()=>req('/v6/messages/ack',{id:m.id,localStored:true}).then(()=>{failedIncoming.delete(key);count++},e=>{if(background&&!receiptAuthDenied(e))return;failed(e,key,previous)});
     acks.push(ack());if(acks.length>=4)await flushAcks()
    }catch(e){failed(e,key,previous);if(denial){await Promise.allSettled(acks);throw denial}}
   }
   await flushAcks();
   assertActive();if(reporting)onFailure(pending);else if(firstError)throw firstError;
   return count;
  }
  async function favoritesKey(){assertActive();const pub=await crypto.subtle.importKey('jwk',publicKey(identity.publicKey||profile.publicKey||{}),{name:'ECDH',namedCurve:'P-256'},false,[]),raw=await crypto.subtle.deriveBits({name:'ECDH',public:pub},identity.privateKey,256),material=await crypto.subtle.importKey('raw',raw,'HKDF',false,['deriveKey']);return crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt:te.encode('arevchat-favorites-f1'),info:te.encode(id)},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])}
  async function storyWrapKey(peerId){const key=peerId===id?await favoritesKey():await keyFor(await byId(peerId));return key}
  return Object.freeze({setCapabilities(c){fastPeer=c?.recipientKeyCheck===true&&c?.inlinePeer===true},recipient,prepareControl,favoritesKey,storyWrapKey,safetyNumber,verifySafetyNumber,profile:Object.freeze({id:profile.id,username:profile.username,name:profile.name||profile.username,createdAt:profile.created_at||null}),lookup,prefetchLookup,search,byId,clientId,deliver,poll,uploadMedia,downloadMedia,request:req,close(){closed=true;directoryPrepared=null;for(const item of passiveQueue.splice(0)){item.signal?.removeEventListener('abort',item.cancel);item.reject(Error('Session closed'))}clearTimeout(receiptTimer);receiptQueue.clear();receiptDone.clear();cache.clear();flights.clear();failedIncomingLanes.clear()}})
 }
 let current=null,connectionGeneration=0;
 function disconnect(){connectionGeneration++;current?.close();current=null}
 async function connect(profile,request,V){disconnect();const generation=connectionGeneration;const gate=()=>{if(generation!==connectionGeneration)throw Error('Session changed')};const account=await request('/v6/device/account');gate();let identity=await V.readIdentity(profile.id);gate();if(!account.initialized){identity=await V.initial(profile.id,request);gate()}else{if(!identity||!V.same(identity.publicKey,account.publicKey))throw Object.assign(Error('Approve this device or restore your account key first.'),{code:'device_pairing_required'});await request('/v6/device/list',undefined,identity.device.token);gate()}
  current=open({profile,identity,request,store:{get:k=>V.get('vault','original-transport|'+k),put:(k,v)=>V.put('vault','original-transport|'+k,v)}});return current
 }
 const api=Object.freeze({open,connect,disconnect,active:()=>current});if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.AreVOriginalTransport=api;
})(globalThis);
