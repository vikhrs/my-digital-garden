'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright');
(async()=>{
 const base=path.resolve(__dirname,'..');
 const server=http.createServer((req,res)=>{
  const file=path.resolve(base,decodeURIComponent(new URL(req.url,'http://localhost').pathname.slice(1))||'index.html');
  if(!file.startsWith(base+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);return res.end()}
  res.setHeader('content-type',file.endsWith('.html')?'text/html; charset=utf-8':file.endsWith('.css')?'text/css':file.endsWith('.js')?'text/javascript':'application/octet-stream');
  fs.createReadStream(file).pipe(res);
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.AREV_CHROMIUM_PATH||'/tmp/chromium',headless:true,args:['--no-sandbox']});
  const origin='http://127.0.0.1:'+server.address().port;
  for(const [ua,initial] of [['Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36',[390,844]],['Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 Version/18.5 Mobile/15E148 Safari/604.1',[390,844]],['Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131 Safari/537.36',[1366,1024]]]){
  const page=await browser.newPage({viewport:{width:initial[0],height:initial[1]},userAgent:ua,serviceWorkers:'block'});
  await page.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
  await page.goto(origin+'/');await page.waitForFunction(()=>typeof showRemote==='function');
  for(const [width,height] of [[390,844],[1024,1366],[1366,1024],[844,390]]){
   await page.setViewportSize({width,height});
   for(const [w,h] of [[1280,720],[720,1280],[640,640]]){
    const result=await page.evaluate(async ({w,h})=>{
     const rv=document.querySelector('#rv'),lv=document.querySelector('#lv'),callPane=document.querySelector('#call');
     rv.srcObject?.getTracks().forEach(t=>t.stop());
     const frame=document.createElement('canvas');frame.width=w;frame.height=h;
     const ctx=frame.getContext('2d');ctx.fillStyle='#0c8';ctx.fillRect(0,0,w,h);ctx.fillStyle='#fff';ctx.fillRect(0,0,20,20);ctx.fillStyle='#d30';ctx.fillRect(w-30,0,30,20);
     rv.muted=true;const stream=frame.captureStream(30);window.__cameraGeometryStream=stream;localStream=stream;call={video:true,pc:{},cid:'fixture'};camOff=false;$('#arevCallGrip').hidden=false;syncCallCameraButton(call);rv.srcObject=stream;lv.srcObject=stream;lv.muted=true;document.querySelector('#arevSelfPreview').hidden=false;lv.style.display='block';lv.style.visibility='visible';callPane.style.display='block';showRemote(true);
     const redraw=setInterval(()=>ctx.fillRect(0,0,20,20),40);
     try{await Promise.all([rv.play(),lv.play()]);await new Promise((resolve,reject)=>{const start=Date.now();const t=setInterval(()=>{if(rv.videoWidth===w&&rv.videoHeight===h){clearInterval(t);resolve()}else if(Date.now()-start>3000){clearInterval(t);reject(Error('Incorrect frame dimensions'))}},25)});
      const rect=rv.getBoundingClientRect(),box=callPane.getBoundingClientRect(),style=getComputedStyle(rv);
      const natural=rv.videoWidth/rv.videoHeight,scale=Math.min(rect.width/w,rect.height/h),preview=$('#arevSelfPreview'),button=$('#callFlipB'),pr=preview.getBoundingClientRect(),br=button.getBoundingClientRect(),hit=document.elementFromPoint(br.x+br.width/2,br.y+br.height/2);
      const flip=button.parentElement===preview&&!button.hidden&&!button.disabled&&getComputedStyle(button).visibility==='visible'&&getComputedStyle(button).pointerEvents==='auto'&&br.width>=32&&br.height>=32&&Math.abs(pr.right-br.right-6)<2&&Math.abs(pr.bottom-br.bottom-6)<2&&button.contains(hit);
      return {flip,fit:style.objectFit,position:style.objectPosition,natural,ratio:w*scale/(h*scale),full:Math.abs(rect.width-box.width)<1&&Math.abs(rect.height-box.height)<1&&Math.abs(rect.x-box.x)<1&&Math.abs(rect.y-box.y)<1,visible:style.visibility==='visible',noCrop:w*scale<=rect.width+.1&&h*scale<=rect.height+.1,mirrored:style.transform==='matrix(-1, 0, 0, 1, 0, 0)'&&getComputedStyle(lv).transform==='matrix(-1, 0, 0, 1, 0, 0)',sameOrientation:getComputedStyle(lv).transform===style.transform, remoteTransform:style.transform,localTransform:getComputedStyle(lv).transform};
     }finally{clearInterval(redraw);stream.getTracks().forEach(t=>t.stop());rv.srcObject=null;lv.srcObject=null}
    },{w,h});
    assert.equal(result.fit,'contain',JSON.stringify({width,height,w,h,result}));
    assert.equal(result.position,'50% 50%');assert(result.flip&&result.full&&result.visible&&result.noCrop&&result.mirrored&&result.sameOrientation,JSON.stringify(result));assert(Math.abs(result.natural-result.ratio)<.001);
   }
  }
  await page.evaluate(()=>{document.documentElement.classList.add('arev-pip')});
  assert.equal(await page.locator('#rv').evaluate(el=>getComputedStyle(el).objectFit),'contain');
  assert.equal(await page.locator('#lv').evaluate(el=>getComputedStyle(el).transform),'matrix(-1, 0, 0, 1, 0, 0)');
  assert.equal(await page.locator('#rv').evaluate(el=>getComputedStyle(el).transform),'matrix(-1, 0, 0, 1, 0, 0)');assert.equal(await page.locator('#callFlipB').isVisible(),false);await page.close();
  }
  console.log('PASS: actual portrait/landscape/square video frames keep complete centered proportions and identical mirrored orientation in Android/iOS/desktop UA and phone/tablet/desktop viewports; reachable bottom-right camera switch in own preview; hidden in PiP');
 }finally{await browser?.close();server.closeAllConnections();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
