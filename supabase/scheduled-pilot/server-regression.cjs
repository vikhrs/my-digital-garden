const {chromium}=require('/opt/codex/cua_node/lib/node_modules/playwright-core');
const fs=require('node:fs/promises'),assert=require('node:assert/strict'),path=require('node:path');
const root=process.env.AREV_PACKAGED||path.join(__dirname,'packaged/assets/www');
const A='6dc672b4-a2ee-43c5-b3c6-c0e9ddc5f9c5',B='349ad96b-bffc-438e-ad3c-5145a8c503e7';
const mime={'.html':'text/html','.js':'application/javascript','.css':'text/css','.png':'image/png','.jpg':'image/jpeg'};
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 let uploaded,blobPath,owns=true;
 function setup(ctx){
  return ctx.route('**/*',async r=>{
   const u=new URL(r.request().url());
   if(u.hostname==='127.0.0.1'){
    const f=path.resolve(root,'.'+u.pathname);
    if(!f.startsWith(root+'/'))return r.abort();
    try{return r.fulfill({body:await fs.readFile(f),contentType:mime[path.extname(f)]||'application/octet-stream'})}catch{return r.abort()}
   }
   if(u.hostname==='sokswjqgtrovluexsokq.supabase.co'&&u.pathname.startsWith('/storage/v1/object/')){
    const req=r.request(),parts=u.pathname.split('/');
    assert.ok(req.headers().authorization?.startsWith('Bearer fixture-'));
    if(req.method()==='POST'){assert.equal(req.headers()['x-upsert'],'false');blobPath=parts.slice(-2).join('/');uploaded=req.postDataBuffer();return r.fulfill({status:200,json:{ok:true}})}
    if(req.method()==='GET'){assert.equal(parts.slice(-2).join('/'),blobPath);return r.fulfill({status:owns?200:403,body:owns?uploaded:'denied'})}
   }
   return r.abort();
  })
 }
 try{
  const c=await browser.newContext({viewport:{width:393,height:873},isMobile:true,hasTouch:true,serviceWorkers:'block'});await setup(c);
  const p=await c.newPage(),errors=[];p.setDefaultTimeout(7500);p.on('pageerror',e=>errors.push(e.message));
  await p.goto('http://127.0.0.1/index.html',{waitUntil:'domcontentloaded'});
  await p.waitForFunction(()=>!document.documentElement.classList.contains('arev-boot'));
  await p.evaluate(async ({A,B})=>{
   window.qa={ids:{qa_owner:A,qa_peer:B},store:new Map(),calls:[],drop:false,hold:false,allowOther:false};
   me='qa_owner';lang='en';localStorage.psMe=me;
   window.qa.chat=ckey(me,'qa_peer');
   saveUsers({qa_owner:{hash:'fixture',ruid:'fixture-owner',nick:'QA owner',publicId:A,publicName:'qa_owner'},
              qa_peer:{hash:'peer:',peer:true,nick:'QA peer',ruid:'fixture-peer',publicId:B,publicName:'qa_peer'}});
   saveIdx([qa.chat]);$('#auth').style.display='none';$('#app').style.display='flex';
   flushRelay=()=>qa.calls.push(['legacy-flush']);adBump=()=>{};adAutoDump=async()=>{};pub=async()=>{};pubX=()=>{};pull=async()=>{};
   await famInit('arevchat-public-v1');DEVK=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
   const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
   const signature=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify']);
   chatKey=async()=>key;IDSIG=signature.privateKey;verifyKey=async()=>signature.publicKey;
   window.arevAccount={...window.arevAccount,uuid:v=>/^[0-9a-f-]{36}$/.test(v),profile:async u=>({state:'ok',id:qa.ids[u]})};
   const rpc=async(name,body)=>{
    qa.calls.push([name,structuredClone(body)]);
    if(name.includes('reserve_media'))return {data:body.p_sender+'/'+body.p_id+'.bin'};
    if(name.includes('queue')){
     if(qa.hold)await new Promise(r=>qa.resume=r);
     if(!qa.store.has(body.p_id))qa.store.set(body.p_id,'waiting');
     if(qa.drop)return {error:{message:'timed out after server write'}};
     return {data:qa.store.get(body.p_id)}
    }
    if(name.includes('cancel')){
     if(qa.store.get(body.p_id)!=='delivered')qa.store.set(body.p_id,'cancelled');
     return {data:qa.store.get(body.p_id)}
    }
    return {data:qa.store.get(body.p_id)||'missing'}
   };
   getSupabase=()=>({rpc:(...args)=>({abortSignal:()=>rpc(...args)}),auth:{
    getUser:async()=>({data:{user:{id:qa.ids[me]}}}),getSession:async()=>({data:{session:{user:{id:qa.ids[me]},access_token:'fixture-'+me}}})
   }});
   qa.open=kind=>{closeSheet();openChat(qa.chat);schedOpenKind(kind)};
  },{A,B});
  await p.evaluate(()=>{qa.open('text');qa.drop=true});
  await p.locator('#schedText').fill('scheduled test cleartext');
  await p.locator('#schedGo').click();
  await p.waitForFunction(()=>schedList()[0]?.serverState==='uncertain'&&!serverSchedOps.size);
  assert.deepEqual(await p.evaluate(()=>{const s=schedList()[0];return [s.server,s.kind,qa.store.get(s.id),s.ticket.p_sealed.includes(s.text),msgs(s.chat).some(x=>x.id===s.id)]}),[1,'text','waiting',false,false]);
  await p.evaluate(async()=>{qa.drop=false;await serverSchedAction(schedList()[0].id,'queue')});
  assert.equal(await p.evaluate(()=>schedList()[0].serverState),'waiting');
  assert.equal(await p.evaluate(()=>{const [a,b]=qa.calls.filter(x=>x[0]==='arev_delayed_queue_v1');return JSON.stringify(a[1])===JSON.stringify(b[1])}),true);
  assert.equal(await p.evaluate(async()=>{
   const s=schedList()[0],a=schedList();a[0].when=Date.now()-400;saveSchedList(a);
   await checkSched();return msgs(s.chat).some(x=>x.id===s.id)||qa.calls.some(x=>x[0]==='legacy-flush')
  }),false);
  await p.evaluate(async()=>{await serverSchedAction(schedList()[0].id,'cancel')});
  assert.equal(await p.evaluate(()=>schedList()[0].serverState),'cancelled');
  await p.evaluate(()=>{qa.open('file');const f=new File([new Uint8Array([0,5,1,127,255])],'fixture.pdf',{type:'application/pdf'});schedAtt.file={file:f,url:''}});
  await p.locator('#schedGo').click();
  await p.waitForFunction(()=>schedList().some(s=>s.kind==='file'&&s.serverState==='waiting'));
  assert.ok(uploaded);assert.equal(uploaded.length,33);assert.notDeepEqual([...uploaded.subarray(12,17)],[0,5,1,127,255]);
  const recovered=await p.evaluate(async()=>{
   const s=schedList().find(s=>s.kind==='file'),m=await unseal(s.ticket.p_sealed);
   assertLocal(!m.fbk&&m.kind==='file'&&m.name==='fixture.pdf');
   const url='asd:'+s.ticket.p_sender+'/'+s.id+'.bin';
   const forged=await arevSchedMediaValid({...m,name:'wrong'},url);
   const valid=await arevSchedMediaValid(m,url);
   me='qa_peer';
   const response=await sbFileFetch(url),clear=await guardDecryptMedia(new Uint8Array(await response.arrayBuffer()),m,'qa_owner');
   return [valid,forged,[...new Uint8Array(clear)]];
   function assertLocal(x){if(!x)throw Error('wrong sealed file metadata')}
  });
  assert.deepEqual(recovered,[true,false,[0,5,1,127,255]]);
  const remaining=await p.evaluate(()=>schedList().length);
  assert.equal(remaining,0);
  assert.deepEqual(errors,[]);
  console.log('PASS packaged UI: ambiguous enqueue, exact retry without duplicates or local dispatch, server cancellation, private encrypted upload, authenticated download and verified exact bytes in recipient context');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
