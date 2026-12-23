'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const codeSource=fs.readFileSync(path.join(__dirname,'../js/device-auth.js'),'utf8');
const transferSource=fs.readFileSync(path.join(__dirname,'../js/history-transfer.js'),'utf8');
const owner='alice',generation='generation1',other='person',room=owner+'::'+other,now=Date.now(),c='AAAABBBBCCCC';
const fresh=(name=owner)=>({nick:'Alice',lc:c,lcT:now,ruid:generation,publicId:'owner-id',publicName:name,hash:'code:'+name});
function fixture(){
 const entries=[];
 let unavailable=null;
 function device(account={},data={},checkpoints=new Map()){
  let accounts=account,mem=data,idx=Object.keys(mem);
  let forcedStoreResult,mediaGate,mediaTask;
  const err={textContent:''},trace=[],stored={},media=new Map();
  const globals={
   crypto,TextEncoder,TextDecoder,Blob,CompressionStream,DecompressionStream,setTimeout,
   window:{arevAccount:{state:async()=> 'ok',word:x=>x}},document:{addEventListener(){},hidden:false},SYSU:'system',
   guardRead:async key=>checkpoints.get(key),guardWrite:async(key,value)=>{checkpoints.set(key,structuredClone(value))},
   idbGet:async id=>{if(mediaGate)await mediaGate;return media.get(id)},idbPut:async(id,blob)=>media.set(id,blob),
   sbFileFetch:async url=>{
    const [,topic,count]=url.split(':');const rows=entries.filter(e=>e.topic===topic).sort((a,b)=>a.msg.localeCompare(b.msg));
    assert.equal(rows.length,+count);const data=Buffer.concat(rows.map(r=>Buffer.from(r.msg.slice(6),'base64')));
    return {ok:true,arrayBuffer:async()=>data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength)}
   },
   me:account[owner]?owner:null,arevAuthBusy:false,ADS:{},localStorage:{},devKey:async()=>({}),
   arevCaptchaWord:(_a,b)=>b,X:x=>x,row:(_i,_c,title,sub,act)=>`<div data-act="${act}">${title}${sub}</div>`,arevCaptchaSolve:async()=> 'fixture-proof',
   arevCaptchaPost:async(action,proof,{topic})=>{
    assert.equal(action,'login');assert.equal(proof,'fixture-proof');return {row:entries.findLast(e=>e.topic===topic)};
   },
   users:()=>accounts,saveUsers:a=>{accounts=a},chatIdx:()=>idx,saveIdx:i=>{idx=i},
   msgs:k=>mem[k]||[],MEM:mem,arevHistoryMarks:()=>({}),arevHistoryFilter:(_,m)=>m,
   arevGenerationSince:()=>0,persistMsgs:async k=>{if(forcedStoreResult===false)return false;stored[k]=mem[k]},adSync:async()=>{},
   ckey:(x,y)=>[x,y].sort().join('::'),$:()=>err,
   b64u:x=>Buffer.from(x).toString('base64'),unb64u:x=>Buffer.from(x,'base64'),
   hedgedPost:async body=>{for(const item of JSON.parse(body).rows){
    entries.push({...item,message:item.msg,time:entries.length+1});
   }},
   sbGet:async(topic,since,last,limit)=>{
    if(unavailable?.(topic))throw Error('relay unavailable');
    const rows=entries.filter(e=>e.topic===topic&&e.time>since);
    return last?rows.slice(-limit).reverse():rows.slice(0,limit);
   }
  };
  globals.start=async (u,s)=>{
   assert.equal(Boolean(accounts[u]?.peer),false,'saved contact must become an owner after code login');
   trace.push('start');globals.me=u;
   if(s){assert.equal(await globals.window.arevHistoryTransfer.apply(u,s),true);trace.push('saved');}
   trace.push('open chats')
  };
  const ctx=vm.createContext(globals);
  vm.runInContext(transferSource+'\n'+codeSource,ctx);
  const api=globals.window.arevHistoryTransfer;
  globals.window.arevHistoryTransfer={...api,receiveMedia:(u,r,d,s,_i,_a,cb)=>(mediaTask=api.receiveMedia(u,r,d,s,5,50,cb))};
  return {ctx,err,trace,stored,media,checkpoints,getMediaTask:()=>mediaTask,hangMedia:p=>{mediaGate=p},accounts:()=>accounts,failStorage:()=>{forcedStoreResult=false},run:js=>vm.runInContext(js,ctx)};
 }
 return {entries,device,failReads:f=>{unavailable=f}};
}
(async()=>{
 const peerEcdh=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},false,['deriveBits']);
 const peerSig=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify']);
 const pub=async k=>Buffer.from(await crypto.subtle.exportKey('raw',k.publicKey)).toString('base64');
 const ek=await pub(peerEcdh)+'.'+await pub(peerSig);
 const f=fixture(),a=f.device({alice:fresh(),person:{nick:'Dima',ek,ruid:'active-peer',rt:now-86400000,publicId:'a2cdda37-524f-4a73-acdb-28af381ea46a'}},{[room]:[{id:'m1',from:other,text:'first',t:1},{id:'m2',from:owner,text:'second',ok:true,t:2},{id:'m3',from:other,mid:'m_media',kind:'voice',t:3},{id:'m4',from:owner,mid:'m_video',kind:'video',ok:true,t:4}]});
 let releaseMedia; a.hangMedia(new Promise(r=>{releaseMedia=r}));
 a.media.set('m_media',new Blob([new Uint8Array([5,12,95])],{type:'audio/ogg'}));
 const video=new Uint8Array(5*1024*1024);video[video.length-1]=0xFA;
 a.media.set('m_video',new Blob([video],{type:'video/webm;codecs=vp8'}));
 const row=a.run('codeRow()');
 assert.deepEqual(Array.from(row.matchAll(/data-act="([^"]+)"/g),m=>m[1]),['codeSheet']);
 assert.doesNotMatch(codeSource,/historyImport|Перенести переписки/);
 assert.equal(await a.run('codePush(false)'),false);assert.equal(f.entries.length,0);
 assert.equal((await a.run('codePush(true,()=>window.arevHistoryTransfer.pack(me,users()[me].lc))')).ready,true);
 assert.ok(f.entries.some(x=>x.topic.startsWith('hist_')));
 const before=f.entries.length;
 assert.equal((await a.run('codePush(true,()=>window.arevHistoryTransfer.pack(me,users()[me].lc))')).ready,true);
 assert.equal(f.entries.length,before,'prepared snapshot must not be republished');
 const b=f.device({alice:{ruid:generation,peer:true,hash:'peer:'}});
 b.ctx.me=null;
 f.failReads(t=>t.startsWith('hist_'));await b.run('login("AAAA-BBBB-CCCC")');
 assert.match(b.err.textContent,/code has not been used/);assert.equal(b.trace.length,0);assert.equal(f.entries.length,before);
 f.failReads(null);await b.run('login("AAAA-BBBB-CCCC")');
 assert.equal(b.err.textContent,'');assert.deepEqual(b.trace,['start','saved','open chats']);
 assert.equal(JSON.stringify(b.stored[room].map(m=>m.text)),JSON.stringify(['first','second',null,null]));
 assert.equal(b.accounts().person.ruid,'active-peer');
 assert.equal(b.accounts().person.ek,ek);
 assert.equal(b.media.has('m_media'),false,'sign-in must not wait on media storage/upload');
 assert.ok(b.getMediaTask(),'media should be fetched asynchronously');
 const published=await a.run('codeLast(users()[me].lc)');
 const preRestart=[...a.checkpoints.entries()].find(([k])=>k.startsWith('history-outgoing-media/v2/'));
 assert.ok(preRestart,'mobile browser reload has a saved sender checkpoint before reading blobs');
 assert.ok(published.rev,'code must be usable while media storage is blocked');
 a.ctx.me=null;releaseMedia();
 const relaunched=f.device(a.accounts(),{[room]:a.ctx.MEM[room]},a.checkpoints);
 for(const [id,blob] of a.media)relaunched.media.set(id,blob);
 await relaunched.ctx.window.arevHistoryTransfer.resumePublishedMedia();
 assert.equal(relaunched.ctx.window.arevHistoryTransfer.sourceStatus(preRestart[1].descriptor.media.topic),'ready');
 assert.equal(await b.getMediaTask(),2);
 const receivedVideo=new Uint8Array(await b.media.get('m_video').arrayBuffer());
 assert.equal(receivedVideo.length,video.length);assert.equal(receivedVideo[video.length-1],0xFA);
 assert.equal(b.media.get('m_video').type,'video/webm');
 assert.deepEqual(new Uint8Array(await b.media.get('m_media').arrayBuffer()),new Uint8Array([5,12,95]));
 assert.equal(b.media.get('m_media').type,'audio/ogg');
 const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
 const wire=html.slice(html.indexOf('async function peerKey('),html.indexOf('/* A chat key only adds'));
 const destKey=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},false,['deriveBits']);
 const ctx=b.ctx;Object.assign(ctx,{PEK:{},PUBKEYS:{},IDK:destKey.privateKey});
 vm.runInContext(wire,ctx);
 const outbound=await vm.runInContext('encText("person","sent after login")',ctx);
 const [type,iv,cipher]=outbound.split('.');
 assert.equal(type,'e1');
 const peerBits=await crypto.subtle.deriveBits({name:'ECDH',public:destKey.publicKey},peerEcdh.privateKey,256);
 const peerBase=await crypto.subtle.importKey('raw',peerBits,'HKDF',false,['deriveKey']);
 const peerKey=await crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt:new TextEncoder().encode('arevchat-e2ee-v1'),info:new TextEncoder().encode('dm:'+room)},peerBase,{name:'AES-GCM',length:256},false,['decrypt']);
 const clear=await crypto.subtle.decrypt({name:'AES-GCM',iv:Buffer.from(iv,'base64')},peerKey,Buffer.from(cipher,'base64'));
 assert.equal(new TextDecoder().decode(clear),'sent after login');
 assert.doesNotMatch(codeSource,/Переписок в копии|Chats in this copy/);
 assert.doesNotMatch(html.match(/async function devKick[^\n]+/)[0],/Command sent|Команда отправлена/);
 assert.equal(b.accounts().person.publicId,'a2cdda37-524f-4a73-acdb-28af381ea46a');
 const recovered=await relaunched.run('codeLast(users()[me].lc)');
 assert.equal(recovered.rev,1);
 const dest=f.device({alice:fresh(),person:{peer:true,ruid:'different-generation'}});
 const sample={owner,generation,uid:generation,rooms:[[room,'New generation',[{id:'must_not_merge',from:other,text:'isolated',t:1}],{ruid:'active-peer'}]]};
 let report;
 assert.equal(await dest.ctx.window.arevHistoryTransfer.apply(owner,sample,r=>{report=r}),true);
 assert.equal(report.rooms,0);
 assert.equal(dest.accounts().person.ruid,'different-generation');
 const unwritable=f.device({alice:fresh()});
 unwritable.failStorage();
 assert.equal(await unwritable.ctx.window.arevHistoryTransfer.apply(owner,sample,r=>{report=r}),false);
 assert.equal(report.rooms,1);assert.equal(report.stored,0);
 const second=f.device();await second.run('login("AAAA-BBBB-CCCC")');
 assert.match(second.err.textContent,/used or expired/);assert.equal(second.trace.length,0);
 const g=fixture(),clean=g.device({alice:fresh()},{[room]:[{id:'old',from:other,text:'never auto transfer',t:1}]}),newDevice=g.device();
 assert.equal(await clean.run('codeSheetPrepare(me,users()[me],codeSheetKey(me,users()[me]))'),'ready');
 await newDevice.run('login("AAAA-BBBB-CCCC")');
 assert.deepEqual(newDevice.trace,['start','open chats']);assert.equal(newDevice.stored[room],undefined);assert.ok(!g.entries.some(e=>e.topic.startsWith('hist_')));
 const h=fixture(),old=h.device({alice:fresh()}),next=h.device();
 await old.run('codeWrite(users()[me].lc,{u:me,r:users()[me].ruid,t:users()[me].lcT})');
 await next.run('login("AAAA-BBBB-CCCC")');
 assert.match(next.err.textContent,/not prepared with chat history/);assert.equal(next.trace.length,0);
 // The original can be available remotely even if its local cache is absent.
 for(const firstFailure of ['network','http','decrypt','missing']){
  const q=fixture(),id='retry_media',oldUrl='sbc:fc_0123456789abcdef01234567:1';
  const oldMessage={id:'retry_id',from:owner,kind:'circle',mid:id,mime:'video/webm',ok:true,url:oldUrl,t:5};
  const source=q.device({alice:fresh()},{[room]:[oldMessage]}),target=q.device();
  let reads=0,decrypts=0;
  source.ctx.mediaDurableUrl=url=>url===oldUrl;
  source.ctx.sbFileFetch=async url=>{
   assert.equal(url,oldUrl);reads++;
   if(firstFailure==='network'&&reads===1)throw Error('temporary relay timeout');
   if(firstFailure==='http'&&reads===1)return {ok:false,status:503};
   if(firstFailure==='missing')return {ok:false,status:404};
   return {ok:true,arrayBuffer:async()=>new Uint8Array(32).buffer}
  };
  source.ctx.guardDecryptMedia=async()=>{
   if(firstFailure==='decrypt'&&++decrypts===1)throw Error('temporarily unavailable key');
   return new Uint8Array([19,4,91]).buffer
  };
  const transfer=source.ctx.window.arevHistoryTransfer;
  const d=await transfer.pack(owner,c),history=await target.ctx.window.arevHistoryTransfer.fetch(owner,generation,d);
  target.ctx.saveUsers({alice:fresh()});target.ctx.me=owner;
  assert.equal(await target.ctx.window.arevHistoryTransfer.apply(owner,history),true);
  await transfer.publishMedia(d);
  const missing=firstFailure==='missing';
  assert.equal(reads,missing?1:2,firstFailure);
  assert.equal(transfer.sourceStatus(d.media.topic),missing?'partial':'ready',firstFailure);
  const fetchTarget=target.ctx.sbFileFetch;
  let downloads=0;
  target.ctx.sbFileFetch=async url=>{
   if(++downloads<4)throw Error('brief outage after the manifest arrived');
   return fetchTarget(url)
  };
  assert.equal(await target.ctx.window.arevHistoryTransfer.receiveMedia(owner,generation,d,history,1,25),missing?0:1,firstFailure);
  if(!missing)assert.deepEqual(new Uint8Array(await target.media.get(id).arrayBuffer()),new Uint8Array([19,4,91]));
 }
 // A previously shown placeholder keeps its own local ID through a history merge.
 // The authenticated manifest must restore the file under that existing local ID.
 const j=fixture(),sourceMid='source_media_id',targetMid='target_media_id',message='previous-placeholder';
 const mediaMeta={id:message,from:other,mid:sourceMid,kind:'image',t:100};
 const sender=j.device({alice:fresh()},{[room]:[mediaMeta]});
 sender.media.set(sourceMid,new Blob([new Uint8Array([9,8,7])],{type:'image/png'}));
 const senderTransfer=sender.ctx.window.arevHistoryTransfer;
 const ref=await senderTransfer.pack(owner,c);
 const receiver=j.device({alice:fresh()},{[room]:[{...mediaMeta,mid:targetMid}]});
 const receiverTransfer=receiver.ctx.window.arevHistoryTransfer;
 const oldHistory=await receiverTransfer.fetch(owner,generation,ref);
 assert.equal(await receiverTransfer.apply(owner,oldHistory),true);
 assert.equal(receiver.ctx.MEM[room][0].mid,targetMid);
 await senderTransfer.publishMedia(ref);
 const hydrated=[];
 assert.equal(await receiverTransfer.receiveMedia(owner,generation,ref,oldHistory,1,25,(k,mid)=>hydrated.push([k,mid])),1);
 assert.deepEqual(hydrated,[[room,targetMid]]);
 assert.deepEqual([...new Uint8Array(await receiver.media.get(targetMid).arrayBuffer())],[9,8,7]);
 assert.equal(receiver.media.has(sourceMid),false);
 receiver.media.delete(targetMid);
 receiver.ctx.MEM[room][0].del=1;
 assert.equal(await receiverTransfer.receiveMedia(owner,generation,ref,oldHistory,1,25),0);
 assert.equal(receiver.media.has(targetMid),false);
 // If a valid original is still on the server and the current device can
 // decrypt it normally, a direct retry also restores the local cache.
 const directUrl='sbc:fc_0123456789abcdef01234567:1';
 receiver.ctx.MEM[room][0]={...mediaMeta,mid:targetMid,url:directUrl,mime:'image/png'};
 receiver.ctx.mediaDurableUrl=url=>url===directUrl;
 receiver.ctx.sbFileFetch=async url=>{
  assert.equal(url,directUrl);return {ok:true,arrayBuffer:async()=>new Uint8Array(32).buffer};
 };
 receiver.ctx.guardDecryptMedia=async()=>new Uint8Array([5,4,3]).buffer;
 assert.equal(await receiverTransfer.recoverAvailable(owner,generation,room,message,other),true);
 assert.deepEqual([...new Uint8Array(await receiver.media.get(targetMid).arrayBuffer())],[5,4,3]);
 receiver.ctx.me='different';
 assert.equal(await receiverTransfer.recoverAvailable(owner,generation,room,message,other),false);
 console.log('PASS restored existing media placeholders with different cache IDs; no restoration to deleted or unrelated accounts');
 console.log('PASS one-code transfer, prior contact promotion, peer identity and generation isolation, write failure status, empty and legacy codes');
})().catch(e=>{console.error(e);process.exitCode=1});

// A slow account lookup must not serialize the read-only code preflight;
// speedups must not move any writes ahead of identity, history or revocation checks.
(async()=>{
 const pause=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {resolve,promise}};
 const spin=async test=>{
  for(let i=0;i<100&&!test();i++)await new Promise(r=>setTimeout(r,5));
  assert(test(),'expected stage not reached');
 };
 function issueFixture(){
  const network={account:pause(),history:pause(),link:pause(),confirmation:pause()};
  const trace=[],posts=[];
  let reads=0,derivations=0;
  const data={alice:fresh()};
  const subtle={
   digest:crypto.subtle.digest.bind(crypto.subtle), importKey:crypto.subtle.importKey.bind(crypto.subtle),
   encrypt:crypto.subtle.encrypt.bind(crypto.subtle),decrypt:crypto.subtle.decrypt.bind(crypto.subtle),
   deriveKey(...args){derivations++;return crypto.subtle.deriveKey(...args)}
  };
  const ctx=vm.createContext({
   document:{addEventListener(){}},me:owner,users:()=>data,crypto:{subtle,getRandomValues:crypto.getRandomValues.bind(crypto)},TextEncoder,TextDecoder,
   b64u:x=>Buffer.from(x).toString('base64'),unb64u:x=>Buffer.from(x,'base64'),arevGenerationSince:()=>0,
   window:{
    arevAccount:{state:()=>{trace.push('account');return network.account.promise}},
    arevHistoryTransfer:{packAccount:()=>{trace.push('history');return network.history.promise},publishMedia:()=>trace.push('media')},
    arevLinkedText:{issue:()=>{trace.push('link');return network.link.promise}}
   },
   sbGet:async()=>{
    reads++;trace.push('read'+reads);
    if(reads===3)await network.confirmation.promise;
    return posts.map(x=>({message:x.msg}));
   },
   hedgedPost:async body=>{trace.push('write');posts.push(...JSON.parse(body).rows)}
  });
  vm.runInContext(codeSource,ctx);
  return {network, trace, posts, derives:()=>derivations,run:()=>vm.runInContext('codeSheetPrepare(me,users()[me],codeSheetKey(me,users()[me]))',ctx)};
 }
 const f=issueFixture();let finished=false;
 const run=f.run().then(r=>{finished=true;return r});
 await spin(()=>f.trace.includes('read1'));
 assert.deepEqual(f.trace,['account','read1']);
 assert.equal(f.posts.length,0);
 f.network.account.resolve('ok');
 await spin(()=>f.trace.includes('link'));
 assert(f.trace.includes('history'));
 f.network.link.resolve(null);
 assert.equal(f.posts.length,0);
 f.network.history.resolve({topic:'verified-history',key:'snapshot'});
 await spin(()=>f.trace.includes('read3'));
 assert.equal(f.posts.length,1);
 assert.equal(finished,false);
 assert.equal(f.derives(),1);
 f.network.confirmation.resolve();
 assert.equal(await run,'ready');
 assert.deepEqual(f.trace,['account','read1','history','link','read2','write','read3','media']);

 const denied=issueFixture(),blocked=denied.run();
 await spin(()=>denied.trace.includes('read1'));
 denied.network.account.resolve('blocked');
 assert.equal(await blocked,'blocked');
 assert.deepEqual(denied.trace,['account','read1']);
 assert.equal(denied.posts.length,0);
 console.log('PASS faster issuance: parallel read-only preflight and transfer prep, one derivation, verified write still required');
})().catch(err=>{console.error(err);process.exitCode=1});
