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
const fresh=token(Math.floor(now/1000)+3600),expired=token(Math.floor(now/1000)-30),user='fixture-user';
let value={id:'fixture-session-id',phase:'ready',token:expired,refresh:'fixture-refresh',deviceId:'fixture-device'},revision=1,requests=[],serverCurrent=value.refresh,previous=null;
const V={un64:v=>Buffer.from(v,'base64url'),b64:v=>Buffer.from(v).toString('base64url'),readIdentity:async()=>({device:{token:'fixture-device-token',id:'fixture-device'}}),
refreshSnapshot:async()=>({row:value?{iv:String(revision),data:String(revision)}:null,value:value?{...value}:null}),
compareRefresh:async(u,row,next)=>{if(row?.iv!==(value?String(revision):undefined))return false;value=next;revision++;return true}};
const root={TextDecoder,Date,crypto:require('node:crypto').webcrypto,navigator:{locks:{request:()=>{throw Error('Must not acquire a Web Lock')}}},AreVVault:V};
vm.createContext(root);vm.runInContext(source,root);
const json=async(path,opt)=>{assert.equal(path,'/v6/session/renew');const body=JSON.parse(opt.body);requests.push(body);
if(body.refresh===serverCurrent){previous=serverCurrent;serverCurrent=body.next}else assert(body.refresh===previous&&body.next===serverCurrent);
await new Promise(r=>setImmediate(r));return {sessionId:body.id,token:fresh}};
const a=root.AreVPersistentSession.make(json),b=root.AreVPersistentSession.make(json);
assert.deepEqual(await Promise.all([a.run(user,expired),b.run(user,expired)]),[fresh,fresh]);
assert.equal(new Set(requests.map(r=>r.next)).size,1);assert.equal(value.refresh,serverCurrent);assert(!value.next);
assert.equal(await a.run(user,expired),fresh);
assert.equal(await b.run(user,expired,{force:true}),fresh);
console.log('PASS expired bearer recovers without Web Locks; concurrent sessions choose one successor and reuse it');
// Lost response: persisted successor is reused, not replaced by a second secret.
value={...value,token:expired};revision++;let lost;
const lostSession=root.AreVPersistentSession.make(async(path,opt)=>{const res=await json(path,opt);lost=JSON.parse(opt.body);throw Error('response lost')});
await assert.rejects(lostSession.run(user,expired),/response lost/);assert.equal(value.next,lost.next);
assert.equal(await a.run(user,expired),fresh);assert.equal(value.refresh,lost.next);
// A late response cannot resurrect a local record after logout.
value={...value,token:expired};revision++;let release,started;
const startSignal=new Promise(r=>started=r);
const frozen=root.AreVPersistentSession.make(async(path,opt)=>{const res=await json(path,opt);started();await new Promise(r=>release=r);return res});
const late=frozen.run(user,expired);await startSignal;value=null;revision++;release();await assert.rejects(late,e=>e.code==='session_retry');assert.equal(value,null);
console.log('PASS lost-response rotation resumes; late renewal cannot resurrect a deleted session');

}
(async()=>{await sessionLockSafety();for(const mode of ['normal','limited','retry','denied','cancel'])await exercise(mode);console.log('PASS device-first authorization, sequential fallback, all four checks required, definitive denials and canceled sessions fail closed')})().catch(e=>{console.error(e);process.exitCode=1});
