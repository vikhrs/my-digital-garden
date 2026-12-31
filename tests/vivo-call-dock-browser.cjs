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
 const data=await fs.readFile(file);res.setHeader('content-type',file.endsWith('.html')?'text/html; charset=utf-8':file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':file.endsWith('.mp3')?'audio/mpeg':'application/octet-stream');res.end(data)
 }catch(e){if(!res.headersSent)res.writeHead(404);res.end()}});
 await new Promise(r=>srv.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+srv.address().port;
 try{browser=await chromium.launch({executablePath:process.env.AREV_CHROMIUM_PATH||'/tmp/chromium',headless:true,args:['--no-sandbox','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--disable-features=WebRtcHideLocalIpsWithMdns','--allow-loopback-in-peer-connection']});const pages={};
 for(const [id,username] of identities){const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'}),page=await context.newPage();pages[username]=page;page.on('pageerror',e=>console.log('PAGE ERROR '+username+': '+e.message));await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());await page.goto(origin+'/');await page.waitForFunction(()=>window.AreVOriginalBindings&&window.AreVOriginalTransport&&typeof go==='function');await page.evaluate(async({id,username})=>{const pair=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']),deviceToken=btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,''),request=async(p,b,t,options={})=>{const r=await fetch('/fixture'+p,{method:b===undefined?'GET':'POST',headers:{'x-fixture-user':id,...(t?{'x-arev-device':t}:{}),...(b===undefined?{}:{'content-type':'application/json'})},...(b===undefined?{}:{body:JSON.stringify(b)}),signal:options.signal,keepalive:options.keepalive===true});if(!r.ok)throw Object.assign(Error('HTTP '+r.status),{status:r.status,httpStatus:r.status});return r.status===204?null:await r.json()};const pub=await crypto.subtle.exportKey('jwk',pair.publicKey);sessionStorage.setItem('fixtureIdentity',JSON.stringify({id,username,publicKey:pub,privateKey:await crypto.subtle.exportKey('jwk',pair.privateKey),deviceToken}));await request('/v6/device/first',{publicKey:pub,deviceId:crypto.randomUUID(),deviceToken,label:'Browser fixture'});const profile={id,username},store=new Map(),api=window.AreVOriginalTransport.open({profile,identity:{privateKey:pair.privateKey,publicKey:pub,device:{token:deviceToken}},request,store:{get:k=>store.get(k),put:(k,v)=>store.set(k,v)}});window.fixtureTransport=api;await window.AreVOriginalBindings.enter({profile,transport:api,store:{get:k=>store.get(k),put:(k,v)=>store.set(k,v)}})},{id,username});}
 const a=pages.alice,b=pages.bobby;
 for(const [p,own,other] of [[a,'alice','bobby'],[b,'bobby','alice']])await p.evaluate(async({own,other})=>{const peer=await fixtureTransport.lookup(other),db=users();db[other]={peer:true,hash:'peer:',publicId:peer.id,publicName:other,nick:other,t:Date.now()};saveUsers(db);openChat(ckey(own,other));window.__arevOriginalIce=[]},{own,other});
 await new Promise(r=>setTimeout(r,150));assert(stats.some(x=>x.endpoint==='/v6/messages/wait-chat'));assert(stats.some(x=>x.endpoint==='/v6/messages/wait-call'));assert(!stats.some(x=>x.endpoint==='/v6/messages/poll'));

 // The first presented receipt is deliberately consumed without reaching the caller
 // state machine. Then the first returning ACK is similarly lost.
 await a.evaluate(()=>{window.rings=0;window.receipts=0;const r=ringStart;ringStart=k=>{if(k==='out')window.rings++;return r(k)};const s=onSig;onSig=async o=>{if(o.k==='ringing'&&++receipts===1)return;return s(o)}});
 await b.evaluate(()=>{window.acks=0;const s=onSig;onSig=async o=>{if(o.k==='ringing-ack'&&++acks===1)return;return s(o)}});
 await a.locator('[data-act="callA"]').first().click();await b.waitForFunction(()=>pendingCall?.u==='alice'&&$('#arevIncomingCall')?.open,{},{timeout:10000});
 await a.waitForFunction(()=>receipts>=3&&rings===1&&ringKind==='out',{},{timeout:12000});await b.waitForFunction(()=>pendingCall?.ringingAcked===true,{},{timeout:5000});
 assert.equal(await a.evaluate(()=>rings),1);
 const audio=await a.evaluate(()=>({ringKind,player:!!rbEl,progress:rbEl?.currentTime||0,fallback:!!ringTimer,context:ac?.state}));console.log('Ringback receipt loss/ACK loss recovered:',audio);
 await a.evaluate(()=>{uiAlert=()=>Promise.resolve();go('chats');window.__arevMinimizeAudio(false)});
 assert(await a.locator('#arevAudioDock').isVisible());assert.equal(await a.locator('#arevAudioName').textContent(),await a.evaluate(()=>String(nickOf(call.u)||call.u)));assert.notEqual(await a.locator('#arevAudioTime').textContent(),'0:00');
 await a.locator('#arevAudioPill').click();assert.equal(await a.locator('#arevAudioDock').isVisible(),false);
 await b.evaluate(()=>acceptCall());await Promise.all([a,b].map(p=>p.waitForFunction(()=>call?.remoteSet===true,{},{timeout:15000})));assert.equal(await a.evaluate(()=>ringKind),'');
 // Actual SDP was exchanged; exercise connected UI state independently, because
 // cloud Chromium may not expose ICE host candidates.
 await a.evaluate(()=>{onCallUp(call);call.uxStartedAt=performance.now()-83000;go('chats');window.__arevMinimizeAudio(false)});
 let layouts=0;for(const [width,height] of [[320,400],[390,844],[768,1024],[844,390]]){await a.setViewportSize({width,height});for(const l of ['ru','en','hy','el','ar'])for(const mode of ['dark','light'])for(const appearance of ['winter','graphite','ocean','violet','sand','ruby']){
 const out=await a.evaluate(({l,mode,appearance})=>{lang=l;theme=mode;document.documentElement.dataset.appearance=appearance;applyAll();const db=users();db.bobby.nick='Long display name for checking every responsive call capsule';saveUsers(db);arevAudioDockSync();const d=$('#arevAudioDock'),c=d.querySelector('.arev-dock-card'),p=$('#arevAudioPill'),h=$('#arevAudioHang'),r=c.getBoundingClientRect(),a=p.getBoundingClientRect(),b=h.getBoundingClientRect(),dr=d.getBoundingClientRect();return {state:d.dataset.state,time:$('#arevAudioTime').textContent,wrap:r.width<=319&&r.width<innerWidth-12&&Math.abs(r.left+r.width/2-innerWidth/2)<3,targets:a.height>=40&&b.width>=40&&b.height>=40,inside:b.left>=r.left&&b.right<=r.right+1&&a.left>=r.left&&a.right<=r.right+1,transparent:getComputedStyle(d).backgroundColor==='rgba(0, 0, 0, 0)',height:dr.height,overflow:document.documentElement.scrollWidth>innerWidth+1}}, {l,mode,appearance});
 assert(out.state==='active'&&/^1:[0-9]{2}$/.test(out.time)&&out.wrap&&out.targets&&out.inside&&out.transparent&&out.height<74&&!out.overflow,JSON.stringify({width,height,l,mode,appearance,out}));layouts++;
 }}
 await a.setViewportSize({width:390,height:844});await a.evaluate(()=>{lang='ru';theme='dark';document.documentElement.dataset.appearance='violet';applyAll();arevAudioDockSync()});
 if(process.env.AREV_UI_SCREENSHOTS)await a.screenshot({path:process.env.AREV_UI_SCREENSHOTS+'/call-dock-237.png'});
 await a.evaluate(()=>callResumeWait(call));await a.waitForFunction(()=>$('#arevAudioDock').dataset.state==='reconnecting');assert.match(await a.locator('#arevAudioTime').textContent(),/Восстановление/);
 await a.locator('#arevAudioHang').click();await Promise.all([a,b].map(p=>p.waitForFunction(()=>!call,{},{timeout:7000})));assert(!await a.locator('#arevAudioDock').isVisible());assert.equal(await a.evaluate(()=>ringKind),'');
 console.log('PASS '+layouts+' responsive call capsule combinations: return, timer, reconnect and remote hangup; dropped receipt and ACK recovered exactly once');
 }finally{await browser?.close();f.close();srv.closeAllConnections();srv.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
