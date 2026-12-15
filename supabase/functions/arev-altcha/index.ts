import {createChallenge,verifySolution} from "npm:altcha-lib@2.10.0";
import {deriveKey} from "npm:altcha-lib@2.10.0/algorithms/web/pbkdf2";
const enc=new TextEncoder();
const url=Deno.env.get("SUPABASE_URL")||"";
function envKey(name:string,previous:string):string {
  const x=Deno.env.get(name);
  if(x)try{const v=JSON.parse(x);return typeof v==="string"?v:String(v.default||Object.values(v)[0]||"")}catch{return x}
  return Deno.env.get(previous)||"";
}
const anon=envKey("SUPABASE_PUBLISHABLE_KEYS","SUPABASE_ANON_KEY");
const service=envKey("SUPABASE_SECRET_KEYS","SUPABASE_SERVICE_ROLE_KEY");
const secret=(Deno.env.get("AREV_ALTCHA_HMAC_KEY")||service)+":arevchat-altcha-2026-v1";
const algorithm="PBKDF2/SHA-256";
const scope=new Set(["register","login","transfer"]);
const legalVersion="arevchat-legal-v1";
const cors={
  "Access-Control-Allow-Origin":"*",
  "Access-Control-Allow-Methods":"GET, POST, OPTIONS",
  "Access-Control-Allow-Headers":"apikey, content-type, authorization, x-client-info",
  "Cache-Control":"no-store", "X-Content-Type-Options":"nosniff"
};
function json(data:unknown,status=200){return new Response(JSON.stringify(data),{status,headers:{...cors,"Content-Type":"application/json"}})}
const plain={"Content-Type":"application/json",apikey:anon};
const priv={"Content-Type":"application/json",apikey:service,Authorization:"Bearer "+service,Prefer:"return=minimal"};
async function issue(purpose:string) {
  const counter=512+crypto.getRandomValues(new Uint32Array(1))[0]%1024;
  return createChallenge({algorithm,deriveKey,cost:1200,counter,keyLength:32,keyPrefixLength:12,
    expiresAt:Math.floor(Date.now()/1000)+180,data:{purpose},hmacSignatureSecret:secret});
}
async function consume(payload:unknown,purpose:string) {
  if(typeof payload!=="string"||payload.length<60||payload.length>4096||!/^[A-Za-z0-9+/_=-]+$/.test(payload))return false;
  let challenge,solution,result;
  try{
    ({challenge,solution}=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(payload.replace(/-/g,"+").replace(/_/g,"/")),x=>x.charCodeAt(0)))));
    const p=challenge?.parameters;
    if(!p||p.data?.purpose!==purpose||p.algorithm!==algorithm||p.cost!==1200||p.keyLength!==32||
      !/^[0-9a-f]{32}$/.test(p.nonce)||!Number.isInteger(p.expiresAt)||p.expiresAt<=Date.now()/1000||
      p.expiresAt>Date.now()/1000+181||!Number.isInteger(solution?.counter)||solution.counter<0||solution.counter>1535)return false;
    result=await verifySolution({challenge,solution,deriveKey,hmacSignatureSecret:secret});
    if(!result.verified)return false;
  }catch{return false}
  const p=challenge.parameters;
  const r=await fetch(url+"/rest/v1/arev_altcha_used",{method:"POST",headers:priv,signal:AbortSignal.timeout(6000),
    body:JSON.stringify({nonce:p.nonce,expires_at:new Date(p.expiresAt*1000).toISOString()})});
  if(r.status===409)return false;
  if(!r.ok)throw Error("replay_store_unavailable_"+r.status);
  if(crypto.getRandomValues(new Uint8Array(1))[0]<8){
    const ts=encodeURIComponent(new Date(Date.now()-60000).toISOString());
    try{await fetch(url+"/rest/v1/arev_altcha_used?expires_at=lt."+ts,{method:"DELETE",headers:priv,signal:AbortSignal.timeout(1600)})}catch{}
  }
  return true;
}
Deno.serve(async(req:Request)=>{
  if(req.method==="OPTIONS")return new Response(null,{headers:cors});
  if(!service||!anon||!url)return json({error:"unavailable"},503);
  const target=new URL(req.url);
  try{
    if(req.method==="GET"){
      const purpose=target.searchParams.get("purpose")||"";
      if(!scope.has(purpose))return json({error:"invalid_action"},400);
      return json(await issue(purpose));
    }
    if(req.method!=="POST")return json({error:"method_not_allowed"},405);
    if(req.headers.get("apikey")!==anon)return json({error:"unauthorized"},401);
    if(Number(req.headers.get("content-length"))>8192)return json({error:"invalid_request"},413);
    const raw=await req.text();
    if(raw.length>8192)return json({error:"invalid_request"},413);
    let b;try{b=JSON.parse(raw)}catch{return json({error:"invalid_request"},400)}
    const action=b?.action;
    if(!scope.has(action))return json({error:"invalid_action"},400);
    if(action==="register"){
      if(b.consent?.legal!==true||b.consent?.age!==true||b.consent?.version!==legalVersion)
        return json({error:"consent_required"},400);
      if(typeof b.username!=="string"||!/^[a-z0-9_]{3,20}$/.test(b.username)||b.username==="arevchat"||
        typeof b.nickname!=="string"||!b.nickname.trim()||b.nickname.length>40||
        typeof b.password!=="string"||!/^[A-HJ-NP-Z2-9]{12}$/.test(b.password))return json({error:"invalid_registration"},400);
      if(!await consume(b.proof,action))return json({error:"captcha_required"},403);
      const r=await fetch(url+"/auth/v1/signup",{method:"POST",headers:plain,signal:AbortSignal.timeout(12000),
        body:JSON.stringify({email:b.username+"@arevchat.com",password:b.password,data:{username:b.username,nickname:b.nickname.trim(),registration_ack:{version:legalVersion,accepted_at:new Date().toISOString(),age_confirmed:true}}})});
      const j=await r.json().catch(()=>({}));
      if(!r.ok){
        if(r.status===429)return json({error:"try_later"},429);
        if(["user_already_exists","email_exists","username_taken"].includes(j.code))return json({error:"username_taken"},409);
        return json({error:"signup_failed"},r.status>=500?502:400);
      }
      const user=j.user||j;
      if(!user?.id||Array.isArray(user.identities)&&user.identities.length===0)return json({error:"username_taken"},409);
      if(typeof j.access_token!=="string"||typeof j.refresh_token!=="string")return json({error:"signup_session_unavailable"},502);
      return json({user:{id:user.id},access_token:j.access_token,refresh_token:j.refresh_token});
    }
    const topic=b.topic;
    if(action==="login"&&!(typeof topic==="string"&&/^impc_[0-9a-f]{40}$/.test(topic)))return json({error:"invalid_request"},400);
    if(action==="transfer"&&topic!=null&&!(typeof topic==="string"&&/^impxfer_[A-Za-z0-9_-]{10,100}$/.test(topic)))return json({error:"invalid_request"},400);
    if(!await consume(b.proof,action))return json({error:"captcha_required"},403);
    if(!topic)return json({ok:true});
    const waits=action==="login"?[0,350,900]:[0];
    for(const delay of waits){
      if(delay)await new Promise(resolve=>setTimeout(resolve,delay));
      const r=await fetch(url+"/functions/v1/relay",{method:"POST",headers:plain,signal:AbortSignal.timeout(action==="login"?4500:9000),
        body:JSON.stringify({action:"get",topic,since:0,last:true,limit:1})});
      if(!r.ok)return json({error:"relay_unavailable"},502);
      const rows=await r.json();
      if(!Array.isArray(rows))return json({error:"relay_unavailable"},502);
      const row=rows[0];if(row&&typeof row.msg==="string")return json({ok:true,row});
    }
    return json({ok:true,row:null});
  }catch(err){
    if(err instanceof Error&&/^replay_store_unavailable_\d{3}$/.test(err.message))console.error(err.message);
    return json({error:"unavailable"},503);
  }
});
