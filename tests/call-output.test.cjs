'use strict';
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');

for (const file of ['index.html', 'android/app/src/main/assets/www/index.html']) {
 const html = fs.readFileSync(file, 'utf8');
 const block = (start, end) => html.slice(html.indexOf(start), html.indexOf(end, html.indexOf(start)));
 const routes = [], outputNotes = [], control = {style:{}, setAttribute(){}, removeAttribute(){}};
 const bridge = {setRoute: mode => routes.push(mode), active(){}};
 const ctx = vm.createContext({window:{AndroidCall:bridge}, AndroidCall:bridge, $:()=>control,
   arevCallLabel: (ru)=>ru, toast:m=>outputNotes.push(m), localStream:{getAudioTracks:()=>[{readyState:'live'}]}});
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
 assert.deepEqual(routes.splice(0), ['speaker','ear']);
 assert.equal(control.hidden, false);
 assert.equal(control.style.display, 'grid');
 run('window.__arevRestoreActiveCall();toggleSpk()');
 assert.deepEqual(routes.splice(0), ['ear','speaker']);
 run('call=null;window.__arevRestoreActiveCall();toggleSpk()');
 assert.deepEqual(routes, []);

 run('delete window.AndroidCall;call={cid:"web",video:false};spkUi(call);toggleSpk()');
 assert.equal(control.hidden, false);
 assert.equal(outputNotes.length, 1);
 assert.match(outputNotes[0],/Браузер не предоставляет/);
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

 if(file==='index.html'){assert.match(html,/showCall\(u,'out'\);ringStart\('out'\);void ensureRtcConfig\(\);\s*try\{const stream=await getMedia/);assert.match(html,/o\.k==='ringing'[\s\S]{0,280}c\.ringing=true;window\.AreVNoteDiagnostic/)}else assert.match(html, /showCall\(u,'out'\);ringStart\('out'\)/);
 assert.match(html, /function showCall[^\n]*applyCallOutput\(call\)/);
 assert.match(html, /function ringStart\(kind\)\{ringStop\(\);if\(window.AndroidHost\)\{AndroidHost.tone\(kind\)/);
 assert.match(html, /if\(e\.track\.kind==='audio'\)applyCallOutput\(c\)/);
 assert.match(html, /clearTimeout\(callTimer\);ringStop\(\);applyCallOutput\(c\)/);
 assert.match(html, /if\(!stream\|\|call!==c\)return;\s+applyCallOutput\(c\)/);
 assert.match(html, /restoreCallAudioSession\(\);callRoute\('off'\)/);
}
console.log('PASS audio speaker toggle, video speaker default and toggle, and swipe-to-minimize for audio, native PiP, and web video');

const kt=fs.readFileSync('android/app/src/main/java/com/arevchat/app/MainActivity.kt','utf8');
const native=kt.slice(kt.indexOf('private class CallSound'));
assert.match(native,/val type = if \(speaker\) AudioDeviceInfo.TYPE_BUILTIN_SPEAKER else AudioDeviceInfo.TYPE_BUILTIN_EARPIECE/);
assert.match(native,/if \(outgoingTone\) track\?\.let \{ routeRingback\(it, type\) \}/);
assert.match(native,/getDevices\(AudioManager.GET_DEVICES_OUTPUTS\).firstOrNull \{ it.type == type \}/);
assert.match(native,/t.setPreferredDevice\(target\)/);
assert.match(native,/outgoingTone = value == "out"\s+if \(outgoingTone\) applyRoute\(\)[\s\S]*?t.play\(\)/);
assert.match(native,/track = null\s+outgoingTone = false\s+if \(value == "off"/);
console.log('PASS outgoing ringback pins the selected built-in output before playback; incoming tone unchanged');

async function verifyBrowserOutput(html) {
 const ui=html.slice(html.indexOf('function canSwitchCallSpeaker'),html.indexOf('function showCall'));
 const chosen=[],ringRoutes=[],errors=[];
 const tone={sinkId:'',setSinkId:async id=>ringRoutes.push(id)};
 const rv={sinkId:'', async setSinkId(id){if(id==='failed')throw Error('output gone');chosen.push(id);this.sinkId=id}};
 const select={children:[],value:'',replaceChildren(){this.children=[]},append(o){this.children.push(o)},setAttribute(){}};
 const button={style:{},setAttribute(){},removeAttribute(){}};
 const dialog={open:false,showModal(){this.open=true}};
 const hint={},title={},done={};
 const audioSelect={...select,children:[]};
 const sys={enumerateDevices:async()=>[
  {kind:'audiooutput',deviceId:'default',label:'Default',groupId:'one'},
  {kind:'audiooutput',deviceId:'one',label:'Speaker',groupId:'one'},
  {kind:'audiooutput',deviceId:'two',label:'Headphones',groupId:'two'},
  {kind:'audiooutput',deviceId:'failed',label:'Disconnected',groupId:'three'},
  {kind:'audioinput',deviceId:'mic',label:'Microphone'}
 ]};
 const ctx=vm.createContext({window:{},navigator:{mediaDevices:sys},
  $:s=>({'#rv':rv,'#spkB':button,'#webSpkB':select,'#callOutputSheet':dialog,'#callOutputHint':hint,'#callOutputTitle':title,'#callOutputClose':done,'#callOutputSelect':audioSelect}[s]),arevCallLabel:ru=>ru,
  toast:m=>errors.push(m), ring:tone, Option:function(label,value){Object.assign(this,{label,value})}});
 const run=script=>vm.runInContext(script,ctx);
 run('let call={video:true,outgoing:true},rbEl=ring;'+ui);
 await run('showWebCallOutputs(call)');
 assert.equal(select.hidden,false);
 assert.deepEqual(select.children.map(x=>x.value),['','one','two','failed']);
 select.value='two';await select.onchange();
 assert.equal(rv.sinkId,'two');assert.deepEqual(chosen,['two']);assert.deepEqual(ringRoutes,['two']);
 select.value='failed';await select.onchange();
 assert.equal(select.value,'two');assert.equal(select.disabled,false);assert.equal(errors.length,1);
 const pending=run("setWebCallOutput(call,'one');");
 await run("call=null;setWebCallOutput(null,'')");
 await pending;
 assert.equal(rv.sinkId,'');assert.deepEqual(chosen,['two','']);
 await run('call={video:false};showWebCallOutputs(call)');assert.equal(select.hidden,true);
 run('spkUi(call);toggleSpk()');
 assert.equal(button.hidden,false);assert.equal(dialog.open,true);assert.equal(audioSelect.hidden,false);
 assert.equal(hint.hidden,true);assert.equal(title.textContent,'Выход звука');
 audioSelect.value='two';await audioSelect.onchange();assert.equal(rv.sinkId,'two');
 delete rv.setSinkId;
 run('call={video:false};spkUi(call);toggleSpk()');
 assert.equal(button.hidden,false);assert.equal(audioSelect.hidden,true);assert.equal(hint.hidden,false);
 rv.setSinkId=async id=>{rv.sinkId=id};

 await run('call={video:true};showWebCallOutputs(call)');
 sys.enumerateDevices=async()=>[
  {kind:'audiooutput',deviceId:'default',groupId:''},
  {kind:'audiooutput',deviceId:'communications',label:'',groupId:''}
 ];
 await run('showWebCallOutputs(call)');
 assert.equal(select.hidden,false);
 assert.deepEqual(select.children.map(x=>x.value),['','communications']);
 assert.equal(select.children[1].label,'Системный выход для звонков');
 sys.enumerateDevices=async()=>[
  {kind:'audiooutput',deviceId:'default'},
  {kind:'audiooutput',deviceId:'anonymous-real-output',label:''}
 ];
 await run('showWebCallOutputs(call)');
 assert.equal(select.hidden,false);
 assert.equal(select.children[1].label,'Выход 1');
 sys.enumerateDevices=async()=>[{kind:'audiooutput',deviceId:'default'}];
 await run('showWebCallOutputs(call)');assert.equal(select.hidden,true);
 sys.selectAudioOutput=async()=>({deviceId:'two'});
 run('spkUi(call);toggleSpk()');
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(button.hidden,false);assert.equal(rv.sinkId,'two');
 // Browser hardware routing is chosen only if explicitly exposed.
 if(html.includes('function syncCallCameraButton')){
  sys.enumerateDevices=async()=>[{kind:'audiooutput',deviceId:'default'},{kind:'audiooutput',deviceId:'upper',label:'Earpiece'},{kind:'audiooutput',deviceId:'lower',label:'Built-in speaker'}];
  run('call={video:false}');await run('showWebCallOutputs(call)');assert.equal(rv.sinkId,'upper');
  run('call={video:true}');await run('showWebCallOutputs(call)');assert.equal(rv.sinkId,'lower');
  run('call.webOutputChosen=true');rv.sinkId='two';await run('showWebCallOutputs(call)');assert.equal(rv.sinkId,'two','manual routing must not be overridden');
  run("call.webSinkTarget='lower'");rv.sinkId='';run('retainCallOutput()');await new Promise(resolve=>setImmediate(resolve));assert.equal(rv.sinkId,'lower','resume must retain explicitly chosen exposed sink');
  run('call=null');const endReset=run("setWebCallOutput(null,'')");run('call={video:false}');await endReset;assert.equal(rv.sinkId,'lower','previous call reset must not override a new call');
 }
 delete rv.setSinkId;
 run('call.video=true;spkUi(call)');assert.equal(button.hidden,true);
}
Promise.all(['index.html','android/app/src/main/assets/www/index.html']
 .map(path=>verifyBrowserOutput(fs.readFileSync(path,'utf8'))))
 .then(()=>console.log('PASS browser output selection, no silent toggle on unsupported browsers, and default restoration'),
 err=>{console.error(err);process.exitCode=1});
