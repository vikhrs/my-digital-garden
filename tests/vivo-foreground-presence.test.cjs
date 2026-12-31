'use strict';
const assert=require('node:assert/strict'),{generateKeyPairSync,randomBytes}=require('node:crypto'),fixture=require('./vivo-contract-v6.cjs');
let now=Date.now();const f=fixture([['a','alice'],['b','bobby'],['c','carol']],()=>now),tokens={};
try{
 for(const u of ['a','b','c']){
  tokens[u]=randomBytes(32).toString('base64url');
  const publicKey=generateKeyPairSync('ec',{namedCurve:'prime256v1'}).publicKey.export({format:'jwk'});
  assert.equal(f.call('POST','/v6/device/first',u,{publicKey,deviceId:u+'_device_1234567890',deviceToken:tokens[u],label:'Fixture'},undefined).status,201);
 }
 const post=(u,p,body)=>f.call('POST','/v6/'+p,u,body,tokens[u]),get=(u,p)=>f.call('GET','/v6/'+p,u,undefined,tokens[u]);
 const tab1='first_browser_tab_12345',tab2='second_browser_tab_1234';
 const update=(u,tab,seq,visible,watch)=>post(u,'messages/status',{ids:[],presence:{tab,seq,visible},...(watch!==undefined?{watch}:{})});
 const seen=(u,id)=>post(u,'profiles/peer',{id}).out;
 assert.equal(update('a',tab1,1,true,'b').status,200);
 assert.equal(seen('b','a').online,true);
 assert.equal(update('a',tab2,1,true).status,200);
 now+=1000;assert.equal(update('a',tab1,2,false).status,200);
 assert.equal(seen('b','a').online,true,'other visible tab stays online');
 now+=1000;assert.equal(update('a',tab2,2,false).status,200);
 assert.equal(seen('b','a').online,false);assert.equal(seen('b','a').lastSeen,now);
 assert.equal(update('a',tab2,1,true).status,200);assert.equal(seen('b','a').online,false,'delayed older heartbeat cannot re-open tab');
 now+=1000;update('a',tab2,3,true);assert.equal(seen('b','a').online,true);
 now+=26000;assert.equal(seen('b','a').online,false,'ungraceful close expires');const last=seen('b','a').lastSeen;
 now+=65000;get('a','capabilities');assert.equal(seen('b','a').lastSeen,last,'background API calls are not foreground presence');
 const settings=get('a','settings').out;assert.equal(post('a','settings',{...settings,lastSeen:false,lastSeenMode:'none'}).status,200);
 update('a',tab2,4,true);assert.equal(seen('b','a').online,null);assert.equal(seen('b','a').lastSeen,null);
 assert.equal(post('b','messages/status',{ids:[],watch:'a'}).out.presence.online,null);
 assert.equal(f.call('POST','/v6/messages/status','b',{ids:[],presence:{tab:tab1,seq:1,visible:true}},undefined).status,403);
 console.log('PASS foreground multi-tab, stale transition, timeout, background inactivity, and privacy/access checks');
}finally{f.close()}
