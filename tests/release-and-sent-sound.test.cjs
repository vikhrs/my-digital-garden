'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const root='android/app/src/main/assets/www/';
const read=f=>fs.readFileSync(f,'utf8');
for(const f of ['js/app-release.js','js/sent-sound.js'])assert.equal(read(f),read(root+f),f);
// The owner explicitly requested a web-only legacy-session repair. Verify
// that the Android copy still matches every line of the shared protocol.
let sharedLinked=read('js/linked-text.js');
for(const tag of ['BIND','REPLAY']){
 const begin='  // WEB_LEGACY_'+tag+'_BEGIN'+String.fromCharCode(10),end='  // WEB_LEGACY_'+tag+'_END'+String.fromCharCode(10);
 const a=sharedLinked.indexOf(begin),b=sharedLinked.indexOf(end);
 assert.ok(a>=0&&b>a);sharedLinked=sharedLinked.slice(0,a)+sharedLinked.slice(b+end.length);
}
assert.equal(sharedLinked,read(root+'js/linked-text.js'),'shared linked protocol');
const env={window:{}};vm.runInNewContext(read('js/app-release.js'),env);
const {serial,version}=env.window.arevBuild;
assert.equal(version,'1.'+(1+Math.trunc((serial-100)/10))+'.'+serial%10);
for(const f of ['index.html',root+'index.html']){
 const html=read(f);
 assert.ok(html.includes('js/app-release.js?build='+serial));
 assert.ok(html.includes('return window.arevBuild?.version'));
 assert.ok(html.includes('window.arevSentSound?.confirmed(owner,o.to,o.id)'));
 assert.doesNotMatch(html.match(/const APP_VER[^\n]*/)[0],/1\.4\.7|1\.0\.96/);
}
let n=0,c=0,mute=false,time=100;
const ctx={window:{},document:{hidden:false},Notification:{permission:'granted'},me:'alice',Date:{now:()=>time},
 call:null,pendingCall:null,isMuted:()=>mute,audioCtx:()=>{c++;return{}},beep:()=>n++};
vm.runInNewContext(read('js/sent-sound.js'),ctx);
const sound=ctx.window.arevSentSound;
sound.arm('alice','person','id1');assert.equal(n,0);assert.equal(c,1);
sound.confirmed('alice','person','id1');sound.confirmed('alice','person','id1');assert.equal(n,1);
sound.arm('alice','person','id2');ctx.Notification.permission='denied';sound.confirmed('alice','person','id2');assert.equal(n,1);
sound.arm('alice','person','id3');assert.equal(c,2);ctx.Notification.permission='granted';sound.confirmed('alice','person','id3');assert.equal(n,1);
mute=true;sound.arm('alice','person','id4');assert.equal(c,2);mute=false;
sound.arm('alice','person','id5');time+=22000;sound.confirmed('alice','person','id5');assert.equal(n,1);
sound.arm('alice','person','id6');ctx.document.hidden=true;sound.confirmed('alice','person','id6');assert.equal(n,1);
console.log('PASS release label is shared; sound only on current confirmed sends with notifications on');
;(async()=>{
 for(const root of ['','android/app/src/main/assets/www/']){
  const html=read(root+'index.html'),media=read(root+'js/media-target.js');
  const flush=html.slice(html.indexOf('let flushingM='),html.indexOf('async function flushRelay()'));
  const commit=media.slice(media.indexOf('async function mediaCommit('),media.indexOf('async function sendFile('));
  let now=1000,played=0,count=0,muted=false,finish,mode='hold';
  const rooms={'alice::person':[],'alice::alice':[]},d={owner:'alice',peer:'person',k:'alice::person'};
  const g={window:{},me:'alice',fam:{},Date:{now:()=>now},document:{hidden:false},Notification:{permission:'granted'},
   isMuted:()=>muted,audioCtx:()=>({}),beep:()=>played++,clearTimeout(){},setTimeout(){},MEDIA_MAX:50*1024*1024,
   users:()=>({person:{ek:'present'}}),view:'chats',chat:'',uid:()=>String(++count),canMessage:()=>true,
   mediaAllowed:()=>true,idbPut:async()=>{},chatIdx:()=>Object.keys(rooms),msgs:k=>rooms[k],peerOf:k=>k.split('::')[1],
   addMsg:(k,m)=>{rooms[k].push(m);return true},saveMsgs(){},fillPrev(){},flushErr(){},
   uploadMedia:async()=>{if(mode==='error')throw Error('network');if(mode==='hold')await new Promise(r=>finish=r)}
  };
  vm.createContext(g);
  vm.runInContext(read(root+'js/sent-sound.js')+flush+commit+'\nfunction flushRelay(){}',g);
  g.d=d;g.blob=new Blob(['synthetic']);
  await vm.runInContext("mediaCommit(d,blob,{kind:'circle'})",g);
  const first=vm.runInContext('flushMedia()',g);
  assert.equal(played,0,'no sound before server commit');
  now+=75000;
  finish();await first;
  assert.equal(played,1,'confirmed upload sounds even if longer than 20 seconds');
  await vm.runInContext('flushMedia()',g);assert.equal(played,1,'no repeat after confirmation');
  mode='error';
  await vm.runInContext("mediaCommit(d,blob,{kind:'image'});",g);await vm.runInContext('flushMedia()',g);
  assert.equal(played,1,'failed upload is silent');
  now+=5000;mode='complete';muted=true;
  await vm.runInContext('flushMedia()',g);assert.equal(played,1,'muting before completion is respected');
  muted=false;
  await vm.runInContext("mediaCommit({owner:'alice',peer:'alice',k:'alice::alice'},blob,{kind:'file'})",g);
  assert.equal(played,2,'a saved file sounds after successful local save');
 }
 console.log('PASS attachment sound on real queue completion and local save, no sound on error, duplicate or muted completion');
})().catch(err=>{console.error(err);process.exitCode=1});
