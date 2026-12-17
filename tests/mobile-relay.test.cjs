'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const roots=['','android/app/src/main/assets/www/'];
(async()=>{
 for(const root of roots){
  const html=fs.readFileSync(root+'index.html','utf8');
  const media=html.slice(html.indexOf('async function uploadMedia('),html.indexOf('function mediaDurableUrl('));
  const about=fs.readFileSync(root+'js/about.js','utf8');
  const links=[...about.matchAll(/card\('(https:[^']+)'/g)].map(m=>m[1]);
  assert.deepEqual(links,['https://arevchat.com','https://web.arevchat.com/','https://tiktok.com/@arev_chat']);
  assert.doesNotMatch(html,/rtLane\(|__rtP\[/);
  for(const [label,native,joined,net,byteLength,expected] of [
   ['web slow open socket',false,true,'3g',100,true],
   ['web disconnected',false,false,'4g',100,true],
   ['web joined',false,true,'4g',100,false],
   ['web big',false,true,'4g',400000,true],
   ['Android joined',true,true,'4g',400000,false],
  ]){
   let postStarted=false,wire=0,stopped=null;
   const IDPUB='sender-directory-key',keyBook={alice:{ruid:'same'},friend:{ek:'peer-key'}};
   const msg={id:'fixture',mid:'file',from:'alice',kind:'image',t:1},url='sbc:fc_0123456789abcdef01234567:1';
   const window={__rtT:'family',__rtCh:{state:joined?'joined':'closed'},__bm:{file:new Blob([new Uint8Array(byteLength)])},
     __rtC:(_topic,_id,_body,live)=>{wire++;stopped=()=>!live();return new Promise(()=>{})},__rtMsg:()=>assert.fail('stalled realtime must not send metadata')};
   if(native)window.AndroidHost={};
   const g={window,crypto,Uint8Array,me:'alice',fam:{topic:'family'},users:()=>keyBook, IDPUB,idKeys:async()=>IDPUB,navigator:{connection:{effectiveType:net}},localStorage:{},
    __to:p=>p,guardOwner:()=>false,guardSafeReply:x=>x,guardWrap:async x=>x,seal:async o=>o.t==='hello'?'hello':'encrypted',
    chatKey:()=>crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt']),
    nickOf:x=>x,chatIdx:()=>['alice::friend'],msgs:()=>[msg],saveMsgs(){},t:x=>x,pushRemote(){},
    sbUpload:async body=>{assert.equal(body.length,byteLength+28);return url},
    hedgedPost:async body=>{postStarted=true;assert.deepEqual(JSON.parse(body).rows,[{topic:'family',msg:'hello'},{topic:'family',msg:'encrypted|'+url}])}
   };
   vm.createContext(g);vm.runInContext('const MEDIA_MAX=50*1024*1024;'+media,g);g.msg=msg;
   await Promise.race([vm.runInContext('uploadMedia("friend",msg)',g),new Promise((_,no)=>setTimeout(()=>no(Error('durable send blocked '+label)),700))]);
   assert.equal(postStarted,true,label);assert.equal(wire,expected?0:1,label);if(stopped)assert.equal(stopped(),true,label);
  }
  const identity=html.slice(html.indexOf('async function peerKey('),html.indexOf('/* A chat key only adds'));
  const decryption=html.slice(html.indexOf('async function guardDecryptMedia('),html.indexOf('function guardQueue('));
  const e=await Promise.all([0,1,2].map(()=>crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},false,['deriveBits'])));
  const base64=b=>Buffer.from(b).toString('base64'),pub=async k=>base64(await crypto.subtle.exportKey('raw',k.publicKey));
  const [android,web,person]=await Promise.all(e.map(pub));
  const make=(me,IDK,users)=>vm.createContext({crypto,Uint8Array,TextEncoder,TextDecoder,me,IDK,users:()=>users,PEK:{},PUBKEYS:{},ckey:(a,b)=>[a,b].sort().join('::'),unb64u:x=>Buffer.from(x,'base64'),b64u:base64});
  const contacts={alice:{ek:android}},from=make('alice',e[0].privateKey,{friend:{ek:person}}),to=make('friend',e[2].privateKey,contacts);
  for(const ctx of [from,to])vm.runInContext(identity+decryption,ctx);
  const channel=await vm.runInContext('chatKey("friend")',from),clear=new Uint8Array([5,14,24,71]),iv=crypto.getRandomValues(new Uint8Array(12));
  to.buffer=Buffer.concat([iv,Buffer.from(await crypto.subtle.encrypt({name:'AES-GCM',iv},channel,clear))]);
  const seenKey=contacts.alice.ek;
  contacts.alice.ek=web; // another device announces itself while the file is in flight
  await vm.runInContext('chatKey("alice")',to); // populate the current-key cache
  to.seenKey=seenKey;
  assert.deepEqual(new Uint8Array(await vm.runInContext('guardDecryptMedia(buffer,{},"alice",seenKey)',to)),clear);
  assert.equal(to.PEK.alice.ek,web,'decoding the in-flight upload must not replace the current peer identity');
  // Exercise the same publish handler that the relay uses, not just the presence of the new event name.
  const source=html.slice(html.indexOf('let committedText=Promise.resolve()'),html.indexOf("ch.on('broadcast',{event:'lt'}"));
  const out=[], handlers={}; let allowHello,started;
  const block=new Promise(r=>allowHello=r),startedPromise=new Promise(r=>started=r);
  const c={on:(_,x,cb)=>handlers[x.event]=cb};
  const net=vm.createContext({me:'friend',fam:{topic:'family'},tpForHint:'family',ch:c,window:{__rtCh:c},gotEvent:async evt=>{
    out.push(evt.message);if(evt.message==='key announcement'){started();await block}
  }});
  vm.runInContext(source,net);
  handlers.mt({payload:{a:'key announcement',m:'committed text'}});
  await startedPromise;assert.deepEqual(out,['key announcement']);
  allowHello();await vm.runInContext('committedText',net);
  assert.deepEqual(out,['key announcement','committed text']);
 }
 console.log('PASS About links; confirmed media upload on slow, disconnected and blocked realtime paths, for web and Android');
})().catch(e=>{console.error(e);process.exitCode=1});
