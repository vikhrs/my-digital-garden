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
 for(const [id,username] of identities){const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',...(process.env.AREV_TEST_ANDROID?{userAgent:'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36'}:{})}),page=await context.newPage();pages[username]=page;page.on('pageerror',e=>console.log('PAGE ERROR '+username+': '+e.message));await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());await page.goto(origin+'/');await page.waitForFunction(()=>window.AreVOriginalBindings&&window.AreVOriginalTransport&&typeof go==='function');await page.evaluate(async({id,username})=>{const pair=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']),deviceToken=btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,''),request=async(p,b,t,options={})=>{const r=await fetch('/fixture'+p,{method:b===undefined?'GET':'POST',headers:{'x-fixture-user':id,...(t?{'x-arev-device':t}:{}),...(b===undefined?{}:{'content-type':'application/json'})},...(b===undefined?{}:{body:JSON.stringify(b)}),signal:options.signal});if(!r.ok)throw Object.assign(Error('HTTP '+r.status),{status:r.status,httpStatus:r.status});return r.status===204?null:await r.json()};const pub=await crypto.subtle.exportKey('jwk',pair.publicKey);await request('/v6/device/first',{publicKey:pub,deviceId:crypto.randomUUID(),deviceToken,label:'Browser fixture'});const profile={id,username},store=new Map(),api=window.AreVOriginalTransport.open({profile,identity:{privateKey:pair.privateKey,publicKey:pub,device:{token:deviceToken}},request,store:{get:k=>store.get(k),put:(k,v)=>store.set(k,v)}});window.fixtureTransport=api;await window.AreVOriginalBindings.enter({profile,transport:api,store:{get:k=>store.get(k),put:(k,v)=>store.set(k,v)}})},{id,username});}
 const a=pages.alice,b=pages.bobby;
 for(const [p,own,other] of [[a,'alice','bobby'],[b,'bobby','alice']])await p.evaluate(async({own,other})=>{const peer=await fixtureTransport.lookup(other),db=users();db[other]={peer:true,hash:'peer:',publicId:peer.id,publicName:other,nick:other,t:Date.now()};saveUsers(db);openChat(ckey(own,other));window.__arevOriginalIce=[]},{own,other});
 await new Promise(r=>setTimeout(r,150));assert(stats.some(x=>x.endpoint==='/v6/messages/wait-chat'));assert(stats.some(x=>x.endpoint==='/v6/messages/wait-call'));assert(!stats.some(x=>x.endpoint==='/v6/messages/poll'));
 const started=Date.now();await a.locator('#cIn').fill('Realtime browser message');await a.evaluate(()=>sendMsg());await b.waitForFunction(()=>document.querySelector('#ml')?.innerText.includes('Realtime browser message'),{},{timeout:5000});const latency=Date.now()-started;assert(latency<1500);
 await a.locator('#cIn').click();await b.locator('#cIn').click();await Promise.all([a.waitForFunction(()=>ac?.state==='running'),b.waitForFunction(()=>ac?.state==='running')]);assert.equal(await a.evaluate(()=>ringKind),'');
 // Hold caller capture so the ringback is proved before recipient presentation.
 await a.evaluate(()=>{const original=getMedia;getMedia=async(...args)=>{await new Promise(r=>window.releaseCallerMedia=r);return original(...args)};void startCall(false)});
 await a.waitForFunction(()=>call?.outgoing&&ringKind==='out'&&((ringPreferOsc&&!!outRingOsc)||(rbEl&&!rbEl.paused)||!!outRingOsc)&&typeof releaseCallerMedia==='function');
 assert.equal(await b.evaluate(()=>pendingCall),null);
 await a.evaluate(()=>{const release=releaseCallerMedia;window.releaseCallerMedia=null;release()});
 await b.waitForFunction(()=>pendingCall?.u==='alice'&&ringKind==='in'&&((ringPreferOsc&&outRingOsc?.buffer?.duration>=4)||(rbEl&&!rbEl.paused)||!!outRingOsc),{},{timeout:10000});
 await a.waitForFunction(()=>call?.ringing===true&&ringKind==='out'&&((ringPreferOsc&&!!outRingOsc)||(rbEl&&!rbEl.paused)||!!outRingOsc),{},{timeout:5000});
 await b.evaluate(()=>declineCall());await a.waitForFunction(()=>!call&&ringKind===''&&!outRingOsc&&!ringTimer,{},{timeout:5000});assert.equal(await b.evaluate(()=>ringKind===''&&!outRingOsc&&!ringTimer),true);
 // Both pages switch to connecting on the user's actual Accept, before the
 // incoming media permission/SDP operation completes.
 await a.evaluate(()=>{closeCallOutcome();void startCall(true)});
 await a.waitForFunction(()=>typeof releaseCallerMedia==='function'&&call?.outgoing&&ringKind==='out');await a.evaluate(()=>{const release=releaseCallerMedia;window.releaseCallerMedia=null;release()});
 await b.waitForFunction(()=>pendingCall?.video===true,{},{timeout:10000});
 await b.evaluate(()=>{const original=getMedia;getMedia=async(...args)=>{await new Promise(r=>window.releaseCalleeMedia=r);return original(...args)};void acceptCall()});
 await a.waitForFunction(()=>call?.remoteAnswered&&ringKind===''&&$('#cSt').textContent===t('connecting'),{},{timeout:8000});
 assert.equal(await b.evaluate(()=>!!call&&!call.pc&&$('#cSt').textContent===t('connecting')),true);
 await b.evaluate(()=>releaseCalleeMedia());
 await Promise.all([a,b].map(p=>p.waitForFunction(()=>call?.remoteSet===true,{},{timeout:15000})));
 // The captured rear camera fixture uses a real Canvas video track and a
 // real RTCRtpSender; only the hardware-facing choice is simulated.
 const before=await a.evaluate(()=>{const stream=localStream,old=stream.getVideoTracks()[0],mic=stream.getAudioTracks()[0],sender=call.videoSender,pc=call.pc;window.cameraFixture={stream,old,mic,sender,pc,original:navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)};navigator.mediaDevices.getUserMedia=async constraints=>{if(constraints.video?.facingMode?.exact==='environment'&&constraints.audio===false){const canvas=document.createElement('canvas');canvas.width=640;canvas.height=480;canvas.getContext('2d').fillRect(0,0,640,480);const rear=canvas.captureStream(24),track=rear.getVideoTracks()[0];track.getSettings=()=>({facingMode:'environment'});window.cameraFixture.rear=track;return rear}return cameraFixture.original(constraints)};return {mic:mic.id,old:old.id,caption:$('#callFlipB').getAttribute('aria-label')}});
 assert(before.caption&&await a.locator('#callFlipB').isVisible());await a.locator('#callFlipB').click();
 await a.waitForFunction(()=>!call.flipping&&call.facing==='environment'&&localStream.getVideoTracks()[0]===cameraFixture.rear,{},{timeout:10000});
 assert.equal(await a.evaluate(()=>call.pc===cameraFixture.pc&&localStream===cameraFixture.stream&&localStream.getAudioTracks()[0]===cameraFixture.mic&&call.videoSender===cameraFixture.sender&&call.videoSender.track===cameraFixture.rear&&cameraFixture.old.readyState==='ended'),true);
 // Single camera remains visible as a control, but is never faked by mirroring
 // or replacing the same camera. A desktop with multiple webcams can cycle.
 await a.evaluate(()=>{cameraFixture.rear.getSettings=()=>({deviceId:'rear',facingMode:'environment'});cameraFixture.enum=navigator.mediaDevices.enumerateDevices.bind(navigator.mediaDevices);navigator.mediaDevices.enumerateDevices=async()=>[{kind:'videoinput',deviceId:'rear',label:'USB Camera'}];navigator.mediaDevices.getUserMedia=async()=>{throw new DOMException('Unsupported facing','OverconstrainedError')}});
 await a.locator('#callFlipB').click();await a.waitForFunction(()=>!call.flipping);
 assert.equal(await a.evaluate(()=>call.videoSender.track===cameraFixture.rear&&cameraFixture.rear.readyState==='live'&&['Only one camera is available','Доступна только одна камера'].includes($('#toast').textContent)),true);
 await a.evaluate(()=>{navigator.mediaDevices.enumerateDevices=async()=>[{kind:'videoinput',deviceId:'rear',label:'USB Camera 1'},{kind:'videoinput',deviceId:'front',label:'USB Camera 2'},{kind:'videoinput',deviceId:'third',label:'USB Camera 3'}];navigator.mediaDevices.getUserMedia=async constraints=>{if(constraints.video?.deviceId?.exact==='front'&&constraints.audio===false){const canvas=document.createElement('canvas');canvas.width=640;canvas.height=480;canvas.getContext('2d').fillRect(0,0,640,480);const webcam=canvas.captureStream(24),track=webcam.getVideoTracks()[0];track.getSettings=()=>({deviceId:'front'});window.cameraFixture.webcam=track;return webcam}throw new DOMException('Unsupported facing','OverconstrainedError')}});
 await a.locator('#callFlipB').click();await a.waitForFunction(()=>!call.flipping&&localStream.getVideoTracks()[0]===cameraFixture.webcam);
 assert.equal(await a.evaluate(()=>call.pc===cameraFixture.pc&&localStream.getAudioTracks()[0]===cameraFixture.mic&&call.videoSender.track===cameraFixture.webcam&&cameraFixture.rear.readyState==='ended'),true);
 // Verify camera-off placeholder, privacy and out-of-order state rejection.
 await a.evaluate(()=>toggleCam());await b.waitForFunction(()=>call?.remoteCam===false&&!$('#call').classList.contains('arev-remote-frame')&&$('#rv').style.visibility==='hidden',{},{timeout:8000});
 assert.equal(await a.evaluate(()=>camOff&&$('#arevSelfPreview').hidden&&!localStream.getVideoTracks()[0].enabled),true);
 await a.waitForFunction(()=>!call.camSenderTask&&call.videoSender.track===null,{},{timeout:5000});
 assert.equal(await b.evaluate(()=>{const seq=call.remoteCamSeq;applyRemoteCamera(call,true,seq-1);return call.remoteCam===false}),true);
 await a.evaluate(()=>toggleCam());await b.waitForFunction(()=>call?.remoteCam===true,{},{timeout:8000});
 assert.equal(await a.evaluate(()=>!camOff&&call.videoSender.track===cameraFixture.webcam&&localStream.getAudioTracks()[0]===cameraFixture.mic),true);
 await a.evaluate(()=>endCall());await b.waitForFunction(()=>!call,{},{timeout:8000});
 console.log('PASS actual browser encrypted message '+latency+'ms on loopback; ringback before caller capture, reject cleanup, accept before callee capture, camera replaceTrack preserving microphone/peer connection, camera-off placeholder and sender detach, old camera state ignored');
 }finally{await browser?.close();f.close();srv.closeAllConnections();srv.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
