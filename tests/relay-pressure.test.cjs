'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 for(const root of ['','android/app/src/main/assets/www/']){
  const html=fs.readFileSync(root+'index.html','utf8');
  const start=html.indexOf('let relayActive=0'),end=html.indexOf('async function sbPost0',start);
  assert(start>0&&end>start);
  let now=100000,active=0,maxActive=0,starts=0,mode='ok',pending=[];
  const ctx=vm.createContext({window:{__sg:()=>new AbortController().signal},navigator:{onLine:true},me:'fixture',SB_URL:'https://fixture.invalid',SBH:{},AbortController,Math:Object.assign(Object.create(Math),{random:()=>0}),Date:{now:()=>now,parse:Date.parse},setTimeout,clearTimeout,
   fetch:async(_url,options)=>{
    starts++;active++;maxActive=Math.max(maxActive,active);
    try{
     if(mode==='hold')await new Promise((resolve,reject)=>{pending.push(resolve);options.signal.addEventListener('abort',()=>reject(Error('aborted')),{once:true})});
     if(mode==='error')throw Error('network');
     if(mode==='bulk429')return {ok:false,status:429,headers:{get:k=>k==='X-Relay-Scope'?'lane':k==='Retry-After'?'1':null}};
     return {ok:mode!=='overload',status:mode==='overload'?429:200,headers:{get:()=>mode==='overload'?'7':null}};
    }finally{active--}
   }});
  vm.runInContext(html.slice(start,end),ctx);
  const run=source=>vm.runInContext(source,ctx);
  // A slow send must never launch duplicate requests in parallel.
  mode='hold';const send=run('hedgedPost("payload",18000,[0,1000,2500])');
  await sleep(350);assert.equal(starts,1);pending.splice(0).forEach(f=>f());await send;
  assert.equal(starts,1,'one durable write when server responds slowly');
  mode='overload';await assert.rejects(run('hedgedPost("payload",18000,[0,1000,2500])'),/429/);
  const calls=starts;assert.equal(ctx.window.__relayCooldownUntil,now+7000);
  await assert.rejects(run('hedgedPost("payload",18000,[0,1000,2500])'),/busy/);
  await assert.rejects(run('relayFetch({method:"POST"})'),/busy/);
  assert.equal(starts,calls,'read and write both honor Retry-After');
  now+=7000;mode='ok';assert.equal(await run('hedgedPost("payload",18000,[0,1000,2500])'),true);
  // A media-specific 429 must not block a normal message.
  mode='bulk429'; await assert.rejects(run(`hedgedPost(JSON.stringify({action:'post',rows:[{topic:'fc_demo',msg:'chunk'}]}),18000,[0])`),/429/);
  mode='ok'; const beforeLane=starts;
  await assert.rejects(run(`relayFetch({body:JSON.stringify({action:'get',topic:'fc_demo'})})`),/busy/);
  assert.equal(starts,beforeLane);
  assert.equal(await run(`hedgedPost(JSON.stringify({action:'post',rows:[{topic:'chat',msg:'text'}]}),18000,[0])`),true);
  now+=2000;
  // Background work cannot occupy the reserved message slot.
  mode='hold';const bulk=Array.from({length:4},()=>run(`relayFetch({body:JSON.stringify({action:'get',topic:'fc_demo'})})`));
  await sleep(30);assert.equal(active,3);
  const priority=run(`relayFetch({body:JSON.stringify({action:'post',rows:[{topic:'chat'}]})})`);
  await sleep(30);assert.equal(active,4);pending.splice(0).forEach(f=>f());await sleep(180);pending.splice(0).forEach(f=>f());await Promise.all([...bulk,priority]);
  // Simulate multiple background tasks and user operations racing on one device.
  mode='hold';const jobs=Array.from({length:10},()=>run('relayFetch({method:"POST"})'));
  await sleep(30);assert.equal(active,4);assert.equal(maxActive,4);
  for(let i=0;i<3;i++){pending.splice(0).forEach(f=>f());await sleep(180);}
  await Promise.all(jobs);assert.equal(active,0);assert.equal(maxActive,4);
  // Expired requests queued behind the cap must never be dispatched.
  const fills=Array.from({length:4},()=>run('relayFetch({method:"POST"})'));
  ctx.abort=new AbortController();const expired=run('relayFetch({method:"POST",signal:abort.signal})');
  const caught=assert.rejects(expired,/timeout|aborted/);ctx.abort.abort();await caught;
  const before=starts;pending.splice(0).forEach(f=>f());await Promise.all(fills);assert.equal(starts,before);
  ctx.navigator.onLine=false;await assert.rejects(run('relayFetch({method:"POST"})'),/offline/);assert.equal(starts,before);
  assert.equal((html.match(/fetch\(SB_URL\+'\/functions\/v1\/relay'/g)||[]).length,1,'all relay requests use a single bounded transport');
  console.log('PASS '+root+' relay concurrency=4; no parallel duplicate writes; 429 backoff; expired/offline requests never dispatched');
 }
})().catch(e=>{console.error(e);process.exitCode=1});
