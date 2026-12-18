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
 run('call={cid:"a",video:false}; applyCallOutput(call);spkUi(call);window.__arevRestoreActiveCall()');
 assert.deepEqual(routes.splice(0), ['ear', 'ear']);
 assert.equal(control.hidden, false);
 assert.equal(control.style.display, 'grid');
 run('toggleSpk();window.__arevRestoreActiveCall();toggleSpk()');
 assert.deepEqual(routes.splice(0), ['speaker', 'speaker', 'ear']);

 run('const old=call; call={cid:"b",video:true}; applyCallOutput(old);applyCallOutput(call);spkUi(call);toggleSpk()');
 assert.deepEqual(routes.splice(0), ['speaker']);
 assert.equal(control.hidden, true);
 assert.equal(control.style.display, 'none');
 run('window.__arevRestoreActiveCall()');
 assert.deepEqual(routes.splice(0), ['speaker']);
 run('call=null;window.__arevRestoreActiveCall();toggleSpk()');
 assert.deepEqual(routes, []);

 run('delete window.AndroidCall;call={cid:"web",video:false};spkUi(call);toggleSpk()');
 assert.equal(control.hidden, true);
 assert.deepEqual(routes, []);

 const listeners = {}, minimized = [], pip = [];
 const grip = {hidden:false, addEventListener:(type,fn)=>listeners[type]=fn,setPointerCapture(){}};
 const swipe = vm.createContext({window:{}, minimizeCallToDock:()=>minimized.push(true), $:()=>grip, pip});
 vm.runInContext('let localStream={getVideoTracks:()=>[{readyState:"live"}]},call={cid:"a",video:false};'+
   block('function canCallVideoPip','window.__arevRestoreActiveCall'),swipe);
 const event=(x,y,timeStamp=100,extra={})=>({isPrimary:true,button:0,pointerId:1,clientX:x,clientY:y,timeStamp,...extra});
 const down=()=>listeners.pointerdown(event(100,20,0));
 down();listeners.pointerup(event(104,40));listeners.click({detail:1}); assert.equal(minimized.length,0);
 down();listeners.pointerup(event(210,100)); assert.equal(minimized.length,0);
 down();listeners.pointercancel(event(100,100));listeners.pointerup(event(100,110));assert.equal(minimized.length,0);
 down();vm.runInContext('call={cid:"new",video:false}',swipe);listeners.pointerup(event(100,110));assert.equal(minimized.length,0);
 down();listeners.pointerup(event(105,100));assert.equal(minimized.length,1);
 vm.runInContext('call={cid:"native-video",video:true};window.AndroidCall={videoPip:x=>pip.push(x)}',swipe);
 down();listeners.pointerup(event(105,110));assert.deepEqual(pip,['native-video']);assert.equal(minimized.length,1);
 vm.runInContext('delete window.AndroidCall;call={cid:"web-video",video:true}',swipe);
 down();listeners.pointerup(event(100,100));assert.equal(minimized.length,2);
 listeners.click({detail:0});assert.equal(minimized.length,3);
 assert.match(html,/id="arevCallGrip" hidden/);
 assert.doesNotMatch(html,/data-act="minCall"|id="arevCallMin"/);

 assert.match(html, /showCall\(u,'out'\);ringStart\('out'\)/);
 assert.match(html, /function showCall[^\n]*applyCallOutput\(call\)/);
 assert.match(html, /function ringStart\(kind\)\{ringStop\(\);if\(window.AndroidHost\)\{AndroidHost.tone\(kind\)/);
 assert.match(html, /if\(e\.track\.kind==='audio'\)applyCallOutput\(c\)/);
 assert.match(html, /clearTimeout\(callTimer\);ringStop\(\);applyCallOutput\(c\)/);
 assert.match(html, /if\(!stream\|\|call!==c\)return;\s+applyCallOutput\(c\)/);
 assert.match(html, /restoreCallAudioSession\(\);callRoute\('off'\)/);
}
console.log('PASS audio speaker toggle, video fixed output, and swipe-to-minimize for audio, native PiP, and web video');

const kt=fs.readFileSync('android/app/src/main/java/com/arevchat/app/MainActivity.kt','utf8');
const native=kt.slice(kt.indexOf('private class CallSound'));
assert.match(native,/val type = if \(speaker\) AudioDeviceInfo.TYPE_BUILTIN_SPEAKER else AudioDeviceInfo.TYPE_BUILTIN_EARPIECE/);
assert.match(native,/if \(outgoingTone\) track\?\.let \{ routeRingback\(it, type\) \}/);
assert.match(native,/getDevices\(AudioManager.GET_DEVICES_OUTPUTS\).firstOrNull \{ it.type == type \}/);
assert.match(native,/t.setPreferredDevice\(target\)/);
assert.match(native,/outgoingTone = value == "out"\s+if \(outgoingTone\) applyRoute\(\)[\s\S]*?t.play\(\)/);
assert.match(native,/track = null\s+outgoingTone = false\s+if \(value == "off"/);
console.log('PASS outgoing ringback pins the selected built-in output before playback; incoming tone unchanged');
