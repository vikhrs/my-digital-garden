const assert=require('node:assert/strict'),fsp=require('node:fs/promises'),path=require('node:path');
const {chromium}=require('/opt/codex/cua_node/lib/node_modules/playwright-core');
const root=process.env.AREV_PACKAGED||path.join(__dirname,'packaged/assets/www');
const mime={'.html':'text/html','.js':'application/javascript','.css':'text/css','.png':'image/png','.jpg':'image/jpeg'};
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  for(const fail of [false,true]){
   const page=await browser.newPage({viewport:{width:393,height:873},isMobile:true,hasTouch:true,serviceWorkers:'block'});page.setDefaultTimeout(7500);
   await page.route('**/*',async r=>{
    const url=new URL(r.request().url()),f=path.resolve(root,'.'+url.pathname);
    if(url.hostname!=='127.0.0.1'||!f.startsWith(root+'/'))return r.abort();
    try{
     let b=await fsp.readFile(f);
     if(url.pathname==='/js/startup.js')b=b.toString().replace('await window.arevInitialRender;','await new Promise((ok,no)=>window.releaseBoot=()=>'+(fail?'no(Error("synthetic startup fault"))':'ok()')+');await window.arevInitialRender;');
     return r.fulfill({body:b,contentType:mime[path.extname(f)]||'application/octet-stream'});
    }catch(e){return r.abort()}
   });
   await page.goto('http://127.0.0.1/index.html',{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>window.releaseBoot);
   assert.deepEqual(await page.evaluate(()=>[document.documentElement.classList.contains('arev-boot'),
    getComputedStyle(document.querySelector('#auth')).visibility,
    document.querySelector('#arevBoot').textContent.trim(),!!document.querySelector('#arevBoot img')]),
    [true,'hidden','',false]);
   await page.evaluate(()=>window.releaseBoot());
   await page.waitForFunction(fail=>fail?!document.querySelector('#arevBootRetry').hidden:!document.documentElement.classList.contains('arev-boot'),fail);
   if(!fail)assert.equal(await page.locator('#auth').isVisible(),true);
   else assert.match(await page.locator('#arevBootStatus').textContent(),/Could not open ArevChat|Не удалось открыть ArevChat/);
   await page.close();
  }
  console.log('PASS packaged startup UI: no branded overlay or old login flash, login visible after render, retry shown if initialization fails');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
