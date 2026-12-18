'use strict';
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');

for (const file of ['index.html', 'android/app/src/main/assets/www/index.html']) {
 const html = fs.readFileSync(file, 'utf8');
 const block = (start, end) => html.slice(html.indexOf(start), html.indexOf(end, html.indexOf(start)));
 const routes = [], control = {style:{}, setAttribute(){}};
 const bridge = {setRoute: mode => routes.push(mode), active(){}};
 const ctx = vm.createContext({window:{AndroidCall:bridge}, AndroidCall:bridge, $:()=>control,
   arevCallLabel: (ru)=>ru, localStream:{getAudioTracks:()=>[{readyState:'live'}]}});
 const run = script => vm.runInContext(script, ctx);
 run('let call=null;'+block('function canSwitchCallSpeaker','function showCall')+
     block('window.__arevRestoreActiveCall=','async function monitorVideoLink'));
 assert.match(html, /id="spkB"[^>]+ hidden /);
 run('call={cid:"a",video:false}; applyCallOutput(call);spkUi(call);toggleSpk();window.__arevRestoreActiveCall()');
 assert.deepEqual(routes.splice(0), ['ear', 'ear']);
 assert.equal(control.hidden, true);
 assert.equal(control.style.display, 'none');

 run('const old=call; call={cid:"b",video:true}; applyCallOutput(old);applyCallOutput(call);spkUi(call)');
 assert.deepEqual(routes.splice(0), ['speaker']);
 assert.equal(control.hidden, false);
 run('toggleSpk();window.__arevRestoreActiveCall();toggleSpk()');
 assert.deepEqual(routes.splice(0), ['ear', 'ear', 'speaker']);
 run('call=null;window.__arevRestoreActiveCall();toggleSpk()');
 assert.deepEqual(routes, []);

 run('delete window.AndroidCall;call={cid:"web",video:true};spkUi(call);toggleSpk()');
 assert.equal(control.hidden, true);
 assert.deepEqual(routes, []);

 assert.match(html, /if\(e\.track\.kind==='audio'\)applyCallOutput\(c\)/);
 assert.match(html, /clearTimeout\(callTimer\);ringStop\(\);applyCallOutput\(c\)/);
 assert.match(html, /if\(!stream\|\|call!==c\)return;\s+applyCallOutput\(c\)/);
 assert.match(html, /restoreCallAudioSession\(\);callRoute\('off'\)/);
}
console.log('PASS audio output, video default, restore, stale call, and browser without native audio bridge');
