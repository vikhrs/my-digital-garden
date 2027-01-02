'use strict';
const assert=require('node:assert/strict'),{generateKeyPairSync,randomBytes}=require('node:crypto'),fixture=require('./vivo-contract-v6.cjs'),transport=require('../js/vivo-transport.js');
(async()=>{
 let now=Date.now();
 const ids=[['owner','owner'],['fresh','james'],['early','willow'],['later','elowen'],['priv','hiddenw'],['blocked','blockw'],['blockedBy','blockedw'],['suspended','suspendedw'],['uninitialized','waitingw'],['literal','under_score'],...Array.from({length:29},(_,i)=>['extra'+i,'wextra'+String(i).padStart(2,'0')])];
 const f=fixture(ids,()=>now),tokens={},keys={};
 try{
  for(const [id] of ids){if(id==='uninitialized')continue;const key=generateKeyPairSync('ec',{namedCurve:'prime256v1'}).publicKey.export({format:'jwk'}),token=randomBytes(32).toString('base64url');tokens[id]=token;keys[id]=key;assert.equal(f.call('POST','/v6/device/first',id,{publicKey:key,deviceId:id+'_device_1234567890',deviceToken:token,label:'Fixture'}).status,201)}
  const get=(u,p)=>f.call('GET','/v6/'+p,u,{},tokens[u]),post=(u,p,b)=>f.call('POST','/v6/'+p,u,b,tokens[u]);
  assert.equal(post('priv','settings',{...get('priv','settings').out,searchable:false}).status,200);
  assert.equal(post('owner','block',{id:'blocked',blocked:true}).status,200);
  assert.equal(post('blockedBy','block',{id:'owner',blocked:true}).status,200);
  f.db.prepare('INSERT INTO vivo6_suspended VALUES(?,?)').run('suspended',now);
  const search=(u,s)=>post(u,'profiles/search',{prefix:s});
  assert.equal(f.call('POST','/v6/profiles/search',null,{prefix:'w'}).status,401);
  assert.equal(f.call('POST','/v6/profiles/search','owner',{prefix:'w'}).status,403);
  const broad=search('owner',' @W ');assert.equal(broad.status,200);assert.equal(broad.out.profiles.length,24);assert.equal(broad.out.refine,true);assert.equal(Object.hasOwn(broad.out,'total'),false);
  for(const p of broad.out.profiles){assert(p.username.includes('w'));assert.deepEqual(Object.keys(p).sort(),['id','name','publicKey','username'])}
  assert.deepEqual(search('owner','LOW').out.profiles.map(x=>x.username).sort(),['elowen','willow']);
  assert.deepEqual(search('fresh','WIL').out.profiles.map(x=>x.username),['willow']);
  assert.deepEqual(search('early','AM').out.profiles.map(x=>x.username),['james']);
  assert.equal(search('owner','owner').out.profiles.length,0);
  for(const s of ['hiddenw','blockw','blockedw','suspendedw','waitingw'])assert.equal(search('owner',s).out.profiles.length,0);
  assert.deepEqual(search('owner','_').out.profiles.map(x=>x.username),['under_score']);
  assert.equal(search('owner','%').status,400);assert.equal(search('owner','').status,400);
  const exact=post('owner','profiles/lookup',{username:' @WILLOW '});assert.equal(exact.status,200);assert.equal(exact.out.id,'early');
  assert.equal(post('owner','profiles/lookup',{username:'hiddenw'}).status,404);
  let profileReads=0;const key=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']),store=new Map();
  const api=transport.open({profile:{id:'owner',username:'owner'},identity:{privateKey:key.privateKey,device:{token:tokens.owner}},request:async(p,b,t)=>{if(p==='/v6/profiles/lookup')profileReads++;const r=f.call(b===undefined?'GET':'POST',p,'owner',b,t);if(r.status>=400)throw Object.assign(Error('HTTP '+r.status),{status:r.status});return r.out},store:{get:k=>store.get(k),put:(k,v)=>store.set(k,v)}});
  assert.deepEqual((await api.search(' @LOW ')).map(x=>x.username).sort(),['elowen','willow']);assert.equal(store.size,0,'suggestions must not pin unselected keys');
  assert.equal(await api.prefetchLookup('willow','early'),true);assert.equal(profileReads,1);assert.equal(store.size,0,'prefetch must never pin an unselected identity');
  assert.equal((await api.lookup(' @WILLOW ',{expectedId:'early',reusePrepared:true})).id,'early');assert.equal(profileReads,1,'fresh exact prefetch must be reused');assert.equal(store.size,1);
  assert.equal(await api.prefetchLookup('james','wrong-id'),false);assert.equal(store.size,1);
  await assert.rejects(api.lookup('james',{expectedId:'wrong-id',reusePrepared:true}),/Unexpected profile identity/);assert.equal(store.size,1,'mismatched search identity must not pin another account');
  let denied=false;for(let i=0;i<100;i++){const r=search('owner','zz');if(r.status===429){denied=true;break}}
  assert(denied);assert.equal(search('fresh','w').status,200);now+=60001;assert.equal(search('owner','w').status,200);
  api.close();
  console.log('PASS directory: one character and substring, exact/case, both users, block/opt-out/suspended/uninitialized/auth, bounded results, account rate limit, literal underscores, selected key only');
 }finally{f.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
