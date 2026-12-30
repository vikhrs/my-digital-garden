'use strict';const assert=require('node:assert/strict'),http=require('node:http'),path=require('node:path'),fs=require('node:fs/promises'),{chromium}=require('playwright'),fixture=require('./vivo-contract-v6.cjs');
(async()=>{const identities=[['11111111-1111-4111-8111-111111111111','alice'],['22222222-2222-4222-8222-222222222222','bobby'],['33333333-3333-4333-8333-333333333333','carol']],f=fixture(identities),base=path.resolve(__dirname,'..');let browser;const srv=http.createServer(async(req,res)=>{const u=new URL(req.url,'http://127.0.0.1'),relative=u.pathname==='/'?'index.html':u.pathname.slice(1),file=path.resolve(base,relative);if(!file.startsWith(base+path.sep)){res.writeHead(404);res.end();return}try{const data=await fs.readFile(file);res.setHeader('content-type',file.endsWith('.html')?'text/html; charset=utf-8':file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'application/octet-stream');res.end(data)}catch{res.writeHead(404);res.end()}});await new Promise(r=>srv.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+srv.address().port;
let oldSearch=false;let exactFallbacks=0;let changedKey=null;
try{browser=await chromium.launch({...(process.env.AREV_CHROMIUM_PATH?{executablePath:process.env.AREV_CHROMIUM_PATH}:{}),headless:true,args:['--no-sandbox']});const pages={};for(const [id,username] of identities.slice(0,2)){const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,serviceWorkers:'block'});const page=await context.newPage();pages[username]=page;page.on('pageerror',e=>console.log('PAGE ERROR '+id+': '+e.message));await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());await page.exposeFunction('fixtureRequest',async(endpoint,body,device)=>{if(oldSearch&&endpoint==='/v6/profiles/search')return body.prefix.length<3?{error:'HTTP 400',status:400}:{value:{profiles:[]}};if(oldSearch&&endpoint==='/v6/profiles/lookup')exactFallbacks++;if(endpoint==='/v6/profiles/search'&&body?.prefix==='b')await new Promise(r=>setTimeout(r,700));const r=f.call(body===null?'GET':'POST',endpoint,id,body===null?undefined:body,device);if(r.status>=400)return {error:'HTTP '+r.status,status:r.status};return {value:changedKey&&username==='alice'&&endpoint==='/v6/profiles/peer'?{...r.out,publicKey:changedKey}:r.out??null}});await page.goto(origin+'/');await page.waitForFunction(()=>window.AreVOriginalBindings&&window.AreVOriginalTransport&&typeof go==='function');await page.evaluate(async({id,username})=>{const pair=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']);const token=Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');const request=async(p,b,t)=>{const r=await fixtureRequest(p,b??null,t??null);if(r.error)throw Error(r.error);return r.value};const pub=await crypto.subtle.exportKey('jwk',pair.publicKey);await request('/v6/device/first',{publicKey:pub,deviceId:crypto.randomUUID(),deviceToken:btoa(String.fromCharCode(...new Uint8Array(token.match(/../g).map(x=>parseInt(x,16))))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,''),label:'Fixture browser'});const deviceToken=btoa(String.fromCharCode(...new Uint8Array(token.match(/../g).map(x=>parseInt(x,16))))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');const profile={id,username};const store=new Map();const transport=window.AreVOriginalTransport.open({profile,identity:{privateKey:pair.privateKey,publicKey:pub,device:{token:deviceToken}},request,store:{get:k=>store.get(k),put:(k,v)=>store.set(k,v)}});window.fixtureTransport=transport;await window.AreVOriginalBindings.enter({profile,transport,store:{get:k=>store.get(k),put:(k,v)=>store.set(k,v)}})},{id,username});}

const a=pages.alice,b=pages.bobby;
for(const [page,other] of [[a,'bobby'],[b,'alice']]){
 await page.evaluate(async other=>{lang='ru';theme='dark';document.documentElement.dataset.appearance='ruby';applyAll();const p=await fixtureTransport.lookup(other),db=users();db[other]={peer:true,hash:'peer:',publicId:p.id,publicName:other,nick:other,t:Date.now()};saveUsers(db);openChat(ckey(me,other))},other);
 await page.locator('.arev-chat-head [data-act="chatMenu"]').tap();
 await page.locator('[data-act="chatProtection"]').tap();
 await page.locator('#arevSafetyCode').waitFor();
 assert.equal(await page.locator('#guardPhrase').count(),0);
 assert.match(await page.locator('#arevVerifyStatus').innerText(),/не сверён/);
 const geometry=await page.locator('#arevSafetyCode').evaluate(e=>({groups:e.children.length,width:e.clientWidth,scroll:e.scrollWidth,dir:getComputedStyle(e).direction}));
 assert.equal(geometry.groups,12);assert(geometry.scroll<=geometry.width+1);assert.equal(geometry.dir,'ltr');
}
const codeA=await a.locator('#arevSafetyCode').getAttribute('aria-label'),codeB=await b.locator('#arevSafetyCode').getAttribute('aria-label');
assert.match(codeA,/^\d{60}$/);assert.equal(codeA,codeB);
assert(await a.locator('#arevVerifyCompare').isDisabled());
await a.locator('#arevOtherCode').fill('1234');assert(await a.locator('#arevVerifyCompare').isDisabled());
const bad=codeA.replace(/^./,d=>d==='0'?'1':'0');
await a.locator('#arevOtherCode').fill(bad);await a.locator('#arevVerifyCompare').tap();await a.waitForFunction(()=>$('#arevVerifyResult')?.textContent.includes('не совпали'));
await a.locator('#arevOtherCode').fill(codeB.match(/.{5}/g).join(' '));await a.locator('#arevVerifyCompare').tap();
await a.waitForFunction(()=>$('#arevVerifyStatus')?.classList.contains('arev-verify-confirmed'));
assert.match(await b.locator('#arevVerifyStatus').innerText(),/не сверён/);
await a.locator('#arevChatVerify [data-act="close"]').tap();
await a.locator('.arev-chat-head [data-act="chatMenu"]').tap();await a.locator('[data-act="chatProtection"]').tap();await a.waitForFunction(()=>$('#arevVerifyStatus')?.classList.contains('arev-verify-confirmed'));
if(process.env.AREV_UI_SCREENSHOTS)await a.screenshot({path:process.env.AREV_UI_SCREENSHOTS+'/verification-confirmed.png'});
await a.setViewportSize({width:320,height:680});await a.evaluate(()=>{lang='ar';document.documentElement.dir='rtl';document.documentElement.dataset.appearance='sand';theme='light';applyAll();chatVerificationOpen('bobby')});
await a.waitForFunction(()=>$('#arevVerifyStatus')?.classList.contains('arev-verify-confirmed'));
assert.equal(await a.locator('#arevSafetyCode').getAttribute('aria-label'),codeA);assert.equal(await a.locator('#arevSafetyCode').evaluate(e=>getComputedStyle(e).direction),'ltr');
const noOverflow=await a.locator('#arevSafetyCode').evaluate(e=>e.scrollWidth<=e.clientWidth+1);assert(noOverflow);
if(process.env.AREV_UI_SCREENSHOTS)await a.screenshot({path:process.env.AREV_UI_SCREENSHOTS+'/verification-arabic.png'});
// Simulated altered server key in the local fixture only. Must not display a
// new code or verified state; existing key pin remains in force.
changedKey=await a.evaluate(async()=>{const p=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']);return crypto.subtle.exportKey('jwk',p.publicKey)});
await a.evaluate(()=>{lang='ru';document.documentElement.dir='ltr';chatVerificationOpen('bobby')});
await a.waitForFunction(()=>$('#arevVerifyStatus')?.textContent.includes('изменился'));
assert.equal(await a.locator('#arevSafetyCode').count(),0);assert.equal(await a.locator('.arev-verify-confirmed').count(),0);
changedKey=null;await a.locator('[data-verify-retry]').tap();await a.waitForFunction(()=>$('#arevVerifyStatus')?.classList.contains('arev-verify-confirmed'));
assert.equal(await a.locator('#arevSafetyCode').getAttribute('aria-label'),codeA);
await a.locator('#arevChatVerify [data-act="close"]').tap();await a.evaluate(()=>{openChat(ckey(me,SYSU));chatMenu(ckey(me,SYSU))});assert.equal(await a.locator('[data-act="chatProtection"]').count(),0);
console.log('PASS actual two independent ECDH transport identities: matching 60-digit codes, wrong input rejected, local confirmation persists, Arabic narrow layout, changed key blocked, system chat excluded');
}finally{await browser?.close();await new Promise(r=>srv.close(r));f.close()}})().catch(e=>{console.error(e);process.exitCode=1});
