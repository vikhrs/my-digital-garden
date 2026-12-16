const {chromium}=require('/opt/codex/cua_node/lib/node_modules/playwright-core');
const fs=require('node:fs/promises'),http=require('node:http'),path=require('node:path');
const assert=require('node:assert/strict');
const root=process.env.AREV_PACKAGED||path.join(__dirname,'packaged/assets/www');
const mime={'.html':'text/html','.js':'application/javascript','.css':'text/css','.png':'image/png','.jpg':'image/jpeg'};
(async()=>{
 const server=http.createServer(async(req,res)=>{
  const u=new URL(req.url,'http://localhost'),f=path.resolve(root,'.'+u.pathname);
  if(!f.startsWith(root+'/')){res.writeHead(404).end();return}
  try{const b=await fs.readFile(f);res.setHeader('content-type',mime[path.extname(f)]||'application/octet-stream');res.end(b)}catch{res.writeHead(404).end()}
 });await new Promise(r=>server.listen(0,'127.0.0.1',r));
 let b;
 try{
  b=await chromium.launch({executablePath:process.env.CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
  const p=await b.newPage({viewport:{width:393,height:873},isMobile:true,hasTouch:true});p.setDefaultTimeout(7500);
  const local='http://127.0.0.1:'+server.address().port,errors=[];
  p.on('pageerror',e=>errors.push(e.stack));
  await p.route('**/*',r=>r.request().url().startsWith(local+'/')?r.continue():r.abort());
  await p.goto(local+'/index.html',{waitUntil:'domcontentloaded'});
  await p.waitForFunction(()=>!document.documentElement.classList.contains('arev-boot'));
  await p.evaluate(()=>{
   me='qa_owner';lang='en';localStorage.psMe=me;
   window.qa={a:ckey(me,'qa_peer'),b:ckey(me,'qa_else'),put:idbPut, get:idbGet, sent:[], halt:false};
   saveUsers({qa_owner:{hash:'fixture',ruid:'fixture-owner',nick:'QA owner'},qa_peer:{hash:'peer:',peer:true,nick:'QA peer',ruid:'fixture-peer'},qa_else:{hash:'peer:',peer:true,nick:'QA other',ruid:'fixture-other'}});
   saveIdx([qa.a,qa.b]);for(const k of [qa.a,qa.b])addMsg(k,{id:'anchor-'+k,from:peerOf(k),t:Date.now(),text:'QA fixture'});
   $('#auth').style.display='none';$('#app').style.display='flex';
   flushRelay=()=>qa.sent.push(chat);adBump=()=>{};adAutoDump=async()=>{};pub=async()=>{};pubX=()=>{};pull=async()=>{};
   qa.open=k=>{closeSheet();openChat(k)};
   qa.rows=k=>msgs(k).filter(m=>!!m.mid);
   qa.open(qa.a);
   qa.hold=()=>{
    qa.pending=new Promise(r=>qa.unhold=r);
    idbPut=async (k,f)=>{qa.id=k;const hold=qa.pending;if(hold){qa.started=true;await hold}return qa.put(k,f)}
   };
   qa.release=()=>{qa.pending=null;qa.started=false;qa.unhold()};
  });
  // Actual menu, file chooser, and change handler; switch after first of two files hits storage.
  await p.evaluate(()=>{setReply('anchor-'+qa.a);qa.hold()});
  await p.locator('#attB').click();
  const chooser=p.waitForEvent('filechooser');
  await p.locator('[data-act=popAtt][data-v=file]').click();
  const native=await chooser;
  await native.setFiles([1,2].map(n=>({name:'fixture-'+n+'.pdf',mimeType:'application/pdf',buffer:Buffer.from([0,5,n,127,255])})));
  await p.waitForFunction(()=>qa.started);
  await p.evaluate(()=>{qa.open(qa.b);setReply('anchor-'+qa.b);qa.release()});
  await p.waitForFunction(()=>qa.rows(qa.a).length===2);
  assert.deepEqual(await p.evaluate(async()=>{
    const r=qa.rows(qa.a);
    return [qa.rows(qa.b).length,replyTo?.id,r.map(m=>m.rp?.id),await Promise.all(r.map(async m=>[...new Uint8Array(await (await idbGet(m.mid)).arrayBuffer())]))]
  }),[0,'anchor-'+await p.evaluate(()=>qa.b),Array(2).fill('anchor-'+await p.evaluate(()=>qa.a)),[[0,5,1,127,255],[0,5,2,127,255]]]);
  console.log('PASS actual chooser, original recipient and reply across a two-file batch; exact bytes');
  assert.equal(await p.evaluate(async()=>{
    qa.open(qa.a);qa.hold();const q=sendFile(new File(['x'],'account.txt',{type:'text/plain'}));
    me='qa_else';localStorage.psMe=me;qa.release();
    try{return await q}finally{me='qa_owner';localStorage.psMe=me;qa.open(qa.a)}
  }),false);
  assert.equal(await p.evaluate(async()=>{
    qa.hold();const q=sendFile(new File(['x'],'blocked.txt',{type:'text/plain'}));
    const u=users();u.qa_peer.pm='none';saveUsers(u);qa.release();
    try{return await q}finally{delete u.qa_peer.pm;saveUsers(u)}
  }),false);
  assert.equal(await p.evaluate(async()=>{
    qa.hold();const q=sendFile(new File(['x'],'reused.txt',{type:'text/plain'}));
    const u=users();u.qa_peer.ruid='new-generation';saveUsers(u);qa.release();
    try{return await q}finally{u.qa_peer.ruid='fixture-peer';saveUsers(u)}
  }),false);
  console.log('PASS switch account, recipient blocked, username re-used: no enqueue');
  assert.equal(await p.evaluate(async()=>{
    const original=shrinkImg;let permit;
    shrinkImg=()=>new Promise(r=>permit=r);
    const q=sendFile(new File([new Uint8Array(MEDIA_MAX+1)],'photo.png',{type:'image/png'}));
    qa.open(qa.b);permit(new Blob(['image'],{type:'image/jpeg'}));shrinkImg=original;
    return await q&&qa.rows(qa.a).some(m=>m.kind==='image')&&!qa.rows(qa.b).length
  }),true);
  console.log('PASS photo conversion holds initial destination');
  assert.equal(await p.evaluate(async()=>{
    qa.open(qa.a);let permit,stopped=0;fam={topic:'test',key:await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt'])};
    Object.defineProperty(navigator.mediaDevices,'getUserMedia',{configurable:true,value:()=>new Promise(r=>permit=r)});
    const q=recStart('voice');qa.open(qa.b);permit({getTracks:()=>[{stop(){stopped++}}]});await q;
    return rec===null&&stopped===1
  }),true);
  console.log('PASS mic permission returns after changing chat; capture canceled and track stopped');
  for(const kind of ['voice','circle']){
    assert.equal(await p.evaluate(async kind=>{
      qa.open(qa.a);let stopped=0;
      const st={getTracks:()=>[{stop(){stopped++}}]};
      Object.defineProperty(navigator.mediaDevices,'getUserMedia',{configurable:true,value:async()=>st});
      circleStart=async()=>({out:st,attach(){},stop(){}});
      window.MediaRecorder=class{static isTypeSupported(){return true}constructor(_,o){this.mimeType=o.mimeType} start(){} stop(){this.ondataavailable({data:new Blob(['mock av data'])});this.onstop()}};
      await recStart(kind);rec.t0-=2000;qa.hold();recStop(true);qa.open(qa.b);qa.release();
      return stopped===1
    },kind),true);
    await p.waitForFunction(kind=>qa.rows(qa.a).some(m=>m.kind===kind)&&!qa.rows(qa.b).length,kind);
  }
  console.log('PASS voice and video circle after switch during save');
  // The new client no longer creates legacy drafts in a two-person chat.
  // Seed the durable on-device draft format used by earlier builds.
  assert.deepEqual(await p.evaluate(async()=>{
    qa.open(qa.a);
    const d=mediaTarget(qa.a,false),when=Date.now()-1;
    await idbPut('from-1104',new Blob(['test']));
    saveSchedList([{id:'draft-from-1104',chat:qa.a,target:d,kind:'file',mid:'from-1104',name:'sched.txt',when}]);
    qa.open(qa.b);DEVK=await devKey();await checkSched();
    return [qa.rows(qa.a).some(m=>m.name==='sched.txt'),qa.rows(qa.b).length];
  }),[true,0]);
  console.log('PASS previously saved legacy file draft still dispatches only to its original chat');
  assert.deepEqual(await p.evaluate(async()=>{
    qa.open(qa.a);
    const st={getTracks:()=>[],getVideoTracks:()=>[{}]};
    camGetExact=async()=>st;
    const desc=Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype,'srcObject');
    Object.defineProperty(HTMLMediaElement.prototype,'srcObject',{configurable:true,set(x){this.fixture=x}});
    HTMLMediaElement.prototype.play=async()=>{};
    await camOvOpen();
    const video=$('#camV');Object.defineProperties(video,{videoWidth:{value:16},videoHeight:{value:16}});
    window.ImageCapture=class{async takePhoto(){return new Blob(['image fixture'],{type:'image/png'})}};
    qa.hold();const q=camOvShot();
    while(!qa.started)await new Promise(r=>setTimeout(r,5));
    qa.open(qa.b);qa.release();await q;
    const photo=qa.rows(qa.a).filter(m=>m.kind==='image').at(-1);
    qa.open(qa.a);await camOvOpen();camOvMode='video';await camOvShot();
    camOvRec.ondataavailable({data:new Blob([new Uint8Array(1000)])});
    // The test MediaRecorder emits stop synchronously, then the actual file save waits.
    qa.hold();camOvRec.stop();qa.open(qa.b);qa.release();
    await new Promise(r=>setTimeout(r,100));
    const v=qa.rows(qa.a).filter(m=>m.kind==='video').at(-1);
    Object.defineProperty(HTMLMediaElement.prototype,'srcObject',desc);
    return [await (await idbGet(photo.mid)).text(),!!v,qa.rows(qa.b).length];
  }),['image fixture',true,0]);
  console.log('PASS camera photo and video keep original chat during asynchronous save');
  assert.deepEqual(await p.evaluate(async()=>{
    const k=qa.a;qa.open(k);
    const session={topic:'qa-test',key:await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt'])};
    fam=session;
    const aes=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
    guardRecord=async()=>null;chatKey=async()=>aes;guardWrap=async o=>o;seal=async o=>JSON.stringify(o);
    const posts=[],uploads=[];sbPost=async (...a)=>posts.push(a);window.__rtC=null;
    sbUpload=async b=>{uploads.push(b);return 'test-blob'};
    pushRemote=()=>{};
    const m=qa.rows(k).find(m=>m.name==='fixture-1.pdf');
    await uploadMedia('qa_peer',m,false);
    const payload=JSON.parse(posts[0][1].split('|')[0]);
    const raw=uploads[0];
    const decoded=new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:raw.slice(0,12)},aes,raw.slice(12)));
    let allow;
    sbUpload=()=>new Promise(r=>allow=r);
    const n=qa.rows(k).find(m=>m.name==='fixture-2.pdf');
    const q=uploadMedia('qa_peer',n,false).then(()=>false,e=>e.message==='Chat session changed');
    while(!allow)await new Promise(r=>setTimeout(r,5));
    fam={topic:'other-test',key:session.key};allow('different-blob');
    const stopped=await q;
    return [payload.from,payload.to,posts.length,[...decoded],stopped]
  }),['qa_owner','qa_peer',1,[0,5,1,127,255],true]);
  console.log('PASS real AES-GCM round-trip, and relay change prevents delayed post');
  const scheduleCapture=await p.evaluate(async()=>{
    qa.open(qa.a);
    let resolveCamera,didStop=0;
    const mockCamera={getTracks:()=>[{stop(){didStop++}}]};
    schedOpenKind('photo');
    camGetExact=()=>new Promise(r=>resolveCamera=r);
    const opening=schedCamOpen();
    closeSheet();
    resolveCamera(mockCamera);await opening;
    const photo={sheetClosed:!$('#schedPrev'),stops:didStop,holdsStream:schedStream===mockCamera};
    schedCleanup();
    let resolveCircle,pipeStopped=0;
    const pipe={stop(){pipeStopped++},attach(){},out:{}};
    schedOpenKind('circle');
    circleStart=()=>new Promise(r=>resolveCircle=r);
    const starting=schedCamOpen();closeSheet();resolveCircle(pipe);await starting;
    const circle={sheetClosed:!$('#schedPrev'),stops:pipeStopped,holdsStream:schedPipe===pipe};
    schedCleanup();
    return {photo,circle};
  });
  assert.deepEqual(scheduleCapture,{photo:{sheetClosed:true,stops:1,holdsStream:false},circle:{sheetClosed:true,stops:1,holdsStream:false}});
  console.log('PASS late camera/circle permission stops capture after closing:',JSON.stringify(scheduleCapture));
  assert.deepEqual(await p.evaluate(async()=>{
    qa.open(qa.a);
    const now=Date.now()-1;
    const valid=mediaTarget(qa.a,false);valid.at=now;
    saveSchedList([
      {id:'old-target',chat:qa.a,text:'legacy draft',kind:'text',when:now,created:now},
      {id:'changed-target',chat:qa.a,text:'awaiting recipient',kind:'text',when:now,created:now,target:{...valid,peerId:'previous-user-generation'}},
      {id:'ok-target',chat:qa.a,text:'ready',kind:'text',when:now,created:now,target:valid}
    ]);
    await checkSched();await checkSched();
    const held=schedList().map(x=>x.id);
    await schedView('old-target');
    const oldHasSend=!!$('#sheetBox [data-act="schedNow"]'), oldText=$('#svBody')?.textContent;
    closeSheet();
    return [held,msgs(qa.a).filter(x=>x.id==='ok-target').length,msgs(qa.a).some(x=>x.id==='old-target'||x.id==='changed-target'),oldHasSend,oldText]
  }),[['old-target','changed-target'],1,false,false,'legacy draft']);
  console.log('PASS valid schedule sends once; legacy/reassigned recipients preserved without sending');
  assert.equal(await p.evaluate(async()=>{
    qa.open(qa.a);let permit,stops=0;
    camGetExact=()=>new Promise(r=>permit=r);
    schedOpenKind('video');const q=schedCamOpen();
    schedTabSet('voice');permit({getTracks:()=>[{stop(){stops++}}]});await q;
    return schedTab==='voice'&&!schedStream&&stops===1
  }),true);
  console.log('PASS switching scheduled mode cancels an older camera permission');
  const preview=await p.evaluate(async()=>{
    qa.open(qa.a);
    const d=mediaTarget(qa.a,false),when=Date.now()+3600000;
    const one={id:'preview-a',chat:qa.a,target:d,kind:'file',mid:'preview-media-a',name:'A-local.pdf',when};
    const two={id:'preview-b',chat:qa.a,target:d,kind:'file',mid:'preview-media-b',name:'B-local.pdf',when};
    saveSchedList([one,two]);
    let releaseA;
    idbGet=k=>k===one.mid?new Promise(r=>releaseA=r):Promise.resolve(new Blob(['B'],{type:'application/pdf'}));
    try{
      const first=schedView(one.id);
      await schedView(two.id);const before=$('#svBody')?.textContent;
      releaseA(new Blob(['A'],{type:'application/pdf'}));await first;
      return [before,$('#svBody')?.textContent];
    }finally{idbGet=qa.get;closeSheet()}
  });
  assert(preview[0].includes('B-local.pdf')&&preview[1].includes('B-local.pdf'),JSON.stringify(preview));
  console.log('PASS late first preview cannot replace the second preview');
  const missing=await p.evaluate(async()=>{
    qa.open(qa.a);
    const d=mediaTarget(qa.a,false),when=Date.now()-1;
    const draft={id:'missing',chat:qa.a,target:d,kind:'file',mid:'absent-only-for-qa',name:'missing.pdf',when};
    saveSchedList([draft]);let reads=0;
    idbGet=async()=>{reads++;return null};
    try{
      await checkSched();await checkSched();await schedView(draft.id);
      const s=schedList()[0];
      return [s.failed,schedStatus(s),$('#svBody').textContent,!!$('#sheetBox [data-act="schedNow"]'),msgs(qa.a).some(x=>x.id===draft.id),reads]
    }finally{idbGet=qa.get;closeSheet()}
  });
  assert.deepEqual(missing,['missing_attachment','File unavailable. Attach it again.','File unavailable. Attach it again.',false,false,1]);
  console.log('PASS missing attachment shows explicit failure, cannot send, and is not retried');
  const beforeHandoff=await p.evaluate(async()=>{
    qa.open(qa.a);
    const d=mediaTarget(qa.a,false);
    const q={id:'cancel-pre',chat:qa.a,target:d,kind:'file',mid:'cancel-pre-blob',name:'cancel.pdf',when:Date.now()+3600000};
    saveSchedList([q]);await qa.put(q.mid,new Blob(['file']));await schedView(q.id);
    q.when=Date.now()-1;saveSchedList([q]);
    let release;
    idbGet=()=>new Promise(r=>release=r);
    try{
      const position=qa.sent.length,running=checkSched();
      if(!release)return {failedFixture:true};
      $('#sheetBox [data-act="schedCancel"]').click();
      release(new Blob(['file']));await running;
      return [schedList().some(s=>s.id===q.id),msgs(qa.a).some(m=>m.id===q.id),qa.sent.length>position,$('#toast').textContent];
    }finally{idbGet=qa.get;closeSheet()}
  });
  assert.deepEqual(beforeHandoff,[false,false,false,'Sending cancelled']);
  console.log('PASS Cancel before handoff prevents actual dispatch, even with an in-flight file read');
  const afterHandoff=await p.evaluate(async()=>{
    qa.open(qa.a);
    const q={id:'cancel-post',chat:qa.a,target:mediaTarget(qa.a,false),kind:'text',text:'Local fixture only',when:Date.now()+3600000};
    saveSchedList([q]);await schedView(q.id);
    q.when=Date.now()-1;saveSchedList([q]);
    let release;
    const persist=persistMsgs;
    persistMsgs=()=>new Promise(r=>release=r);
    try{
      const running=checkSched();
      if(!release)return {failedFixture:true};
      $('#sheetBox [data-act="schedCancel"]').click();
      const queued=schedList().some(s=>s.id===q.id);
      const msg=$('#toast').textContent,position=qa.sent.length;
      release();await running;
      return [queued,msgs(qa.a).some(m=>m.id===q.id),qa.sent.length>position,msg];
    }finally{persistMsgs=persist;closeSheet()}
  });
  assert.deepEqual(afterHandoff,[true,true,true,'This message was already handed off and cannot be cancelled here.']);
  console.log('PASS after handoff, the stale Cancel action reports too late instead of a false cancellation');
  assert.deepEqual(errors,[]);
 }finally{if(b)await b.close();server.close()}
})().catch(e=>{console.error(e);process.exit(1)});
