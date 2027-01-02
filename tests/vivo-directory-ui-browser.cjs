'use strict';const assert=require('node:assert/strict'),http=require('node:http'),path=require('node:path'),fs=require('node:fs/promises'),{chromium}=require('playwright'),fixture=require('./vivo-contract-v6.cjs');
(async()=>{const identities=[['11111111-1111-4111-8111-111111111111','alice'],['22222222-2222-4222-8222-222222222222','bobby'],['33333333-3333-4333-8333-333333333333','carol']],f=fixture(identities),base=path.resolve(__dirname,'..');let browser;const srv=http.createServer(async(req,res)=>{const u=new URL(req.url,'http://127.0.0.1'),relative=u.pathname==='/'?'index.html':u.pathname.slice(1),file=path.resolve(base,relative);if(!file.startsWith(base+path.sep)){res.writeHead(404);res.end();return}try{const data=await fs.readFile(file);res.setHeader('content-type',file.endsWith('.html')?'text/html; charset=utf-8':file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'application/octet-stream');res.end(data)}catch{res.writeHead(404);res.end()}});await new Promise(r=>srv.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+srv.address().port;
let oldSearch=false;let exactFallbacks=0;let lookupDelay=0,lookupDeny=false,chosenLookups=0,chosenPeerReads=0;
try{browser=await chromium.launch({...(process.env.AREV_CHROMIUM_PATH?{executablePath:process.env.AREV_CHROMIUM_PATH}:{}),headless:true,args:['--no-sandbox']});const pages={};for(const [id,username] of identities.slice(0,2)){const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,serviceWorkers:'block'});const page=await context.newPage();pages[username]=page;page.on('pageerror',e=>console.log('PAGE ERROR '+id+': '+e.message));await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());await page.exposeFunction('fixtureRequest',async(endpoint,body,device)=>{if(oldSearch&&endpoint==='/v6/profiles/search')return body.prefix.length<3?{error:'HTTP 400',status:400}:{value:{profiles:[]}};if(oldSearch&&endpoint==='/v6/profiles/lookup')exactFallbacks++;if(username==='alice'&&endpoint==='/v6/profiles/lookup'&&body?.username==='bobby'){chosenLookups++;if(lookupDelay)await new Promise(r=>setTimeout(r,lookupDelay));if(lookupDeny)return {error:'HTTP 404',status:404}}if(username==='alice'&&endpoint==='/v6/profiles/peer'&&body?.id===identities[1][0])chosenPeerReads++;if(endpoint==='/v6/profiles/search'&&body?.prefix==='b')await new Promise(r=>setTimeout(r,700));const r=f.call(body===null?'GET':'POST',endpoint,id,body===null?undefined:body,device);if(r.status>=400)return {error:'HTTP '+r.status,status:r.status};return {value:r.out??null}});await page.goto(origin+'/');await page.waitForFunction(()=>window.AreVOriginalBindings&&window.AreVOriginalTransport&&typeof go==='function');await page.evaluate(async({id,username})=>{const pair=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']);const token=Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');const request=async(p,b,t)=>{const r=await fixtureRequest(p,b??null,t??null);if(r.error)throw Error(r.error);return r.value};const pub=await crypto.subtle.exportKey('jwk',pair.publicKey);await request('/v6/device/first',{publicKey:pub,deviceId:crypto.randomUUID(),deviceToken:btoa(String.fromCharCode(...new Uint8Array(token.match(/../g).map(x=>parseInt(x,16))))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,''),label:'Fixture browser'});const deviceToken=btoa(String.fromCharCode(...new Uint8Array(token.match(/../g).map(x=>parseInt(x,16))))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');const profile={id,username};const store=new Map();const transport=window.AreVOriginalTransport.open({profile,identity:{privateKey:pair.privateKey,publicKey:pub,device:{token:deviceToken}},request,store:{get:k=>store.get(k),put:(k,v)=>store.set(k,v)}});window.fixtureTransport=transport;await window.AreVOriginalBindings.enter({profile,transport,store:{get:k=>store.get(k),put:(k,v)=>store.set(k,v)}})},{id,username});}
const a=pages.alice,b=pages.bobby;
f.db.prepare('INSERT INTO vivo_profile_details VALUES(?,?,?)').run(identities[1][0],'A very long profile name that has to fit in one mobile row','');
await a.evaluate(()=>{lang='en';theme='dark';applyAll();go('chats')});
assert(await a.locator('.arev-directory-clear').isHidden());
async function geometry(page,rtl){
 const x=await page.evaluate(()=>{
  const box=document.querySelector('.arev-directory-search'),input=document.querySelector('#pIn'),icon=document.querySelector('.arev-directory-search-icon'),clear=document.querySelector('.arev-directory-clear'),row=document.querySelector('[data-directory-user="bobby"]'),av=row?.querySelector('.av'),nm=row?.querySelector('.arev-directory-name>b'),mark=row?.querySelector('mark'),r=e=>e?.getBoundingClientRect().toJSON();
  const color=getComputedStyle(mark).color,probe=document.createElement('span');probe.style.color='var(--ar-accent,var(--a))';row.append(probe);const accent=getComputedStyle(probe).color;probe.remove();
  return {dir:document.documentElement.dir,box:r(box),boxStyle:parseFloat(getComputedStyle(box).height),rowStyle:parseFloat(getComputedStyle(row).height),avStyle:parseFloat(getComputedStyle(av).width),input:r(input),icon:r(icon),clear:r(clear),row:r(row),av:r(av),name:r(nm),nameScroll:nm.scrollWidth,nameClient:nm.clientWidth,nameOverflow:getComputedStyle(nm).textOverflow,rootScroll:document.documentElement.scrollWidth,rootWidth:document.documentElement.clientWidth,innerOutline:getComputedStyle(input).outlineStyle,innerShadow:getComputedStyle(input).boxShadow,clearLabel:clear.getAttribute('aria-label'),mark:mark.textContent,color,accent,username:row.querySelector('small').textContent};
 });
 console.log('geometry',JSON.stringify({rtl,box:x.box.height,row:x.row.height,avatar:x.av.width,icon:x.icon.left,clear:x.clear.left,name:x.nameClient,overflow:x.nameOverflow}));
 assert(Math.abs(x.boxStyle-58)<0.2);assert(x.rowStyle>=53.8&&x.rowStyle<=58.2);assert(Math.abs(x.avStyle-38)<0.2);assert(x.box.height<=60&&x.row.height<=58);assert.equal(x.innerOutline,'none');assert.equal(x.innerShadow,'none');assert.equal(x.nameOverflow,'ellipsis');assert(x.nameScroll>=x.nameClient);assert.equal(x.mark,'o');assert.equal(x.username,'@bobby');assert.equal(x.color,x.accent);
 assert(x.rootScroll<=x.rootWidth+1);
 if(rtl){assert.equal(x.dir,'rtl');assert(x.icon.left>x.clear.left);assert.equal(x.clearLabel,'مسح البحث')}
 else{assert.equal(x.dir,'ltr');assert(x.icon.left<x.clear.left);assert.equal(x.clearLabel,'Clear search')}
}
if(await a.locator('#pIn').isHidden())await a.locator('#arevNavSearch').click();await a.locator('#pIn').fill('O');
await a.locator('.arev-directory-note[data-kind=loading] .arev-directory-spinner').waitFor();
await a.locator('[data-directory-user="bobby"]').waitFor({timeout:10000});
await geometry(a,false);
await a.evaluate(()=>{lang='ar';theme='light';applyAll();render()});
await a.locator('[data-directory-user="bobby"]').waitFor({timeout:10000});
await geometry(a,true);
assert.equal(await a.locator('[data-directory-user="bobby"] small bdi').getAttribute('dir'),'ltr');
await a.locator('.arev-directory-clear').tap();
assert.equal(await a.locator('#pIn').inputValue(),'');
assert(await a.locator('.arev-directory-clear').isHidden());
assert.equal(await a.locator('[data-directory-user]').count(),0);
await a.locator('#pIn').fill('zzz');
await a.locator('.arev-directory-note[data-kind=empty] [data-directory-retry]').waitFor({timeout:10000});
await a.locator('.arev-directory-note[data-kind=empty] [data-directory-retry]').tap();
await a.locator('.arev-directory-note[data-kind=loading]').waitFor({timeout:10000});
await a.locator('.arev-directory-note[data-kind=empty]').waitFor({timeout:10000});
await a.locator('#pIn').fill('O');
await a.locator('[data-directory-user="bobby"]').waitFor({timeout:10000});
// Deliberately delay the verification API by 2.5 s. The actual profile
// frame and its known identity must appear immediately, but actions remain
// unavailable and identity isn't saved until the server confirms.
lookupDelay=2500;lookupDeny=true;
const pre=a.locator('.gfL[data-directory-preview="bobby"]'),verified=a.locator('.gfL[data-prof="bobby"]');
let before=Date.now();await a.locator('[data-directory-user="bobby"]').tap();await pre.waitFor({timeout:700});assert(Date.now()-before<700,'slow verification blocked profile display');
assert(await pre.locator('.nmx').isVisible());assert.equal(await pre.locator('.sb').innerText(),'','no checking-profile label on initial paint');assert((await pre.locator('.nmx').innerText()).includes('A very long profile name'));
assert(await pre.locator('[data-gf=write]').isDisabled());assert(await pre.locator('[data-ag=shop]').isDisabled());
assert.equal(await a.evaluate(()=>readArevRoute()?.peer??null),null);assert.equal(await a.evaluate(()=>users().bobby?.publicId??null),null);
await pre.waitFor({state:'detached',timeout:4500});assert.equal(await verified.count(),0,'unavailable identity was promoted');assert.equal(await a.evaluate(()=>users().bobby?.publicId??null),null);
lookupDeny=false;
// Closing while a lookup is pending must never reopen that profile.
await a.locator('[data-directory-user="bobby"]').waitFor();await a.locator('[data-directory-user="bobby"]').tap();await pre.waitFor({timeout:700});await pre.locator('[data-gf=close]').tap();await a.waitForTimeout(2750);assert.equal(await verified.count(),0);assert.equal(await pre.count(),0);
assert.equal(await a.evaluate(()=>users().bobby?.publicId??null),null);
await a.locator('[data-directory-user="bobby"]').waitFor();
const callsBefore=chosenLookups,peersBefore=chosenPeerReads;before=Date.now();await a.locator('[data-directory-user="bobby"]').tap();await pre.waitFor({timeout:700});const paintMs=Date.now()-before;assert(paintMs<700);
await a.evaluate(()=>{window.previewLayer=document.querySelector('.gfL[data-directory-preview="bobby"]')});
await verified.waitFor({timeout:5000});assert.equal(await a.evaluate(()=>window.previewLayer===document.querySelector('.gfL[data-prof="bobby"]')),true,'profile layer was recreated');
assert(await verified.locator('[data-gf=write]').isEnabled());assert.equal(chosenLookups-callsBefore,1);assert.equal(chosenPeerReads-peersBefore,0,'redundant profile fetch');
assert.equal(await a.evaluate(()=>users().bobby.publicId),identities[1][0]);console.log('Profile visible after',paintMs,'ms with 2500 ms network delay');
// Exact search starts a bounded read ahead of time; after the full response
// arrived the selected card is usable immediately, without another lookup.
await verified.locator('[data-gf=close]').tap();lookupDelay=1200;
const prefetchBefore=chosenLookups;await a.locator('#pIn').fill('bobby');await a.locator('[data-directory-user="bobby"]').waitFor();await a.waitForTimeout(1400);assert.equal(chosenLookups-prefetchBefore,1,'exact search did not preload profile');
before=Date.now();await a.locator('[data-directory-user="bobby"]').tap();await verified.waitFor({timeout:650});const fullMs=Date.now()-before;assert(fullMs<650,'preloaded full profile was not ready');assert.equal(chosenLookups-prefetchBefore,1,'click made redundant lookup');assert(await verified.locator('[data-gf=write]').isEnabled());console.log('Complete prefetched profile:',fullMs,'ms (1.2 s API)');
lookupDelay=0;await verified.locator('[data-gf="write"]').tap({timeout:10000});
await a.waitForFunction(()=>view==='chat'&&peerOf(chat)==='bobby',{},{timeout:10000});
await a.locator('#cIn').fill('Search UI visual regression');
await a.locator('#sendB').tap({timeout:10000});
await b.waitForFunction(()=>msgs(ckey('alice','bobby')).some(m=>m.text==='Search UI visual regression'),{},{timeout:10000});
console.log('PASS compact search: mobile dark LTR/light RTL, themed match highlight, clear, loading/empty/retry, existing real encrypted message delivery');
}finally{await browser?.close();await new Promise(r=>srv.close(r));f.close()}})().catch(e=>{console.error(e);process.exitCode=1});
