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
(async()=>{for(const mode of ['normal','limited','retry','denied','cancel'])await exercise(mode);console.log('PASS device-first authorization, sequential fallback, all four checks required, definitive denials and canceled sessions fail closed')})().catch(e=>{console.error(e);process.exitCode=1});
