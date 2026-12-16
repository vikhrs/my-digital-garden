import { createClient } from "jsr:@supabase/supabase-js@2.49.1";

const encoder=new TextEncoder();
function keyFromEnv(name: string, fallbackName?: string): string {
  const raw = Deno.env.get(name) || (fallbackName ? Deno.env.get(fallbackName) : "") || "";
  if (!raw) return "";
  try {
    const parsed = JSON.parse(raw);
    if (typeof parsed === "string") return parsed;
    if (parsed && typeof parsed === "object") {
      return String(parsed.default || parsed.secret || parsed.service_role || Object.values(parsed)[0] || "");
    }
  } catch {}
  return raw;
}

const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
const serviceKey = keyFromEnv("SUPABASE_SECRET_KEYS", "SUPABASE_SERVICE_ROLE_KEY");

const admin=createClient(supabaseUrl,serviceKey,{auth:{persistSession:false,autoRefreshToken:false}});
function json(body:unknown,status=200){return Response.json(body,{status})}
function toBase64Url(value: Uint8Array): string {
  let binary = "";
  for (const byte of value) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function pemBytes(pem: string): Uint8Array {
  const body = pem.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, "");
  return Uint8Array.from(atob(body), char => char.charCodeAt(0));
}

async function googleAccessToken(account: Record<string, string>): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = toBase64Url(encoder.encode(JSON.stringify({ alg: "RS256", typ: "JWT" })));
  const claim = toBase64Url(encoder.encode(JSON.stringify({
    iss: account.client_email,
    scope: "https://www.googleapis.com/auth/firebase.messaging",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  })));
  const unsigned = header + "." + claim;
  const key = await crypto.subtle.importKey("pkcs8", pemBytes(account.private_key), {
    name: "RSASSA-PKCS1-v1_5", hash: "SHA-256",
  }, false, ["sign"]);
  const signature = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, encoder.encode(unsigned)));
  const assertion = unsigned + "." + toBase64Url(signature);
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    signal: AbortSignal.timeout(6000),
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  const data = await response.json();
  if (!response.ok || !data.access_token) throw new Error("Google OAuth token exchange failed");
  return data.access_token as string;
}



const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
type Row={job_id:string;lease_id:string;sender_name:string;topic:string;tokens:string[]};
async function send(row:Row,token:string,project:string,access:string){
 if(!/^[-_:A-Za-z0-9]{40,4096}$/.test(token))return true;
 try{
  const result=await fetch('https://fcm.googleapis.com/v1/projects/'+project+'/messages:send',{
   method:'POST',signal:AbortSignal.timeout(6000),
   headers:{authorization:'Bearer '+access,'content-type':'application/json'},
   body:JSON.stringify({message:{token,data:{to:row.topic,from:row.sender_name,type:'msg',
    cid:row.job_id,ts:String(Date.now()),video:'0'},android:{priority:'HIGH',ttl:'300s'}}})
  });
  if(result.ok)return true;
  const e=await result.json().catch(()=>null);
  return !!e?.error?.details?.some((d:{errorCode?:string})=>d.errorCode==='UNREGISTERED');
 }catch{return false}
}
Deno.serve(async(req:Request)=>{
 const nonce=req.headers.get('x-arev-scheduler-nonce')||'';
 if(req.method!=='POST'||!uuid.test(nonce))return json({error:'not authorized'},401);
 try{
  const {data,error}=await admin.rpc('arev_delayed_claim_push_once_v1',{p_nonce:nonce});
  if(error)return json({error:'claim failed'},503);
  if(!Array.isArray(data))return json({error:'not authorized'},401);
  if(!data.length)return json({jobs:0});
  const a=JSON.parse(Deno.env.get('FCM_SERVICE_ACCOUNT_NEW')||'{}');
  if(!/^[a-z0-9-]{5,60}$/.test(a.project_id)||!a.client_email||!a.private_key)return json({error:'unconfigured'},503);
  const access=await googleAccessToken(a);
  let jobs=0;
  // Bound the number of simultaneous provider calls across distinct messages.
  for(const row of (data||[]) as Row[]){
   if(!uuid.test(row.job_id)||!uuid.test(row.lease_id)||!/^pfn_[a-f0-9]{32}$/.test(row.topic)
    ||!/^[a-z0-9_]{3,20}$/.test(row.sender_name)||!Array.isArray(row.tokens)||row.tokens.length>6)continue;
   const results=await Promise.all(row.tokens.map(token=>send(row,token,a.project_id,access)));
   const {error:finishError}=await admin.rpc('arev_delayed_finish_push_v1',{p_id:row.job_id,p_lease:row.lease_id,p_finished:results.every(Boolean)});
   if(!finishError&&results.every(Boolean))jobs++;
  }
  return json({jobs});
 }catch{return json({error:'push unavailable'},503)}
});
