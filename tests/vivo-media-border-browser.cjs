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

  const clip='GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQJChYECGFOAZwEAAAAAAALCEU2bdLpNu4tTq4QVSalmU6yBoU27i1OrhBZUrmtTrIHWTbuMU6uEElTDZ1OsggEjTbuMU6uEHFO7a1OsggKs7AEAAAAAAABZAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVSalmsCrXsYMPQkBNgIxMYXZmNjEuNy4xMDNXQYxMYXZmNjEuNy4xMDNEiYhAj0AAAAAAABZUrmvIrgEAAAAAAAA/14EBc8WIVNVzEsCAy+ycgQAitZyDdW5kiIEAhoVWX1ZQOIOBASPjg4QHc1lA4JCwgYC6gWCagQJVsIRVuYEBElTDZ/tzc59jwIBnyJlFo4dFTkNPREVSRIeMTGF2ZjYxLjcuMTAzc3PWY8CLY8WIVNVzEsCAy+xnyKFFo4dFTkNPREVSRIeUTGF2YzYxLjE5LjEwMSBsaWJ2cHhnyKFFo4hEVVJBVElPTkSHkzAwOjAwOjAxLjAwMDAwMDAwMAAfQ7Z1QQPngQCjz4EAAICQBQCdASqAAGAAAEcIhYWIhYSIAgICdaoD+AP4AgbRORpzkENdWc5BDXVnOQQ11ZzkENdWAAD+7qY//vGedBc39i7/3ebAGEv+EACjl4EAfQDxAQABEBAAGAAYWC/0AAiBqGAAo5eBAPoA8QEAARAQABgAGFgv9AAIgahgAKOXgQF3APEBAAEQEAAYABhYL/QACIGoYACjl4EB9ADxAQABEBAAGAAYWC/0AAiBqGAAo5eBAnEA8QEAARAQABgAGFgv9AAIgahgAKOXgQLuAPEBAAEQEAAYABhYL/QACIGoYACjl4EDawDxAQABEBAUYABhYL/QACIGoYAAHFO7a5G7j7OBALeK94EB8YIBo/CBAw==';
  await page.evaluate(async clip=>{
   const k=ckey(me,'bobby'),p=await window.AreVOriginalBindings.transport().lookup('bobby'),db=users();db.bobby={peer:true,hash:'peer:',publicName:'bobby',publicId:p.id,nick:'Bobby fixture',t:Date.now()};saveUsers(db);
   const cv=document.createElement('canvas');cv.width=128;cv.height=96;const ctx=cv.getContext('2d');ctx.fillStyle='#4179a8';ctx.fillRect(0,0,128,96);
   const png=await new Promise(r=>cv.toBlob(r,'image/png')),video=new Blob([Uint8Array.from(atob(clip),c=>c.charCodeAt(0))],{type:'video/webm'});
   const pcm=new Uint8Array(16044),d=new DataView(pcm.buffer);for(const [off,s] of [[0,'RIFF'],[8,'WAVE'],[12,'fmt '],[36,'data']])for(let i=0;i<s.length;i++)pcm[off+i]=s.charCodeAt(i);d.setUint32(4,16036,true);d.setUint32(16,16,true);d.setUint16(20,1,true);d.setUint16(22,1,true);d.setUint32(24,8000,true);d.setUint32(28,16000,true);d.setUint16(32,2,true);d.setUint16(34,16,true);d.setUint32(40,16000,true);const wav=new Blob([pcm],{type:'audio/wav'});
   for(const own of [false,true])for(const kind of ['photo','image','video','circle','voice']){
    const id=kind+'-'+(own?'out':'in'),mid='fixture-'+id;await idbPut(mid,kind==='voice'?wav:kind==='video'||kind==='circle'?video:png);addMsg(k,{id,mid,kind,from:own?me:'bobby',to:own?'bobby':me,t:Date.now(),dur:1,ok:true,dl:true},false)
   }
   await idbPut('fixture-caption',png);addMsg(k,{id:'caption',mid:'fixture-caption',kind:'photo',text:'Caption retained',from:me,to:'bobby',t:Date.now(),ok:true},false);
   addMsg(k,{id:'plain',text:'Text bubble retained',from:'bobby',to:me,t:Date.now(),ok:true},false);
   for(const kind of ['photo','video','circle','voice'])addMsg(k,{id:'pending-'+kind,mid:'missing-'+kind,kind,from:'bobby',to:me,t:Date.now(),ok:true},false);
   await persistMsgs(k);openChat(k)
  },clip);
  await page.waitForFunction(()=>document.querySelectorAll('#ml .vmsg').length===2&&document.querySelectorAll('#ml img.mmedia').length===5&&document.querySelectorAll('#ml .vwrap>video').length===2&&document.querySelectorAll('#ml .mcircle').length===2);
  let count=0;
  for(const width of [320,390]){await page.setViewportSize({width,height:720});for(const mode of ['dark','light'])for(const appearance of ['winter','graphite','ocean','violet','sand','ruby']){
   const checks=await page.evaluate(({mode,appearance})=>{
     theme=mode;document.documentElement.dataset.appearance=appearance;applyAll();
     return [...document.querySelectorAll('#ml .bubble[data-kind]')].map(e=>{
      const css=getComputedStyle(e),child=e.querySelector('.vmsg,.vwrap,.cwrap,img.mmedia,.mph'),rect=e.getBoundingClientRect(),r=child.getBoundingClientRect(),stamp=e.querySelector('.mtimes'),sr=stamp.getBoundingClientRect();
      return{id:e.dataset.id,kind:e.dataset.kind,background:css.backgroundColor,image:css.backgroundImage,borders:[css.borderTopWidth,css.borderRightWidth,css.borderBottomWidth,css.borderLeftWidth],padding:[css.paddingTop,css.paddingRight,css.paddingBottom,css.paddingLeft],shadow:css.boxShadow,outer:rect.width,inner:r.width,stamp:stamp.textContent,stampInside:sr.left>=rect.left-1&&sr.right<=rect.right+1&&sr.bottom<=rect.bottom+1,caption:e.querySelector('.mtx')?.textContent||'',textBg:getComputedStyle(document.querySelector('[data-id=plain]')).backgroundColor}
     })
   },{mode,appearance});
   for(const x of checks){
    assert.equal(x.background,'rgba(0, 0, 0, 0)',JSON.stringify({width,mode,appearance,...x}));assert.equal(x.image,'none');assert(x.borders.every(n=>n==='0px'));assert(x.padding.every(n=>n==='0px'));assert.equal(x.shadow,'none');assert(x.outer<=width+1);assert(x.stamp.trim());assert(x.stampInside,JSON.stringify(x));assert.notEqual(x.textBg,'rgba(0, 0, 0, 0)');if(x.id==='caption')assert.equal(x.caption,'Caption retained');count++;
   }
  }}
  await page.setViewportSize({width:390,height:720});await page.evaluate(()=>{theme='dark';document.documentElement.dataset.appearance='ruby';applyAll()});
  await page.locator('[data-id=voice-in] .vspd').tap();assert.equal(await page.locator('[data-id=voice-in] .vspd').innerText(),'1.5×');
  await page.locator('[data-id=voice-in] .vbtn').tap();await page.waitForFunction(()=>!window.__va['fixture-voice-in'].a.paused);
  await page.evaluate(()=>window.__va['fixture-voice-in'].a.pause());
  assert.equal(legacyCalls,0);
  if(process.env.AREV_UI_SCREENSHOTS){await page.locator('[data-id=voice-in]').scrollIntoViewIfNeeded();await page.screenshot({path:process.env.AREV_UI_SCREENSHOTS+'/media-clean.png'})}
  console.log('PASS '+count+' media bubble checks across 12 appearances and 2 mobile widths; hydrated photo, video, circle, voice, pending attachments, captions, timestamps, text bubbles and voice controls');
 }finally{await browser?.close();f.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
