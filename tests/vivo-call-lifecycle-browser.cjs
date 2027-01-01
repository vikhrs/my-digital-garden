'use strict';
const assert=require('node:assert/strict'),http=require('node:http'),path=require('node:path'),fs=require('node:fs/promises'),{chromium}=require('playwright'),fixture=require('./vivo-contract-v6.cjs');
(async()=>{const identities=[['11111111-1111-4111-8111-111111111111','alice'],['22222222-2222-4222-8222-222222222222','bobby']],f=fixture(identities),base=path.resolve(__dirname,'..'),stats=[];let browser;
const srv=http.createServer(async(req,res)=>{try{
 const u=new URL(req.url,'http://127.0.0.1');
 if(u.pathname.startsWith('/fixture/v6/')){
  const endpoint=u.pathname.slice(8),list=f.routes.get(req.method+' '+endpoint);if(!list){res.writeHead(404);res.end();return}
  const chunks=[];for await(const c of req)chunks.push(c);
  const user=req.headers['x-fixture-user'];req.arevUser=user?{id:user,name:user,email:user+'@test.invalid'}:null;req.body=chunks.length?JSON.parse(Buffer.concat(chunks)):{};
  res.status=function(n){this.statusCode=n;return this};res.set=function(k,v){this.setHeader(k,v);return this};res.json=function(x){this.setHeader('content-type','application/json');this.end(JSON.stringify(x));return this};res.sendStatus=function(n){this.statusCode=n;this.end();return this};stats.push({user,endpoint,time:Date.now()});let i=0;const next=()=>list[i++]?.(req,res,next);next();return;
 }
 const file=path.resolve(base,u.pathname==='/'?'index.html':u.pathname.slice(1));if(!file.startsWith(base+path.sep)){res.writeHead(404);res.end();return}
 const data=await fs.readFile(file);res.setHeader('content-type',file.endsWith('.html')?'text/html; charset=utf-8':file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'application/octet-stream');res.end(data)
 }catch(e){if(!res.headersSent)res.writeHead(404);res.end()}});
 await new Promise(r=>srv.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+srv.address().port;
 try{browser=await chromium.launch({executablePath:process.env.AREV_CHROMIUM_PATH||'/tmp/chromium',headless:true,args:['--no-sandbox','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--disable-features=WebRtcHideLocalIpsWithMdns','--allow-loopback-in-peer-connection']});const pages={};
 for(const [id,username] of identities){const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'}),page=await context.newPage();pages[username]=page;page.on('pageerror',e=>console.log('PAGE ERROR '+username+': '+e.message));await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());await page.goto(origin+'/');await page.waitForFunction(()=>window.AreVOriginalBindings&&window.AreVOriginalTransport&&typeof go==='function');await page.evaluate(async({id,username})=>{const pair=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']),deviceToken=btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,''),request=async(p,b,t,options={})=>{const r=await fetch('/fixture'+p,{method:b===undefined?'GET':'POST',headers:{'x-fixture-user':id,...(t?{'x-arev-device':t}:{}),...(b===undefined?{}:{'content-type':'application/json'})},...(b===undefined?{}:{body:JSON.stringify(b)}),signal:options.signal,keepalive:options.keepalive===true});if(!r.ok)throw Object.assign(Error('HTTP '+r.status),{status:r.status,httpStatus:r.status});return r.status===204?null:await r.json()};const pub=await crypto.subtle.exportKey('jwk',pair.publicKey);sessionStorage.setItem('fixtureIdentity',JSON.stringify({id,username,publicKey:pub,privateKey:await crypto.subtle.exportKey('jwk',pair.privateKey),deviceToken}));await request('/v6/device/first',{publicKey:pub,deviceId:crypto.randomUUID(),deviceToken,label:'Browser fixture'});const profile={id,username},store=new Map(),api=window.AreVOriginalTransport.open({profile,identity:{privateKey:pair.privateKey,publicKey:pub,device:{token:deviceToken}},request,store:{get:k=>store.get(k),put:(k,v)=>store.set(k,v)}});window.fixtureTransport=api;await window.AreVOriginalBindings.enter({profile,transport:api,store:{get:k=>store.get(k),put:(k,v)=>store.set(k,v)}})},{id,username});}
 const a=pages.alice,b=pages.bobby;
 for(const [p,own,other] of [[a,'alice','bobby'],[b,'bobby','alice']])await p.evaluate(async({own,other})=>{const peer=await fixtureTransport.lookup(other),db=users();db[other]={peer:true,hash:'peer:',publicId:peer.id,publicName:other,nick:other,t:Date.now()};saveUsers(db);openChat(ckey(own,other));window.__arevOriginalIce=[]},{own,other});
 await new Promise(r=>setTimeout(r,150));assert(stats.some(x=>x.endpoint==='/v6/messages/wait-chat'));assert(stats.some(x=>x.endpoint==='/v6/messages/wait-call'));assert(!stats.some(x=>x.endpoint==='/v6/messages/poll'));

 // Simulate a brief offline transition while a previously authorized last-seen
 // value is cached. The header must retain the known time, not an online dot.
 const shown=await a.evaluate(()=>{const db=users();Object.assign(db.bobby,{vivoSeen:Date.now()-60000,vivoSeenChecked:Date.now(),vivoOnline:true});saveUsers(db);const wasOffline=window.__arevOriginalOffline;window.__arevOriginalOffline=true;chatState();const offline=$('#onl').textContent;window.__arevOriginalOffline=wasOffline;chatState();return offline});
 assert(shown.trim()&&!shown.startsWith('●'),shown);
 await a.evaluate(()=>{window.__savedFetch=window.fetch;window.__revisionChecks=0;window.fetch=(input,opts={})=>{if(opts.method==='HEAD'){window.__revisionChecks++;return Promise.resolve(new Response(null,{status:200,headers:{etag:'different-revision-'+window.__revisionChecks}}))}return window.__savedFetch(input,opts)}});
 await a.evaluate(()=>startCall(false));await b.waitForFunction(()=>pendingCall?.u==='alice',{},{timeout:10000});
 const orig=await a.evaluate(()=>performance.timeOrigin);
 await a.waitForTimeout(6200);assert.equal(await a.evaluate(()=>window.__revisionChecks),0);
 assert.equal(await a.evaluate(()=>performance.timeOrigin),orig);assert(await a.evaluate(()=>!!call));
 // The picker applies the selected route without a form submission or reload.
 await a.evaluate(()=>{const rv=$('#rv');Object.defineProperty(rv,'sinkId',{value:'',writable:true,configurable:true});rv.setSinkId=async function(id){this.sinkId=id};call.webOutputs=new Map([['fixture-speaker',{label:'Speaker'}]]);openAudioCallOutput(call)});
 await a.locator('#callOutputSelect').selectOption('fixture-speaker');await a.waitForFunction(()=>$('#rv').sinkId==='fixture-speaker');await a.locator('#callOutputClose').click();assert.equal(await a.evaluate(()=>performance.timeOrigin),orig);
 await a.evaluate(()=>{window.fetch=window.__savedFetch});
 await b.evaluate(()=>declineCall());await a.waitForFunction(()=>!call&&$('#arevCallOutcome')?.open,{},{timeout:5000});assert.equal(await a.locator('#arevCallOutcome').getAttribute('data-kind'),'declined');await a.locator('#arevCallOutcome button').click();
 for(const l of ['ru','en','hy','el','ar'])for(const kind of ['declined','busy','no_answer','connection']){await a.evaluate(({l,kind})=>{lang=l;arevShowCallOutcome({u:'bobby'},kind)},{l,kind});assert(await a.locator('#arevCallOutcome').isVisible());assert.equal(await a.locator('#arevCallOutcome').getAttribute('data-kind'),kind);await a.locator('#arevCallOutcome button').click()}
 await a.setViewportSize({width:1024,height:1366});
 await a.evaluate(()=>startCall(true));await b.waitForFunction(()=>pendingCall?.video===true,{},{timeout:10000});
 await a.waitForFunction(()=>$('#lv').videoWidth>0&&$('#lv').style.visibility==='visible',{},{timeout:10000});
 const rect=await a.evaluate(()=>{const v=$('#lv'),f=$('#arevSelfPreview'),z=f.getBoundingClientRect();return {w:z.width,h:z.height,fit:getComputedStyle(v).objectFit,border:getComputedStyle(v).borderTopWidth,ratio:v.videoWidth/v.videoHeight}});
 assert(rect.w>=116&&rect.h>0&&rect.fit==='cover'&&rect.border==='0px'&&Math.abs(rect.w/rect.h-rect.ratio)<.15,JSON.stringify(rect));
 await b.evaluate(()=>acceptCall());await Promise.all([a.waitForFunction(()=>call?.remoteSet===true,{},{timeout:15000}),b.waitForFunction(()=>call?.remoteSet===true,{},{timeout:15000})]);
 const connected=await Promise.all([a,b].map(p=>p.waitForFunction(()=>call?.pc?.connectionState==='connected',{},{timeout:8000}).then(()=>true,()=>false)));
 const diagnostics=await Promise.all([a,b].map(p=>p.evaluate(async()=>{const pc=call?.pc;if(!pc)return null;const reports=[...(await pc.getStats()).values()];return {connection:pc.connectionState,ice:pc.iceConnectionState,gather:pc.iceGatheringState,local:reports.filter(x=>x.type==='local-candidate').length,remote:reports.filter(x=>x.type==='remote-candidate').length}})));console.log('Video peer connection in cloud fixture:',connected,diagnostics);
 // Reenter using the exact same synthetic account/device after a real reload.
 const reenter=async p=>{await p.waitForFunction(()=>window.AreVOriginalBindings&&window.AreVOriginalTransport&&typeof go==='function');await p.evaluate(async()=>{const {id,username,publicKey,privateKey:raw,deviceToken}=JSON.parse(sessionStorage.fixtureIdentity),privateKey=await crypto.subtle.importKey('jwk',raw,{name:'ECDH',namedCurve:'P-256'},false,['deriveBits']),request=async(p,b,t,options={})=>{const r=await fetch('/fixture'+p,{method:b===undefined?'GET':'POST',headers:{'x-fixture-user':id,...(t?{'x-arev-device':t}:{}),...(b===undefined?{}:{'content-type':'application/json'})},...(b===undefined?{}:{body:JSON.stringify(b)}),signal:options.signal,keepalive:options.keepalive===true});if(!r.ok)throw Object.assign(Error('HTTP '+r.status),{status:r.status,httpStatus:r.status});return r.status===204?null:await r.json()};const profile={id,username},store=new Map(),api=window.AreVOriginalTransport.open({profile,identity:{privateKey,publicKey,device:{token:deviceToken}},request,store:{get:k=>store.get(k),put:(k,v)=>store.set(k,v)}});window.fixtureTransport=api;await window.AreVOriginalBindings.enter({profile,transport:api,store:{get:k=>store.get(k),put:(k,v)=>store.set(k,v)}});window.__arevOriginalIce=[];void window.arevFlushInterruptedCall()})};
 // The cloud restricts ICE. Enter the established branch explicitly for this lifecycle-only assertion.
 await Promise.all([a,b].map(p=>p.evaluate(()=>onCallUp(call))));
 const cid=await a.evaluate(()=>call.cid);
 assert(await a.evaluate(()=>call.resumePeer));assert(await b.evaluate(()=>call.resumePeer));
 await a.evaluate(()=>{toggleMute();toggleCam()});
 await a.waitForFunction(()=>call?.lifeKind==='resume-wait',{},{timeout:8000});
 const start=Date.now();await a.reload({waitUntil:'domcontentloaded'});await reenter(a);
 await Promise.all([a,b].map(p=>p.waitForFunction(id=>call?.cid===id&&!!call.g&&call.remoteSet===true&&!pendingCall,cid,{timeout:12000})));
 const sa=await a.evaluate(()=>({g:call.g,muted:localStream.getAudioTracks().every(x=>!x.enabled),camOff:localStream.getVideoTracks().every(x=>!x.enabled),label:$('#cSt').textContent})),sb=await b.evaluate(()=>({g:call.g,label:$('#cSt').textContent}));
 assert.equal(sa.g,sb.g);assert(sa.muted&&sa.camOff);assert(Date.now()-start<15000);
 console.log('Reload negotiated new SDP, same call, mute retained:',Date.now()-start,sa,sb);
 // The cloud browser does not expose real ICE candidates. Exercise the connected
 // callback explicitly, independent of actual SDP exchange verified above.
 await Promise.all([a,b].map(p=>p.evaluate(()=>{onCallUp(call);if(call.resuming)throw Error('Recovery state not cleared')})));
 // Reverse direction: reload the original recipient, same call ID, new generation.
 await b.reload({waitUntil:'domcontentloaded'});await reenter(b);
 await Promise.all([a,b].map(p=>p.waitForFunction(({cid,g})=>call?.cid===cid&&call.g&&call.g!==g&&call.remoteSet===true&&!pendingCall,{cid,g:sa.g},{timeout:12000})));
 await Promise.all([a,b].map(p=>p.evaluate(()=>onCallUp(call))));
 const g2=await a.evaluate(()=>call.g);
 // Both reload before either can respond; generation ordering must converge, not ring again.
 await Promise.all([a,b].map(p=>p.reload({waitUntil:'domcontentloaded'})));await Promise.all([a,b].map(reenter));
 await Promise.all([a,b].map(p=>p.waitForFunction(({cid,g})=>call?.cid===cid&&call.g&&call.g!==g&&call.remoteSet===true&&!pendingCall,{cid,g:g2},{timeout:12000})));
 assert.equal(await a.evaluate(()=>call.g),await b.evaluate(()=>call.g));
 console.log('PASS simultaneous reload converges');
 // Explicit hangup is final even while reconnecting (no synthetic connected callback).
 await b.evaluate(()=>endCall());await a.waitForFunction(()=>!call,{},{timeout:5000});
 assert.equal(await b.evaluate(()=>!!call),false);
 // A ringing unanswered call must still terminate when the caller reloads.
 await a.evaluate(()=>{openChat(ckey(me,'bobby'));return startCall(false)});await b.waitForFunction(()=>pendingCall?.u==='alice',{},{timeout:10000});
 await a.waitForFunction(()=>call?.lifeKind==='end',{},{timeout:8000});
 await a.reload({waitUntil:'domcontentloaded'});await reenter(a);await b.waitForFunction(()=>!pendingCall,{},{timeout:7000});assert.equal(await a.evaluate(()=>!!call),false);
 // Loss without return: a real timeout, bounded at 15 seconds, no immortal call.
 await a.evaluate(()=>{openChat(ckey(me,'bobby'));return startCall(false)});await b.waitForFunction(()=>pendingCall?.u==='alice',{},{timeout:10000});await b.evaluate(()=>acceptCall());
 await Promise.all([a,b].map(p=>p.waitForFunction(()=>call?.remoteSet===true,{},{timeout:10000})));
 await Promise.all([a,b].map(p=>p.evaluate(()=>onCallUp(call))));
 await a.waitForFunction(()=>call?.lifeKind==='resume-wait',{},{timeout:8000});
 const lost=Date.now();await a.reload({waitUntil:'domcontentloaded'});await b.waitForFunction(()=>call?.resuming===true,{},{timeout:7000});
 await b.waitForFunction(()=>!call,{},{timeout:17000});
 assert(Date.now()-lost<19000);await reenter(a);await a.waitForFunction(()=>!call,{},{timeout:5000});
 console.log('PASS timeout when peer never returns:',Date.now()-lost);
 console.log('PASS reload renegotiation in both directions; same call identity, mute/camera, final hangup, ringing call cleanup. Actual RTP not verified if ICE unavailable.');
 }finally{await browser?.close();f.close();srv.closeAllConnections();srv.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
