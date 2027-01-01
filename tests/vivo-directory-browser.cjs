'use strict';const assert=require('node:assert/strict'),http=require('node:http'),path=require('node:path'),fs=require('node:fs/promises'),{chromium}=require('playwright'),fixture=require('./vivo-contract-v6.cjs');
(async()=>{const identities=[['11111111-1111-4111-8111-111111111111','alice'],['22222222-2222-4222-8222-222222222222','bobby'],['33333333-3333-4333-8333-333333333333','carol']],f=fixture(identities),base=path.resolve(__dirname,'..');let browser;const srv=http.createServer(async(req,res)=>{const u=new URL(req.url,'http://127.0.0.1'),relative=u.pathname==='/'?'index.html':u.pathname.slice(1),file=path.resolve(base,relative);if(!file.startsWith(base+path.sep)){res.writeHead(404);res.end();return}try{const data=await fs.readFile(file);res.setHeader('content-type',file.endsWith('.html')?'text/html; charset=utf-8':file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'application/octet-stream');res.end(data)}catch{res.writeHead(404);res.end()}});await new Promise(r=>srv.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+srv.address().port;
let oldSearch=false;let exactFallbacks=0;
try{browser=await chromium.launch({...(process.env.AREV_CHROMIUM_PATH?{executablePath:process.env.AREV_CHROMIUM_PATH}:{}),headless:true,args:['--no-sandbox']});const pages={};for(const [id,username] of identities.slice(0,2)){const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,serviceWorkers:'block'});const page=await context.newPage();pages[username]=page;page.on('pageerror',e=>console.log('PAGE ERROR '+id+': '+e.message));await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());await page.exposeFunction('fixtureRequest',async(endpoint,body,device)=>{if(oldSearch&&endpoint==='/v6/profiles/search')return body.prefix.length<3?{error:'HTTP 400',status:400}:{value:{profiles:[]}};if(oldSearch&&endpoint==='/v6/profiles/lookup')exactFallbacks++;if(endpoint==='/v6/profiles/search'&&body?.prefix==='b')await new Promise(r=>setTimeout(r,700));const r=f.call(body===null?'GET':'POST',endpoint,id,body===null?undefined:body,device);if(r.status>=400)return {error:'HTTP '+r.status,status:r.status};return {value:r.out??null}});await page.goto(origin+'/');await page.waitForFunction(()=>window.AreVOriginalBindings&&window.AreVOriginalTransport&&typeof go==='function');await page.evaluate(async({id,username})=>{const pair=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']);const token=Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');const request=async(p,b,t)=>{const r=await fixtureRequest(p,b??null,t??null);if(r.error)throw Error(r.error);return r.value};const pub=await crypto.subtle.exportKey('jwk',pair.publicKey);await request('/v6/device/first',{publicKey:pub,deviceId:crypto.randomUUID(),deviceToken:btoa(String.fromCharCode(...new Uint8Array(token.match(/../g).map(x=>parseInt(x,16))))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,''),label:'Fixture browser'});const deviceToken=btoa(String.fromCharCode(...new Uint8Array(token.match(/../g).map(x=>parseInt(x,16))))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');const profile={id,username};const store=new Map();const transport=window.AreVOriginalTransport.open({profile,identity:{privateKey:pair.privateKey,publicKey:pub,device:{token:deviceToken}},request,store:{get:k=>store.get(k),put:(k,v)=>store.set(k,v)}});window.fixtureTransport=transport;await window.AreVOriginalBindings.enter({profile,transport,store:{get:k=>store.get(k),put:(k,v)=>store.set(k,v)}})},{id,username});}
const a=pages.alice,b=pages.bobby;
if(await a.locator('#pIn').isHidden())await a.locator('#arevNavSearch').click();await a.locator('#pIn').fill('O');
await a.locator('[data-directory-user="bobby"]').waitFor({timeout:10000});
assert.equal(await a.locator('[data-directory-user="bobby"]').count(),1);
assert.equal(await a.locator('[data-directory-user="alice"]').count(),0);
await a.locator('#pIn').fill(' @BOBBY ');
await a.locator('[data-directory-user="bobby"]').waitFor({timeout:10000});
if(await b.locator('#pIn').isHidden())await b.locator('#arevNavSearch').click();await b.locator('#pIn').fill('LIC');
await b.locator('[data-directory-user="alice"]').waitFor({timeout:10000});
// Race a slower previous search against a later search that must win.
await a.locator('#pIn').fill('b');await a.waitForTimeout(300);await a.locator('#pIn').fill('zzzz');
await a.locator('.arev-directory-note').filter({hasText:'No users found'}).waitFor({timeout:10000});
await a.waitForTimeout(900);assert.equal(await a.locator('[data-directory-user="bobby"]').count(),0);
oldSearch=true;await a.locator('#pIn').fill('w');
await a.locator('.arev-directory-note').filter({hasText:'Single-character search requires a server update.'}).waitFor({timeout:10000});
await a.locator('#pIn').fill('BOBBY');
await a.locator('[data-directory-user="bobby"]').waitFor({timeout:10000});assert(exactFallbacks>0);
oldSearch=false;
// Clearing and re-entering the same term must fetch fresh results.
await a.locator('#pIn').fill('');await a.locator('#pIn').fill('BOBBY');
await a.locator('[data-directory-user="bobby"]').tap({timeout:10000});
await a.locator('.gfL[data-prof="bobby"] [data-gf="write"]').tap({timeout:10000});
await a.waitForFunction(()=>view==='chat'&&peerOf(chat)==='bobby',{},{timeout:10000});
await b.locator('[data-directory-user="alice"]').tap({timeout:10000});
await b.locator('.gfL[data-prof="alice"] [data-gf="write"]').tap({timeout:10000});
await b.waitForFunction(()=>view==='chat'&&peerOf(chat)==='alice',{},{timeout:10000});
await a.locator('#cIn').fill('Directory fresh-account test');
await a.locator('#sendB').click({timeout:8000});
await b.waitForFunction(()=>msgs(chat).some(m=>m.text==='Directory fresh-account test'),{},{timeout:10000});
console.log('PASS actual UI: first character/substring/exact, stale search rejection, two fresh users opened each other and encrypted text delivered');
}finally{await browser?.close();await new Promise(r=>srv.close(r));f.close()}})().catch(e=>{console.error(e);process.exitCode=1});
