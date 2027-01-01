'use strict';
const path=require('node:path'),assert=require('node:assert/strict'),{chromium}=require('playwright'),fixture=require('./vivo-contract-v6.cjs');
const alice='11111111-1111-4111-8111-111111111111',bobby='22222222-2222-4222-8222-222222222222',carol='33333333-3333-4333-8333-333333333333';
(async()=>{
 const f=fixture([[alice,'alice'],[bobby,'bobby']]),root=path.resolve(__dirname,'..');let browser,legacyCalls=0,authCalls=0;
 try{
  let executablePath=process.env.CHROMIUM_PATH;
  if(!executablePath)try{executablePath=await (await import('@sparticuz/chromium')).default.executablePath()}catch{}
  if(!executablePath)try{executablePath=await (await import('../../browser-lab/node_modules/@sparticuz/chromium/build/esm/index.js')).default.executablePath()}catch{}
  browser=await chromium.launch({...(executablePath?{executablePath}:{}),headless:true,args:['--no-sandbox']});
  const setup=async initial=>{let chosen=initial;const ctx=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,serviceWorkers:'block'}),page=await ctx.newPage();page.on('pageerror',e=>console.log('PAGE',e.message));
   await page.route('**/*',async r=>{const u=new URL(r.request().url()),req=r.request();
    if(u.origin==='https://accounts.google.com')return r.fulfill({contentType:'application/javascript',body:`window.google={accounts:{id:{initialize(o){window.__testGoogle=o},renderButton(host,o){const frame=document.createElement('iframe');frame.srcdoc='<body>Sign in with Google</body>';frame.style.height='44px';frame.style.width=(Number(o.width)+20)+'px';host.append(frame);const b=document.createElement('button');b.textContent='Fixture Google';b.type='button';b.style.cssText='position:absolute;inset:0;opacity:0';b.onclick=()=>window.__testGoogle.callback({credential:'fixture-credential',state:o.state});host.append(b)},disableAutoSelect(){}}}}`});
    if(u.origin==='https://qxzmkvtprwnfhsjdblycgaeui.arevchat.com'){
     const headers={'Access-Control-Allow-Origin':'https://web.arevchat.com','Access-Control-Allow-Headers':'authorization,content-type,x-arev-device','Access-Control-Allow-Methods':'GET,POST,OPTIONS'};
     if(req.method()==='OPTIONS')return r.fulfill({status:204,headers});
     const body=req.postDataJSON()||{};let status=200,out;
     if(u.pathname==='/health')out={server:'ArevChat',authModes:true,messengerVersion:6,localHistory:true};
     else if(u.pathname==='/auth/google'){assert.equal(body.credential,'fixture-credential');authCalls++;if(chosen===carol&&body.mode==='register'){assert.equal(body.consent.legal,true);f.db.prepare('INSERT OR IGNORE INTO users VALUES (?,?,?,?,NULL)').run(carol,'google-'+carol,'carol@test.invalid','Carol fixture')}out={token:'fixture-token-'+chosen,user:{id:chosen}}}
     else {const id=(req.headers()['authorization']||'').replace('Bearer fixture-token-','');if(![alice,bobby,carol].includes(id))return r.fulfill({status:401,headers});if(u.pathname==='/auth/me')out={id,name:'Fixture',email:id+'@fixture.invalid'};else {const v=f.call(req.method(),u.pathname,id,body,req.headers()['x-arev-device']);status=v.status;out=v.out}}
     return r.fulfill({status,headers,contentType:'application/json',body:status===204?undefined:JSON.stringify(out||{})})
    }
    if(u.origin==='https://web.arevchat.com')return r.fulfill({path:path.join(root,u.pathname==='/'?'index.html':u.pathname.slice(1))}).catch(()=>r.abort());
    if(u.hostname.endsWith('supabase.co'))legacyCalls++;return r.abort()
   });
   await page.goto('https://web.arevchat.com/');return {page,choose:id=>{chosen=id},ctx};
  };
  const host=await setup(alice),friend=await setup(carol),h=host.page,c=friend.page;
  const ready=(page,user)=>page.waitForFunction(u=>window.AreVOriginalBindings?.active()&&!window.__arevOriginalPreview&&!window.__arevRestoringSession&&me===u&&localStorage.arevVivoSessionHint==='1'&&getComputedStyle(document.getElementById('app')).display!=='none',user,{timeout:20000});
  const status=async page=>page.evaluate(()=>({me,view,chat,status:$('#vivoGoogleStatus')?.textContent,toast:$('#toast')?.textContent,rows:chatIdx().map(k=>[k,msgs(k).length]),search:$('#clist')?.innerText}));
  const search=async(page,user)=>{await page.evaluate(()=>go('chats'));if(await page.locator('#pIn').isHidden())await page.locator('#arevNavSearch').click();await page.locator('#pIn').fill('@'+user);await page.locator('[data-directory-user="'+user+'"]').waitFor({timeout:15000}).catch(async e=>{console.log('search failure',await status(page));throw e});};
  const open=async(page,user)=>{await search(page,user);await page.locator('[data-directory-user="'+user+'"]').tap();await page.locator('.gfL[data-prof="'+user+'"] [data-gf="write"]').tap();await page.waitForFunction(u=>view==='chat'&&peerOf(chat)===u,user,{timeout:10000}).catch(async e=>{console.log('open failure',await status(page));throw e})};
  const send=async(page,message)=>{await page.locator('#cIn').fill(message);await page.locator('#sendB').tap();await page.waitForFunction(m=>msgs(chat).some(x=>x.text===m&&x.ok),message,{timeout:15000}).catch(async e=>{console.log('send failure',await status(page));throw e});};
  const switchTo=async(page,user)=>{await page.evaluate(()=>{go('settings');accountsSheet()});await page.locator('[data-act=accPick][data-id="'+user+'"]').tap();await ready(page,user)};
  await h.locator('#vivoGoogleButton button').tap();await ready(h,'alice');
  await h.evaluate(()=>{go('settings');accountsSheet()});await h.locator('[data-act=accAdd]').tap();await h.locator('#addBack').waitFor();
  host.choose(bobby);await h.locator('#vivoGoogleButton button').tap();await ready(h,'bobby');assert.deepEqual(await h.evaluate(()=>accList().sort()),['alice','bobby']);
  // Actual registration flow; Carol's profile not provisioned before this point.
  assert.equal(f.db.prepare('SELECT count(*) n FROM messenger_profiles WHERE user_id=?').get(carol).n,0);
  await c.locator('#vivoRegisterStart').tap();await c.locator('#rLegal').check();await c.locator('#rAge').check();await c.locator('#vivoGoogleRegisterButton button').tap();await c.locator('#vivoUsername').fill('carol');await c.locator('#vivoUsernameForm button[type=submit]').tap();await ready(c,'carol');
  await open(c,'alice');await send(c,'First message while Alice inactive');
  assert.equal(await h.evaluate(()=>Object.values(MEM).flat().some(m=>m.text==='First message while Alice inactive')),false);
  assert.equal(f.db.prepare("SELECT count(*) n FROM vivo6_messages WHERE sender=? AND recipient=? AND ciphertext<>''").get(carol,alice).n,1);
  await switchTo(h,'alice');await h.waitForFunction(()=>msgs(ckey('alice','carol')).some(m=>m.text==='First message while Alice inactive'),{},{timeout:20000}).catch(async e=>{console.log('receive failure',await status(h));throw e});
  await h.evaluate(()=>go('chats'));await h.locator('[data-chat="alice::carol"]').waitFor({timeout:10000}).catch(async e=>{console.log('incoming visible issue',await status(h));throw e});await open(h,'carol');await send(h,'Alice reply after switch');
  await c.waitForFunction(()=>msgs(ckey('alice','carol')).some(x=>x.text==='Alice reply after switch'),{},{timeout:15000});
  console.log('PASS new profile, first message and reply after account switch, isolated inactive account');
  // One damaged envelope first in the queue must not block later valid messages.
  await switchTo(h,'bobby');
  await send(c,'Damaged fixture envelope');const bad=f.db.prepare('SELECT id FROM vivo6_messages WHERE sender=? AND recipient=? AND ciphertext<>\'\' ORDER BY deliver_at DESC LIMIT 1').get(carol,alice).id;
  f.db.prepare('UPDATE vivo6_messages SET ciphertext=? WHERE id=?').run('e1.YWJj.ZGVm',bad);
  await send(c,'Good message behind damaged envelope');
  await switchTo(h,'alice');await h.waitForFunction(()=>msgs(ckey('alice','carol')).some(m=>m.text==='Good message behind damaged envelope'),{},{timeout:15000}).catch(async e=>{console.log('blocked by damaged envelope',await status(h));throw e});
  assert.equal(f.db.prepare('SELECT ciphertext FROM vivo6_messages WHERE id=?').get(bad).ciphertext,'e1.YWJj.ZGVm');
  assert.equal(f.db.prepare('SELECT count(*) n FROM vivo6_receipts WHERE message_id=? AND user_id=?').get(bad,alice).n,0);
  await send(c,'Another good message while damaged one remains');await h.waitForFunction(()=>msgs(ckey('alice','carol')).some(m=>m.text==='Another good message while damaged one remains'),{},{timeout:15000});
  assert.equal(await h.evaluate(()=>me),'alice');assert.equal(await h.evaluate(()=>localStorage.arevVivoSessionHint),'1');assert.equal(f.db.prepare('SELECT count(*) n FROM vivo6_receipts WHERE message_id=? AND user_id=?').get(bad,alice).n,0);
  assert.equal(authCalls,3);assert.equal(legacyCalls,0);console.log('PASS damaged envelope retained unacked, later valid delivered');
 }finally{await browser?.close();f.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
