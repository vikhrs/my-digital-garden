'use strict';
const fs=require('fs'),vm=require('vm'),assert=require('assert/strict'),html=fs.readFileSync('index.html','utf8'),src=html.slice(html.indexOf('function rbStop(){'),html.indexOf("addEventListener('pointerdown',",html.indexOf('function recoverRingAudio(')));
(async()=>{
 let blocked=true,seq=0,contextState='suspended',stopCount=0,players=0;const timers=new Map(),plays=[];
 class Audio{constructor(src){players++;this.src=src;this.paused=true}play(){plays.push(this.src);if(blocked)return Promise.reject(Error('autoplay'));this.paused=false;return Promise.resolve()}pause(){this.paused=true}}
 const ctx=vm.createContext({window:{},navigator:{},Audio,rbWav:()=> 'blob:existing-incoming',audioCtx:()=>({state:contextState,resume:()=>{if(!blocked)contextState='running';return Promise.resolve()}}),beep:()=>({stop(){stopCount++}}),setInterval:f=>{timers.set(++seq,f);return seq},clearInterval:id=>timers.delete(id)});
 vm.runInContext('let rbEl=null,ringTimer=null;'+src,ctx);const run=s=>vm.runInContext(s,ctx),tick=()=>new Promise(r=>setImmediate(r));
 run("ringStart('in')");await tick();assert.equal(timers.size,1);blocked=false;run('recoverRingAudio(true)');await tick();assert.equal(timers.size,0);assert.equal(run('rbEl.paused'),false);assert.equal(players,1);run('ringStop()');assert.equal(run('rbPlayer.paused'),true);assert.equal(timers.size,0);run("ringStart('out')");await tick();assert.equal(players,1);assert.equal(run('ringPreferOsc'),true);assert.equal(timers.size,1);run('ringStop()');assert.equal(run('rbPlayer.paused'),true);assert(stopCount>0);// A resolved-but-stalled media play and a forever-pending play must not silence the caller.
 let now=0,mode='stalled',beeps=0,nextTimer=0;const clocks=new Map(),loops=new Map();
 class WatchAudio{constructor(src){this.src=src;this.currentTime=0;this.paused=true}play(){this.paused=false;return mode==='pending'?new Promise(()=>{}):Promise.resolve()}pause(){this.paused=true}}
 const watch=vm.createContext({window:{},navigator:{},Audio:WatchAudio,rbWav:()=> 'blob:ring',Date:{now:()=>now},audioCtx:()=>({state:'suspended',resume:()=>Promise.resolve()}),beep:()=>{beeps++;return {stop(){}}},setInterval:f=>{loops.set(++nextTimer,f);return nextTimer},clearInterval:id=>loops.delete(id),setTimeout:(f,ms)=>{clocks.set(++nextTimer,{f,at:now+ms});return nextTimer},clearTimeout:id=>clocks.delete(id)});
 vm.runInContext('let rbEl=null,ringTimer=null;'+src,watch);const w=s=>vm.runInContext(s,watch);
 const step=async ms=>{now+=ms;for(const [id,x] of [...clocks])if(x.at<=now){clocks.delete(id);x.f()}await tick()};
 for(const scenario of ['stalled','pending']){mode=scenario;w("ringStart('out')");await tick();await step(300);await step(1200);assert.equal(loops.size,1);assert(beeps>0);const old=beeps;w('ringStop()');await step(2500);assert.equal(beeps,old);assert.equal(clocks.size,0);assert.equal(loops.size,0)}
 mode='moving';w("ringStart('out')");await tick();const before=beeps;for(let i=1;i<8;i++){w('rbEl.currentTime='+i/3);await step(300)}assert.equal(beeps,before);assert.equal(loops.size,0);w('ringStop()');assert.equal(clocks.size,0);
 console.log('PASS autoplay fallback, gesture recovery, stalled/pending playback watchdog, advancing media, and final stop');
})().catch(e=>{console.error(e);process.exitCode=1});
