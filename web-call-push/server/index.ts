import { makeWebCalls } from "./web-calls.mjs";
import { createClient } from "jsr:@supabase/supabase-js@2.49.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const encoder = new TextEncoder();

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
const publishableKey = keyFromEnv("SUPABASE_PUBLISHABLE_KEYS", "SUPABASE_ANON_KEY");
const admin = createClient(supabaseUrl, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

function fromBase64Url(value: string): Uint8Array {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - normalized.length % 4) % 4);
  return Uint8Array.from(atob(padded), char => char.charCodeAt(0));
}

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


const project = "arevchat";
const binHex = (value: ArrayBuffer) => [...new Uint8Array(value)].map(b => b.toString(16).padStart(2, "0")).join("");
const sha = async (value: string) => binHex(await crypto.subtle.digest("SHA-256", encoder.encode(value)));
const fresh = (ts: string) => /^\d{13}$/.test(ts) && Math.abs(Date.now() - Number(ts)) <= 90000;
const clean = (x: unknown, fallback: string, n: number) => String(x || fallback).slice(0, n);
const table = "fcm_tokens_next";
const rates = new Map<string,{ n: number; t: number }>();

function limit(key: string) {
  const now = Date.now(), old = rates.get(key);
  if (rates.size > 2000) for (const [k,v] of rates) if (now-v.t > 60000) rates.delete(k);
  if (!old || now - old.t > 60000) { rates.set(key,{ n:1,t:now }); return true; }
  return ++old.n <= 40;
}
function account() {
  const raw = Deno.env.get("FCM_SERVICE_ACCOUNT_NEW");
  if (!raw) return null;
  try {
    const value = JSON.parse(raw);
    if (value.project_id !== project || !value.private_key || !value.client_email) return null;
    return value as Record<string,string>;
  } catch { return null; }
}
async function fcm(access: string, message: Record<string,unknown>) {
  return await fetch("https://fcm.googleapis.com/v1/projects/"+project+"/messages:send",{
    method:"POST",headers:{Authorization:"Bearer "+access,"Content-Type":"application/json"},
    body:JSON.stringify({message}),
    signal:AbortSignal.timeout(8000)
  });
}
async function auth(body: Record<string,unknown>, signed: Record<string,unknown>) {
  const from = String(body.from || ""), deviceId = String(body.device_id || "");
  const sessionToken = String(body.session_token || ""), pub = String(body.senderPublicKey || "");
  const signature = String(body.signature || "");
  if (!/^[a-zA-Z0-9_\-]{1,64}$/.test(from)||!/^[a-zA-Z0-9_\-]{16,80}$/.test(deviceId)||
      !/^[a-zA-Z0-9_\-]{43}$/.test(sessionToken)||!/^[-_A-Za-z0-9]{87}\.[-_A-Za-z0-9]{87}$/.test(pub)||
      !/^[-_A-Za-z0-9]{86}$/.test(signature)) return null;
  const { data: session, error: sErr } = await admin.from("sessions")
    .select("id,expires_at").eq("token_hash",await sha(sessionToken)).eq("user_id",from)
    .eq("device_id",deviceId).eq("revoked",false).gt("expires_at",new Date().toISOString()).maybeSingle();
  if (sErr || !session) return null;
  const { data: device, error: dErr } = await admin.from("devices").select("public_key")
    .eq("username",from).eq("device_id",deviceId).eq("public_key",pub).maybeSingle();
  if (dErr || !device) return null;
  try {
    const key = await crypto.subtle.importKey("raw",fromBase64Url(pub.split(".")[1]),{name:"ECDSA",namedCurve:"P-256"},false,["verify"]);
    if (!await crypto.subtle.verify({name:"ECDSA",hash:"SHA-256"},key,fromBase64Url(signature),
      encoder.encode(JSON.stringify({v:1,payload:signed})))) return null;
  } catch { return null; }
  const { data: profile, error: pErr } = await admin.from("profiles").select("family_code,is_banned")
    .eq("username",from).maybeSingle();
  if (pErr || !profile || profile.is_banned) return null;
  return {from,deviceId,sessionId:session.id,expires:session.expires_at,family:String(profile.family_code || "")};
}

const topicRe=/^pfn_[a-f0-9]{32}$/;
const replyKey=crypto.subtle.importKey("raw",encoder.encode("arevchat-call-decline-v1:"+serviceKey),
  {name:"HMAC",hash:"SHA-256"},false,["sign","verify"]);
async function makeReply(caller:string,recipient:string,cid:string,family:string) {
  const blob=toBase64Url(encoder.encode(JSON.stringify({caller,recipient,cid,family,expires:Date.now()+55000})));
  return blob+"."+toBase64Url(new Uint8Array(await crypto.subtle.sign("HMAC",await replyKey,encoder.encode(blob))));
}
async function checkReply(ticket:string){
  if(!/^[-_A-Za-z0-9]{32,1000}\.[-_A-Za-z0-9]{43}$/.test(ticket))return null;
  try {
    const [blob,mac]=ticket.split(".");
    if(!await crypto.subtle.verify("HMAC",await replyKey,fromBase64Url(mac),encoder.encode(blob)))return null;
    const t=JSON.parse(new TextDecoder().decode(fromBase64Url(blob)));
    if(!topicRe.test(t.caller)||!topicRe.test(t.recipient)||!/^[-_.:a-zA-Z0-9]{1,100}$/.test(t.cid)||
       !/^[0-9a-f]{64}$/.test(t.family)||!Number.isSafeInteger(t.expires)||t.expires<=Date.now())return null;
    return t as {caller:string,recipient:string,cid:string,family:string,expires:number};
  }catch{return null;}
}
let accessCache:{until:number,promise:Promise<string>}|null=null;
function cachedAccess(a:Record<string,string>) {
  if(accessCache&&accessCache.until>Date.now())return accessCache.promise;
  const promise=googleAccessToken(a).catch(e=>{accessCache=null;throw e;});
  accessCache={until:Date.now()+45*60000,promise};
  return promise;
}
async function deliver(familyHash:string,payload:Record<string,string>){
  const {to,type}=payload;
    const a=account();if(!a)return json({error:"firebase_unconfigured"},503);
    const now=new Date().toISOString();
    const {data:rows,error}=await admin.from(table).select("token,session_id")
      .eq("usr",to).eq("family_hash",familyHash).gt("expires_at",now).limit(20);
    if(error)return json({error:"lookup_failed"},503);
    if(!rows?.length)return json({sent:0});
    const {data:sessions,error:sError}=await admin.from("sessions").select("id")
      .in("id",rows.map(r=>r.session_id)).eq("revoked",false).gt("expires_at",now);
    if(sError)return json({error:"lookup_failed"},503);
    const active=new Set((sessions||[]).map(r=>r.id));
    const targets=rows.filter(r=>active.has(r.session_id));
    if(!targets.length)return json({sent:0});
    const access=await cachedAccess(a);
    const results=await Promise.all(targets.map(async row=>{
      try{
        const result=await fcm(access,{token:row.token,
          data:payload,
          android:{priority:"HIGH",ttl:({msg:"300s",missed:"43200s",call:"45s"} as Record<string,string>)[type]||"90s"}});
        if(result.ok)return true;
        const err=await result.json().catch(()=>null);
        if(err?.error?.details?.some((d:{errorCode?:string})=>d.errorCode==="UNREGISTERED"))
          await admin.from(table).delete().eq("token",row.token);
      }catch{}
      return false;
    }));
    const sent=results.filter(Boolean).length;
    console.log("arevchat_fcm",type,targets.length,sent);
    return json({sent,total:targets.length},sent===0?502:200);
}

const webCalls=makeWebCalls({admin,sha,account,access:cachedAccess,fcm,json,limit});

Deno.serve(async (req:Request) => {
  if(req.method==="OPTIONS")return new Response(null,{headers:corsHeaders});
  if(req.method!=="POST")return json({error:"method_not_allowed"},405);
  try{
    if(!publishableKey || req.headers.get("apikey")!==publishableKey)return json({error:"unauthorized"},401);
    const raw=await req.text();
    if(raw.length>16000)return json({error:"request_too_large"},413);
    const body=JSON.parse(raw) as Record<string,unknown>;
    if(body.scope==="web-call")return await webCalls.request(req,body);
    const action=String(body.action||""), from=String(body.from||""), ts=String(body.ts||"");
    if(action==="decline"){
      const ticket=await checkReply(String(body.ticket||""));
      if(!ticket||!limit("decline:"+ticket.recipient))return json({error:"invalid_reply"},401);
      return await deliver(ticket.family,{to:ticket.caller,type:"declined",cid:ticket.cid,ts:String(Date.now())});
    }
    if(!fresh(ts))return json({error:"stale_request"},400);
    if(action==="register"||action==="unregister"){
      const token=String(body.token||"");
      if(action==="register"&&!/^[-_:A-Za-z0-9]{40,4096}$/.test(token))return json({error:"invalid_registration"},400);
      const signed={action,from,token,ts};
      const identity=await auth(body,signed);if(!identity)return json({error:"device_auth_required"},401);
      if(!limit(identity.deviceId))return json({error:"rate_limited"},429);
      if(action==="unregister"){
        const {error}=await admin.from(table).delete().eq("device_id",identity.deviceId).eq("session_id",identity.sessionId);
        return error?json({error:"unregistration_failed"},503):json({ok:true});
      }
      const usr="pfn_"+(await sha("arevchat-notify:"+identity.family+":"+identity.from)).slice(0,32);
      const {error}=await admin.from(table).upsert({device_id:identity.deviceId,token,usr,
        family_hash:await sha(identity.family),session_id:identity.sessionId,
        expires_at:identity.expires,updated_at:new Date().toISOString()},{onConflict:"device_id"});
      return error?json({error:"registration_failed"},503):json({ok:true,topic:usr});
    }
    if(action!=="send")return json({error:"unknown_action"},400);
    const type=String(body.type||""),to=String(body.to||""),cid=clean(body.cid,"",100);
    if(!["msg","call","cancel","missed"].includes(type)||!/^pfn_[a-f0-9]{32}$/.test(to)||
       (type!=="msg" && !/^[-_.:a-zA-Z0-9]{1,100}$/.test(cid)))return json({error:"invalid_event"},400);
    const signed={action,to,type,title:clean(body.title,"ArevChat",100),message:clean(body.message,"Новое событие",180),
      from,nick:clean(body.nick,"",80),cid,video:body.video?1:0,ts};
    const identity=await auth(body,signed);if(!identity)return json({error:"device_auth_required"},401);
    if(!limit(identity.deviceId))return json({error:"rate_limited"},429);
    const familyHash=await sha(identity.family);
    const caller="pfn_"+(await sha("arevchat-notify:"+identity.family+":"+identity.from)).slice(0,32);
    if(type!=="msg"){
      try{
        // Do not hold up or change the native Android response.
        const job=webCalls.deliver(identity.family,{to,type,from:identity.from,cid,video:!!signed.video})
          .catch(()=>console.warn("arevchat_web_fcm deferred delivery failed"));
        const rt=(globalThis as typeof globalThis & {EdgeRuntime?:{waitUntil:(p:Promise<unknown>)=>void}}).EdgeRuntime;
        rt?.waitUntil(job);
      }catch{}
    }
    const reply=type==="call"?await makeReply(caller,to,cid,familyHash):"";
    return await deliver(familyHash,{to,type,from:signed.from,nick:signed.nick,cid,
      video:signed.video?"1":"0",ts:String(Date.now()),...(reply?{reply}:{})});
  }catch{return json({error:"could_not_process"},500);}
});
