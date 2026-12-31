'use strict';
const assert=require('node:assert/strict'),{generateKeyPairSync,randomBytes}=require('node:crypto'),fixture=require('./vivo-contract-v6.cjs');
const key=()=>generateKeyPairSync('ec',{namedCurve:'prime256v1'}).publicKey.export({format:'jwk'}),token=()=>randomBytes(32).toString('base64url');
let now=Date.now();const f=fixture([['a','alice'],['b','bobby']],()=>now);
try{
 const {call,db}=f,da=token(),dbb=token(),claim=token(),deviceId='new_device_00123456';
 for(const [u,secret] of [['a',da],['b',dbb]])assert.equal(call('POST','/v6/device/first',u,{publicKey:key(),deviceId:u+'_device_00123456',deviceToken:secret,label:'Phone'}).status,201);
 const offer='v=0\r\no=- 1 1 IN IP4 127.0.0.1\r\ns=-\r\nt=0 0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\na=fingerprint:sha-256 AA:BB\r\na=sctp-port:5000\r\na=candidate:1 1 UDP 1 example.local 1234 typ host\r\n';
 let body={deviceId,claim,label:'new',publicKey:key()};
 assert.equal(call('POST','/v6/device/link/start','a',body).status,426);
 assert.equal(call('POST','/v6/device/link/start','a',{...body,offer:offer.replace('typ host','typ relay')}).status,426);
 assert.equal(call('POST','/v6/device/link/start','a',{...body,offer}).out.transport,'p2p');
 assert.equal(call('GET','/v6/device/link/pending','a',{},da).out.requests[0].offer,offer);
 assert.equal(call('GET','/v6/device/link/pending','b',{},dbb).out.requests.length,0);
 assert.equal(call('GET','/v6/device/link/pending','a').status,403);
 assert.equal(call('POST','/v6/device/link/status','a',{id:deviceId,claim:token()}).status,404);
 assert.equal(call('POST','/v6/device/link/approve','b',{id:deviceId,packet:'p2.YWJj.YWJj.YWJj'},dbb).status,404);
 for(const path of ['start','chunk','get'])assert.equal(call('POST','/v6/device/link/archive/'+path,'a',{id:deviceId},da).status,410);
 assert.equal(call('POST','/v6/device/link/approve','a',{id:deviceId,packet:'p1.YWJj.YWJj.YWJj'},da).status,400);
 assert.equal(call('POST','/v6/device/link/approve','a',{id:deviceId,packet:'p2.YWJj.YWJj.YWJj'},da).status,204);
 assert.equal(call('POST','/v6/device/link/status','a',{id:deviceId,claim}).out.approved,true);
 assert.equal(call('POST','/v6/device/link/cancel','b',{id:deviceId,claim}).status,204);
 assert.equal(call('POST','/v6/device/link/status','a',{id:deviceId,claim}).out.approved,true);
 assert.equal(call('POST','/v6/device/link/cancel','a',{id:deviceId,claim}).status,204);
 assert.equal(db.prepare('SELECT count(*) n FROM vivo6_p2p_offer').get().n,0);
 assert.equal(db.prepare('SELECT count(*) n FROM vivo6_link_chunks').get().n,0);
 console.log('PASS direct transfer signaling: same-account approval, claim binding, no archive upload, cancellation cleanup');
}finally{f.close()}
