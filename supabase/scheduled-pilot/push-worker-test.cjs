const assert=require('node:assert/strict'),vm=require('node:vm');
const {randomUUID,webcrypto}=require('node:crypto'),{stripTypeScriptTypes}=require('node:module');
const {readFileSync}=require('node:fs'),path=require('node:path');
(async()=>{
 const pair=await webcrypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
 const key=Buffer.from(await webcrypto.subtle.exportKey('pkcs8',pair.privateKey)).toString('base64');
 const env={SUPABASE_URL:'https://fixture.invalid',SUPABASE_SERVICE_ROLE_KEY:'fixture-service',
  FCM_SERVICE_ACCOUNT_NEW:JSON.stringify({project_id:'qa-fixture',client_email:'qa@fixture.invalid',private_key:'-----BEGIN PRIVATE KEY-----\n'+key+'\n-----END PRIVATE KEY-----'})};
 const job={job_id:randomUUID(),lease_id:randomUUID(),topic:'pfn_'+'a'.repeat(32),sender_name:'alice',tokens:['E'.repeat(60)]};
 const calls=[],rpcs=[];
 let handler,success=true,invalidToken=false;
 const oneTime=new Set();
 const prepare=()=>{const v=randomUUID();oneTime.add(v);return v};
 const mock=async(u,i)=>{
  calls.push([u,i]);
  if(u==='https://oauth2.googleapis.com/token'){
   const [header,claim,sig]=i.body.get('assertion').split('.');
   assert.ok(await webcrypto.subtle.verify('RSASSA-PKCS1-v1_5',pair.publicKey,Buffer.from(sig,'base64url'),Buffer.from(header+'.'+claim)));
   return Response.json({access_token:'mock-token'});
  }
  assert.equal(u,'https://fcm.googleapis.com/v1/projects/qa-fixture/messages:send');
  const target=JSON.parse(i.body).message;
  assert.equal(target.android.ttl,'300s');assert.equal(target.token,job.tokens[0]);
  assert.deepEqual(Object.keys(target.data).sort(),['cid','from','to','ts','type','video']);
  assert.equal(target.data.cid,job.job_id);assert.equal(target.data.to,job.topic);assert.equal(target.data.type,'msg');
  assert.equal(i.headers.authorization,'Bearer mock-token');
  if(success)return Response.json({name:'mock-provider-id'});
  return Response.json(invalidToken?{error:{details:[{errorCode:'UNREGISTERED'}]}}:{},{status:invalidToken?404:503});
 };
 const context=vm.createContext({JSON,TextEncoder,Uint8Array,AbortSignal,URLSearchParams,btoa,atob,crypto:webcrypto,Response,
  Deno:{env:{get:k=>env[k]},serve:fn=>handler=fn},fetch:mock,
  createClient:()=>({rpc:async(name,body)=>{rpcs.push([name,body]);return {data:name.includes('claim')?(oneTime.delete(body.p_nonce)?[job]:null):true}}})});
 const source=readFileSync(path.join(__dirname,'arev-delayed-push/index.ts'),'utf8').replace(/^import .*\n/,'');
 vm.runInContext(stripTypeScriptTypes(source),context);
 function run(nonce){return handler(new Request('https://fixture.invalid',{method:'POST',headers:{'x-arev-scheduler-nonce':nonce}}))}
 assert.equal((await run('y'.repeat(32))).status,401);assert.equal(calls.length,0);assert.equal(rpcs.length,0);
 const ticket=prepare();
 assert.deepEqual(await (await run(ticket)).json(),{jobs:1});
 assert.equal((await run(ticket)).status,401);
 assert.deepEqual(JSON.parse(JSON.stringify(rpcs.filter(x=>x[0].includes('finish')).at(-1)[1])),{p_id:job.job_id,p_lease:job.lease_id,p_finished:true});
 success=false;
 assert.deepEqual(await (await run(prepare())).json(),{jobs:0});
 assert.equal(rpcs.filter(x=>x[0].includes('finish')).at(-1)[1].p_finished,false);
 invalidToken=true;
 assert.deepEqual(await (await run(prepare())).json(),{jobs:1});
 console.log('PASS isolated push worker: bad/replayed scheduler nonce rejected; payload is generic, accepted/temporary/permanent outcomes acknowledge the right lease');
})().catch(e=>{console.error(e);process.exitCode=1});
