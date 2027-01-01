'use strict';const assert=require('node:assert/strict'),http=require('node:http'),path=require('node:path'),fs=require('node:fs/promises'),{chromium}=require('playwright'),fixture=require('./vivo-contract-v6.cjs');
(async()=>{const identities=[['11111111-1111-4111-8111-111111111111','alice'],['22222222-2222-4222-8222-222222222222','bobby'],['33333333-3333-4333-8333-333333333333','carol']],f=fixture(identities),base=path.resolve(__dirname,'..');let browser;const srv=http.createServer(async(req,res)=>{const u=new URL(req.url,'http://127.0.0.1'),relative=u.pathname==='/'?'index.html':u.pathname.slice(1),file=path.resolve(base,relative);if(!file.startsWith(base+path.sep)){res.writeHead(404);res.end();return}try{const data=await fs.readFile(file);res.setHeader('content-type',file.endsWith('.html')?'text/html; charset=utf-8':file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'application/octet-stream');res.end(data)}catch{res.writeHead(404);res.end()}});await new Promise(r=>srv.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+srv.address().port;
let oldSearch=false;let exactFallbacks=0;
try{browser=await chromium.launch({...(process.env.AREV_CHROMIUM_PATH?{executablePath:process.env.AREV_CHROMIUM_PATH}:{}),headless:true,args:['--no-sandbox']});const pages={};for(const [id,username] of identities.slice(0,2)){const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,serviceWorkers:'block'});const page=await context.newPage();pages[username]=page;page.on('pageerror',e=>console.log('PAGE ERROR '+id+': '+e.message));await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());await page.exposeFunction('fixtureRequest',async(endpoint,body,device)=>{if(oldSearch&&endpoint==='/v6/profiles/search')return body.prefix.length<3?{error:'HTTP 400',status:400}:{value:{profiles:[]}};if(oldSearch&&endpoint==='/v6/profiles/lookup')exactFallbacks++;if(endpoint==='/v6/profiles/search'&&body?.prefix==='b')await new Promise(r=>setTimeout(r,700));const r=f.call(body===null?'GET':'POST',endpoint,id,body===null?undefined:body,device);if(r.status>=400)return {error:'HTTP '+r.status,status:r.status};return {value:r.out??null}});await page.goto(origin+'/');await page.waitForFunction(()=>window.AreVOriginalBindings&&window.AreVOriginalTransport&&typeof go==='function');await page.evaluate(async({id,username})=>{const pair=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']);const token=Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');const request=async(p,b,t)=>{const r=await fixtureRequest(p,b??null,t??null);if(r.error)throw Error(r.error);return r.value};const pub=await crypto.subtle.exportKey('jwk',pair.publicKey);await request('/v6/device/first',{publicKey:pub,deviceId:crypto.randomUUID(),deviceToken:btoa(String.fromCharCode(...new Uint8Array(token.match(/../g).map(x=>parseInt(x,16))))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,''),label:'Fixture browser'});const deviceToken=btoa(String.fromCharCode(...new Uint8Array(token.match(/../g).map(x=>parseInt(x,16))))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');const profile={id,username};const store=new Map();const transport=window.AreVOriginalTransport.open({profile,identity:{privateKey:pair.privateKey,publicKey:pub,device:{token:deviceToken}},request,store:{get:k=>store.get(k),put:(k,v)=>store.set(k,v)}});window.fixtureTransport=transport;await window.AreVOriginalBindings.enter({profile,transport,store:{get:k=>store.get(k),put:(k,v)=>store.set(k,v)}})},{id,username});}
const a=pages.alice;
await a.evaluate(async()=>{
 const p=await fixtureTransport.lookup('bobby'),db=users();
 db.bobby={peer:true,hash:'peer:',publicId:p.id,publicName:'bobby',nick:'Very long profile name that should truncate its own text, not the avatar or controls',t:Date.now()};saveUsers(db);
 localStorage['psLS_'+me]=JSON.stringify({bobby:Date.now()-3*3600000});
});
const themes=['winter','red','blue','cyan','pink','yellow','green','purple'],entries=['bobby','system','favorites'];let count=0;
for(const width of [320,390]){
 await a.setViewportSize({width,height:844});
 for(const mode of ['dark','light'])for(const appearance of themes){
  const checks=await a.evaluate(({mode,appearance})=>{
   lang='en';theme=mode;document.documentElement.dataset.appearance=appearance;applyAll();
   const out=[];
   for(const kind of ['bobby','system','favorites']){
    const who=kind==='system'?SYSU:kind==='favorites'?me:'bobby';
    openChat(ckey(me,who));const head=$('#screen .arev-chat-head'),bar=head.querySelector('.bar'),profile=head.querySelector('.arev-chat-head-profile'),copy=head.querySelector('.arev-chat-head-copy'),name=head.querySelector('#chatHeadName'),status=head.querySelector('#onl'),av=profile.querySelector('.av'),badge=profile.querySelector('.vb'),buttons=[...bar.querySelectorAll('button')],visible=buttons.filter(b=>getComputedStyle(b).display!=='none'),r=x=>x.getBoundingClientRect();
    if(kind==='favorites'){if(!av?.classList.contains('fav')||av.querySelectorAll('svg path').length!==2||getComputedStyle(av.querySelector('svg')).fill!=='none')throw Error('Saved messages icon missing or unthemed')}
    const actions=head.querySelector('.arev-chat-head-actions'),back=head.querySelector('[data-act=backChats]');const expected=who===SYSU?t('sysSub'):who===me?t('favSub'):(seenText(who)||(!users()[who]?.vivoSeenChecked&&window.AreVOriginalBindings?.active()?arevStatusUnknown():''));
    out.push({kind,pills:!!actions&&getComputedStyle(actions).borderRadius==='999px'&&getComputedStyle(back).borderRadius==='50%'&&Math.abs(r(back).width-r(back).height)<1&&r(actions).width>0&&visible.filter(x=>x!==back).every(x=>r(x).left>=r(actions).left-1&&r(x).right<=r(actions).right+1),actionW:r(actions).width,actionH:r(actions).height,menuW:r(head.querySelector('[data-act=chatMenu]')).width,actionBackground:getComputedStyle(actions).backgroundColor,actionShadow:getComputedStyle(actions).boxShadow,visible:visible.map(b=>b.dataset.act),labels:visible.map(b=>b.getAttribute('aria-label')),bounds:[...visible,profile,copy,av,...(badge?[badge]:[])].every(x=>r(x).left>=r(bar).left-1&&r(x).right<=r(bar).right+1),copyFits:r(copy).right<=r(profile).right+1,validName:name.textContent===(who===me?t('favT'):nickOf(who)),nameTitle:name.title===(who===me?t('favT'):nickOf(who)),status:status.textContent,expected,statusTitle:status.title,badge:who!==SYSU||!!badge,role:profile.getAttribute('role'),height:r(head).height,edge:getComputedStyle(head).borderBottomWidth,shadow:getComputedStyle(head).boxShadow,overflow:document.documentElement.scrollWidth>document.documentElement.clientWidth+1});
   }
   return out;
  },{mode,appearance});
  for(const x of checks){
   const peer=checks[0];assert.equal(x.actionH,peer.actionH);assert.equal(x.actionBackground,peer.actionBackground);assert.equal(x.actionShadow,peer.actionShadow);if(x.kind!=='bobby'){assert(x.actionW>=x.actionH+10,JSON.stringify({width,mode,appearance,x,peer}));assert.equal(x.actionW,x.menuW);assert(x.actionW<peer.actionW);}

   assert(x.pills&&x.bounds&&x.copyFits&&!x.overflow,JSON.stringify({width,mode,appearance,x}));
   assert(x.validName&&x.nameTitle&&x.badge);assert.equal(x.status,x.expected);assert.equal(x.statusTitle,x.expected);
   assert(x.labels.every(Boolean));assert.deepEqual(x.visible,x.kind==='bobby'?['backChats','callA','callV','chatMenu']:['backChats','chatMenu']);assert.equal(x.role,x.kind==='bobby'?'button':null);
   assert.equal(x.edge,'0px','No hard header divider');assert.notEqual(x.shadow,'none','Soft depth edge');assert(x.height<=78,'unexpectedly tall header '+JSON.stringify(x));count++;
  }
 }
}
await a.evaluate(()=>{lang='ar';theme='dark';document.documentElement.dataset.appearance='winter';applyAll();openChat(ckey(me,SYSU))});
assert(await a.evaluate(()=>{const h=$('.arev-chat-head'),b=h.querySelector('[data-act=backChats]'),m=h.querySelector('[data-act=chatMenu]');return document.documentElement.dir==='rtl'&&b.getBoundingClientRect().left>m.getBoundingClientRect().left&&getComputedStyle(b.querySelector('svg')).transform!=='none'}));
if(process.env.AREV_UI_SCREENSHOTS)await a.screenshot({path:process.env.AREV_UI_SCREENSHOTS+'/header-system-rtl.png'});
await a.evaluate(()=>{lang='en';applyAll();openChat(ckey(me,'bobby'))});
if(process.env.AREV_UI_SCREENSHOTS)await a.screenshot({path:process.env.AREV_UI_SCREENSHOTS+'/header-peer-ltr.png'});
await a.locator('.arev-chat-head-profile').press('Enter');
await a.locator('.gfL[data-prof="bobby"]').waitFor({timeout:10000});
await a.locator('.gfL[data-prof="bobby"] [data-gf="close"]').tap();await a.evaluate(()=>openChat(ckey(me,SYSU)));
await a.locator('.arev-chat-head [data-act="chatMenu"]').tap();await a.locator('#sheet').waitFor();
await a.evaluate(()=>{closeSheet();openChat(ckey(me,me))});
await a.locator('.arev-chat-head [data-act="chatMenu"]').tap();await a.locator('#sheet').waitFor();await a.evaluate(()=>closeSheet());
await a.locator('.arev-chat-head [data-act="backChats"]').tap();await a.locator('#arevNavSearch').waitFor({timeout:10000});assert(await a.locator('#pIn').isHidden());
console.log('PASS chat header '+count+' geometry/theme combinations; RTL mirrored back; verification and status preserved; keyboard profile, menu and back actions');
}finally{await browser?.close();await new Promise(r=>srv.close(r));f.close()}})().catch(e=>{console.error(e);process.exitCode=1});
