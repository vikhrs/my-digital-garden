'use strict';
const path=require('node:path'),assert=require('node:assert/strict'),{chromium}=require('playwright'),fixture=require('./vivo-contract-v6.cjs');
(async()=>{
 const owner='11111111-1111-4111-8111-111111111111',alt='22222222-2222-4222-8222-222222222222',friend='33333333-3333-4333-8333-333333333333';
 const deletedOld='44444444-4444-4444-8444-444444444444',expectBug=process.env.EXPECT_BUG==='1';
 const users=new Map([[owner,'ownerish'],[alt,'alternate'],[friend,'friendnew']]),f=fixture([[owner,'ownerish'],[alt,'alternate']]),root=path.resolve(__dirname,'..');let browser;
 const requests=[];
 try{
  browser=await chromium.launch({executablePath:process.env.AREV_CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});
  const context=()=>browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,serviceWorkers:'block'});
  async function preparePage(ctx,select){
   const page=await ctx.newPage();page.on('pageerror',e=>console.error('PAGE',e.message));
   await page.route('**/*',async r=>{
    const u=new URL(r.request().url()),req=r.request();
    if(u.origin==='https://accounts.google.com')return r.fulfill({contentType:'application/javascript',body:`window.google={accounts:{id:{initialize(o){window.__testGoogle=o},renderButton(host,o){const frame=document.createElement('iframe');frame.srcdoc='<body>Sign in with Google</body>';frame.style.height='44px';frame.style.width=(Number(o.width)+20)+'px';host.append(frame);const b=document.createElement('button');b.textContent='Fixture Google';b.type='button';b.style.cssText='position:absolute;inset:0;opacity:0';b.onclick=()=>window.__testGoogle.callback({credential:'fixture-credential',state:o.state});host.append(b)},disableAutoSelect(){}}}}`});
    if(u.origin==='https://qxzmkvtprwnfhsjdblycgaeui.arevchat.com'){
     const headers={'Access-Control-Allow-Origin':'https://web.arevchat.com','Access-Control-Allow-Headers':'authorization,content-type,x-arev-device','Access-Control-Allow-Methods':'GET,POST,OPTIONS'};
     if(req.method()==='OPTIONS')return r.fulfill({status:204,headers});
     const body=req.postDataJSON()||{};let status=200,out;
     const h=req.headers(),id=h.authorization?.replace(/^Bearer fixture-token-/,'');
     if(u.pathname==='/health')out={server:'ArevChat',authModes:true,messengerVersion:6,localHistory:true};
     else if(u.pathname==='/auth/google'){assert.equal(body.credential,'fixture-credential');const selected=select();assert(users.has(selected));if(body.mode==='register'){assert.equal(selected,friend);assert(body.consent.legal&&body.consent.age);f.db.prepare('INSERT INTO users VALUES (?,?,?,?,NULL)').run(friend,'google-'+friend,'friend@fixture.invalid','Friend fixture')}else assert.equal(body.mode,'login');out={token:'fixture-token-'+selected,user:{id:selected}}}
     else if(!users.has(id))return r.fulfill({status:401,headers,contentType:'application/json',body:'{}'});
     else if(u.pathname==='/auth/me')out={id,name:users.get(id),email:'test@fixture.invalid'};
     else {const v=f.call(req.method(),u.pathname,id,body,h['x-arev-device']);status=v.status;out=v.out;requests.push([id,u.pathname,status]);if(!['/v6/messages/poll','/v6/gifts/events','/v6/favorites/list','/v6/stories/list'].includes(u.pathname)&&status>=400)console.log(id.slice(0,3),u.pathname,status)}
     return r.fulfill({status,headers,contentType:'application/json',body:status===204?undefined:JSON.stringify(out||{})})
    }
    if(u.origin==='https://web.arevchat.com'){const file=u.pathname==='/'?'index.html':u.pathname.slice(1);return r.fulfill({path:path.join(root,file)}).catch(()=>r.abort())}
    return r.abort()
   });
   await page.goto('https://web.arevchat.com/');return page
  }
  async function ready(p,name){await p.waitForFunction(n=>window.AreVOriginalBindings?.active()&&me===n&&!window.__arevOriginalPreview&&!window.__arevOriginalOffline&&getComputedStyle(document.getElementById('app')).display!=='none',name,{timeout:25000});assert.equal(await p.evaluate(()=>window.AreVOriginalBindings.transport().profile.username),name)}
  let selected=owner;
  const a=await preparePage(await context(),()=>selected);
  await a.locator('#vivoGoogleButton button').click({timeout:15000});await ready(a,'ownerish');
  await a.evaluate(()=>accountsSheet());
  await a.locator('[data-act=accAdd]').click({timeout:10000});
  await a.waitForFunction(()=>!window.AreVOriginalBindings.active()&&me===null,{},{timeout:10000});
  selected=alt;await a.locator('#vivoGoogleButton button').click({timeout:15000});await ready(a,'alternate');
  assert.deepEqual((await a.evaluate(()=>Object.keys(vivoSavedAccounts()).sort())),['alternate','ownerish']);
  await a.evaluate(()=>accountsSheet());
  await a.locator('[data-act=accPick][data-id=ownerish]').click({timeout:10000});
  await ready(a,'ownerish');
  assert.equal(await a.evaluate(()=>window.AreVOriginalBindings.transport().profile.id),owner);
  await a.evaluate(old=>{ADS.u.friendnew={dl:Date.now()-200000,b:true,bu:old};ADS.del[old]=Date.now()-200000;adSave();go('chats')},deletedOld);
  if(await a.locator('#pIn').isHidden())await a.locator('#arevNavSearch').click();await a.locator('#pIn').fill('@friendnew');
  await a.locator('.arev-directory-note').filter({hasText:'No users found'}).waitFor({timeout:10000});
  const b=await preparePage(await context(),()=>friend);
  await b.locator('#vivoRegisterStart').click({timeout:15000});
  await b.locator('#rLegal').check();
  await b.locator('#rAge').check();
  await b.locator('#vivoGoogleRegisterButton button').click({timeout:15000});
  await b.locator('#vivoUsername').fill('friendnew');
  await b.locator('#vivoUsernameForm button[type=submit]').click({timeout:15000});
  await ready(b,'friendnew');
  assert.equal(f.db.prepare('SELECT count(*) n FROM vivo6_accounts WHERE user_id=?').get(friend).n,1);
  assert.equal(f.db.prepare('SELECT count(*) n FROM vivo6_devices WHERE user_id=?').get(friend).n,1);
  const localA=await a.evaluate(()=>window.AreVOriginalBindings.transport().lookup('friendnew'));
  assert.equal(localA.id,friend);assert.equal(localA.username,'friendnew');assert(localA.publicKey.x);
  // The old deleted/blocked nickname belonged to a distinct legacy UUID,
  // not the newly issued authenticated Vivo id.
  const legacyState=await a.evaluate(id=>window.arevAccount.local('friendnew',undefined,id),friend);
  assert.equal(legacyState,expectBug?'deleted':'');
  if(!expectBug){
   await a.locator('[data-directory-user="friendnew"]').waitFor({timeout:20000});
   assert.equal(await a.locator('#pIn').inputValue(),'@friendnew');
  }else{
   await a.locator('#pIn').fill('');await a.locator('#pIn').fill('friendnew');
   await a.locator('.arev-directory-note').filter({hasText:'No users found'}).waitFor({timeout:10000});
   await a.waitForTimeout(1000);assert.equal(await a.locator('[data-directory-user="friendnew"]').count(),0);
  }
  if(await b.locator('#pIn').isHidden())await b.locator('#arevNavSearch').click();await b.locator('#pIn').fill('ownerish');
  await b.locator('[data-directory-user="ownerish"]').click({timeout:10000});
  await b.locator('.gfL[data-prof="ownerish"] [data-gf="write"]').click({timeout:10000});
  await b.waitForFunction(()=>view==='chat'&&peerOf(chat)==='ownerish',{},{timeout:10000});
  await b.locator('#cIn').fill('Hello existing owner');
  await b.locator('#sendB').click({timeout:10000});
  const received=await a.waitForFunction(()=>msgs(ckey('ownerish','friendnew')).some(m=>m.text==='Hello existing owner'),{},{timeout:20000}).catch(async e=>{console.log('owner receive failure',await a.evaluate(()=>({me,view,ownerId:window.__arevOriginalOwnerId,offline:window.__arevOriginalOffline,current:window.AreVOriginalBindings.transport().profile,idx:chatIdx(),keys:Object.keys(users())})));throw e});
  assert(received);
  await a.evaluate(()=>{regRebuild();go('chats')});
  if(expectBug){
   assert.equal(await a.evaluate(()=>window.arevAccount.hidden('friendnew',users()['friendnew'])),true);
   assert.equal(await a.locator('[data-chat="friendnew::ownerish"]').count(),0);
   console.log('REPRODUCED one-way discovery and invisible received message: old legacy record for a DIFFERENT UUID hid the authentic current friend');
   return;
  }
  await a.locator('[data-chat="friendnew::ownerish"]').waitFor({timeout:10000});
  assert.equal(await a.evaluate(()=>regBad('friendnew')),false);
  await a.locator('[data-chat="friendnew::ownerish"]').click();
  await a.waitForFunction(()=>view==='chat'&&peerOf(chat)==='friendnew',{},{timeout:10000});
  await a.locator('#cIn').fill('Welcome new account');
  await a.locator('#sendB').click({timeout:10000});
  await b.waitForFunction(()=>msgs(chat).some(m=>m.text==='Welcome new account'),{},{timeout:15000});
  // Exact same-UUID tombstones remain authoritative; a changed identity cannot
  // be rebound to existing local history by the message host.
  const flags=await a.evaluate(async({friend,deletedOld})=>{
   const user='friendnew',db=users(),prior={...db[user]},saved=JSON.stringify(msgs(ckey('ownerish',user)));
   ADS.del[friend]=Date.now();const sameDeleted=window.arevAccount.local(user,prior,friend);delete ADS.del[friend];
   ADS.u[user].bu=friend;const sameBlocked=window.arevAccount.local(user,prior,friend);ADS.u[user].bu=deletedOld;
   const tr=window.AreVOriginalBindings.transport(),p=await tr.lookup(user);
   db[user]={...prior,publicId:deletedOld};saveUsers(db);
   let mismatch=false;try{await window.AreVOriginalBindings.active().receive({id:'mismatch-fixture-1234567',clientId:'mismatch_client_12345678',peer:p,from:friend,to:tr.profile.id,text:'must not bind',kind:'message',time:Date.now()})}catch(e){mismatch=/identity changed/i.test(e.message)}
   const stable=users()[user].publicId===deletedOld&&JSON.stringify(msgs(ckey('ownerish',user)))===saved;
   const restore=users();restore[user]=prior;saveUsers(restore);
   return {sameDeleted,sameBlocked,mismatch,stable};
  },{friend,deletedOld});
  assert.deepEqual(flags,{sameDeleted:'deleted',sameBlocked:'blocked',mismatch:true,stable:true});
  console.log('PASS legacy-record isolation: new authenticated UUID visible and receives/replies, matching deletion/block still deny, different ID cannot overwrite history');
 }finally{await browser?.close();f.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
