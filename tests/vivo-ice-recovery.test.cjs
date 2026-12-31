'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const html=fs.readFileSync('index.html','utf8');
const slice=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
(async()=>{
 let timer,delay,offers=0,refresh=0,notes=[],end=0,wake=0;
 const c={outgoing:true,remoteAnswered:true,resumePeer:true,up:false,remoteSet:true};
 const ctx=vm.createContext({call:c,setTimeout:(fn,ms)=>{timer=fn;delay=ms;return 3},clearTimeout:()=>{},window:{AreVNoteDiagnostic:(type,code)=>notes.push(code)},callResumeWait:x=>{wake++;x.resuming=true;return true},ensureRtcConfig:async force=>{assert(force);refresh++},resumeOffer:async x=>{offers++;x.g='retry'},endCall:()=>end++,arevShowCallOutcome:()=>{}});
 vm.runInContext(slice('function armIceRecovery','async function callWire'),ctx);
 vm.runInContext('armIceRecovery(call)',ctx);assert.equal(delay,10000);
 vm.runInContext("callIceFailure(call,'ice_failed')",ctx);assert.equal(delay,150);
 await timer();assert.equal(offers,1);assert.equal(refresh,1);assert.equal(wake,1);assert.equal(end,0);
 vm.runInContext('armIceRecovery(call)',ctx);assert.equal(offers,1);
 vm.runInContext("callIceFailure(call,'rtc_failed')",ctx);assert.equal(wake,1,'retry must not recursively offer');
 const connected={outgoing:true,remoteAnswered:true,resumePeer:true,up:true};
 ctx.call=connected;vm.runInContext('armIceRecovery(call)',ctx);assert.equal(offers,1);
 const received={outgoing:false,remoteAnswered:true,resumePeer:true,up:false};ctx.call=received;vm.runInContext('armIceRecovery(call)',ctx);assert.equal(offers,1);
 console.log('PASS accepted stalled ICE initiates a single authenticated renegotiation; connected/receiver does not initiate another');
})().catch(e=>{console.error(e);process.exitCode=1});
