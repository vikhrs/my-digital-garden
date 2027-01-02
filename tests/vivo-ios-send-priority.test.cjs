'use strict';
// Model the constrained per-origin pool on an iPad with two live waits and
// slow background operations. A real encrypted send must reach the fixture
// even while every passive request remains unresolved.
const assert=require('node:assert/strict'),{randomBytes}=require('node:crypto'),fixture=require('./vivo-contract-v6.cjs'),T=require('../js/vivo-transport.js');
async function checkMobile(platform){
 Object.defineProperty(globalThis,'navigator',{configurable:true,value:platform==='Android'?{platform:'Linux armv8l',userAgent:'Mozilla/5.0 (Linux; Android 13) Chrome/131 Mobile Safari/537.36',maxTouchPoints:5}:{platform:'MacIntel',userAgent:'Mozilla/5.0 Safari',maxTouchPoints:5}});

 const f=fixture(),clients={},held=[],started=[];let hold=false,holdSend=false,releaseSend=null,heldPacket=null;const packetLocks=new Map();
 // Match browser cross-tab exclusion; releasing the packet lock before HTTP
 // lets another tab replay the same idempotent ciphertext while one fetch stalls.
 globalThis.AreVTabSync={locked:async(key,fn)=>{const old=packetLocks.get(key)||Promise.resolve(),job=old.catch(()=>{}).then(fn);packetLocks.set(key,job);try{return await job}finally{if(packetLocks.get(key)===job)packetLocks.delete(key)}}};
 const delay=ms=>new Promise(r=>setTimeout(r,ms)),within=(p,ms)=>Promise.race([p,delay(ms).then(()=>{throw Error('Timed out waiting for priority lane')})]);
 try{
 for(const [id,username] of [['a','alice'],['b','bobby']]){
  const pair=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']),publicKey=await crypto.subtle.exportKey('jwk',pair.publicKey),token=randomBytes(32).toString('base64url'),store=new Map();
  assert.equal(f.call('POST','/v6/device/first',id,{publicKey,deviceId:crypto.randomUUID(),deviceToken:token,label:'iPad priority fixture'}).status,201);
  const request=async(path,body,device,options)=>{started.push({id,path,options});
   if(id==='a'&&hold&&(/wait-(call|chat)$/.test(path)||path==='/v6/settings'))await new Promise(r=>held.push({path,release:r}));
   const r=f.call(body===undefined?'GET':'POST',path,id,body,device);if(r.status>=400)throw Object.assign(Error('HTTP '+r.status),{status:r.status,code:r.out?.error});
   if(id==='a'&&path==='/v6/messages/send'&&body?.kind==='message'&&holdSend){if(!releaseSend){heldPacket=structuredClone(body);await new Promise(r=>releaseSend=r)}else assert.deepEqual(body,heldPacket,'a second tab must reuse exactly the same ciphertext and client ID')}
   return r.out;
  };
  const open=()=>T.open({profile:{id,username},identity:{privateKey:pair.privateKey,publicKey,device:{token}},request,store:{get:k=>store.get(k),put:(k,v)=>store.set(k,v)}});clients[id]={api:open(),open,token,store};
  // Simulate the first lookup without cached capability metadata.
 }
 const a=clients.a.api,b=clients.b.api;hold=true;
 const background=Array.from({length:6},()=>a.request('/v6/settings'));
 const canceled=new AbortController(),abortable=a.request('/v6/settings',undefined,{signal:canceled.signal});
 const aborted=assert.rejects(abortable,e=>e.name==='AbortError');canceled.abort();await aborted;
 const waits=['call','chat'].map(lane=>a.request('/v6/messages/wait-'+lane).catch(()=>{}));
 await delay(50);assert.equal(held.filter(x=>x.path==='/v6/settings').length,2,'iPad must not saturate connection pool with passive requests');
 assert.equal(held.filter(x=>x.path.includes('/wait-')).length,2,'both realtime waits remain independent');
 const p=await within(a.recipient('b'),1000);
 const sent=await within(a.deliver(p,'priority-text-1','Priority encrypted iPad message'),1000);
 assert(sent.clientId&&sent.id);
 assert.equal(held.filter(x=>x.path==='/v6/settings').length,2,'priority send must not wait for or cancel passive requests');
 let incoming;await b.poll(m=>{incoming=m});assert.equal(incoming.text,'Priority encrypted iPad message');
 assert(started.some(x=>x.path==='/v6/messages/send'&&x.options.priority===true));
 assert(started.some(x=>x.path==='/v6/profiles/peer'&&x.options.priority===true));
 // Same local ID still reuses exact ciphertext and returns the same server row.
 const same=await within(a.deliver(p,'priority-text-1','Priority encrypted iPad message'),1000);
 assert.equal(same.clientId,sent.clientId);assert.equal(same.id,sent.id);
 // Call signaling and authenticated incoming peer lookup are not pushed behind slow passive jobs.
 const signal=await within(a.deliver(p,'priority-call-1','Call invite',{kind:'invite'}),1000);assert(signal.id);
 assert(started.some(x=>x.path==='/v6/messages/send'&&x.options.priority===true));
 holdSend=true;const duplicateTab=clients.a.open();
 const first=a.deliver(p,'slow-cross-tab-response','Cross-tab encrypted retry');
 for(let i=0;i<100&&!releaseSend;i++)await delay(10);
 assert(releaseSend,'first request must reach the fixture and hold its response');
 const second=await within(duplicateTab.deliver(await duplicateTab.recipient('b'),'slow-cross-tab-response','Cross-tab encrypted retry'),1000);
 releaseSend();const result=await first;assert.equal(second.id,result.id);assert.equal(second.clientId,result.clientId);
 duplicateTab.close();holdSend=false;
 assert.equal(f.db.prepare("SELECT count(*) n FROM vivo6_messages WHERE sender='a' AND client_id=?").get(second.clientId).n,1);
 hold=false;for(const item of held)item.release();await Promise.allSettled([...background,...waits]);
 console.log('PASS '+platform+' passive requests bounded, both waits independent, urgent peer lookup/text/call bypass, exact-once ciphertext and cancellation preserved');
 }finally{releaseSend?.();hold=false;for(const item of held)item.release();for(const x of Object.values(clients))x.api.close();f.close()}
}
checkMobile('iPad').then(()=>checkMobile('Android')).catch(e=>{console.error(e);process.exitCode=1});
