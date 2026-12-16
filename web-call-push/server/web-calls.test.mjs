import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {makeWebCalls} from "./web-calls.mjs";
const owner="11111111-1111-4111-8111-111111111111", login="22222222-2222-4222-8222-222222222222", binding="33333333-3333-4333-8333-333333333333";
const peer="44444444-4444-4444-8444-444444444444",forget="s".repeat(43),token="web_token_"+"t".repeat(64);
const jwt="eyJhbGciOiJIUzI1NiJ9."+Buffer.from(JSON.stringify({session_id:login})).toString("base64url")+".fixture";
const hash=async s=>createHash("sha256").update(s).digest("hex");
const sha=await hash("fam");
const rows=new Map(), log=[], ledger=new Map();
const profiles=[{id:owner,username:"verified",family_code:"fam"},{id:peer,username:"callee",family_code:"fam"}];
let authorized=true,session=true;
function q(data, method="select", filters={},payload){
  return {
    select(){return this},
    gt(){return this},
    async limit(){return {data:data().filter(r=>Object.keys(filters).every(k=>r[k]===filters[k]))}},
    eq(k,v){filters[k]=v;return this},
    insert(v){return q(data,"insert",filters,v)},
    update(v){return q(data,"update",filters,v)},
    delete(){return q(data,"delete",filters,payload)},
    async maybeSingle(){return {data:data().find(r=>Object.keys(filters).every(k=>r[k]===filters[k]))||null}},
    then(resolve){
      if(method==="insert")rows.set(payload.binding,payload);
      if(method==="update")rows.set(payload.binding,payload);
      if(method==="delete")for(const row of data())if(Object.keys(filters).every(k=>row[k]===filters[k]))rows.delete(row.binding);
      resolve({error:null});
    }
  };
}
const admin={
 auth:{getUser:async t=>t===jwt&&authorized?{data:{user:{id:owner}}}:{error:"unknown"}},
 from:n=>n==="profiles"?q(()=>profiles):q(()=>[...rows.values()]),
 rpc:async(name,p)=>{
  if(name==="arev_web_call_session")return {data:session&&p.p_owner===owner&&p.p_login===login};
  if(name==="arev_web_call_targets")return {data:[...rows.values()].filter(r=>r.topic===p.p_topic&&p.p_fhash===r.family_hash&&p.p_family==="fam")};
  const k=[p.p_caller,p.p_target,p.p_cid].join(":");
  const old=ledger.get(k);
  if(p.p_state==="call"?!!old:old!=="call")return {data:false};
  ledger.set(k,p.p_state);return {data:true};
 }
};
const web=makeWebCalls({admin,sha:hash,account:()=>({ready:true}),access:async()=>"fake-server-oauth",
  fcm:async(access,m)=>{assert.equal(access,"fake-server-oauth");log.push(m);return {ok:true}},
  json:(data,status=200)=>({data,status})});
const req=(auth=jwt,origin="https://vikhrs.github.io")=>new Request(origin,{headers:{Origin:origin,...(auth?{Authorization:"Bearer "+auth}:{})}});
const bind={action:"bind",from:"verified",binding,forget,token};
assert.equal((await web.request(req(jwt,"https://wrong.example"),bind)).status,403);
assert.equal((await web.request(req(""),bind)).status,401);
assert.equal((await web.request(req(),{...bind,from:"callee"})).status,401);
session=false;assert.equal((await web.request(req(),bind)).status,401);session=true;
assert.deepEqual(await web.request(req(),bind),{status:200,data:{ok:true,owner}});
assert.equal((await web.request(req(),{...bind,forget:"x".repeat(43)})).status,409);
const out={to:rows.get(binding).topic,from:"callee",cid:"c1",video:false};
assert.equal(rows.get(binding).family_hash,sha);
assert.equal(await web.deliver("elsewhere",{...out,type:"call"}),0);
assert.equal(await web.deliver("fam",{...out,type:"call"}),1);
assert.equal(await web.deliver("fam",{...out,type:"call"}),0);
assert.equal(await web.deliver("fam",{...out,type:"missed"}),1);
assert.deepEqual(log.map(m=>[m.data.type,m.data.recipient,m.webpush.headers.TTL]),[["call",owner,"45"],["missed",owner,"3600"]]);
assert.ok(!("android" in log[0])&&!("reply" in log[0].data)&&!("title" in log[0].data)&&!("message" in log[0].data));
assert.equal((await web.request(req(""),{action:"forget",binding,forget:"x".repeat(43)})).status,200);
assert.equal(rows.size,1);
assert.equal((await web.request(req(""),{action:"forget",binding,forget})).status,200);
assert.equal(rows.size,0);
console.log("PASS verified browser binding, wrong origin/account, revoked session, separate web payload, expiry, dedup and opt-out");
