'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {test}=require('node:test');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
const vm=require('node:vm');
const limiterPath=path.resolve('supabase/functions/relay/limiter.mjs');
const load=()=>import(pathToFileURL(limiterPath));
test('healthy traffic, isolated clients, bounded bursts and reserved writes',async()=>{
 const {createLimiter,laneFor}=await load();let t=0;const limiter=createLimiter(()=>t);
 assert.equal(laneFor({action:'post',rows:[{topic:'fc_demo'}]}),'bulk');
 assert.equal(laneFor({action:'post',rows:[{topic:'chat'},{topic:'chat'}]}),'write');
 for(let i=0;i<100;i++){const a=limiter.admit('write','normal');assert(a.ok);t+=150;a.finish(200)}
 for(let i=0;i<48;i++){const a=limiter.admit('write','bot');assert(a.ok);a.finish(200)}
 assert.equal(limiter.admit('write','bot').ok,false);
 let other=limiter.admit('write','other');assert(other.ok);other.finish(200);
 const background=[...Array.from({length:10},(_,i)=>limiter.admit('read','read'+i)),...Array.from({length:4},(_,i)=>limiter.admit('bulk','bulk'+i))];
 assert(background.every(a=>a.ok));assert(!limiter.admit('bulk','next').ok);
 const send=limiter.admit('write','normal');assert(send.ok);send.finish(200);
 background.forEach(x=>x.finish(200));assert.deepEqual(limiter.state().active,[0,0,0]);
 t+=1000;const a=limiter.admit('write','bot');assert(a.ok);a.finish(200);
});
test('adaptive overload recovery and memory bound',async()=>{
 const {createLimiter}=await load();let t=0;const limiter=createLimiter(()=>t);
 for(let i=0;i<3;i++){const a=limiter.admit('write','normal');assert(a.ok);t+=1001;a.finish(503)}
 assert.equal(limiter.state().level,3);
 const a=[0,1,2,3].map(i=>limiter.admit('write','user'+i));assert(a.every(x=>x.ok));
 assert.equal(limiter.admit('write','another').scope,'global');a.forEach(x=>x.finish(200));
 t+=5000;
 for(let i=0;i<18;i++){const ticket=limiter.admit('write','normal');assert(ticket.ok);t+=250;ticket.finish(200)}
 assert(limiter.state().level<3);
 t+=15000;const fresh=limiter.admit('write','normal');assert(fresh.ok);fresh.finish(200);
 for(let i=0;i<5000;i++){const x=limiter.admit('read','ip'+i);if(x.ok)x.finish(200)}
 assert(limiter.state().clients<=4096);
 assert.deepEqual(limiter.state().active,[0,0,0]);
});
test('real edge request handler retains payload contract and rejects before database writes',async()=>{
 const {createLimiter,laneFor}=await load();
 const ts=fs.readFileSync('supabase/functions/relay/index.ts','utf8');
 // Node 24 strips TS types; dependencies are replaced only with isolated fakes.
 const {stripTypeScriptTypes}=require('node:module');
 const source=stripTypeScriptTypes(ts.replace(/^import .*;$/gm,''),{mode:'strip'});
 let handler,dbWrites=0,dbReads=0;const rows=[];
 const fake={from(){return {async insert(batch){dbWrites++;rows.push(...batch);return {error:null}},select(){dbReads++;return this},eq(){return this},gt(){return this},order(){return this},async limit(){return {data:[{id:1,msg:'ciphertext',at:1}],error:null}}}}};
 const context={createClient:()=>fake,createLimiter:()=>createLimiter(()=>0),laneFor,Deno:{env:{get:()=> 'mock'},serve:f=>handler=f},Response,Request};
 vm.runInNewContext(source,context);
 const request=(b,ip='192.0.2.1')=>handler(new Request('https://fixture.invalid',{method:'POST',headers:{'x-real-ip':ip},body:JSON.stringify(b)}));
 const b={action:'post',rows:[{topic:'chat',msg:'encrypted'}]};
 for(let i=0;i<48;i++){const res=await request(b);assert.equal(res.status,200);assert.deepEqual(await res.json(),{ok:true})}
 const denied=await request(b);assert.equal(denied.status,429);assert.equal(denied.headers.get('Retry-After'),'1');assert.equal(denied.headers.get('X-Relay-Scope'),'lane');assert.equal(dbWrites,48);
 assert.equal((await request(b,'192.0.2.2')).status,200);
 const read=await request({action:'get',topic:'chat',since:0,limit:10});assert.equal(read.status,200);assert.equal((await read.json())[0].id,1);assert.equal(dbReads,1);
 assert.equal((await request({action:'post',rows:[{topic:'!',msg:'x'}]})).status,400);assert.equal(dbWrites,49);
});
