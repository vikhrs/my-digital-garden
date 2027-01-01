'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../js/vivo-auth.js'),'utf8');
const f=source.slice(source.indexOf('async function verifySavedRoutes('),source.indexOf('const persistent=window.AreVPersistentSession.make(json);'));
const paths=['/auth/me','/profile/me','/v6/device/account','/v6/device/list'];
const headers={Authorization:'Bearer fixture-token'},dh={...headers,'X-Arev-Device':'fixture-device'};
const timeout=()=>Object.assign(Error('timeout'),{name:'AbortError'});
const denied=()=>Object.assign(Error('denied'),{httpStatus:403,code:'device_revoked_or_invalid'});
async function exercise(mode){
 let pending=0,valid=true,deviceAttempts=0,trace=[],info={};
 const request=async(path,options,ms)=>{
  assert.deepEqual(options.headers,path===paths[3]?dh:headers);assert([10000,15000].includes(ms));trace.push({path,ms});
  const concurrency=++pending;
  try{
   await new Promise(r=>setImmediate(r));
   if(mode==='limited'&&concurrency>1)throw timeout();
   if(path===paths[3]){
    deviceAttempts++;
    if(mode==='denied')throw denied();
    if(mode==='retry'&&deviceAttempts===1)throw timeout();
    if(mode==='cancel')valid=false;
   }
   return path;
  }finally{pending--}
 };
 const verify=vm.runInNewContext(f+'\nverifySavedRoutes',{json:request,connectionInfo:info,isDenialCandidate:e=>e?.httpStatus===403,Date});
 if(mode==='denied'||mode==='cancel'){await assert.rejects(verify(headers,dh,()=>valid));assert.equal(trace.length,1);return}
 const result=await verify(headers,dh,()=>valid);assert.deepEqual(Array.from(result),paths);
 assert.equal(trace[0].path,paths[3]);assert(paths.every(p=>info.verifySteps[p].startsWith('ok')));
 if(mode==='limited')assert(trace.length>4,'transient parallel failures must retry individually');
 if(mode==='retry')assert.equal(deviceAttempts,2);
}
async function sessionLockSafety(){
const source=fs.readFileSync(require.resolve('../js/vivo-persistent-session.js'),'utf8'),now=Date.now();
const token=exp=>'fixture.'+Buffer.from(JSON.stringify({exp})).toString('base64url')+'.fixture';
const fresh=token(Math.floor(now/1000)+3600),near=token(Math.floor(now/1000)+30),expired=token(Math.floor(now/1000)-30),user='fixture-user';
let busy=true,reads=0,writes=0,net=0,availableRequests=0;
const root={TextDecoder,Date,navigator:{locks:{request:(name,options,fn)=>{assert.equal(name,'arev-session:'+user);assert.equal(options.ifAvailable,true);availableRequests++;return Promise.resolve().then(()=>fn(busy?null:{name}))}}},AreVVault:{un64:v=>Buffer.from(v,'base64url'),readIdentity:async()=>{reads++;return {device:{token:'fixture-device-token',id:'fixture-device'}}},readRefresh:async()=>{reads++;return {id:'fixture-session-id',phase:'ready',token:fresh,refresh:'fixture-refresh',deviceId:'fixture-device'}},writeRefresh:async()=>writes++,clearRefresh:async()=>writes++}};
vm.createContext(root);vm.runInContext(source,root);const session=root.AreVPersistentSession.make(async()=>{net++;throw Error('Network operation not expected')});
assert.equal(await session.run(user,fresh,{nonBlocking:true}),fresh);for(const [access,options] of [[near,{}],[expired,{}],['bad-token',{}],[fresh,{force:true}],[fresh,{start:true}],[fresh,{reset:true}]])await assert.rejects(session.run(user,access,{nonBlocking:true,...options}),e=>e.code==='session_lock_busy');assert.equal(reads,0);assert.equal(writes,0);assert.equal(net,0);busy=false;assert.equal(await session.run(user,fresh,{nonBlocking:true}),fresh);assert.equal(reads,2);assert.equal(writes,0);assert.equal(net,0);assert.equal(availableRequests,8);console.log('PASS held lock uses only a still-fresh bearer, never reads or mutates refresh state, expired/forced/start/reset requests retry; normal lock still loads state');

}
(async()=>{await sessionLockSafety();for(const mode of ['normal','limited','retry','denied','cancel'])await exercise(mode);console.log('PASS device-first authorization, sequential fallback, all four checks required, definitive denials and canceled sessions fail closed')})().catch(e=>{console.error(e);process.exitCode=1});
