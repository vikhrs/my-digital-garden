'use strict';const assert=require('node:assert/strict'),http=require('node:http'),path=require('node:path'),fs=require('node:fs/promises'),{chromium}=require('playwright'),fixture=require('./vivo-contract-v6.cjs');
(async()=>{const identities=[['11111111-1111-4111-8111-111111111111','alice'],['22222222-2222-4222-8222-222222222222','bobby'],['33333333-3333-4333-8333-333333333333','carol']],f=fixture(identities),base=path.resolve(__dirname,'..');let browser,pinDelay=0,pinFail=false,pinWrites=0;const srv=http.createServer(async(req,res)=>{const u=new URL(req.url,'http://127.0.0.1'),relative=u.pathname==='/'?'index.html':u.pathname.slice(1),file=path.resolve(base,relative);if(!file.startsWith(base+path.sep)){res.writeHead(404);res.end();return}try{const data=await fs.readFile(file);res.setHeader('content-type',file.endsWith('.html')?'text/html; charset=utf-8':file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'application/octet-stream');res.end(data)}catch{res.writeHead(404);res.end()}});await new Promise(r=>srv.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+srv.address().port;
try{browser=await chromium.launch({...(process.env.AREV_CHROMIUM_PATH?{executablePath:process.env.AREV_CHROMIUM_PATH}:{}),headless:true,args:['--no-sandbox']});const pages={};for(const [id,username] of identities.slice(0,1)){const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});const page=await context.newPage();pages[username]=page;page.on('pageerror',e=>console.log('PAGE ERROR '+id+': '+e.message));await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());await page.exposeFunction('fixtureRequest',async(endpoint,body,device)=>{if(endpoint==='/v6/chat/preferences'&&body?.id){pinWrites++;if(pinDelay)await new Promise(r=>setTimeout(r,pinDelay));if(pinFail){pinFail=false;return {error:'HTTP 503',status:503}}}const r=f.call(body===null?'GET':'POST',endpoint,id,body===null?undefined:body,device);if(r.status>=400)return {error:'HTTP '+r.status,status:r.status};return {value:r.out??null}});await page.goto(origin+'/');await page.waitForFunction(()=>window.AreVOriginalBindings&&window.AreVOriginalTransport&&typeof go==='function');await page.evaluate(async({id,username})=>{const pair=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']);const token=Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');const request=async(p,b,t)=>{const r=await fixtureRequest(p,b??null,t??null);if(r.error)throw Error(r.error);return r.value};const pub=await crypto.subtle.exportKey('jwk',pair.publicKey);await request('/v6/device/first',{publicKey:pub,deviceId:crypto.randomUUID(),deviceToken:btoa(String.fromCharCode(...new Uint8Array(token.match(/../g).map(x=>parseInt(x,16))))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,''),label:'Fixture browser'});const deviceToken=btoa(String.fromCharCode(...new Uint8Array(token.match(/../g).map(x=>parseInt(x,16))))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');const profile={id,username};const store=new Map();const transport=window.AreVOriginalTransport.open({profile,identity:{privateKey:pair.privateKey,publicKey:pub,device:{token:deviceToken}},request,store:{get:k=>store.get(k),put:(k,v)=>store.set(k,v)}});window.fixtureTransport=transport;await window.AreVOriginalBindings.enter({profile,transport,store:{get:k=>store.get(k),put:(k,v)=>store.set(k,v)}})},{id,username});}

const a=pages.alice;const crypto=require('node:crypto'),pub=crypto.generateKeyPairSync('ec',{namedCurve:'prime256v1'}).publicKey.export({format:'jwk'}),token=crypto.randomBytes(32).toString('base64url');assert.equal(f.call('POST','/v6/device/first',identities[1][0],{publicKey:pub,deviceId:'bobby_fixture_1234567890',deviceToken:token,label:'Fixture'}).status,201);

await a.evaluate(async()=>{lang='ru';document.documentElement.dataset.appearance='red';const db=users(),k=ckey(me,'bobby');db.bobby={nick:'Bobby fixture',peer:true,hash:'peer:',publicName:'bobby',publicId:'22222222-2222-4222-8222-222222222222',t:Date.now()};saveUsers(db);saveIdx([...new Set([...chatIdx(),k])]);saveMsgs(k,[{id:'pinned-ui-fixture',from:'bobby',to:me,text:'Unread fixture',t:Date.now(),s:false,ok:true}]);await persistMsgs(k);go('chats')});
const fav=a.locator('#clist .chat[data-chat]').filter({hasText:'Избранное'}),friend=a.locator('#clist .chat[data-chat="alice::bobby"]'),bot=a.locator('#clist .chat[data-chat]').filter({hasText:'ArevChat'}).first();
await fav.waitFor();await friend.waitFor();await bot.waitFor();await a.evaluate(async()=>{if(!pinnedC(ckey(me,me)))await togglePinC(ckey(me,me))});await fav.locator('.arev-chat-pin').waitFor({timeout:3000});
assert.equal(await fav.locator('.arev-chat-pin').count(),1);assert.equal(await fav.locator('b').first().textContent(),'Избранное');assert.equal(await bot.locator('.arev-chat-pin').count(),0);
assert.equal(await friend.locator('.arev-chat-pin').count(),0);
pinDelay=1300;
await a.evaluate(()=>chatMenu(ckey(me,'bobby')));
const pinStart=Date.now();await a.locator('#sheetBox [data-act="chatPin"]').click();
await friend.locator('.arev-chat-pin').waitFor({timeout:800});assert(Date.now()-pinStart<1200,'pin UI waited for server');
assert.equal(await a.locator('#clist .chat[data-chat]').evaluateAll(rs=>rs[1].dataset.chat),'alice::bobby','newly pinned peer rises above favorites');
assert.equal(await a.evaluate(()=>pinIntents().length),1);
await a.waitForFunction(()=>pinIntents().length===0,{},{timeout:5000});
assert.equal(f.db.prepare('SELECT pinned FROM vivo6_chat_prefs WHERE owner=? AND chat=?').get(identities[0][0],identities[1][0]).pinned,1);
await a.evaluate(()=>{let r=window.arevPinRevision();window.arevMergePinPrefs(me,[ckey(me,'bobby')],r);drawChatList()});
assert.equal(await fav.locator('.arev-chat-pin').count(),1);
assert.equal(await a.locator('#clist .chat[data-chat]').evaluateAll(rs=>rs[1].dataset.chat),'alice::bobby');
pinDelay=0;
for(const theme of ['dark','light']){await a.evaluate(mode=>document.documentElement.dataset.theme=mode,theme);const position=await friend.evaluate(row=>{const pin=row.querySelector('.arev-chat-pin'),badge=row.querySelector('.bdg'),title=row.querySelector('b'),p=pin.getBoundingClientRect(),r=row.getBoundingClientRect(),t=title.getBoundingClientRect(),b=badge?.getBoundingClientRect(),css=getComputedStyle(pin),svg=pin.querySelector('svg path');return{right:p.right<=r.right,left:p.left>=t.right,size:[p.width,p.height],visible:p.width>=15&&p.width<=24&&p.height>=15&&p.height<=24,computed:[css.width,css.height,css.display,css.color],muted:css.color===getComputedStyle(row.querySelector('small')).color,badge:!b||p.right<=b.left,fill:svg.getAttribute('fill'),label:pin.getAttribute('aria-label')}});console.log(theme,position);await a.screenshot({path:'/tmp/arev281-pinned-'+theme+'.png'});assert(position.right&&position.left&&position.visible&&position.badge&&position.fill==='currentColor'&&position.label==='Закреплённый чат',JSON.stringify(position));}
await a.evaluate(()=>document.documentElement.dataset.theme='dark');
pinDelay=900;
await a.evaluate(()=>{void togglePinC(ckey(me,'bobby'));});
await friend.locator('.arev-chat-pin').waitFor({state:'detached',timeout:800});
await a.evaluate(()=>{void togglePinC(ckey(me,'bobby'));});
await friend.locator('.arev-chat-pin').waitFor({timeout:800});
await a.waitForFunction(()=>pinIntents().length===0,{},{timeout:7000});
assert.equal(f.db.prepare('SELECT pinned FROM vivo6_chat_prefs WHERE owner=? AND chat=?').get(identities[0][0],identities[1][0]).pinned,1);
pinDelay=0;pinFail=true;
await a.evaluate(()=>{void togglePinC(ckey(me,'bobby'));});
await friend.locator('.arev-chat-pin').waitFor({state:'detached',timeout:800});
await a.waitForFunction(()=>pinIntents().length===0,{},{timeout:10000});
assert.equal(f.db.prepare('SELECT pinned FROM vivo6_chat_prefs WHERE owner=? AND chat=?').get(identities[0][0],identities[1][0]).pinned,0);
assert.equal(await fav.locator('.arev-chat-pin').count(),1);
console.log('PASS optimistic pin, latest-first incl Favorites, delayed response, rapid toggles, retry after transient error and preserved hydration order');
assert.equal(await a.locator('#app>header #backupChatMenu').count(),0);
assert.equal(await a.locator('#app>header [data-act="backupMenu"]').count(),0);
await a.locator('nav [data-view="settings"]').click();await a.locator('#screen [data-act="chatData"]').click();
await a.locator('#sheetBox [data-act="backupMenu"]').click();await a.locator('#backupMenuBox').waitFor();
await a.locator('#sheetBox [data-act="chatData"]').click();await a.locator('#sheetBox [data-act="backupSheet"]').waitFor();
await a.evaluate(()=>{closeSheet();go('chats')});await a.screenshot({path:'/tmp/arev282-chat-header.png'});
assert.equal(await a.locator('#app>header #backupChatMenu').count(),0);
await a.evaluate(()=>openChat(ckey(me,'bobby')));await a.locator('.arev-chat-head [data-act="chatMenu"]').waitFor();
console.log('PASS chat-list menu removed; restore remains in settings; individual chat menu preserved');
console.log('PASS pinned favorite and user chat use trailing monochrome icon; no emoji in name; unpin, unread badge and dark/light layout');}finally{await browser?.close();await new Promise(r=>srv.close(r));f.close()}})().catch(e=>{console.error(e);process.exitCode=1});
