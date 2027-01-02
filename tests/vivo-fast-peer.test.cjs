'use strict';
const assert=require('node:assert/strict'),{randomBytes}=require('node:crypto'),fixture=require('./vivo-contract-v6.cjs'),T=require('../js/vivo-transport.js');
(async()=>{const f=fixture(),clients={},calls=[];
try{
 for(const [id,username] of [['a','alice'],['b','bobby'],['c','carol']]){
  const pair=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']),publicKey=await crypto.subtle.exportKey('jwk',pair.publicKey),token=randomBytes(32).toString('base64url'),store=new Map();
  assert.equal(f.call('POST','/v6/device/first',id,{publicKey,deviceId:crypto.randomUUID(),deviceToken:token,label:'Fast peer fixture'}).status,201);
  const request=async(path,body,device)=>{calls.push([id,path]);const r=f.call(body===undefined?'GET':'POST',path,id,body,device);if(r.status>=400)throw Object.assign(Error('HTTP '+r.status),{status:r.status,code:r.out?.error});return r.out};
  clients[id]={api:T.open({profile:{id,username},identity:{privateKey:pair.privateKey,publicKey,device:{token}},request,store:{get:k=>store.get(k),put:(k,v)=>store.set(k,v)}}),token,store};
  const caps=await clients[id].api.request('/v6/capabilities');assert(caps.inlinePeer&&caps.recipientKeyCheck);clients[id].api.setCapabilities(caps);
 }
 const a=clients.a.api,b=clients.b.api,c=clients.c.api,peer=await a.byId('b');calls.length=0;
 // A previously authenticated peer can be reused after the old 30-second
 // window only because the server independently checks its name and key.
 const now=Date.now;let cached;try{const baseline=now();Date.now=()=>baseline+45000;cached=await a.recipient('b')}finally{Date.now=now}assert.equal(cached.id,peer.id);
 await a.deliver(cached,'one-fast-text','Fast encrypted text');
 let received;await b.poll(m=>{received=m});assert.equal(received.text,'Fast encrypted text');assert.equal(received.peer.id,'a');assert(received.peer.compact);
 assert.deepEqual(calls,[['a','/v6/messages/send'],['b','/v6/messages/poll'],['b','/v6/messages/ack']]);
 calls.length=0;const back=await b.recipient('a');await b.deliver(back,'decline-call-fast','Decline',{kind:'signal'});await a.poll(m=>assert.equal(m.text,'Decline'));
 assert.deepEqual(calls,[['b','/v6/messages/send'],['a','/v6/messages/poll'],['a','/v6/messages/ack']]);
 assert.equal((await c.poll(()=>{throw Error('wrong recipient')})),0);
 // Server rejects the cached old name; client refreshes only the same verified UUID.
 const carol=await a.byId('c');assert.equal(f.call('POST','/v6/profile/rename','c',{username:'carolnew'},clients.c.token).status,200);
 await assert.rejects(a.deliver(carol,'rename-text','Queued across rename'),e=>e.code==='peer_name_changed'&&e.freshPeer?.id==='c'&&e.freshPeer.username==='carolnew');
 assert.equal(f.db.prepare("SELECT count(*) n FROM vivo6_messages WHERE sender='a' AND recipient='c'").get().n,0);
 const renamed=await a.recipient('c');assert.equal(renamed.username,'carolnew');await a.deliver(renamed,'rename-text','Queued across rename');await c.poll(m=>assert.equal(m.text,'Queued across rename'));
 // Presence is supplied only by the protected server profile, including privacy null.
 assert(Number.isFinite((await a.byId('c')).lastSeen));const prefs=await c.request('/v6/settings');await c.request('/v6/settings',{...prefs,lastSeen:false,lastSeenMode:'none'});assert.equal((await a.byId('c')).lastSeen,null);

 // Stale cached key must be rejected by server before adding ciphertext.
 const fresh=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']),freshPub=await crypto.subtle.exportKey('jwk',fresh.publicKey);
 f.db.prepare('UPDATE vivo6_accounts SET public_key=? WHERE user_id=?').run(JSON.stringify(freshPub),'b');
 await assert.rejects(a.deliver(await a.recipient('b'),'stale-key-123','Must not be sent'),e=>e.code==='peer_key_changed');
 assert.equal(f.db.prepare("SELECT count(*) n FROM vivo6_messages WHERE sender='a' AND recipient='b'").get().n,1);
 // Full verification still independently requires the latest server key.
 await assert.rejects(a.safetyNumber('b'),e=>e.code==='peer_key_changed');
 console.log('PASS one send request, one inbox response and ACK, no extra peer lookup; stale key blocked by server before insert; recipient isolation preserved');
}finally{for(const x of Object.values(clients))x.api.close();f.close()}})().catch(e=>{console.error(e);process.exitCode=1});
