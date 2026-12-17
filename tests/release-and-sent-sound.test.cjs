'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const root='android/app/src/main/assets/www/';
const read=f=>fs.readFileSync(f,'utf8');
for(const f of ['js/app-release.js','js/sent-sound.js','js/linked-text.js'])assert.equal(read(f),read(root+f),f);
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
