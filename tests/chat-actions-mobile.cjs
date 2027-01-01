'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{randomBytes,generateKeyPairSync}=require('node:crypto'),{chromium}=require('playwright'),fixture=require('./vivo-contract-v6.cjs');
(async()=>{
 const alice='11111111-1111-4111-8111-111111111111',bobby='22222222-2222-4222-8222-222222222222',f=fixture([[alice,'alice'],[bobby,'bobby']]),root=path.resolve(__dirname,'..');
 let browser,legacyCalls=0;
 try{
  const {publicKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'});assert.equal(f.call('POST','/v6/device/first',bobby,{publicKey:publicKey.export({format:'jwk'}),deviceId:'bobby_fixture_device_1',deviceToken:randomBytes(32).toString('base64url'),label:'fixture'}).status,201);
  let executablePath=process.env.CHROMIUM_PATH;
  if(!executablePath)try{executablePath=await(await import('@sparticuz/chromium')).default.executablePath()}catch{}
  if(!executablePath)try{executablePath=await(await import('../../browser-lab/node_modules/@sparticuz/chromium/build/esm/index.js')).default.executablePath()}catch{}
  browser=await chromium.launch({...(executablePath?{executablePath}:{}),headless:true,args:['--no-sandbox']});
  const context=await browser.newContext({viewport:{width:390,height:675},deviceScaleFactor:1,isMobile:true,hasTouch:true,serviceWorkers:'block'}),page=await context.newPage();
  page.on('pageerror',e=>console.error('PAGE',e.message));
  await page.route('**/*',async r=>{const u=new URL(r.request().url()),req=r.request();
   if(u.origin==='https://accounts.google.com')return r.fulfill({contentType:'application/javascript',body:`window.google={accounts:{id:{initialize(o){window.__testGoogle=o},renderButton(host,o){const frame=document.createElement('iframe');frame.srcdoc='<body>Sign in with Google</body>';frame.style.height='44px';frame.style.width=(Number(o.width)+20)+'px';host.append(frame);const b=document.createElement('button');b.textContent='Fixture Google';b.type='button';b.style.cssText='position:absolute;inset:0;opacity:0';b.onclick=()=>window.__testGoogle.callback({credential:'fixture-credential',state:o.state});host.append(b)},disableAutoSelect(){}}}}`});
   if(u.origin==='https://qxzmkvtprwnfhsjdblycgaeui.arevchat.com'){
    const headers={'Access-Control-Allow-Origin':'https://web.arevchat.com','Access-Control-Allow-Headers':'authorization,content-type,x-arev-device','Access-Control-Allow-Methods':'GET,POST,OPTIONS'};if(req.method()==='OPTIONS')return r.fulfill({status:204,headers});
    const body=req.postDataJSON()||{};let status=200,out;
    if(u.pathname==='/health')out={server:'ArevChat',authModes:true,messengerVersion:6,localHistory:true};
    else if(u.pathname==='/auth/google')out={token:'fixture-token',user:{id:alice}};
    else if(req.headers()['authorization']!=='Bearer fixture-token')return r.fulfill({status:401,headers});
    else if(u.pathname==='/auth/me')out={id:alice,name:'Alice fixture',email:'alice@fixture.invalid'};
    else {const v=f.call(req.method(),u.pathname,alice,body,req.headers()['x-arev-device']);status=v.status;out=v.out}
    return r.fulfill({status,headers,contentType:'application/json',body:status===204?undefined:JSON.stringify(out||{})})
   }
   if(u.origin==='https://web.arevchat.com'){const file=u.pathname==='/'?'index.html':u.pathname.slice(1);return r.fulfill({path:path.join(root,file)}).catch(()=>r.abort())}
   if(u.hostname.endsWith('supabase.co'))legacyCalls++;return r.abort()
  });
  await page.goto('https://web.arevchat.com/');await page.locator('#vivoGoogleButton button').tap({timeout:15000});
  await page.waitForFunction(()=>window.AreVOriginalBindings?.active()&&!window.__arevOriginalPreview&&!window.__arevRestoringSession&&me==='alice'&&localStorage.arevVivoSessionHint==='1',{},{timeout:20000});
  const chat='alice::bobby';
  await page.evaluate(async k=>{const p=await window.AreVOriginalBindings.transport().lookup('bobby'),db=users();db.bobby={peer:true,hash:'peer:',publicName:'bobby',publicId:p.id,nick:'Bobby fixture',t:Date.now()};saveUsers(db);addMsg(k,{id:'fixture-message',text:'Keep this chat',from:'bobby',to:'alice',t:Date.now(),ok:true});await persistMsgs(k);go('chats')},chat);
  await page.locator('[data-chat="alice::bobby"]').waitFor();await page.locator('[data-chat="alice::bobby"]').scrollIntoViewIfNeeded();
  await page.evaluate(()=>{window.fixtureVibrations=[];Object.defineProperty(navigator,'vibrate',{configurable:true,value:v=>{window.fixtureVibrations.push(v);return true}})});
  const rc=await page.locator('[data-chat="alice::bobby"]').boundingBox(),touch=await context.newCDPSession(page);
  await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:Math.round(rc.x+rc.width/2),y:Math.round(rc.y+rc.height/2)}]});await page.waitForTimeout(650);await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await page.locator('#sheet.arev-chat-actions .arev-actions-menu').waitFor({timeout:5000}).catch(async e=>{console.log('MENU DEBUG',await page.evaluate(()=>({view,chat,me,sheet:$('#sheet')?.outerHTML.slice(0,5000),screen:$('#screen').innerText.slice(0,800),menu:chatMenu.toString().slice(0,400)})));throw e});
  assert.deepEqual(await page.evaluate(()=>window.fixtureVibrations),[],'User row long press must open menu silently');
    const check=async(lang,theme,appearance)=>page.evaluate(({lang:language,theme,appearance,chat})=>{
   lang=language;document.documentElement.dir=language==='ar'?'rtl':'ltr';document.documentElement.dataset.theme=theme;document.documentElement.dataset.appearance=appearance;chatMenu(chat);
   const box=$('#sheetBox'),menu=box.querySelector('.arev-actions-menu'),items=[...menu.children],b=box.getBoundingClientRect(),r=menu.getBoundingClientRect(),rows=items.map(e=>{const x=e.getBoundingClientRect(),icon=getComputedStyle(e.querySelector('.ico'));return{title:e.querySelector('b').textContent,description:e.querySelector('small').textContent,action:e.dataset.act||e.dataset.gf||e.dataset.ag,type:e.tagName,top:x.top,bottom:x.bottom,left:x.left,right:x.right,height:x.height,borderTop:getComputedStyle(e).borderTopWidth,marginTop:getComputedStyle(e).marginTop,textColor:getComputedStyle(e.querySelector('.grow b')).color,iconColor:icon.color,iconBackground:icon.backgroundImage||icon.backgroundColor,iconBgColor:icon.backgroundColor,iconX:e.querySelector('.ico').getBoundingClientRect().x,textX:e.querySelector('.grow').getBoundingClientRect().x}});
   return{rows,box:{top:b.top,bottom:b.bottom,client:box.clientHeight,scroll:box.scrollHeight},size:{w:innerWidth,h:innerHeight},dir:getComputedStyle(menu).direction}
  },{lang,theme,appearance,chat});
  const expected=['alias','chatPin','mute','chatArch','chatReport','chatBlock','chatDelMe','chatDelBoth'];
  let checked=0;
  for(const theme of ['dark','light'])for(const appearance of ['red','blue','cyan','pink','yellow','green','purple'])for(const language of ['ru','ar']){
   const v=await check(language,theme,appearance);assert.deepEqual(v.rows.map(x=>x.action),expected);assert(v.rows.every(x=>x.type==='BUTTON'&&x.description.length>0&&x.height>=42&&x.top>=Math.max(0,v.box.top)-1&&x.bottom<=Math.min(v.box.bottom,v.size.h)+1&&x.left>=-1&&x.right<=v.size.w+1),JSON.stringify({theme,appearance,language,...v}));
   assert.equal(new Set(v.rows.map(x=>x.textColor)).size,1,'All action titles use same color');assert.equal(new Set(v.rows.map(x=>x.iconColor+'|'+x.iconBackground+'|'+x.iconBgColor)).size,1,'Every icon uses one theme tile');
   assert(v.rows.every(x=>x.borderTop==='0px'&&x.marginTop==='0px'),'No separator or extra gap in any row');assert(v.rows.every(x=>language==='ar'?x.iconX>x.textX:x.iconX<x.textX));assert.equal(v.dir,language==='ar'?'rtl':'ltr');assert(v.box.scroll<=v.box.client+2,JSON.stringify(v));checked++;
  }
  for(const language of ['en','hy','el']){const v=await check(language,'dark','pink');assert.equal(v.rows.length,8);assert(v.rows.every(x=>x.bottom<=Math.min(v.box.bottom,v.size.h)+1));checked++}
  await check('ru','dark','pink');
  // The actual deletion handlers must ask separate confirmation. Cancel both.
  await page.locator('[data-act=chatDelMe]').tap();await page.locator('[data-n="1"]').waitFor();assert.match(await page.locator('[data-n="1"]').locator('..').innerText(),/только у себя|другого человека|собеседника/);await page.locator('[data-n="1"]').tap();
  await page.locator('[data-act=chatDelBoth]').tap();await page.locator('[data-n="1"]').waitFor();assert.match(await page.locator('[data-n="1"]').locator('..').innerText(),/у обоих|собеседника/);await page.locator('[data-n="1"]').tap();
  assert.equal(await page.evaluate(()=>msgs('alice::bobby').some(m=>m.id==='fixture-message')),true);assert.equal(f.db.prepare('SELECT count(*) n FROM vivo6_messages').get().n,0);
  // Preserve all rows at tiny viewport and larger system text via real scroll.
  await page.setViewportSize({width:320,height:400});await page.evaluate(()=>document.documentElement.style.fontSize='24px');await page.evaluate(()=>chatMenu('alice::bobby'));
  const dimensions=await page.locator('#sheetBox').evaluate(e=>({client:e.clientHeight,scroll:e.scrollHeight}));assert(dimensions.scroll>dimensions.client);
  await page.locator('[data-act=chatDelBoth]').scrollIntoViewIfNeeded();const last=await page.locator('[data-act=chatDelBoth]').boundingBox();assert(last.y>=0&&last.y+last.height<=400+1);assert.equal(await page.locator('.arev-actions-menu .arev-action-row').count(),8);
  // Now enter the actual conversation, not just its list context menu.
  await page.setViewportSize({width:390,height:675});await page.evaluate(()=>{document.documentElement.style.fontSize='';closeSheet();lang='ru';document.documentElement.dir='ltr';theme='dark';document.documentElement.dataset.appearance='pink';applyAll();openChat(ckey(me,'bobby'))});
  const openInner=async()=>{if(!await page.locator('.arev-inner-actions').isVisible())await page.locator('.arev-chat-head [data-act="chatMenu"]').tap();await page.locator('.arev-inner-actions').waitFor()};const returned=async()=>{await page.locator('.arev-inner-actions').waitFor();assert.equal(await page.locator('.arev-inner-actions .arev-action-row').count(),7)};
  const hp=await page.locator('.arev-chat-head-profile[data-act=contact]').boundingBox();await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:Math.round(hp.x+hp.width/2),y:Math.round(hp.y+hp.height/2)}]});await page.waitForTimeout(650);await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await returned();assert.deepEqual(await page.evaluate(()=>window.fixtureVibrations),[],'User header hold must be silent');
    await openInner();
  const inside=['shop','alias','chatSearch','chatReport','chatProtection','chatDelMe','chatDelBoth'];
  let innerChecks=0;
  for(const mode of ['dark','light'])for(const appearance of ['red','blue','cyan','pink','yellow','green','purple'])for(const language of ['ru','ar']){
   const v=await check(language,mode,appearance);assert.deepEqual(v.rows.map(x=>x.action),inside);assert(v.rows.every(x=>x.type==='BUTTON'&&x.description.length>0&&x.height>=42&&x.top>=Math.max(0,v.box.top)-1&&x.bottom<=Math.min(v.box.bottom,v.size.h)+1&&x.left>=-1&&x.right<=v.size.w+1),JSON.stringify({mode,appearance,language,...v}));
   assert.equal(new Set(v.rows.map(x=>x.textColor)).size,1,'All action titles use same color');assert.equal(new Set(v.rows.map(x=>x.iconColor+'|'+x.iconBackground+'|'+x.iconBgColor)).size,1);assert(v.rows.every(x=>x.borderTop==='0px'&&x.marginTop==='0px'));assert(v.rows.every(x=>language==='ar'?x.iconX>x.textX:x.iconX<x.textX));assert(v.box.scroll<=v.box.client+2);innerChecks++;
  }
  for(const language of ['en','hy','el']){const v=await check(language,'dark','pink');assert.deepEqual(v.rows.map(x=>x.action),inside);assert(v.rows.every(x=>x.bottom<=Math.min(v.box.bottom,v.size.h)+1));innerChecks++}
  await check('ru','dark','pink');
  if(process.env.AREV_UI_SCREENSHOTS)await page.screenshot({path:process.env.AREV_UI_SCREENSHOTS+'/inner-menu-ruby.png'});
  // Verify all seven original destinations without sending a gift, report, or deleting data.
  await page.locator('.arev-inner-actions [data-ag=shop]').tap();await page.locator('.agov.ag-shop').waitFor();await page.locator('.agov.ag-shop [data-ag=close]').first().tap();await page.locator('.agov.ag-shop').waitFor({state:'detached'});await returned();
  await openInner();await page.locator('.arev-inner-actions [data-gf=alias]').tap();await page.locator('#aliasIn').waitFor();await page.locator('#sheetBox [data-act=close]').tap();await returned();
  await openInner();await page.locator('.arev-inner-actions [data-act=chatSearch]').tap();await page.locator('#cqIn').waitFor();await page.locator('#cqX').tap();await returned();
  await openInner();await page.locator('.arev-inner-actions [data-act=chatReport]').tap();await page.locator('#crForm').waitFor();await page.locator('#sheetBox [data-act=close]').tap();await returned();
  await openInner();await page.locator('.arev-inner-actions [data-act=chatProtection]').tap();await page.locator('#arevSafetyCode').waitFor();assert.match(await page.locator('#arevSafetyCode').getAttribute('aria-label'),/^\d{60}$/);await page.locator('#arevChatVerify [data-act=close]').tap();await returned();
  await openInner();await page.locator('.arev-inner-actions [data-act=chatDelMe]').tap();await page.locator('[data-n="1"]').waitFor();await page.locator('[data-n="1"]').tap();
  await page.locator('.arev-inner-actions').waitFor();await page.locator('.arev-inner-actions [data-act=chatDelBoth]').tap();await page.locator('[data-n="1"]').waitFor();await page.locator('[data-n="1"]').tap();
  assert.equal(await page.evaluate(()=>msgs('alice::bobby').some(m=>m.id==='fixture-message')),true);
  await page.locator('.arev-inner-actions [data-act=chatReport]').tap();await page.locator('#crForm').waitFor();await page.locator('#sheet').tap({position:{x:5,y:5}});await returned();
  await page.locator('#sheetBox .bar [data-act=close]').tap();assert.equal(await page.locator('#sheet').isVisible(),false);
  const mb=await page.locator('#ml [data-id="fixture-message"]').boundingBox();await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:Math.round(mb.x+mb.width/2),y:Math.round(mb.y+mb.height/2)}]});await page.waitForTimeout(520);await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await page.locator('#pop [data-act=fwdMsg]').waitFor();assert.deepEqual(await page.evaluate(()=>window.fixtureVibrations),[15],'Message hold preserves haptics');await page.evaluate(()=>closePop());
    await page.evaluate(()=>msgMenu('fixture-message'));await page.locator('#pop [data-act=fwdMsg]').tap();await page.locator('#sheetBox [data-act=close]').tap();await page.locator('#pop [data-act=fwdMsg]').waitFor();await page.evaluate(()=>closePop());
  await page.evaluate(()=>{closeSheet();go('profile')});await page.locator('#screen [data-act=blockedList]').tap();await page.locator('.arev-blocked-empty').waitFor();assert.equal(await page.locator('.arev-blocked-row').count(),0);
await page.locator('#sheetBox .arev-settings-back [data-act=close]').tap();
await page.evaluate(async()=>{await blockUser('bobby');go('profile')});await page.locator('#screen [data-act=blockedList]').tap();await page.locator('.arev-blocked-row [data-act=unblock]').waitFor();assert.equal(await page.locator('.arev-blocked-account small').innerText(),'@bobby');const blockGeom=await page.locator('.arev-blocked-unblock').evaluate(e=>({rect:e.getBoundingClientRect().toJSON(),w:innerWidth,min:getComputedStyle(e).minHeight}));assert(blockGeom.rect.height>=42&&blockGeom.rect.right<=blockGeom.w+1,JSON.stringify(blockGeom));await page.locator('.arev-blocked-unblock').tap();await page.waitForFunction(()=>!isBlocked('bobby'));await page.locator('#screen [data-act=blockedList]').tap();await page.locator('.arev-blocked-empty').waitFor();await page.locator('#sheetBox .arev-settings-back [data-act=close]').tap();
console.log('PASS profile blocked empty, themed account row, real unblock action, return navigation');
await page.evaluate(()=>go('settings'));await page.locator('#screen [data-act=privacy]').tap();await page.locator('#sheetBox [data-act=accounts]').tap();await page.locator('#sheetBox .arev-settings-back [data-act=privacy]').tap();await page.locator('#sheetBox [data-act=devices]').waitFor();await page.locator('#sheetBox [data-act=devices]').tap();await page.locator('#linkedTextStatus').waitFor({state:'attached'});await page.locator('#sheetBox .arev-settings-back [data-act=privacy]').tap();await page.locator('#sheetBox [data-act=accounts]').waitFor();await page.locator('#sheetBox .arev-settings-back [data-act=close]').tap();
  await page.locator('#screen [data-act=chatData]').tap();await page.locator('#sheetBox [data-act=dataTransfer]').tap();await page.locator('#dataTransferPanel').waitFor();await page.locator('#sheetBox .arev-settings-back [data-act=chatData]').tap();await page.locator('#sheetBox [data-act=dataStorage]').waitFor();await page.locator('#sheetBox [data-act=dataStorage]').tap();await page.locator('#dataStoragePanel').waitFor();await page.locator('#sheetBox .arev-settings-back [data-act=chatData]').tap();await page.locator('#sheetBox [data-act=dataTransfer]').waitFor();await page.locator('#sheetBox .arev-settings-back [data-act=close]').tap();
  await page.evaluate(()=>go('chats'));assert.equal(await page.locator('#backupChatMenu').count(),0);await page.locator('nav [data-view=settings]').tap();await page.locator('#screen [data-act=chatData]').tap();await page.locator('#sheetBox [data-act=backupMenu]').tap();await page.locator('#backupMenuBox').waitFor();await page.locator('#sheetBox .arev-settings-back [data-act=chatData]').tap();await page.locator('#sheetBox .arev-settings-back [data-act=close]').tap();assert.equal(await page.locator('#sheet').isVisible(),false);await page.evaluate(()=>go('chats'));assert.equal(await page.evaluate(()=>view),'chats');
  await page.evaluate(()=>openChat(ckey(me,'bobby')));await openInner();
  await page.setViewportSize({width:320,height:400});await page.evaluate(()=>{document.documentElement.style.fontSize='24px';chatMenu(ckey(me,'bobby'))});
  const tiny=await page.locator('#sheetBox').evaluate(e=>({client:e.clientHeight,scroll:e.scrollHeight}));assert(tiny.scroll>tiny.client);await page.locator('.arev-inner-actions [data-act=chatDelBoth]').scrollIntoViewIfNeeded();assert.equal(await page.locator('.arev-inner-actions .arev-action-row').count(),7);
  assert.equal(legacyCalls,0);console.log('PASS '+checked+' list and '+innerChecks+' inner-menu theme/language/RTL checks; all seven inner actions open their real destinations; delete cancelled; small viewport and larger type scroll');
 }finally{await browser?.close();f.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
