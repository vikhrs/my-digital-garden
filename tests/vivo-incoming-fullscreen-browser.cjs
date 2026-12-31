'use strict';const assert=require('node:assert/strict'),http=require('node:http'),path=require('node:path'),fs=require('node:fs/promises'),{chromium}=require('playwright'),fixture=require('./vivo-contract-v6.cjs');
(async()=>{const identities=[['11111111-1111-4111-8111-111111111111','alice'],['22222222-2222-4222-8222-222222222222','bobby'],['33333333-3333-4333-8333-333333333333','carol']],f=fixture(identities),base=path.resolve(__dirname,'..');let browser;const srv=http.createServer(async(req,res)=>{const u=new URL(req.url,'http://127.0.0.1'),relative=u.pathname==='/'?'index.html':u.pathname.slice(1),file=path.resolve(base,relative);if(!file.startsWith(base+path.sep)){res.writeHead(404);res.end();return}try{const data=await fs.readFile(file);res.setHeader('content-type',file.endsWith('.html')?'text/html; charset=utf-8':file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'application/octet-stream');res.end(data)}catch{res.writeHead(404);res.end()}});await new Promise(r=>srv.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+srv.address().port;
try{browser=await chromium.launch({executablePath:process.env.AREV_CHROMIUM_PATH||'/tmp/chromium',headless:true,args:['--no-sandbox','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--disable-features=WebRtcHideLocalIpsWithMdns','--allow-loopback-in-peer-connection']});const pages={};for(const [id,username] of identities.slice(0,2)){const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,serviceWorkers:'block'});const page=await context.newPage();pages[username]=page;page.on('pageerror',e=>console.log('PAGE ERROR '+id+': '+e.message));await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());await page.exposeFunction('fixtureRequest',async(endpoint,body,device)=>{const r=f.call(body===null?'GET':'POST',endpoint,id,body===null?undefined:body,device);if(r.status>=400)return {error:'HTTP '+r.status,status:r.status};return {value:r.out??null}});await page.goto(origin+'/');await page.waitForFunction(()=>window.AreVOriginalBindings&&window.AreVOriginalTransport&&typeof go==='function');await page.evaluate(async({id,username})=>{const pair=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']);const token=Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');const request=async(p,b,t)=>{const r=await fixtureRequest(p,b??null,t??null);if(r.error)throw Error(r.error);return r.value};const pub=await crypto.subtle.exportKey('jwk',pair.publicKey);await request('/v6/device/first',{publicKey:pub,deviceId:crypto.randomUUID(),deviceToken:btoa(String.fromCharCode(...new Uint8Array(token.match(/../g).map(x=>parseInt(x,16))))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,''),label:'Fixture browser'});const deviceToken=btoa(String.fromCharCode(...new Uint8Array(token.match(/../g).map(x=>parseInt(x,16))))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');const profile={id,username};const store=new Map();const transport=window.AreVOriginalTransport.open({profile,identity:{privateKey:pair.privateKey,publicKey:pub,device:{token:deviceToken}},request,store:{get:k=>store.get(k),put:(k,v)=>store.set(k,v)}});window.fixtureTransport=transport;await window.AreVOriginalBindings.enter({profile,transport,store:{get:k=>store.get(k),put:(k,v)=>store.set(k,v)}})},{id,username});}

const a=pages.alice,b=pages.bobby;
for(const [p,own,other] of [[a,'alice','bobby'],[b,'bobby','alice']])await p.evaluate(async({own,other})=>{const peer=await fixtureTransport.lookup(other);const db=users();db[other]={peer:true,hash:'peer:',publicId:peer.id,publicName:other,nick:other,t:Date.now()};saveUsers(db);openChat(ckey(own,other));window.__arevOriginalIce=[]},{own,other});
const hints={en:['Incoming audio call','Incoming video call'],ru:['Входящий аудиозвонок','Входящий видеозвонок'],hy:['Մուտքային աուդիոզանգ','Մուտքային տեսազանգ'],el:['Εισερχόμενη φωνητική κλήση','Εισερχόμενη βιντεοκλήση'],ar:['مكالمة صوتية واردة','مكالمة فيديو واردة']};
let count=0;
for(const [width,height] of [[390,844],[320,400],[844,390],[768,1024]]){
 await b.setViewportSize({width,height});
 for(const l of Object.keys(hints))for(const mode of ['dark','light'])for(const appearance of ['winter','graphite','ocean','violet','sand','ruby']){
  const out=await b.evaluate(({l,mode,appearance})=>{
   lang=l;theme=mode;document.documentElement.dataset.appearance=appearance;applyAll();
   const c={u:'alice',cid:'layout-test',nick:'Very long profile name that should wrap without hiding the two call actions',video:l==='ar',expires:Date.now()+45000,cq:[]};
   pendingCall=c;showIncomingCallScreen(c);
   const d=document.querySelector('#arevIncomingCall'),rect=d.getBoundingClientRect(),buttons=[...d.querySelectorAll('button')],hit=document.elementFromPoint(rect.width/2,rect.height/3);
   const data={modal:d.matches(':modal'),w:rect.width,h:rect.height,vw:innerWidth,vh:innerHeight,hint:d.querySelector('p').textContent,labels:buttons.map(x=>x.textContent),expected:[t('nbAccept'),t('nbDecline')],placement:buttons[0].dataset.incoming==='accept'&&buttons[0].getBoundingClientRect().left<buttons[1].getBoundingClientRect().left,plain:buttons.every(x=>getComputedStyle(x).outlineStyle==='none'),visible:buttons.every(x=>{const r=x.getBoundingClientRect();return r.width>=48&&r.height>=48&&r.top>=0&&r.bottom<=innerHeight+1&&r.left>=0&&r.right<=innerWidth+1}),backgroundBlocked:hit?.closest('#arevIncomingCall')===d,scroll:d.scrollHeight-d.clientHeight,overflow:d.scrollWidth-d.clientWidth};
   closeIncomingCallScreen();pendingCall=null;return data;
  },{l,mode,appearance});
  assert(out.placement&&out.plain&&out.modal&&out.visible&&out.backgroundBlocked&&out.w===out.vw&&Math.abs(out.h-out.vh)<=1&&out.overflow<=1&&out.scroll<=1,JSON.stringify({l,mode,appearance,width,height,out}));
  assert.equal(out.hint,hints[l][l==='ar'?1:0]);
  assert.deepEqual(out.labels,out.expected);count++;
 }
}
await b.setViewportSize({width:390,height:844});await b.evaluate(()=>{lang='ru';theme='dark';applyAll();go('settings');openSheet('<div id="underlyingMenu">previous menu</div>')});
await a.evaluate(()=>{uiAlert=()=>Promise.resolve();window.received=[];const original=onSig;onSig=async e=>{window.received.push(e.k);return original(e)}})
await a.evaluate(()=>startCall(false));await b.locator('#arevIncomingCall').waitFor({timeout:20000});
assert.equal(await b.locator('#arevIncomingType').textContent(),hints.ru[0]);assert.equal(await b.locator('#arevIncomingName').textContent(),await b.evaluate(()=>String(pendingCall.nick||nickOf(pendingCall.u))));
await a.waitForFunction(()=>window.received.includes('ringing'),null,{timeout:10000});
await b.keyboard.press('Escape');assert(await b.locator('#arevIncomingCall').isVisible());
if(process.env.AREV_UI_SCREENSHOTS)await b.screenshot({path:process.env.AREV_UI_SCREENSHOTS+'/incoming-native.png'});
await b.locator('#arevIncomingCall [data-incoming="decline"]').tap();
await b.waitForFunction(()=>!pendingCall&&!$('#arevIncomingCall'));await a.waitForFunction(()=>call===null,null,{timeout:20000});
assert(await b.locator('#underlyingMenu').isVisible(),'decline preserved previously opened menu');
await b.evaluate(()=>{closeSheet();go('chats')});
await a.evaluate(()=>{uiAlert=()=>Promise.resolve();}); // Any outcome sheet from decline should not block later local fixture calls.
await a.evaluate(()=>startCall(true));await b.locator('#arevIncomingCall').waitFor({timeout:20000});
assert.equal(await b.locator('#arevIncomingType').textContent(),hints.ru[1]);
await a.evaluate(()=>endCall());await b.waitForFunction(()=>!pendingCall&&!$('#arevIncomingCall'),null,{timeout:20000});
await a.evaluate(()=>startCall(false));await b.locator('#arevIncomingCall').waitFor({timeout:20000});
await b.locator('#arevIncomingCall [data-incoming="accept"]').tap();await b.waitForFunction(()=>!pendingCall&&!$('#arevIncomingCall')&&!!call,null,{timeout:10000});
await Promise.all([a.waitForFunction(()=>call?.remoteSet===true,null,{timeout:20000}),b.waitForFunction(()=>call?.remoteSet===true,null,{timeout:20000})]);
await a.evaluate(()=>endCall());await b.waitForFunction(()=>!call,null,{timeout:20000});
await b.evaluate(()=>{const c={u:'alice',cid:'expiry-test',nick:'Alice',video:false,expires:Date.now()+180,cq:[]};pendingCall=c;showIncomingCallScreen(c)});
await b.waitForFunction(()=>!pendingCall&&!$('#arevIncomingCall'));
console.log('PASS incoming fullscreen '+count+' mobile/landscape, theme and language combinations; real encrypted Vivo ringing receipt, decline, remote cancel and accept/answer; expiry and prior menu preserved');
}finally{await browser?.close();await new Promise(r=>srv.close(r));f.close()}})().catch(e=>{console.error(e);process.exitCode=1});
