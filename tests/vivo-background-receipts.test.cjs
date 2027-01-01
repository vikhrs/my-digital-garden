'use strict';
const assert=require('node:assert/strict'),{randomBytes}=require('node:crypto'),fixture=require('./vivo-contract-v6.cjs'),transport=require('../js/vivo-transport.js');
(async()=>{const f=fixture(),clients={};let releaseFirst,holdFirst=new Promise(r=>releaseFirst=r),heldId='',flakyId='',flakyAttempts=0,stored=[];
try{
 for(const [id,username] of [['a','alice'],['b','bobby']]){
  const key=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']),pub=await crypto.subtle.exportKey('jwk',key.publicKey),token=randomBytes(32).toString('base64url'),store=new Map();
  assert.equal(f.call('POST','/v6/device/first',id,{publicKey:pub,deviceId:crypto.randomUUID(),deviceToken:token,label:'Fixture'}).status,201);
  const request=async(path,body,device)=>{
   if(id==='b'&&path==='/v6/messages/ack'&&body.id===heldId)await holdFirst;
   if(id==='b'&&path==='/v6/messages/ack'&&body.id===flakyId&&flakyAttempts++===0)throw new TypeError('temporary tunnel failure');
   const r=f.call(body===undefined?'GET':'POST',path,id,body,device);if(r.status>=400)throw Object.assign(Error('HTTP '+r.status),{httpStatus:r.status,code:r.out?.error});return r.out
  };
  clients[id]=transport.open({profile:{id,username},identity:{privateKey:key.privateKey,publicKey:pub,device:{token}},request,store:{get:k=>store.get(k),put:(k,v)=>store.set(k,v)}})
 }
 const {a,b}=clients,peer=await a.byId('b'),first=await a.deliver(peer,'fixture-one','First message');heldId=first.id;
 let failures=-1;const recv=m=>{stored.push(m.text)},opts={backgroundAcks:true};
 assert.equal(await b.poll(recv,n=>failures=n,opts),1);assert.equal(failures,0);assert.deepEqual(stored,['First message']);
 assert.equal(f.db.prepare("SELECT count(*) n FROM vivo6_receipts WHERE message_id=? AND user_id='b'").get(first.id).n,0);
 const second=await a.deliver(peer,'fixture-two','Second message');
 assert.equal(await b.poll(recv,n=>failures=n,opts),1);assert.deepEqual(stored,['First message','Second message']);assert.equal(failures,0);
 await new Promise(r=>setTimeout(r,10));assert.equal(f.db.prepare("SELECT count(*) n FROM vivo6_receipts WHERE message_id=? AND user_id='b'").get(second.id).n,1);
 releaseFirst();await new Promise(r=>setTimeout(r,10));assert.equal(f.db.prepare("SELECT count(*) n FROM vivo6_receipts WHERE message_id=? AND user_id='b'").get(first.id).n,1);
 const third=await a.deliver(peer,'fixture-three','Third message');flakyId=third.id;
 assert.equal(await b.poll(recv,n=>failures=n,opts),1);assert.equal(failures,0);assert.equal(await b.poll(recv,n=>failures=n,opts),0);assert.equal(stored.filter(x=>x==='Third message').length,1);
 await new Promise(r=>setTimeout(r,1200));assert(flakyAttempts>=2);assert.equal(f.db.prepare("SELECT count(*) n FROM vivo6_receipts WHERE message_id=? AND user_id='b'").get(third.id).n,1);
 const fourth=await a.deliver(peer,'fixture-four','Storage failure');
 assert.equal(await b.poll(()=>{throw Error('Cannot save locally')},n=>failures=n,opts),0);assert.equal(failures,1);
 assert.equal(f.db.prepare("SELECT count(*) n FROM vivo6_receipts WHERE message_id=? AND user_id='b'").get(fourth.id).n,0);
 console.log('PASS durable messages visible while another ACK hangs; lost ACK retries silently, genuine storage failure never acknowledged');
}finally{releaseFirst?.();for(const v of Object.values(clients))v.close();f.close()}})().catch(e=>{console.error(e);process.exitCode=1});
