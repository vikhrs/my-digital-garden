'use strict';const assert=require('node:assert/strict'),http=require('node:http'),path=require('node:path'),fs=require('node:fs/promises'),{chromium}=require('playwright'),fixture=require('./vivo-contract-v6.cjs');
(async()=>{const identities=[['11111111-1111-4111-8111-111111111111','alice'],['22222222-2222-4222-8222-222222222222','bobby'],['33333333-3333-4333-8333-333333333333','carol']],f=fixture(identities),base=path.resolve(__dirname,'..');let browser;const srv=http.createServer(async(req,res)=>{const u=new URL(req.url,'http://127.0.0.1'),relative=u.pathname==='/'?'index.html':u.pathname.slice(1),file=path.resolve(base,relative);if(!file.startsWith(base+path.sep)){res.writeHead(404);res.end();return}try{const data=await fs.readFile(file);res.setHeader('content-type',file.endsWith('.html')?'text/html; charset=utf-8':file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'application/octet-stream');res.end(data)}catch{res.writeHead(404);res.end()}});await new Promise(r=>srv.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+srv.address().port;
try{browser=await chromium.launch({...(process.env.AREV_CHROMIUM_PATH?{executablePath:process.env.AREV_CHROMIUM_PATH}:{}),headless:true,args:['--no-sandbox']});const pages={};for(const [id,username] of identities.slice(0,1)){const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});const page=await context.newPage();pages[username]=page;page.on('pageerror',e=>console.log('PAGE ERROR '+id+': '+e.message));await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());await page.exposeFunction('fixtureRequest',async(endpoint,body,device)=>{const r=f.call(body===null?'GET':'POST',endpoint,id,body===null?undefined:body,device);if(r.status>=400)return {error:'HTTP '+r.status,status:r.status};return {value:r.out??null}});await page.goto(origin+'/');await page.waitForFunction(()=>window.AreVOriginalBindings&&window.AreVOriginalTransport&&typeof go==='function');await page.evaluate(async({id,username})=>{const pair=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']);const token=Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');const request=async(p,b,t)=>{const r=await fixtureRequest(p,b??null,t??null);if(r.error)throw Error(r.error);return r.value};const pub=await crypto.subtle.exportKey('jwk',pair.publicKey);await request('/v6/device/first',{publicKey:pub,deviceId:crypto.randomUUID(),deviceToken:btoa(String.fromCharCode(...new Uint8Array(token.match(/../g).map(x=>parseInt(x,16))))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,''),label:'Fixture browser'});const deviceToken=btoa(String.fromCharCode(...new Uint8Array(token.match(/../g).map(x=>parseInt(x,16))))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');const profile={id,username};const store=new Map();const transport=window.AreVOriginalTransport.open({profile,identity:{privateKey:pair.privateKey,publicKey:pub,device:{token:deviceToken}},request,store:{get:k=>store.get(k),put:(k,v)=>store.set(k,v)}});window.fixtureTransport=transport;await window.AreVOriginalBindings.enter({profile,transport,store:{get:k=>store.get(k),put:(k,v)=>store.set(k,v)}})},{id,username});}


const a=pages.alice;
const crypto=require('node:crypto'),pub=crypto.generateKeyPairSync('ec',{namedCurve:'prime256v1'}).publicKey.export({format:'jwk'}),token=crypto.randomBytes(32).toString('base64url');assert.equal(f.call('POST','/v6/device/first',identities[1][0],{publicKey:pub,deviceId:'bobby_fixture_1234567890',deviceToken:token,label:'Fixture'}).status,201);
await a.evaluate(()=>{lang='ru';document.documentElement.dataset.appearance='red';applyAll();go('chats')});
const search=a.locator('#arevNavSearch'),input=a.locator('#pIn');
for(const [width,height] of [[320,720],[390,844],[820,1180],[1180,820]]) {
 await a.setViewportSize({width,height});
 for(const mode of ['dark','light']) {
 await a.evaluate(mode=>{document.documentElement.dataset.theme=mode;go('chats')},mode);
 await a.waitForFunction(()=>{const p=$('#lgPill'),b=$('nav .nb.on');return !$('nav').classList.contains('arev-nav-motion')&&p?.classList.contains('show')&&Math.abs(p.getBoundingClientRect().left-b.getBoundingClientRect().left)<1});
 const geom=await a.evaluate(()=>{const n=$('nav'),s=$('#arevNavSearch'),p=$('#lgPill'),r=e=>e.getBoundingClientRect().toJSON();return{n:r(n),s:r(s),p:r(p),tabs:[...n.querySelectorAll('.nb')].map(e=>({rect:r(e),text:e.querySelector('.arev-nav-label')?.textContent,visible:getComputedStyle(e.querySelector('.arev-nav-label')).display!=='none',active:e.classList.contains('on'),label:e.getAttribute('aria-label'),icons:e.querySelectorAll('svg').length})),searchbg:getComputedStyle(s).backgroundColor,navbg:getComputedStyle(n).backgroundColor,navImage:getComputedStyle(n).backgroundImage,searchImage:getComputedStyle(s).backgroundImage,navFilter:getComputedStyle(n).backdropFilter,searchFilter:getComputedStyle(s).backdropFilter}});
 console.log('Geometry',width,mode,geom.n.width,geom.n.height,geom.s.width,geom.s.height,geom.searchbg===geom.navbg);
 assert(geom.n.right+4<geom.s.left&&geom.s.right<=width&&geom.n.left>=0);assert(Math.abs(geom.n.height-geom.s.height)<2);assert.equal(geom.navbg,geom.searchbg);assert.match(geom.navbg,/^rgb\(/);assert.equal(geom.navImage,'none');assert.equal(geom.searchImage,'none');assert.equal(geom.navFilter,'none');assert.equal(geom.searchFilter,'none');assert(Math.abs(geom.s.width-geom.s.height)<1);assert(Math.abs((geom.s.right-geom.n.left)-Math.min(width*.8,320))<2);assert(Math.abs(geom.s.height-Math.max(44,Math.min(width*.141,56)))<1);assert.equal(geom.tabs.length,4);assert(geom.tabs.every(t=>t.rect.width>=28&&t.label&&t.text===t.label&&!t.visible&&t.icons===1));assert(await input.isHidden());
 for(const tab of ['profile','games','settings']) {await a.locator('nav [data-view="'+tab+'"]').tap();await a.waitForFunction(tab=>view===tab,tab);await search.tap();assert.equal(await a.evaluate(()=>view),'directory');assert(await a.locator('.arev-global-top h1').isVisible());assert(await a.locator('.arev-global-state').isVisible());assert(await a.locator('#stbar').isHidden());assert(await search.isHidden());assert(await input.isVisible());assert.notEqual(await a.evaluate(()=>document.activeElement.id),'pIn','opening directory must not focus the keyboard');assert.equal(await a.locator('.arev-global-top h1').innerText(),'Поиск');assert.equal(await search.getAttribute('aria-expanded'),'true');await a.locator('.arev-directory-dismiss').tap();assert(await input.isHidden());assert.equal(await a.evaluate(()=>view),tab)}
 }
}
await a.setViewportSize({width:320,height:720});
for(const locale of ['ru','en','hy','el','ar']){
 await a.evaluate(locale=>{lang=locale;applyAll();go('chats')},locale);
 for(const tab of ['chats','profile','games','settings']){
  await a.locator('nav [data-view="'+tab+'"]').tap();await a.waitForFunction(tab=>view===tab,tab);
  await a.waitForFunction(()=>{const p=$('#lgPill'),b=$('nav .nb.on');return !$('nav').classList.contains('arev-nav-motion')&&p?.classList.contains('show')&&Math.abs(p.getBoundingClientRect().left-b.getBoundingClientRect().left)<1&&Math.abs(p.getBoundingClientRect().width-b.getBoundingClientRect().width)<1});
  const m=await a.evaluate(()=>{const n=$('nav'),b=$('nav .nb.on'),label=b.querySelector('.arev-nav-label'),icon=b.querySelector('svg'),r=e=>e.getBoundingClientRect().toJSON(),br=r(b),lr=r(label),ir=r(icon);return{dir:document.documentElement.dir,nav:r(n),button:br,label:lr,icon:ir,activeLabel:label.textContent,expected:(arevSectionTitles[lang]||arevSectionTitles.en)[b.dataset.view],others:[...n.querySelectorAll('.nb:not(.on)')].map(e=>({r:r(e),display:getComputedStyle(e.querySelector('.arev-nav-label')).display})),textW:label.scrollWidth,clientW:label.clientWidth,search:r($('#arevNavSearch'))}});
  assert.equal(m.activeLabel,m.expected);assert(m.button.left>=m.nav.left&&m.button.right<=m.nav.right);assert(m.nav.right<m.search.left&&m.search.right<=320);const ordered=[m.button,...m.others.map(q=>q.r)].sort((a,b)=>a.left-b.left);assert(ordered.every((r,i)=>!i||r.left>=ordered[i-1].right-.5));assert(m.icon.left>=m.button.left&&m.icon.right<=m.button.right);assert.equal(m.label.width,0);assert(m.others.every(q=>q.r.width>=26&&Math.abs(m.button.width-q.r.width)<1&&q.display==='none'&&q.r.left>=m.nav.left&&q.r.right<=m.nav.right));assert.equal(m.dir,locale==='ar'?'rtl':'ltr');console.log(locale,tab,m.activeLabel,Math.round(m.button.width),Math.round(m.label.width))
 }
}
// Drag in RTL from the rightmost chat tab to the leftmost settings tab.
await a.evaluate(()=>go('chats'));
const rtlCd=await a.context().newCDPSession(a),rtlStart=await a.locator('nav [data-view=chats]').boundingBox(),rtlEnd=await a.locator('nav [data-view=settings]').boundingBox();
const rx=rtlStart.x+rtlStart.width/2,re=rtlEnd.x+rtlEnd.width/2,ry=rtlStart.y+rtlStart.height/2;assert(rx>re);
await rtlCd.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:rx,y:ry}]});
for(let i=1;i<=5;i++)await rtlCd.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:rx+(re-rx)*i/5,y:ry}]});
await rtlCd.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await a.waitForFunction(()=>view==='settings');await rtlCd.detach();
await a.setViewportSize({width:390,height:844});await a.evaluate(()=>{lang='ru';applyAll();go('chats')});


// Keep real page movement, without ever creating a view-transition overlay.
await a.waitForFunction(()=>!$('nav').classList.contains('arev-nav-motion')&&!arevTabFallback.length);
await a.evaluate(()=>{window.__dockSnapshotStarts=0;if(typeof document.startViewTransition==='function'){const original=document.startViewTransition.bind(document);document.startViewTransition=(...args)=>{window.__dockSnapshotStarts++;return original(...args)}}});
await a.locator('nav [data-view=settings]').tap();await a.waitForFunction(()=>view==='settings');
const content=await a.evaluate(()=>({animations:arevTabFallback.map(x=>({target:x.effect.target.id||x.effect.target.tagName,frames:x.effect.getKeyframes()})),snapshots:window.__dockSnapshotStarts,active:view}));
assert.equal(content.active,'settings');assert.equal(content.snapshots,0);assert(content.animations.some(x=>x.target==='HEADER'&&x.frames[0].translate.startsWith('28%')&&x.frames[0].opacity==='0'));assert(!content.animations.some(x=>x.target==='screen'),'touch scrolling pane must stay in the same compositor layer');
await a.waitForFunction(()=>!arevTabFallback.length&&!$('nav').classList.contains('arev-nav-motion'));
await a.locator('nav [data-view=chats]').tap();await a.waitForFunction(()=>view==='chats');
assert(await a.evaluate(()=>arevTabFallback.some(x=>x.effect.target.tagName==='HEADER'&&x.effect.getKeyframes()[0].translate.startsWith('-28%'))));
await a.waitForFunction(()=>!arevTabFallback.length&&!$('nav').classList.contains('arev-nav-motion'));
console.log('PASS safe header transition and stationary touch content; no dock snapshots');
// Reproduce text that would otherwise escape a scroll pane with a high
// z-index. Check the real hit-test order on each frame and after the animation.
const stack=await a.evaluate(async()=>{
 const insert=()=>{const el=document.createElement('div');el.id='dock-overpaint-probe';el.textContent='HIGH STACK TEXT';el.style.cssText='position:absolute;inset:0;background:#ff00ff;color:white;z-index:9999;pointer-events:auto;font-size:30px';$('#screen').append(el);return el};
 const top=()=>{const nav=$('nav'),search=$('#arevNavSearch');return [nav,search].every(e=>{const r=e.getBoundingClientRect(),at=document.elementFromPoint(r.left+r.width*.5,r.top+r.height*.5);return at===e||e.contains(at)})};
 go('profile');let p=insert();const before=top();p.remove();arevSwitchTab('games');p=insert();const frames=[];const until=performance.now()+430;
 while(performance.now()<until){await new Promise(requestAnimationFrame);frames.push(top())}p.remove();
 return {before,frames,after:top(),screenZ:getComputedStyle($('#screen')).zIndex,screenIsolation:getComputedStyle($('#screen')).isolation}
});
assert(stack.before&&stack.after&&stack.frames.length>=4&&stack.frames.every(Boolean),JSON.stringify(stack));
assert.equal(stack.screenZ,'0');assert.equal(stack.screenIsolation,'isolate');console.log('PASS high-z scrolling text remains below both dock controls throughout switching');
await a.evaluate(()=>go('chats'));await a.waitForFunction(()=>!$('nav').classList.contains('arev-nav-motion')&&Math.abs($('#lgPill').getBoundingClientRect().left-$('nav .nb.on').getBoundingClientRect().left)<1);
// A tap really animates the whole dock: sample actual rendered button and glass geometry.
await a.waitForFunction(()=>!$('nav').classList.contains('arev-nav-motion'));
const animation=await a.evaluate(async()=>{
 const sample=()=>{const r=e=>e.getBoundingClientRect();return {x:r($('#lgPill')).left,w:r($('#lgPill')).width,tabWidth:r($('nav [data-view=settings]')).width,active:$('nav .nb.on').dataset.view,moving:$('nav').classList.contains('arev-nav-motion')}};
 const start=sample();go('settings');const immediate=sample();const frames=[];const until=performance.now()+560;
 while(performance.now()<until){await new Promise(requestAnimationFrame);frames.push(sample())}
 return {start,immediate,frames,end:sample()};
});
assert.equal(animation.immediate.active,'settings');assert(animation.immediate.moving);
assert(Math.abs(animation.immediate.x-animation.start.x)<2,'glass jumped at tap');
assert(Math.abs(animation.immediate.tabWidth-animation.start.tabWidth)<2,'button jumped at tap');
assert(animation.frames.filter(f=>f.x>animation.start.x+3&&f.x<animation.end.x-3).length>=4,'no intermediate glass frames');
assert(animation.frames.every(f=>Math.abs(f.tabWidth-animation.start.tabWidth)<1),'button width jumped during switching');
assert(!animation.end.moving);assert(animation.end.x>animation.start.x+80);assert(animation.frames.every(f=>Math.abs(f.w-animation.end.w)<2),'glass width jumped');
console.log('Smooth glass:',animation.frames.filter(f=>f.moving).length,'frames');
const rapid=await a.evaluate(async()=>{go('chats');await new Promise(r=>setTimeout(r,90));const before=$('#lgPill').getBoundingClientRect().left;go('profile');const after=$('#lgPill').getBoundingClientRect().left;await new Promise(r=>setTimeout(r,520));return {before,after,view,active:$('nav .nb.on').dataset.view,moving:$('nav').classList.contains('arev-nav-motion'),aligned:Math.abs($('#lgPill').getBoundingClientRect().left-$('nav .nb.on').getBoundingClientRect().left)<1}});
assert(Math.abs(rapid.before-rapid.after)<2&&rapid.view==='profile'&&rapid.active==='profile'&&!rapid.moving&&rapid.aligned,'rapid tap snaps or restores obsolete selection');
await a.evaluate(()=>{arevSwitchTab('games');arevSwitchTab('settings')});await a.waitForFunction(()=>view==='settings');await a.waitForTimeout(380);assert.equal(await a.evaluate(()=>view),'settings','obsolete queued transition overwrote newer tap');
await a.emulateMedia({reducedMotion:'reduce'});await a.evaluate(()=>go('chats'));assert.equal(await a.evaluate(()=>$('nav').classList.contains('arev-nav-motion')),false);await a.emulateMedia({reducedMotion:'no-preference'});
const cd=await a.context().newCDPSession(a),x1=await a.locator('nav [data-view=chats]').boundingBox(),x2=await a.locator('nav [data-view=settings]').boundingBox(),start=x1.x+x1.width/2,end=x2.x+x2.width/2,y=x1.y+x1.height/2;
await cd.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:start,y}]});for(let i=1;i<=5;i++)await cd.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:start+(end-start)*i/5,y}]});await cd.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await a.waitForFunction(()=>view==='settings');await a.waitForFunction(()=>{const b=$('#arevNavSearch'),r=b.getBoundingClientRect(),p=$('#lgPill'),t=$('nav .nb.on');return b===document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)&&Math.abs(p.getBoundingClientRect().left-t.getBoundingClientRect().left)<1&&Math.abs(p.getBoundingClientRect().width-t.getBoundingClientRect().width)<1});await a.waitForTimeout(250);await search.tap();await a.waitForFunction(()=>view==='directory');await input.fill('bob');await a.locator('[data-directory-user="bobby"]').waitFor({timeout:10000});
assert.equal(await a.evaluate(()=>arevScreenRoute().directorySearch),true);assert.equal(await a.evaluate(()=>arevScreenRoute().directoryOrigin.view),'settings');assert(await a.locator('.arev-global-state').isHidden());await a.evaluate(()=>{const r=readArevRoute();if(r)goRestore()});assert.equal(await input.inputValue(),'bob');assert(await input.isVisible());
await a.locator('.arev-directory-clear').tap();assert.equal(await input.inputValue(),'');assert(await input.isVisible());
await a.locator('.arev-directory-dismiss').tap();assert(await input.isHidden());assert.equal(await a.evaluate(()=>view),'settings');await search.tap();await input.press('Escape');assert(await input.isHidden());assert.equal(await a.evaluate(()=>view),'settings');
await a.setViewportSize({width:390,height:844});await search.tap();assert.notEqual(await a.evaluate(()=>document.activeElement.id),'pIn');
const badge=a.locator('.arev-global-search-badge');const normal=await badge.boundingBox();assert(Math.abs(normal.width-normal.height)<1);
await input.tap();assert.equal(await a.evaluate(()=>document.activeElement.id),'pIn');await a.setViewportSize({width:390,height:340});const keyboard=await badge.boundingBox();assert(Math.abs(keyboard.width-keyboard.height)<1&&Math.abs(keyboard.width-normal.width)<1,JSON.stringify({normal,keyboard}));await a.setViewportSize({width:390,height:844});await a.locator('.arev-directory-dismiss').tap();await a.evaluate(()=>go('chats'));
await a.evaluate(()=>{go('chats');const k=ckey(me,SYSU);openChat(k)});assert(await search.isHidden());
await cd.detach();console.log('PASS split navigation, selected-tab label, four device sizes and two color modes, touch swipe, search from every tab, no auto-focus, explicit tap focus, circular badge during keyboard resize, real directory result, clear, close, route state, hidden in conversation');
}finally{await browser?.close();await new Promise(r=>srv.close(r));f.close()}})().catch(e=>{console.error(e);process.exitCode=1});
