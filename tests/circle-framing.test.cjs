const {readFileSync}=require('node:fs'),vm=require('node:vm'),a=require('node:assert/strict');
const h=readFileSync(process.argv[2]||'index.html','utf8');
for(const m of h.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)){if(!m[1].includes('src=')&&!m[1].includes('json')&&m[2].trim())new vm.Script(m[2]);}
const cfg=[];const ctx=vm.createContext({navigator:{mediaDevices:{getUserMedia:o=>cfg.push(o)}}});
const frag=h.match(/^async function camGet.*$/gm).join('\n')+'\n'+h.slice(h.indexOf('function drawCircleFrame'),h.indexOf('async function circleStart0'));
vm.runInContext(frag,ctx);
(async()=>{
 await vm.runInContext("camGet('user',true,true)",ctx);await vm.runInContext("camGetExact('environment',true)",ctx);await vm.runInContext("camGet('user',false,true)",ctx);
 a.equal(cfg[0].video.aspectRatio.ideal,4/3);a.equal(cfg[0].video.resizeMode.ideal,'none');a.equal(cfg[0].video.width.ideal,1280);a.equal(cfg[0].video.height.ideal,960);a.equal(cfg[0].audio,true);
 a.equal(cfg[1].video.facingMode.exact,'environment');a.equal(cfg[2].video.width.ideal,1920);a.equal(cfg[2].video.aspectRatio,undefined);
 const f=vm.runInContext('drawCircleFrame',ctx);
 for(const [w,h,z,m,expect] of [[720,960,1,true,[0,-80,480,640]],[960,720,1,false,[-80,0,640,480]],[720,1280,1,false,[0,-186.66666666666663,480,853.3333333333333]],[720,720,1,true,[0,0,480,480]],[960,720,2,false,[-400,-240,1280,960]]]){
  const t=[],v={videoWidth:w,videoHeight:h};let actual;
  f({setTransform:(...x)=>t.push(x),drawImage:(arg,...r)=>{a.equal(arg,v);actual=r}},v,480,z,m);
  expect.forEach((v,i)=>a(Math.abs(v-actual[i])<1e-6));a.deepEqual(t[0],[1,0,0,1,0,0]);if(m)a.deepEqual(t[1],[-1,0,0,1,480,0]);
 }
 a.match(h,/prevEl\.srcObject=new MediaStream\(out\.getVideoTracks\(\)\)/);
 console.log('PASS camera preferences, non-circle unchanged, full bleed at 1×, mirror/2×/shared stream, inline syntax');
})().catch(e=>{console.error(e);process.exit(1)});
