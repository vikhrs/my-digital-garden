'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),{webcrypto:crypto}=require('node:crypto');
const source=['js/account-sync.js','js/history-transfer.js','js/linked-text.js','js/device-auth.js'].map(p=>fs.readFileSync(p,'utf8')).join('\n');
const androidSource=['js/account-sync.js','js/history-transfer.js','js/linked-text.js','js/device-auth.js'].map(p=>fs.readFileSync('android/app/src/main/assets/www/'+p,'utf8')).join('\n');
const accountStatus=fs.readFileSync('js/account-status.js','utf8');
const owner='mokka',uid='registration-id-v1',publicId='fe90d8a3-30ce-4f22-9e19-d5820691b1d8',peer='edmon',room='edmon::mokka',now=Date.now();
const events=[];let offline=false,fakeNow=now;class SyncDate extends Date{static now(){return fakeNow}}
const b64u=x=>Buffer.from(x).toString('base64'),unb64u=x=>Buffer.from(x,'base64'),ckey=(a,b)=>[a,b].sort().join('::');
const post=async raw=>{if(offline)throw Error('offline');for(const r of JSON.parse(raw).rows)events.push({topic:r.topic,time:events.length+1,message:r.msg,msg:r.msg})};
const pull=async(topic,cursor,last,max)=>{if(offline)throw Error('offline');const a=events.filter(r=>r.topic===topic&&r.time>cursor);return last?a.slice(-max).reverse():a.slice(0,max)};
function device(did,own=true,reg=uid,pid=publicId,mode='web'){
 const db={[peer]:{peer:true,ruid:'peer-reg',nick:'Edmon'}},data={},vault=new Map(),store=new Map(),files=new Map(),marks={};
 if(own)db[owner]={nick:'mokka',ruid:reg,publicId:pid,lc:'AAAABBBBCCCC',lcT:now};
 const localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,String(v)),removeItem:k=>store.delete(k)};
 const err={textContent:''},x={crypto,TextEncoder,TextDecoder,Blob,CompressionStream,DecompressionStream,Date:SyncDate,setTimeout,document:{addEventListener(){}},localStorage,me:own?owner:null,SYSU:'system',
  window:{arevAccount:{state:async()=> 'ok',profile:async()=>({state:'ok',id:publicId}),hidden:()=>false,word:s=>s}},ADS:{gr:{}},adSave(){},
  b64u,unb64u,ckey,hex:n=>Buffer.from(crypto.getRandomValues(new Uint8Array(n))).toString('hex'),devId:()=>did,users:()=>db,saveUsers(){},
  guardRead:async k=>structuredClone(vault.get(k)),guardWrite:async(k,v)=>vault.set(k,structuredClone(v)),
  J:(_k,def)=>def,guardRecord:async()=>null,allowIn:()=>true,hasContent:s=>!!s.trim(),arevHistoryAfter:(k,t)=>t>(marks[k]||0),
  arevHistoryFilter:(k,a)=>a.filter(m=>m.t>(marks[k]||0)),arevHistoryMarks:()=>marks,arevHistoryOwner:(k,o)=>k===room&&o===owner,wipeChat:(k,t)=>{marks[k]=Math.max(marks[k]||0,t);data[k]=(data[k]||[]).filter(m=>m.t>marks[k])},
  msgs:k=>data[k]||[],chatIdx:()=>Object.keys(data),MEM:data,saveIdx(){},persistMsgs:async()=>true,addMsg:(k,m)=>{(data[k]||=[]).push(m);return true},
  mirrorEnsure:()=>room,mirrorRedraw(){},hedgedPost:post,sbGet:pull,
  idbGet:async k=>files.get(k),idbPut:async(k,v)=>files.set(k,v),
  sbFileFetch:async url=>{
   const [,topic,n]=url.split(':'),rows=events.filter(e=>e.topic===topic).sort((a,b)=>a.message.localeCompare(b.message));
   if(rows.length!==Number(n))return {ok:false,status:404};
   const data=Buffer.concat(rows.map(e=>Buffer.from(e.message.split(':')[1],'base64')));
   return {ok:true,arrayBuffer:async()=>data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength)}
  },mediaDurableUrl:()=>false,codeMediaRefresh(){},
  arevCaptchaWord:(_r,en)=>en,arevCaptchaSolve:async()=> 'proof',arevCaptchaPost:async(_a,_p,{topic})=>({row:(await pull(topic,0,true,1))[0]}),arevAuthBusy:false,$:()=>err,arevGenerationSince:()=>0,devKey:async()=>{},
  start:async(u,h)=>{x.me=u;if(h)assert.equal(await x.window.arevHistoryTransfer.apply(u,h),true)}
 };
 if(mode==='webActual'){
  Object.assign(x,{URL,URLSearchParams,AbortController,clearTimeout,SB_URL:'https://example.invalid',SB_KEY:'test',
   ADS:{gr:{},u:{},accountDel:{}},adStatus:()=>({d:false,b:false}),
   fetch:async()=>({ok:true,json:async()=>[{id:publicId,is_banned:false,created_at:new Date(now-86400000).toISOString()}]}),
   adSync:async()=>{x.adSync.statusAt=fakeNow}
  });
 }
 vm.createContext(x);
 if(mode==='webActual')vm.runInContext(accountStatus,x);
 vm.runInContext(mode==='android'?androidSource:source,x);
 return {x,db,data,store,files,marks,err,api:x.window.arevLinkedText,account:x.window.arevAccountData,run:s=>vm.runInContext(s,x),gifts:()=>JSON.parse(store.get('aG_'+owner)||'[]')};
}
const gift=(id,k)=>({id,k,t:now,n:1,from:peer});
const a=device('dandroid12345'),b=device('dbrowser12345',false),stranger=device('dthird1234567',true,'another-registration','11111111-1111-1111-1111-111111111111');
(async()=>{
 a.store.set('aG_mokka',JSON.stringify([gift('g1','heart'),gift('g2','N1')]));
 a.store.set('aGC_mokka',JSON.stringify({pin:'g2',bg:[]}));
 a.store.set('aR_mokka','25');a.x.ADS.gr['123:gift:mokka']=1;
 a.data[room]=[{id:'old-chat',from:peer,to:owner,text:'old message',t:now-10000,ok:true}];
 const issued=await a.run('codePush(true,()=>window.arevHistoryTransfer.pack(me,users()[me].lc))');assert.equal(issued.ready,true);
 const rec=await a.run('codeLast(users()[me].lc)');assert.ok(rec.history);
 await b.run('login("AAAA-BBBB-CCCC")');assert.equal(b.err.textContent,'');
 assert.equal(b.gifts().length,2);assert.equal(b.store.get('aGC_mokka'),a.store.get('aGC_mokka'));assert.equal(b.store.get('aR_mokka'),'25');
 assert.equal(b.data[room].find(m=>m.id==='old-chat').text,'old message');
 assert.equal(b.x.ADS.gr['123:gift:mokka'],1);
 for(let i=0;i<5;i++){await a.api.tick();await b.api.tick()}
 // Emulate an older linked device whose encrypted session predates UUID
 // binding. Its authenticated pair may recover only the verified server ID.
 delete b.db[owner].publicId;
 a.store.set('aG_mokka',JSON.stringify([...a.gifts(),gift('legacy-bind','heart')]));
 for(let i=0;i<5;i++){await a.api.tick();await b.api.tick()}
 assert.equal(b.db[owner].publicId,publicId);
 a.store.set('aG_mokka',JSON.stringify(a.gifts().filter(g=>g.id!=='legacy-bind')));
 for(let i=0;i<4;i++){await a.api.tick();await b.api.tick()}
 // Existing linked devices should recover an older message absent at login.
 a.data[room].push({id:'backfill',from:peer,to:owner,text:'additional history',t:now+1,ok:true});
 a.store.set('aG_mokka',JSON.stringify([...a.gifts(),gift('g3','N2')]));
 for(let i=0;i<4;i++){await a.api.tick();await b.api.tick()}
 assert.ok(b.data[room].some(m=>m.id==='backfill'));
 assert.equal(b.gifts().length,3);
 // Backfilled media, with no usable original locator, is repaired from the
 // linked source's cached bytes through an authenticated encrypted file.
 a.data[room].push({id:'media-old',mid:'file-cache',from:peer,to:owner,text:'',kind:'image',mime:'image/png',t:now+2,ok:true});
 a.files.set('file-cache',new Blob([Buffer.from('actual media bytes')],{type:'image/png'}));
 for(let i=0;i<12;i++){fakeNow+=11000;await a.api.tick();await b.api.tick();await new Promise(r=>setTimeout(r,10))}
 assert.equal(await b.files.get('file-cache')?.text(),'actual media bytes');
 assert.ok(events.every(e=>!e.message.includes('actual media bytes')));

 // Remove one gift while the other device is offline: a late stale state must
 // not resurrect that gift, and the offline device can change a different gift.
 const stale=b.account.capture(owner);offline=true;
 a.store.set('aG_mokka',JSON.stringify(a.gifts().filter(g=>g.id!=='g2')));
 a.account.capture(owner);
 b.store.set('aG_mokka',JSON.stringify(b.gifts().map(g=>g.id==='g3'?{...g,hid:1}:g)));
 b.account.capture(owner);offline=false;
 for(let i=0;i<5;i++){await a.api.tick();await b.api.tick()}
 assert.deepEqual(a.gifts().map(g=>g.id).sort(),['g1','g3']);
 assert.deepEqual(b.gifts().map(g=>g.id).sort(),['g1','g3']);
 assert.equal(a.gifts().find(g=>g.id==='g3').hid,1);
 assert.equal(a.account.apply(owner,stale),true);assert.ok(!a.gifts().some(g=>g.id==='g2'));
 assert.equal(stranger.account.apply(owner,a.account.capture(owner)),false);
 assert.equal(stranger.gifts().length,0);
 // A delete cutoff on one linked device also applies on the other.
 a.marks[room]=now+3;for(let i=0;i<4;i++){await a.api.tick();await b.api.tick()}
 assert.equal(b.data[room].length,0);
 assert.ok(events.every(e=>!e.message.includes('old message')&&!e.message.includes('heart')));
 await a.api.revoke('dbrowser12345');
 a.store.set('aG_mokka',JSON.stringify([...a.gifts(),gift('g4','N3')]));
 for(let i=0;i<3;i++){await a.api.tick();await b.api.tick()}
 assert.ok(!b.gifts().some(g=>g.id==='g4'));
 // Actual display ID reader must correct a populated legacy cache and reject
 // a different UUID rather than treating a username as proof of identity.
 const html=fs.readFileSync('index.html','utf8'),fn=html.slice(html.indexOf('let __identityAt=0;'),html.indexOf('const __pf={};'));
 let row={id:publicId,uid:'1253790',created_at:'2026-12-14T12:00:00Z'},u={mokka:{uid:'1834887',ruid:uid,publicId}};
 const z=vm.createContext({me:owner,SYSU:'system',UID_RE:/^\d{7,9}$/,__ens:false,users:()=>u,saveUsers(){},getSupabase:()=>({from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:row})})})})}),view:'profile',renderProfile(){},pubHello(){}});
 vm.runInContext(fn,z);await vm.runInContext('ensureMine()',z);assert.equal(u.mokka.uid,'1253790');
 u.mokka.uidCanonical=0;row={...row,id:'11111111-1111-1111-1111-111111111111',uid:'2222222'};await vm.runInContext('ensureMine()',z);assert.equal(u.mokka.uid,'1253790');
 // Reproduce the reported corner case: an older stored APK account and
 // fresh browser have no canonical UUID, so the ordinary code snapshot
 // contains chats but no inventory. Emulate an older linked source.
 const legacyA=device('dlegacyandroid1',true,uid,'','android'),legacyB=device('dlegacybrowser1',false,uid,'','webActual');
 legacyA.db[owner].lc='DDDDEEEEFFFF';legacyA.db[owner].lcT=fakeNow;legacyA.db[owner].rt=now-5000;
 legacyA.store.set('aG_mokka',JSON.stringify([gift('old-g1','heart'),gift('old-g2','N1')]));
 legacyA.data[room]=[{id:'legacy-history',from:peer,to:owner,text:'historic chat',t:now-6000,ok:true}];
 assert.equal((await legacyA.run('codePush(true,()=>window.arevHistoryTransfer.pack(me,users()[me].lc))')).ready,true);
 await legacyB.run('login("DDDD-EEEE-FFFF")');assert.equal(legacyB.err.textContent,'');
 assert.equal(legacyB.gifts().length,0);
 assert.equal(legacyB.data[room][0].id,'legacy-history');
 for(let i=0;i<12;i++){fakeNow+=1000;await legacyA.api.tick();await legacyB.api.tick()}
 assert.equal(legacyB.db[owner].publicId,publicId);assert.equal(legacyA.db[owner].publicId,publicId);
 assert.deepEqual(legacyB.gifts().map(g=>g.id).sort(),['old-g1','old-g2']);
 // A link for a server profile created after the purported account
 // registration is never allowed to attach the older registration.
 const unsafe=device('dstalebrowser1',true,'old-registration','','webActual');
 unsafe.db[owner].rt=now-3*86400000;
 assert.equal(await unsafe.x.window.arevAccount.bindLinkedPublic(owner,unsafe.db[owner],fakeNow,()=>true),false);
 assert.equal(unsafe.db[owner].publicId,'');
 console.log('PASS legacy UUID repair: unbound linked source, empty browser, historic gifts recovered; stale registration rejected');
 console.log('PASS identical account ID, initial gifts/history, live linked-state merge, offline updates, gift removal, account isolation and revocation');
})().catch(e=>{console.error(e);process.exitCode=1});
