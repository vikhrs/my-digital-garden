const ORIGIN = "https://vikhrs.github.io";
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const USER = /^[a-z0-9_]{3,20}$/;
const CID = /^[-_.:A-Za-z0-9]{1,100}$/;
const TOPIC = /^pfn_[a-f0-9]{32}$/;
const SECRET = /^[-_A-Za-z0-9]{43}$/;
const TOKEN = /^[-_:A-Za-z0-9]{40,4096}$/;
const OUT = new Set(["call","missed","cancel"]);
const IN = new Set(["answered","declined"]);

export function makeWebCalls({admin,sha,account,access,fcm,json,limit=()=>true}) {
  const table = "arev_web_call_subscriptions";
  const topicOf = async (family,user) => "pfn_"+(await sha("arevchat-notify:"+family+":"+user)).slice(0,32);
  async function session(req, username) {
    const jwt = /^Bearer ([-._A-Za-z0-9]{50,4096})$/i.exec(req.headers.get("Authorization")||"")?.[1];
    if (!jwt || !USER.test(username)) return null;
    const {data:auth,error} = await admin.auth.getUser(jwt);
    if (error || !UUID.test(auth?.user?.id||"")) return null;
    let login;
    try {login=JSON.parse(atob(jwt.split(".")[1].replace(/-/g,"+").replace(/_/g,"/"))).session_id;} catch {return null;}
    if (!UUID.test(login||"")) return null;
    const {data:active,error:e}=await admin.rpc("arev_web_call_session",{p_owner:auth.user.id,p_login:login});
    if (e || active!==true) return null;
    const p = await activeProfile(username,auth.user.id);
    return p ? {...p,login} : null;
  }
  async function activeProfile(name,id) {
    if (!USER.test(name)) return null;
    let q = admin.from("profiles").select("id,username,family_code,is_banned").eq("username",name);
    if (id) q=q.eq("id",id);
    const {data,error}=await q.maybeSingle();
    if (error || !UUID.test(data?.id||"") || data.is_banned===true) return null;
    return {id:data.id,user:data.username,family:String(data.family_code||"")};
  }
  async function deliver(family,{to,from,cid,type,video}, expectedId) {
    if (!TOPIC.test(to)||!USER.test(from)||!CID.test(cid)||(!OUT.has(type)&&!IN.has(type))) return 0;
    const {data,error}=await admin.rpc("arev_web_call_targets",{p_topic:to,p_family:family,p_fhash:await sha(family)});
    if (error || !Array.isArray(data)) throw Error("web_lookup_failed");
    const rows=data.filter(r=>!expectedId||expectedId===r.owner_id);
    if (!rows.length) return 0;
    const a=account();if(!a)throw Error("web_firebase_unconfigured");
    const {data:advance,error:db}=await admin.rpc("arev_web_call_transition",{p_caller:from,p_target:to,p_cid:cid,p_state:type});
    if(db)throw Error("web_event_failed");
    if(advance!==true)return 0;
    const oauth=await access(a),ttl=type==="call"?"45":type==="missed"?"3600":"90",ts=String(Date.now());
    const sent=await Promise.all(rows.map(async r=>{
      try {
        const res=await fcm(oauth,{
          token:r.token,data:{scope:"arev-web-call-v1",type,from,cid,video:video?"1":"0",ts,binding:r.binding,recipient:r.owner_id},
          webpush:{headers:{TTL:ttl,Urgency:type==="call"?"high":"normal"}}
        });
        if (res.ok) return true;
        const err=await res.json().catch(()=>null);
        if (err?.error?.details?.some(x=>x.errorCode==="UNREGISTERED"))
          await admin.from(table).delete().eq("binding",r.binding).eq("token",r.token);
      } catch {}
      return false;
    }));
    const ok=sent.filter(Boolean).length;
    console.log("arevchat_web_fcm",type,rows.length,ok);
    return ok;
  }
  async function request(req,b) {
    if (req.headers.get("Origin")!==ORIGIN) return json({error:"invalid_origin"},403);
    const action=String(b.action||"");
    if (action==="forget") {
      if(!UUID.test(b.binding||"")||!SECRET.test(b.forget||""))return json({error:"invalid_binding"},400);
      const {error}=await admin.from(table).delete().eq("binding",b.binding).eq("forget_hash",await sha(b.forget));
      return error?json({error:"web_storage_failed"},503):json({ok:true});
    }
    if (!["bind","send","finish","verify"].includes(action))return json({error:"unknown_web_action"},400);
    const from=String(b.from||"");
    const p=await session(req,from);
    if(!p)return json({error:"verified_web_session_required"},401);
    if(!limit("web:"+p.id))return json({error:"rate_limited"},429);
    if(action==="verify")return json({ok:true,owner:p.id});
    if(action==="bind"){
      if(!UUID.test(b.binding||"")||!SECRET.test(b.forget||"")||!TOKEN.test(b.token||"")||!account())
        return json({error:"invalid_web_registration"},400);
      const now=Date.now(),hash=await sha(b.forget);
      // A renewal must prove possession of both the original revocation secret and the same account.
      const prior=await admin.from(table).select("owner_id,forget_hash").eq("binding",b.binding).maybeSingle();
      if (prior.error)return json({error:"web_storage_failed"},503);
      if (prior.data&&(prior.data.owner_id!==p.id||prior.data.forget_hash!==hash))return json({error:"invalid_binding"},409);
      if(!prior.data){
        const {data:other,error}=await admin.from(table).select("binding").eq("owner_id",p.id)
          .gt("expires_at",new Date(now).toISOString()).limit(12);
        if(error)return json({error:"web_storage_failed"},503);
        if(other?.length>=12)return json({error:"too_many_browsers"},429);
      }
      const row={binding:b.binding,owner_id:p.id,login_id:p.login,username:p.user,family_hash:await sha(p.family),
        topic:await topicOf(p.family,p.user),token:b.token,forget_hash:hash,
        updated_at:new Date(now).toISOString(),expires_at:new Date(now+14*86400000).toISOString()};
      const q=admin.from(table);
      const {error}=prior.data ? await q.update(row).eq("binding",b.binding).eq("owner_id",p.id).eq("forget_hash",hash)
        : await q.insert(row);
      if(error)return json({error:"web_storage_failed"},503);
      return json({ok:true,owner:p.id});
    }
    const other=String(b.peer||""),cid=String(b.cid||""),type=String(b.type||"");
    if(!USER.test(other)||other===p.user||!CID.test(cid)||(action==="send"?!OUT.has(type):!IN.has(type)))
      return json({error:"invalid_web_event"},400);
    const peer=await activeProfile(other);
    // Avoid giving the caller a delivery/account oracle.
    if(!peer||peer.family!==p.family)return json({ok:true});
    if(action==="send")await deliver(p.family,{to:await topicOf(p.family,peer.user),from:p.user,cid,type,video:b.video===true},peer.id);
    else await deliver(p.family,{to:await topicOf(p.family,p.user),from:peer.user,cid,type,video:b.video===true},p.id);
    return json({ok:true});
  }
  return {deliver,request};
}
