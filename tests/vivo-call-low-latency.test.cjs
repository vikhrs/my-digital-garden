'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const html=fs.readFileSync('index.html','utf8');
const block=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
(async()=>{
 const applied=[],mediaRequests=[],sender={track:{kind:'video'},getParameters(){return {encodings:[{}]}},async setParameters(p){applied.push(p)}};
 const audio={track:{kind:'audio'},getParameters(){return {encodings:[{}]}},async setParameters(p){applied.push(p)}};
 let sample={rate:2500000,packets:0,sendDelay:0,frames:0,bufferDelay:0},statsWait=null;
 const pc={getSenders:()=>[audio,sender],getStats:async()=>{
   if(statsWait)await statsWait;
   return new Map([['transport',{type:'transport',selectedCandidatePairId:'pair'}],['pair',{type:'candidate-pair',availableOutgoingBitrate:sample.rate,currentRoundTripTime:.05}],
   ['out',{id:'out',type:'outbound-rtp',kind:'video',totalPacketSendDelay:sample.sendDelay,packetsSent:sample.packets}],
   ['in',{id:'in',type:'inbound-rtp',kind:'video',jitterBufferDelay:sample.bufferDelay,jitterBufferEmittedCount:sample.frames}]]);
 }};
 const c={pc,up:true,video:true};
 const stream={getTracks:()=>[]};
 const ctx=vm.createContext({call:c,navigator:{mediaDevices:{getUserMedia:async p=>{mediaRequests.push(p);return stream}}},window:{},attachSelfPreview(){},restoreCallAudioSession(){},localStream:null,c});
 vm.runInContext(block('function prepareCallAudioSession(','let isMuted=')+block('function callVideoProfile','let cs=null;')+block('async function monitorVideoLink','function onCallUp'),ctx);
 const run=code=>vm.runInContext(code,ctx);
 await run('getMedia(true)');
 assert.equal(mediaRequests[0].video.width.ideal,1280);assert.equal(mediaRequests[0].video.height.ideal,720);assert.equal(mediaRequests[0].video.frameRate.ideal,24);
 assert.equal(mediaRequests[0].audio.echoCancellation,true);
 await run('getMedia(false)');assert.equal(mediaRequests[1].video,false);
 const modern={track:{kind:'video'},jitterBufferTarget:null},legacy={track:{kind:'video'},playoutDelayHint:null},unsupported={track:{kind:'video'}},rxAudio={track:{kind:'audio'},jitterBufferTarget:null,playoutDelayHint:null},throwing={track:{kind:'video'},set jitterBufferTarget(v){throw Error('unsupported setter')},playoutDelayHint:null};
 for(const r of [modern,legacy,unsupported,rxAudio,throwing]){ctx.receiver=r;run('preferFreshCallVideo(receiver)')}
 assert.equal(modern.jitterBufferTarget,0);assert.equal(legacy.playoutDelayHint,0);assert(!Object.hasOwn(unsupported,'jitterBufferTarget'));assert(!Object.hasOwn(unsupported,'playoutDelayHint'));assert.equal(rxAudio.jitterBufferTarget,null);assert.equal(rxAudio.playoutDelayHint,null);assert.equal(throwing.playoutDelayHint,0);
 run('limitBitrate(c)');await new Promise(r=>setImmediate(r));
 assert.equal(applied[0].encodings[0].maxBitrate,96000);assert.equal(applied[1].encodings[0].maxBitrate,1500000);
 assert.equal(applied[1].encodings[0].maxFramerate,24);assert.equal(applied[1].degradationPreference,'maintain-framerate');
 await run('monitorVideoLink(c)');assert.equal(c.videoLinkStats.queueMs,null);assert.equal(c.videoLinkStats.bufferMs,null);
 // Bandwidth is apparently good, but packets have waited 220ms in this interval.
 // Actual sending backlog must reduce the video profile without waiting 7 seconds.
 sample={...sample,packets:100,sendDelay:22,frames:10,bufferDelay:1.5};
 await run('monitorVideoLink(c)');assert.equal(c.videoLinkStats.queueMs,220);assert.equal(c.videoLinkStats.bufferMs,150);assert(c.linkReduced);
 assert.equal(applied.at(-1).encodings[0].maxBitrate,550000);assert.equal(applied.at(-1).encodings[0].scaleResolutionDownBy,1.5);
 const after=applied.length;
 for(let i=0;i<3;i++){sample={...sample,packets:sample.packets+100,sendDelay:sample.sendDelay+3};await run('monitorVideoLink(c)');assert(c.linkReduced)}
 assert.equal(applied.length,after);
 sample={...sample,packets:sample.packets+100,sendDelay:sample.sendDelay+3};await run('monitorVideoLink(c)');assert(!c.linkReduced);assert.equal(applied.at(-1).encodings[0].maxBitrate,1500000);
 // Browser rejects optional parameters: retry only the bitrate ceiling with fresh parameters.
 const fallbackCalls=[];ctx.fallbackSender={getParameters(){return {encodings:[{}]}},async setParameters(p){fallbackCalls.push(p);if(p.encodings[0].maxFramerate)throw Error('Optional parameter unsupported')}};
 await run('setCallVideoProfile(fallbackSender,fallbackSender.getParameters(),true)');
 assert.equal(fallbackCalls.length,2);assert.equal(fallbackCalls[1].encodings[0].maxBitrate,550000);assert.equal(fallbackCalls[1].encodings[0].maxFramerate,undefined);
 // Low available bitrate alone can reduce immediately on a severe sample.
 sample={...sample,rate:500000};await run('monitorVideoLink(c)');assert(c.linkReduced);
 // A report resolving after the peer connection was replaced must be ignored.
 let release;statsWait=new Promise(r=>release=r);const pending=run('monitorVideoLink(c)');const before=c.videoLinkStats;c.pc={};release();await pending;assert.equal(c.videoLinkStats,before);
 assert.match(html,/if\(e\.track\.kind==='video'\)\{preferFreshCallVideo\(e\.receiver\)/);
 assert.match(html,/setInterval\(\(\)=>void monitorVideoLink\(c\),1500\)/);
 console.log('PASS lower initial capture/bitrate, live video-only playout target, real interval backlog detection (220ms), hysteresis and stale-PC guard');
})().catch(e=>{console.error(e);process.exitCode=1});
