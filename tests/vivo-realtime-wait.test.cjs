'use strict';
const assert=require('node:assert/strict'),http=require('node:http'),{randomBytes}=require('node:crypto'),fixture=require('./vivo-contract-v6.cjs'),transport=require('../js/vivo-transport.js');
(async()=>{
 const f=fixture(),tokens={},apis={};let requests=0;
 const server=http.createServer(async(req,res)=>{
  try{
   const user=req.headers['x-fixture-user'],list=f.routes.get(req.method+' '+req.url);
   if(!list){res.writeHead(404);res.end();return}
   const chunks=[];for await(const c of req)chunks.push(c);
   req.body=chunks.length?JSON.parse(Buffer.concat(chunks)):{};req.arevUser=user?{id:user,name:user,email:user+'@test.invalid'}:null;
   res.status=function(n){this.statusCode=n;return this};res.set=function(k,v){this.setHeader(k,v);return this};res.json=function(x){this.setHeader('content-type','application/json');this.end(JSON.stringify(x));return this};res.sendStatus=function(n){this.statusCode=n;this.end();return this};
   requests++;let i=0;const next=()=>list[i++]?.(req,res,next);next();
  }catch(e){if(!res.headersSent)res.writeHead(500);res.end();console.error(e)}
 });
 try{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
 const requestFor=(id)=>(async(path,body,device,options={})=>{const r=await fetch(origin+path,{method:body===undefined?'GET':'POST',headers:{'x-fixture-user':id,...(device?{'x-arev-device':device}:{}),...(body===undefined?{}:{'content-type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:options.signal});if(!r.ok)throw Object.assign(Error('HTTP '+r.status),{status:r.status,httpStatus:r.status});return r.status===204?null:await r.json()});
 for(const [id,username] of [['a','alice'],['b','bobby'],['c','carol']]){
  const pair=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']),publicKey=await crypto.subtle.exportKey('jwk',pair.publicKey),token=randomBytes(32).toString('base64url'),request=requestFor(id),store=new Map();
  tokens[id]=token;await request('/v6/device/first',{publicKey,deviceId:crypto.randomUUID(),deviceToken:token,label:'Isolated fixture'});
  apis[id]=transport.open({profile:{id,username},identity:{privateKey:pair.privateKey,publicKey,device:{token}},request,store:{get:k=>store.get(k),put:(k,v)=>store.set(k,v)}});
 }
 const a=apis.a,b=apis.b,c=apis.c,peer=await a.byId('b');assert.equal((await b.request('/v6/capabilities')).realtimeWait,true);
 const wait=(ms)=>new Promise(r=>setTimeout(r,ms)),seen=[];
 await assert.rejects(requestFor('b')('/v6/messages/wait-call'),/403/);
 const waitingCall=b.poll(m=>{seen.push(m.text)},()=>{},{lane:'call'});
 const waitingChat=b.poll(m=>{seen.push(m.text)},()=>{},{lane:'chat'});
 await wait(100);const t=Date.now();
 await a.deliver(peer,'message-now-fixture','Realtime text');
 await waitingChat;const textDelay=Date.now()-t;assert(textDelay<1000);assert.deepEqual(seen,['Realtime text']);
 const t2=Date.now();await a.deliver(peer,'call-now-fixture','Realtime invite',{kind:'invite'});await waitingCall;const callDelay=Date.now()-t2;assert(callDelay<1000);assert.deepEqual(seen,['Realtime text','Realtime invite']);
 // Slow recipient-side media write must not hold up the separate call lane.
 const bytes=randomBytes(180000),file=new Blob([bytes],{type:'image/png'}),body=await a.uploadMedia(peer,file,'media-now-fixture');
 let finish,started;const gate=new Promise(r=>finish=r),start=new Promise(r=>started=r);
 const media=b.poll(async m=>{const got=await b.downloadMedia(m);assert.deepEqual(Buffer.from(await got.arrayBuffer()),bytes);started();await gate},()=>{},{lane:'chat'});
 await a.deliver(peer,'media-now-fixture',body);await start;
 const check=f.db.prepare('SELECT count(*) n FROM vivo6_media_chunks').get();assert(check.n>0);
 const calls=b.poll(m=>seen.push(m.text),()=>{},{lane:'call'});await wait(60);await a.deliver(peer,'signal-now-fixture','Answer during media',{kind:'signal'});await calls;assert(seen.includes('Answer during media'));finish();await media;assert.equal(f.db.prepare('SELECT count(*) n FROM vivo6_media_chunks').get().n,0);
 // A disconnection releases the bounded waiter. No other user's message leaks.
 const abort=new AbortController(),idle=c.request('/v6/messages/wait-chat',undefined,{signal:abort.signal});await wait(100);
 await assert.rejects(c.request('/v6/messages/wait-chat'),/429/);abort.abort();await assert.rejects(idle,/abort/i);await wait(100);
 const aborted2=new AbortController(),idle2=c.request('/v6/messages/wait-chat',undefined,{signal:aborted2.signal});await wait(100);
 let completed=false;idle2.then(()=>completed=true,()=>{});await a.deliver(peer,'next-b-only','Bob only');await wait(100);assert.equal(completed,false);
 aborted2.abort();await assert.rejects(idle2,/abort/i);
 // Revoke while an authenticated wait is outstanding; no ciphertext returned.
 const rev=b.request('/v6/messages/wait-call');await wait(50);f.db.prepare("UPDATE vivo6_devices SET revoked=1 WHERE user_id='b'").run();await a.deliver(peer,'revoked-call','Must be denied',{kind:'invite'});await assert.rejects(rev,/403/);
 console.log('PASS authenticated realtime waits; text '+textDelay+' ms, call '+callDelay+' ms in isolated loopback; separate media lane, abort, scope, revocation, durable media deletion');
 }finally{for(const a of Object.values(apis))a.close();f.close();server.closeAllConnections();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
