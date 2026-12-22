const fs=require('fs'),path=require('path'),assert=require('node:assert/strict'),{chromium}=require('playwright');
// Optional browser regression: npm install playwright @sparticuz/chromium, then node tests/gift-touch-browser.cjs.
// This loads only repo files into an isolated synthetic offline account; no real backend requests.
const root=process.env.AREV_ROOT||path.resolve(__dirname,'..');const keys=['ny_tree','ny_globe','ny_bells','heart','candy','balloon','rose','star','cat','bear','cake','bouquet','champ','rocket','trophy'];
(async()=>{const {default:binary}=await import('@sparticuz/chromium');const browser=await chromium.launch({executablePath:await binary.executablePath(),args:binary.args,headless:true});try{
 const ctx=await browser.newContext({viewport:{width:393,height:760},deviceScaleFactor:2,isMobile:true,hasTouch:true,serviceWorkers:'block'});const p=await ctx.newPage(),host='https://fixture.arevchat.test';
 const errors=[];p.on('pageerror',e=>errors.push(String(e).slice(0,200)));
 await p.route('**/*',async r=>{const u=new URL(r.request().url());if(u.origin!==host)return r.abort();let f=path.join(root,u.pathname==='/'?'index.html':u.pathname.slice(1));if(!fs.existsSync(f)||!fs.statSync(f).isFile())return r.fulfill({status:404,body:''});return r.fulfill({path:f});});
 await p.addInitScript(({keys})=>{Object.defineProperty(navigator,'onLine',{get:()=>false});
 if(localStorage.psMe)return;const now=Date.now();localStorage.psMe='fixture';localStorage.psLang2='ru';localStorage.psUsers2=JSON.stringify({fixture:{nick:'Test Fixture',hash:'fake-hash',salt:'fake',ruid:'fixture-rid',uid:'1234567',t:now},peerfixture:{nick:'Peer Fixture',hash:'peer:',peer:true,ruid:'peer-rid',uid:'7654321',t:now,gf:{list:[]}}});localStorage.gAccs='["fixture"]';localStorage.gView='chats';localStorage.psChatIdx2='["fixture::peerfixture"]';localStorage.aGv_fixture='3';localStorage.aR_fixture='999';localStorage.aG_fixture=JSON.stringify(Array.from({length:48},(_,i)=>({id:'gift'+i,k:keys[i%keys.length],from:'peerfixture',t:now-i*1000})));localStorage.aGC_fixture=JSON.stringify({pin:'gift0',bg:['gift0','gift1','gift2']});
 localStorage['psM2_fixture::peerfixture']=JSON.stringify(Array.from({length:100},(_,i)=>({id:'msg'+i,from:i%2?'fixture':'peerfixture',to:i%2?'peerfixture':'fixture',text:'\u2063GF\u2063'+JSON.stringify({k:keys[i%keys.length],c:'Тестовый подарок '+i}),t:now-100000+i*1000,ok:true,dl:true,rd:true})));
 },{keys});
 await p.goto(host+'/',{waitUntil:'domcontentloaded'});await p.waitForTimeout(1400);console.log('boot',await p.evaluate(()=>({me:typeof me==='undefined'?null:me,view:typeof view==='undefined'?null:view,body:document.body.innerText.slice(0,300),errs:document.querySelector('#toast')?.textContent})),errors.slice(0,6));
 await p.evaluate(()=>openChat('fixture::peerfixture'));await p.waitForTimeout(2600);
 const cdp=await ctx.newCDPSession(p);
 const stats=()=>p.evaluate(()=>{let a=document.querySelector('#ml');return{count:a.querySelectorAll('.agm').length,top:a.scrollTop,height:a.scrollHeight,viewport:a.clientHeight,cardSvg:a.querySelectorAll('.agc svg').length,animations:document.getAnimations().filter(x=>x.playState==='running').length,rect:a.getBoundingClientRect().toJSON()}});
 console.log('chat before',await stats(),errors.slice(0,5));
 const swipe=async(sel,dir)=>{const a=await p.locator(sel).boundingBox(),x=Math.round(sel==='#screen'?a.x+12:a.x+a.width/2),y=Math.round(a.y+a.height/2-dir*Math.min(180,a.height*.25));await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});for(let i=1;i<=7;i++){await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y+dir*i*Math.min(40,a.height*.055)}]});await p.waitForTimeout(8)}await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});};
 // The last message is a real card. Starting near the end and changing a
 // read receipt must never pull the reader back to the newest message.
 for(let k=0;k<4;k++){
  await p.evaluate(()=>{const a=document.querySelector('#ml');a.scrollTop=a.scrollHeight});await p.waitForTimeout(600);
  const before=await stats(),r=before.rect,x=Math.round(r.x+r.width/2),y=Math.round(r.bottom-150);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
  for(let i=1;i<=5;i++){await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y+8*i}]});await p.waitForTimeout(65)}
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await p.waitForTimeout(850);const mid=await stats();assert.ok(before.top-mid.top>10,'a swipe starting at the latest gift moves into history');
  await p.evaluate(()=>{const msg=msgs(chat).at(-1);msg.rd=!msg.rd;drawMsgs()});
  await p.waitForTimeout(130);const after=await stats();
  console.log('bottom receipt',k,before.top,mid.top,after.top);
  assert.ok(Math.abs(after.top-mid.top)<=2,'read receipt must not reset scroll position near bottom');
 }
 // Overswipe at the exact end, then reverse at once in the same gesture.
 for(let k=0;k<3;k++){
  await p.evaluate(()=>{const a=document.querySelector('#ml');a.scrollTop=a.scrollHeight});await p.waitForTimeout(1200);
  const before=await stats(),r=before.rect,x=Math.round(r.x+r.width/2),y=Math.round(r.bottom-100);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
  for(let i=1;i<=5;i++)await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-100*i/5}]});
  for(let i=1;i<=6;i++)await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-100+160*i/6}]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await p.waitForTimeout(50);
  const after=await stats();console.log('bottom direction reversal',k,before.top,after.top);
  assert.ok(before.top-after.top>10,'reverse from the bottom moves towards older messages');
 }
 const out=[];await p.evaluate(()=>{const a=document.querySelector('#ml');a.__user=1;a.scrollTop=a.scrollHeight/2;window._bench=[];let last=performance.now(),run=true;window._endbench=()=>run=false;function loop(t){window._bench.push(t-last);last=t;if(run)requestAnimationFrame(loop)}requestAnimationFrame(loop);});
 for(let i=0;i<8;i++){const before=await stats();await swipe('#ml',i%2?1:-1);await p.waitForTimeout(30);const after=await stats();out.push([i,before.top,after.top]);}
 const frames=await p.evaluate(()=>{window._endbench();return window._bench});const sorted=frames.sort((a,b)=>a-b);console.log('reverse',out,'frame count',frames.length,'p95',sorted[Math.floor(sorted.length*.95)],'max',Math.max(...sorted),'errors',errors.slice(0,7));assert.ok(out.every(([i,b,a])=>(i%2?b-a:a-b)>5),'all eight native touch swipes must move in the intended direction');assert.equal(errors.length,0);await p.waitForTimeout(300);const chatStats=await stats();assert.ok(chatStats.cardSvg<25,'offscreen gift art not all mounted');
 {// Tap a visible gift, verify detail opens and then close it.
 await p.evaluate(()=>{let sc=document.querySelector('#ml');const r=sc.getBoundingClientRect();const el=[...sc.querySelectorAll('.agm .agc')].find(x=>{const p=x.getBoundingClientRect();return p.top>=r.top&&p.bottom<=r.bottom});if(!el)throw Error('no visible gift');el.click()});
 await p.locator('.agov.det').waitFor({state:'visible'});await p.locator('.agov.det [data-ag=close]').click();await p.locator('.agov.det').waitFor({state:'detached'});
 await p.evaluate(()=>go('profile'));await p.waitForTimeout(400);
 // Native pointer hit-testing must select the moving gift, not the hero below it.
 const bubbleCenter=()=>p.evaluate(()=>{for(const bubble of document.querySelectorAll('.agBackdrop .agbb')){const b=bubble.getBoundingClientRect(),x=Math.round(b.left+b.width/2),y=Math.round(b.top+b.height/2);if(x>10&&x<innerWidth-50&&y>65&&y<innerHeight-100&&document.elementFromPoint(x,y)?.closest('.agbb')===bubble)return{x,y}}return null});
 let q=await bubbleCenter();assert.ok(q);
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[q]});
 await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:q.x+40,y:q.y+36}]});
 await p.waitForTimeout(40);assert.equal(await p.locator('.agBubbleGhost').count(),1,'first movement immediately drags the bubble');
 await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await p.waitForTimeout(500);
 assert.equal(await p.locator('.agBubbleGhost').count(),0,'gift returns to orbit after release');
 q=await bubbleCenter();assert.ok(q);await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[q]});await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 await p.locator('.agov.det').waitFor({state:'visible'});await p.locator('.agov.det [data-ag=close]').click();await p.locator('.agov.det').waitFor({state:'detached'});
 console.log('profile',await p.locator('#screen .agc').count());for(let i=0;i<4;i++){const before=await p.locator('#screen').evaluate(e=>e.scrollTop);await swipe('#screen',i%2?1:-1);await p.waitForTimeout(35);const after=await p.locator('#screen').evaluate(e=>e.scrollTop);console.log('profile swipe',i,after);assert.ok((i%2?before-after:after-before)>5)}await p.locator('#screen .agVirtual .agc').first().click();await p.locator('.agov.det').waitFor({state:'visible'});await p.locator('.agov.det [data-ag=close]').click();await p.locator('.agov.det').waitFor({state:'detached'});await p.evaluate(()=>go('settings'));await p.locator('#agSettingsRays').click();await p.locator('[data-ag=settings-buy]').click();await p.waitForTimeout(350);console.log('store count',await p.locator('.agmarket .agc').count());for(let i=0;i<4;i++){const before=await p.locator('.agov:last-of-type .agsh').evaluate(e=>e.scrollTop);await swipe('.agov:last-of-type .agsh',i%2?1:-1);await p.waitForTimeout(30);const after=await p.locator('.agov:last-of-type .agsh').evaluate(e=>e.scrollTop);console.log('store swipe',i,after);assert.ok((i%2?before-after:after-before)>5)}}
 }finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
