'use strict';
const assert=require('node:assert/strict'),{randomBytes,generateKeyPairSync,createHash}=require('node:crypto'),fixture=require('./vivo-contract-v6.cjs');
let now=Date.now();const f=fixture(undefined,()=>now),tokens={},devices={};
try{
 for(const u of ['a','b','c']){tokens[u]=randomBytes(32).toString('base64url');devices[u]=u+'_fixture_device_123456789';const publicKey=generateKeyPairSync('ec',{namedCurve:'prime256v1'}).publicKey.export({format:'jwk'});assert.equal(f.call('POST','/v6/device/first',u,{publicKey,deviceId:devices[u],deviceToken:tokens[u],label:'Fixture'}).status,201)}
 const second=randomBytes(32).toString('base64url'),secondId='b_second_device_123456789';f.db.prepare('INSERT INTO vivo6_devices(id,user_id,token_hash,label,created,last_seen) VALUES(?,?,?,?,?,?)').run(secondId,'b',createHash('sha256').update(second).digest('hex'),'Fixture second',now,now);
 const send=(n,kind='message')=>f.call('POST','/v6/messages/send','a',{to:'b',clientId:'fixture_message_'+String(n).padStart(4,'0'),ciphertext:'e1.YWJj.ZGVm',kind},tokens.a);
 const poll=(token=tokens.b)=>f.call('GET','/v6/messages/poll','b',undefined,token).out.messages;
 const ack=(id,token=tokens.b)=>f.call('POST','/v6/messages/ack','b',{id,localStored:true},token);
 const cipher=id=>f.db.prepare('SELECT ciphertext FROM vivo6_messages WHERE id=?').get(id)?.ciphertext;
 for(let i=0;i<45;i++){assert.equal(send(i).status,202);now++}
 const sig=send(99,'signal').out.id;
 const first=poll();assert(first.some(x=>x.id===sig),'signal must outrank older ordinary backlog');assert(first.some(x=>x.kind==='message'),'chat lane must still progress');assert.equal(first.length,40);
 assert.equal(ack(sig,second).status,204);assert(cipher(sig),'other verified device has not received yet');
 assert(poll().some(x=>x.id===sig),'ACK from another linked phone must not drain this device');
 assert(!poll(second).some(x=>x.id===sig),'same device receives only once');
 assert.equal(ack(sig).status,204);assert.equal(cipher(sig),'');assert(!poll().some(x=>x.id===sig));
 const msg=first.find(x=>x.kind==='message');assert.equal(ack(msg.id,second).status,204);assert.equal(cipher(msg.id),'');assert(!poll().some(x=>x.id===msg.id),'normal chat remains account-local');
 const other=send(100,'signal').out.id;assert.equal(f.call('POST','/v6/messages/ack','c',{id:other,localStored:true},tokens.c).status,404);assert.equal(f.call('GET','/v6/messages/poll','c',undefined,tokens.c).out.messages.length,0);
 now+=121000;assert(!poll().some(x=>x.id===other),'transient signaling expires');
 console.log('PASS call priority despite chat backlog, per-device encrypted signals, no unrelated access, ordinary chat ACK unchanged, transient expiry');
}finally{f.close()}
