const {readFileSync}=require('node:fs'),vm=require('node:vm'),a=require('node:assert/strict'),path=require('node:path');
const f=process.argv[2]||"index.html",h=readFileSync(f,'utf8'),js=readFileSync(path.join(path.dirname(f),'js/media-target.js'),'utf8');
for(const m of h.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)){if(!m[1].includes('src=')&&!m[1].includes('json')&&m[2].trim())new vm.Script(m[2]);}
const profile=js.slice(js.indexOf('const CIRCLE_PROFILE'),js.indexOf('// Pin sender'));
const source=h.slice(h.indexOf('function drawCircleFrame'),h.indexOf('let schedCaptureEpoch'));
async function scenario(manual){
 let now=0,id=0,callbacks=new Map(),paint=[],sent=[],calls=[],removed=0;
 const audio={kind:'audio',stop(){this.stopped=true}},camera={kind:'video',stop(){this.stopped=true}},tracks=[];
 const capture={captureStream:(fps)=>{calls.push(fps);const t={kind:'video',stop(){this.stopped=true}};if(manual&&fps===0)t.requestFrame=()=>sent.push(now);tracks.push(t);return new Stream([t])},getContext:()=>({setTransform(){},drawImage(){paint.push(now)}})};
 const v={style:{},readyState:2,videoWidth:960,videoHeight:720,requestVideoFrameCallback(cb){callbacks.set(++id,cb);return id},cancelVideoFrameCallback(id){callbacks.delete(id)},remove(){removed++}};
 class Stream{constructor(tr){this.t=tr}getTracks(){return this.t}getVideoTracks(){return this.t.filter(x=>x.kind==='video')}getAudioTracks(){return this.t.filter(x=>x.kind==='audio')}}
 const preview={classList:{remove(){}},play:()=>Promise.resolve()};
 const c=vm.createContext({window:{},MediaStream:Stream,document:{createElement:x=>x==='video'?v:capture,body:{appendChild(){}}},camGet:async()=>new Stream([audio,camera]),voiceAC:()=>true,cameraFrame:async()=>{},stopCapture:s=>s?.getTracks().forEach(x=>x.stop()),preview});
 vm.runInContext(profile+source,c);
 const out=await vm.runInContext('circleStart0(preview,()=>true,{combined:true})',c);
 for(let i=1;i<=30;i++){now=i*1000/30;const [k,fn]=callbacks.entries().next().value;callbacks.delete(k);fn(now,{mediaTime:i/30})}
 a.equal(paint.length,31);a.equal(Math.round(Math.max(...paint.slice(1).map((t,i)=>t-paint[i]))),33);
 a.equal(out.out.getAudioTracks()[0],audio);a.equal(preview.srcObject.getVideoTracks()[0],out.out.getVideoTracks()[0]);a.equal(capture.width,540);
 if(manual){a.deepEqual(sent,paint);a.deepEqual(calls,[0])}else{a.deepEqual(calls,[0,30]);a(tracks[0].stopped)}
 out.stop();a.equal(callbacks.size,0);a(audio.stopped&&camera.stopped&&tracks.every(t=>t.stopped));a.equal(removed,1);
 a.deepEqual(JSON.parse(vm.runInContext('JSON.stringify(circleRecorderOptions())',c)),{videoBitsPerSecond:1350000,audioBitsPerSecond:64000});
}
Promise.all([scenario(true),scenario(false)]).then(()=>console.log('PASS mocked 30fps camera: one frame every 33ms, manual + legacy fallback, same preview and recorder, audio and cleanup preserved')).catch(e=>{console.error(e);process.exit(1)});
