import { createClient } from "jsr:@supabase/supabase-js@2";
import { createLimiter, laneFor } from "./limiter.mjs";

const raw = Deno.env.get("SUPABASE_SECRET_KEYS")!;
let serviceKey: string;
try {
  const p = JSON.parse(raw);
  serviceKey = typeof p === "string" ? p : (p.default ?? p.secret ?? p.service_role ?? Object.values(p)[0]) as string;
} catch { serviceKey = raw; }
const supabase = createClient(Deno.env.get("SUPABASE_URL")!, serviceKey);
const limiter = createLimiter();
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "apikey, content-type, authorization, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Expose-Headers": "Retry-After, X-Relay-Scope",
};
const json = (o: unknown, status = 200, headers: Record<string,string> = {}) =>
  new Response(JSON.stringify(o), { status, headers: {...cors,"Content-Type":"application/json",...headers} });
const TOPIC = /^[A-Za-z0-9_\-]{1,120}$/;
const MAX_MSG = 1_000_000;
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, {headers:cors});
  if (req.method !== "POST") return json({error:"method"},405);
  let ticket;
  let status=500;
  try {
    const b=await req.json();
    if (!b || typeof b!=="object") return json({error:"action"},400);
    if (b.action==="post") {
      if (!Array.isArray(b.rows)||b.rows.length<1||b.rows.length>8) return json({error:"rows"},400);
      for(const r of b.rows){
        if(!r||typeof r.topic!=="string"||!TOPIC.test(r.topic)||typeof r.msg!=="string"||!r.msg.length||r.msg.length>MAX_MSG)
          return json({error:"bad row"},400);
      }
    } else if (b.action==="get") {
      if(typeof b.topic!=="string"||!TOPIC.test(b.topic))return json({error:"topic"},400);
    } else return json({error:"action"},400);
    // Hosted gateway supplies this value. Never use an arbitrary client ID/topic
    // as the sole rate limit key; the worker-wide ceiling still applies.
    const ip=req.headers.get("x-real-ip")?.trim()||"";
    const key=/^[0-9a-fA-F:.]{3,64}$/.test(ip)?ip:null;
    ticket=limiter.admit(laneFor(b),key);
    if(!ticket.ok)return json({error:"relay busy"},429,{"Retry-After":String(ticket.retryAfter),"X-Relay-Scope":ticket.scope});
    if (b.action==="post") {
      const {error}=await supabase.from("relay").insert(b.rows.map((r:{topic:string,msg:string})=>({topic:r.topic,msg:r.msg})));
      if(error)return json({error:error.message},500);
      status=200; return json({ok:true});
    }
    const since=Number(b.since)||0;
    const limit=Math.min(Math.max(Number(b.limit)||100,1),500);
    let q=supabase.from("relay").select("id,msg,at").eq("topic",b.topic);
    if(since)q=q.gt("id",since);
    q=b.last?q.order("id",{ascending:false}).limit(1):q.order("id",{ascending:true}).limit(limit);
    const {data,error}=await q;
    if(error)return json({error:error.message},500);
    status=200;return json(data);
  } catch(e) {return json({error:String((e as Error).message)},500)}
  finally {if(ticket?.ok)ticket.finish(status)}
});
