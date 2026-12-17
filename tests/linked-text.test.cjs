'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const sync=fs.readFileSync('js/linked-text.js','utf8'),auth=fs.readFileSync('js/device-auth.js','utf8'),history=fs.readFileSync('js/history-transfer.js','utf8'),html=fs.readFileSync('index.html','utf8');
const readCode=html.slice(html.indexOf('async function pub(o)'),html.indexOf('// Use the original encrypted frame'));
const peerFns=html.slice(html.indexOf('async function peerKey('),html.indexOf('/* A chat key only adds'));
const owner='alice',contact='person',room='alice::person',ruid='pair-user-v1',now=Date.now();
const events=[];
let relayDown=false;
const ckey=(a,b)=>[a,b].sort().join('::'),b64u=x=>Buffer.from(x).toString('base64'),unb64u=x=>Buffer.from(x,'base64');
const post=async raw=>{if(relayDown)throw Error('offline');for(const r of JSON.parse(raw).rows)events.push({topic:r.topic,time:events.length+1,message:r.msg,msg:r.msg})};
const pull=async (topic,since,last,max)=>{if(relayDown)throw Error('offline');const a=events.filter(r=>r.topic===topic&&r.time>since);return last?a.slice(-max).reverse():a.slice(0,max)};
function device(id,me=null,g=ruid){
 const db={},store=new Map(),data={},stateErr={textContent:''},protectedChats=new Set(),stamps={};
 let redraws=0;
 if(me)db[owner]={nick:'Alice',lc:'AAAABBBBCCCC',lcT:now,ruid:g};
 db[contact]={nick:'Person',ruid:'person-v1',peer:true};
 const x={crypto,TextEncoder,TextDecoder,Blob,CompressionStream,DecompressionStream,Date,setTimeout,document:{addEventListener(){}},
  SYSU:'system',localStorage:{},window:{arevAccount:{hidden:()=>false,state:async()=> 'ok',word:y=>y}},me,
  b64u,unb64u,ckey,devId:()=>id,users:()=>db,saveUsers:value=>Object.assign(db,value),
  guardRead:async key=>structuredClone(store.get(key)),guardWrite:async (key,v)=>store.set(key,structuredClone(v)),
  J:(_k,d)=>d,guardRecord:async(_owner,u)=>protectedChats.has(u)?{protected:true}:null,allowIn:()=>true,
  hasContent:s=>!!s.trim(),arevHistoryAfter:(k,t)=>t>(stamps[k]||0),msgs:k=>data[k]||[],
  chatIdx:()=>Object.keys(data),saveIdx:()=>{},MEM:data,arevHistoryMarks:()=>({}),arevHistoryFilter:(_,a)=>a,
  addMsg:(k,m)=>{(data[k]||=[]).push({...m});return true},persistMsgs:async()=>{},
  mirrorEnsure:()=>room,mirrorRedraw:()=>redraws++,hedgedPost:post,sbGet:pull,
  arevCaptchaWord:(_r,e)=>e,arevCaptchaSolve:async()=> 'proof',arevCaptchaPost:async(_a,_p,{topic})=>({row:(await pull(topic,0,true,1))[0]}),
  arevAuthBusy:false,$:()=>stateErr,arevGenerationSince:()=>0,start:async u=>{x.me=u}
 };
 vm.createContext(x);vm.runInContext(sync+history+auth,x);
 return {x,data,db,stateErr,protectedChats,stamps,redraws:()=>redraws,api:x.window.arevLinkedText,run:s=>vm.runInContext(s,x)};
}
(async()=>{
 const a=device('dandroid12345',owner),b=device('dbrowser12345'),unrelated=device('dthird1234567',owner,'different-registration');
 // Actual code preparation and login still use the existing single-code UI.
 assert.equal(await a.run('codeSheetPrepare(me,users()[me],codeSheetKey(me,users()[me]))'),'ready');
 const prepared=await a.run('codeLast(users()[me].lc)');
 assert.ok(prepared.link);assert.equal(prepared.link.issuer,'dandroid12345');
 assert.ok(events.every(e=>!e.message.includes(prepared.link.key)));
 await b.run('login("AAAA-BBBB-CCCC")');assert.equal(b.stateErr.textContent,'');
 await b.api.tick();await a.api.tick();await b.api.tick();
 assert.equal((await a.api.status()).confirmed,true);assert.equal((await b.api.status()).confirmed,true);
 const msg=(id,text)=>({id,text,t:Date.now(),from:owner,to:contact,ok:true});
 await b.api.record(room,msg('txt1','from website'),'out');await b.api.tick();await a.api.tick();
 assert.ok(a.data[room].some(x=>x.text==='from website'&&x.from===owner));
 await a.api.tick();assert.equal(a.data[room].filter(x=>x.id==='txt1').length,1);
 await unrelated.api.tick();assert.equal(unrelated.data[room],undefined);
 await a.api.record(room,msg('txt2','from Android'),'out');await a.api.tick();await b.api.tick();
 assert.equal(b.data[room].find(x=>x.id==='txt2').text,'from Android');
 // Resuming the browser while its prior fetch is still running must trigger
 // a fresh fetch rather than wait for the full foreground poll interval.
 const normalRead=b.x.sbGet;
 let releaseRead,readStarted;
 const started=new Promise(r=>readStarted=r),paused=new Promise(r=>releaseRead=r);
 b.x.sbGet=async (...args)=>{const rows=await normalRead(...args);b.x.sbGet=normalRead;readStarted();await paused;return rows};
 const first=b.api.tick();await started;
 await a.api.record(room,msg('txt_resume','while the browser was away'),'out');await a.api.tick();
 void b.api.tick(true);releaseRead();await first;
 for(let i=0;i<20&&!b.data[room].some(x=>x.id==='txt_resume');i++)await new Promise(r=>setTimeout(r,5));
 assert.equal(b.data[room].find(x=>x.id==='txt_resume')?.text,'while the browser was away');

 // Confirmed text can be written while the sender is stuck in a read.
 // The receiver wakes from the commit hint without waiting for its own poll.
 let unblock,begin;
 const held=new Promise(r=>unblock=r),begun=new Promise(r=>begin=r);
 a.x.sbGet=async (...args)=>{a.x.sbGet=pull;begin();await held;return pull(...args)};
 a.x.window.__arevLinkedCommit=()=>b.api.wakeCommit();
 const outgoingPoll=a.api.tick();await begun;
 try{
  await a.api.record(room,msg('fast_commit','without waiting for a poll'),'out');
  for(let i=0;i<60&&!b.data[room].some(x=>x.id==='fast_commit');i++)await new Promise(r=>setTimeout(r,5));
  assert.equal(b.data[room].filter(x=>x.id==='fast_commit').length,1);
 }finally{unblock();await outgoingPoll}

 await a.api.record(room,{...msg('in1','valid incoming'),from:contact},'in');await a.api.tick();await b.api.tick();
 assert.equal(b.data[room].find(x=>x.id==='in1').from,contact);
 relayDown=true;await b.api.record(room,msg('txt3','queued offline'),'out');await b.api.tick();
 relayDown=false;await b.api.tick();await a.api.tick();assert.equal(a.data[room].find(x=>x.id==='txt3').text,'queued offline');
 b.protectedChats.add(contact);await b.api.record(room,msg('txt4','protected'),'out');await b.api.tick();await a.api.tick();
 assert.ok(!a.data[room].some(x=>x.id==='txt4'));
 a.stamps[room]=Date.now()+1000; b.protectedChats.clear();
 await b.api.record(room,msg('txt5','before local deletion cutoff'),'out');await b.api.tick();await a.api.tick();
 assert.ok(!a.data[room].some(x=>x.id==='txt5'));
 await a.api.revoke('dbrowser12345');await a.api.record(room,msg('txt6','after removal'),'out');await a.api.tick();await b.api.tick();
 assert.ok(!b.data[room].some(x=>x.id==='txt6'));
 assert.ok(events.every(x=>!x.message.includes('from website')));

 // Exercise the real primary send entry, then decrypt and verify as a legacy recipient.
 const ca=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},false,['deriveBits']);
 const cb=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},false,['deriveBits']);
 const sa=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify']);
 const sb=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify']);
 const out=async k=>b64u(await crypto.subtle.exportKey('raw',k.publicKey));
 const senderKey=await out(ca)+'.'+await out(sa),receiverKey=await out(cb)+'.'+await out(sb);
 const mail=[],receiver={alice:{ek:'out-of-date key'}},sent={person:{ek:receiverKey},alice:{ruid}};
 const make=(who,db,priv,sig)=>vm.createContext({crypto,TextEncoder,TextDecoder,IDK:priv,IDSIG:sig,PEK:{},PUBKEYS:{},me:who,users:()=>db,ckey,b64u,unb64u});
 const web=make(owner,sent,ca.privateKey,sa.privateKey),phone=make(contact,receiver,cb.privateKey,sb.privateKey);
 // Transport's family envelope is mocked in this check. Per-peer WebCrypto is real.
 Object.assign(web,{window:{},chatGuardTypes:new Set(["msg","media","edit"]),guardWrap:async o=>o,fam:{topic:'family-test'},seal:async o=>JSON.stringify(o),IDPUB:senderKey,
   hedgedPost:async raw=>mail.push(...JSON.parse(raw).rows),retryLiveTextAfterCommit(){},nickOf:()=> 'Alice',msgs:()=>[]});
 vm.runInContext(peerFns+readCode,web);vm.runInContext(peerFns,phone);
 await vm.runInContext('(async()=>{const p={t:"msg",id:"actual",from:me,to:"person",et:await encText("person","recipient sees this"),ts:123};await pub({...p,sg:await signPayload(p)})})()',web);
 assert.equal(mail.length,2);
 const hello=JSON.parse(mail[0].msg),payload=JSON.parse(mail[1].msg);
 assert.equal(hello.t,'hello');assert.equal(hello.ek,senderKey);assert.equal(hello.user,payload.from);
 receiver.alice.ek=hello.ek;phone.payload=payload;
 assert.equal(await vm.runInContext('decText("alice",payload.et)',phone),'recipient sees this');
 assert.equal(await vm.runInContext('(({sg,...p})=>verifyPayload("alice",p,sg))(payload)',phone),true);
 console.log('PASS single code: two-way device sync, offline retry, no duplicates, protected chats, cutoff, revocation, and legacy recipient decode');
})().catch(e=>{console.error(e);process.exitCode=1});
