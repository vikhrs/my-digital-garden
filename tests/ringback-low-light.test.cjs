'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');

async function run(path) {
 const html=fs.readFileSync(path,'utf8');
 const block=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)+a.length));
 const log=[],timers=new Map();
 let seq=0,failAudio=false,giveDelayedReject;
 class Audio {
  constructor(url){this.url=url}
  addEventListener(type,fn){this[type]=fn}
  play(){log.push(['play',this.url,this.loop]);return failAudio==='later'?new Promise((_,no)=>giveDelayedReject=no):failAudio?Promise.reject(Error('blocked')):Promise.resolve()}
  pause(){log.push(['pause',this.url])}
 }
 const ctx=vm.createContext({window:{},navigator:{},Audio,
  beep:()=>{log.push('beep');return {stop(){log.push('stop beep')}}},
  setInterval:fn=>{timers.set(++seq,fn);return seq},
  clearInterval:id=>timers.delete(id)
 });
 vm.runInContext("let ringTimer=null,rbEl=null;"+block('function rbStop','addEventListener(\'pointerdown\''),ctx);
 const r=s=>vm.runInContext(s,ctx);
 r("ringStart('out');ringStop()");
 assert.deepEqual(log.splice(0),[['play','assets/audio/arev-ringback.mp3',true],['pause','assets/audio/arev-ringback.mp3']]);
 failAudio=true;
 r("ringStart('out')");
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(timers.size,1);assert.equal(log.at(-1),'beep');
 r('ringStop()');assert.equal(timers.size,0);assert.equal(log.at(-1),'stop beep');
 failAudio='later';log.length=0;
 r("ringStart('out');ringStop()");giveDelayedReject(Error());
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(timers.size,0);assert.equal(log.some(x=>x==='beep'),false);
 assert.match(html,path==='index.html'?/prepareCallAudioSession\(video\);recoverRingAudio\(false\);[\s\S]{0,800}showCall\(u,'out'\);ringStart\('out'\);void ensureRtcConfig\(\);\s*try\{const stream=await getMedia\(video,c\)/:/if\(!window.AndroidHost\)try\{audioCtx\(\)\}catch\(e\)\{\}\s*try\{await getMedia\(video\)/);

 let level=40, highlights=0;const applied=[];
 const fakeVideo={readyState:2,videoWidth:1280,videoHeight:720};
 const track={getCapabilities:()=>({exposureCompensation:{min:-2,max:2,step:1/3}}),
  getSettings:()=>({exposureCompensation:0}), getConstraints:()=>({frameRate:{max:30}}),
  applyConstraints:async v=>{applied.push(v)}};
 const light=vm.createContext({track,video:fakeVideo,document:{createElement:()=>({
  getContext:()=>({drawImage(){},getImageData(){const data=new Uint8ClampedArray(16*16*4);
   for(let i=0;i<256;i++){const value=i<highlights?255:level;data.set([value,value,value,255],i*4)}return {data}}})
 })}});
 vm.runInContext(block('async function tuneCircleExposure','// Cover the circle'),light);
 const tune=(flag=true)=>vm.runInContext('tuneCircleExposure(track,video,()=>'+flag+')',light);
 await tune();
 assert.deepEqual(JSON.parse(JSON.stringify(applied)),[{frameRate:{max:30},advanced:[{exposureCompensation:.333}]}]);
 level=110;await tune();assert.equal(applied.length,1);
 level=40;highlights=25;await tune();assert.equal(applied.length,1);
 highlights=0;await tune(false);assert.equal(applied.length,1);
 track.getSettings=()=>({torch:true});await tune();assert.equal(applied.length,1);
 track.getCapabilities=()=>({});await tune();assert.equal(applied.length,1);
 const asset=path.replace(/index\.html$/,'assets/audio/arev-ringback.mp3');
 assert(fs.statSync(asset).size>5000);
}
Promise.all(['index.html','android/app/src/main/assets/www/index.html'].map(run)).then(
 ()=>console.log('PASS ringback playback, fallback and cleanup; limited exposure in dark only, respecting flash and camera support'),
 e=>{console.error(e);process.exitCode=1});
