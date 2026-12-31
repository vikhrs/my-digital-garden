'use strict';
const assert=require('node:assert/strict'),http=require('node:http'),path=require('node:path'),fs=require('node:fs/promises'),{chromium}=require('playwright'),fixture=require('./vivo-contract-v6.cjs');
(async()=>{const identities=[['11111111-1111-4111-8111-111111111111','alice'],['22222222-2222-4222-8222-222222222222','bobby']],f=fixture(identities),base=path.resolve(__dirname,'..'),stats=[];let browser,faultUser=null,faults=0;const activeWait=new Map();
const srv=http.createServer(async(req,res)=>{try{
 const u=new URL(req.url,'http://127.0.0.1');
 if(u.pathname.startsWith('/fixture/v6/')){
  const endpoint=u.pathname.slice(8),list=f.routes.get(req.method+' '+endpoint);if(!list){res.writeHead(404);res.end();return}
  const chunks=[];for await(const c of req)chunks.push(c);
  const user=req.headers['x-fixture-user'];if(endpoint==='/v6/messages/wait-call'){activeWait.set(user,res);res.once('close',()=>{if(activeWait.get(user)===res)activeWait.delete(user)})}if(endpoint==='/v6/messages/wait-call'&&user===faultUser&&faults<2){faults++;stats.push({user,endpoint,time:Date.now(),fault:true});req.socket.destroy();return}req.arevUser=user?{id:user,name:user,email:user+'@test.invalid'}:null;req.body=chunks.length?JSON.parse(Buffer.concat(chunks)):{};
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

 for(const p of [a,b])await p.evaluate(()=>{const add=RTCPeerConnection.prototype.addIceCandidate;window.__added=[];RTCPeerConnection.prototype.addIceCandidate=async function(x){const out=await add.call(this,x);window.__added.push({mid:x.sdpMid,index:x.sdpMLineIndex});return out}});
 faultUser=identities[1][0];activeWait.get(faultUser)?.destroy();await new Promise(r=>setTimeout(r,1100));assert(faults>=1,'simulated dropped call wait');
 const sentAt=Date.now();await a.locator('#cIn').fill('Message after dropped call wait');await a.evaluate(()=>sendMsg());await b.waitForFunction(()=>document.querySelector('#ml')?.innerText.includes('Message after dropped call wait'),{},{timeout:3000});console.log('PASS message after call-wait failure',Date.now()-sentAt,'ms on loopback');
 for(const action of ['callA','callV']){const style=await a.locator('[data-act='+action+']').first().evaluate(el=>{el.focus();el.classList.add('arev-pressed');const s=getComputedStyle(el);const info={outline:s.outlineStyle,shadow:s.boxShadow,radius:s.borderRadius,background:s.backgroundColor};el.classList.remove('arev-pressed');return info});assert.equal(style.outline,'none');assert.equal(style.shadow,'none');assert.equal(style.radius,'50%');assert.equal(style.background,'rgba(0, 0, 0, 0)')}
 for(const video of [false,true]){
  // Drop the first actual candidate envelope (as a proxy/device race might).
  for(const p of [a,b])await p.evaluate(()=>{if(!window.fixtureOriginalSendSig)window.fixtureOriginalSendSig=sendSig;window.fixtureDroppedIce=0;sendSig=(u,id,k,d,x)=>{if(k==='ice'&&Array.isArray(d)&&d.some(c=>/4610[12]/.test(c.candidate))&&!window.fixtureDroppedIce){window.fixtureDroppedIce++;return}return window.fixtureOriginalSendSig(u,id,k,d,x)}});
  await a.evaluate(video=>startCall(video),video);
  await b.waitForFunction(()=>pendingCall?.u==='alice',{},{timeout:10000});
  assert(await a.evaluate(()=>/^m=application /m.test(call.pc.localDescription.sdp)),'restore 241 direct peer control channel');
  // Caller candidates arrive even while the callee has not accepted.
  await a.evaluate(()=>{const mid=call.pc.localDescription.sdp.match(/^a=mid:([^\r\n]+)/m)[1];call.pc.onicecandidate({candidate:new RTCIceCandidate({candidate:'candidate:91 1 UDP 2122260223 127.0.0.1 46101 typ host',sdpMid:mid,sdpMLineIndex:0})})});
  await b.waitForFunction(()=>pendingCall?.cq?.some(x=>x.candidate.includes('46101')),{},{timeout:10000});
  await b.evaluate(()=>acceptCall());
  await Promise.all([a,b].map(p=>p.waitForFunction(()=>call?.remoteSet===true,{},{timeout:10000})));
  await b.evaluate(()=>{const mid=call.pc.localDescription.sdp.match(/^a=mid:([^\r\n]+)/m)[1];call.pc.onicecandidate({candidate:new RTCIceCandidate({candidate:'candidate:92 1 UDP 2122260223 127.0.0.1 46102 typ host',sdpMid:mid,sdpMLineIndex:0})})});
  await a.waitForFunction(()=>[...(call?.iceSeen||[])].some(k=>k.includes('46102')),{},{timeout:8000});
  await Promise.all([a,b].map(p=>p.waitForFunction(()=>call?.iceAcked?.size>=1,{},{timeout:8000})));
  const pair=await Promise.all([a,b].map(p=>p.evaluate(()=>({added:window.__added.length,ice:call?.iceSeen?.size||0,rejected:call?.iceRejected||0}))));
  assert(pair.every(x=>x.ice>=1&&x.added>=1&&x.rejected===0),JSON.stringify(pair));
  assert(stats.some(x=>x.user===identities[0][0]&&x.endpoint==='/v6/messages/poll'));assert(stats.some(x=>x.user===identities[1][0]&&x.endpoint==='/v6/messages/poll'));
  console.log('PASS '+(video?'video':'audio')+' early and late ICE signals through actual encrypted API, native addIceCandidate accepted',pair);
  assert(await a.evaluate(()=>window.fixtureDroppedIce===1));assert(await b.evaluate(()=>window.fixtureDroppedIce===1));
  if(video){await b.evaluate(()=>arevFailCall(call));await Promise.all([a,b].map(p=>p.waitForFunction(()=>!call&&$('#arevCallOutcome')?.dataset.kind==='connection',{},{timeout:8000})));console.log('PASS same failure outcome on caller and callee');}
  else{await b.evaluate(()=>endCall());await a.waitForFunction(()=>!call,{},{timeout:8000});assert.equal(await a.evaluate(()=>!!$('#arevCallOutcome')),false);assert.equal(await b.evaluate(()=>!!$('#arevCallOutcome')),false);}

 }
 console.log('PASS call short-poll recovery and direct ICE signaling; test candidates verify native negotiation input only, not RTP media.');
 }finally{await browser?.close();f.close();srv.closeAllConnections();srv.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
