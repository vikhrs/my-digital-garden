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
   const msg={id:'fixture',mid:'file',from:'alice',kind:'image',t:1},url='sbc:fc_0123456789abcdef01234567:1';
   const window={__rtT:'family',__rtCh:{state:joined?'joined':'closed'},__bm:{file:new Blob([new Uint8Array(byteLength)])},
     __rtC:(_topic,_id,_body,live)=>{wire++;stopped=()=>!live();return new Promise(()=>{})},__rtMsg:()=>assert.fail('stalled realtime must not send metadata')};
   if(native)window.AndroidHost={};
   const g={window,crypto,Uint8Array,me:'alice',fam:{topic:'family'},users:()=>({alice:{ruid:'same'}}),navigator:{connection:{effectiveType:net}},localStorage:{},
    __to:p=>p,guardOwner:()=>false,guardSafeReply:x=>x,guardWrap:async x=>x,seal:async()=> 'encrypted',
    chatKey:()=>crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt']),
    nickOf:x=>x,chatIdx:()=>['alice::friend'],msgs:()=>[msg],saveMsgs(){},t:x=>x,pushRemote(){},
    sbUpload:async body=>{assert.equal(body.length,byteLength+28);return url},
    sbPost:async(_topic,value)=>{postStarted=true;assert.equal(value,'encrypted|'+url)}
   };
   vm.createContext(g);vm.runInContext('const MEDIA_MAX=50*1024*1024;'+media,g);g.msg=msg;
   await Promise.race([vm.runInContext('uploadMedia("friend",msg)',g),new Promise((_,no)=>setTimeout(()=>no(Error('durable send blocked '+label)),700))]);
   assert.equal(postStarted,true,label);assert.equal(wire,expected?0:1,label);if(stopped)assert.equal(stopped(),true,label);
  }
 }
 console.log('PASS About links; confirmed media upload on slow, disconnected and blocked realtime paths, for web and Android');
})().catch(e=>{console.error(e);process.exitCode=1});
