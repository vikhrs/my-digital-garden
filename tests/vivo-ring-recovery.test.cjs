'use strict';
const fs=require('fs'),vm=require('vm'),assert=require('assert/strict'),html=fs.readFileSync('index.html','utf8'),src=html.slice(html.indexOf('function rbStop(){'),html.indexOf("addEventListener('pointerdown',()=>recoverRingAudio"));
(async()=>{
 let blocked=true,seq=0,contextState='suspended',stopCount=0,players=0;const timers=new Map(),plays=[];
 class Audio{constructor(src){players++;this.src=src;this.paused=true}play(){plays.push(this.src);if(blocked)return Promise.reject(Error('autoplay'));this.paused=false;return Promise.resolve()}pause(){this.paused=true}}
 const ctx=vm.createContext({window:{},navigator:{},Audio,rbWav:()=> 'blob:existing-incoming',audioCtx:()=>({state:contextState,resume:()=>{if(!blocked)contextState='running';return Promise.resolve()}}),beep:()=>({stop(){stopCount++}}),setInterval:f=>{timers.set(++seq,f);return seq},clearInterval:id=>timers.delete(id)});
 vm.runInContext('let rbEl=null,ringTimer=null;'+src,ctx);const run=s=>vm.runInContext(s,ctx),tick=()=>new Promise(r=>setImmediate(r));
 run("ringStart('in')");await tick();assert.equal(timers.size,1);blocked=false;run('recoverRingAudio(true)');await tick();assert.equal(timers.size,0);assert.equal(run('rbEl.paused'),false);assert.equal(players,1);run('ringStop()');assert.equal(run('rbPlayer.paused'),true);assert.equal(timers.size,0);run("ringStart('out')");await tick();assert.equal(players,1);assert.equal(plays.at(-1),'assets/audio/arev-ringback.mp3');run('ringStop()');assert.equal(run('rbPlayer.paused'),true);assert(stopCount>0);console.log('PASS incoming autoplay fallback, gesture recovery, reused player, outgoing ring and stop');
})().catch(e=>{console.error(e);process.exitCode=1});
