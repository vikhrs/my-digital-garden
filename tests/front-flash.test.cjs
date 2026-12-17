const {readFileSync}=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const s=readFileSync(process.argv[2]||'index.html','utf8');
for(const m of s.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)){if(!m[1].includes('src=')&&!m[1].includes('json')&&m[2].trim())new vm.Script(m[2]);}
assert.doesNotMatch(s,/__flOn|brightness\(1\.65\)/);
assert.match(s,/#rec\.gfFl[^{}]*#recT[^{}]*\{[^{}]*color:\s*#fff/i);
const code=s.slice(s.indexOf('const flashHosts='),s.indexOf('const FXK=',s.indexOf('const flashHosts=')));
const c=vm.createContext({console,assert});
vm.runInContext(`
const flags=()=>{const o=new Set();return {contains:k=>o.has(k),toggle:(k,on)=>on?o.add(k):o.delete(k)}};
const make=(id)=>({id,isConnected:true,classList:flags(),children:[],attrs:{},setAttribute(k,v){this.attrs[k]=v},appendChild(o){this.children.push(o);o.remove=()=>this.children.splice(this.children.indexOf(o),1)},querySelector(sel){return sel==='.gfFlO'?this.children.find(o=>o.className==='gfFlO'):null},querySelectorAll(){return this.children.filter(o=>o.kind==='control')},contains(o){return this.children.includes(o)}});
let cam=make('camOv'),round=make('rec'),btn=make('btn'),rb=make('rb');btn.kind=rb.kind='control';cam.appendChild(btn);round.appendChild(rb);
const document={getElementById(id){return id==='rec'?round:id==='camOv'?cam:id==='recFl'?rb:null},createElement:id=>make(id)};
const window=globalThis;
let camOvFacing='user',camOvS=null,rec=null;
let camOvOpen=async()=>{},camOvClose=()=>{},camOvStream=async()=>{},recStart=async()=>{},recStop=()=>{};
`+code,c);
(async()=>await vm.runInContext(`(async()=>{
 let nativeCalls=0;
 const stalled={getCapabilities:()=>({exposureCompensation:{max:1}}),applyConstraints:()=>{nativeCalls++;return new Promise(()=>{})}};
 camOvS={getVideoTracks:()=>[stalled]};
 flToggle(btn,cam,flCam);assert(cam.querySelector('.gfFlO'));assert.equal(btn.attrs['aria-pressed'],'true');assert.equal(nativeCalls,0);
 assert(!round.classList.contains('gfFl'));flToggle(btn,cam,flCam);assert(!cam.querySelector('.gfFlO'));assert.equal(btn.attrs['aria-pressed'],'false');
 rec={kind:'circle',pipe:{getTrack:()=>stalled,getFacing:()=> 'user'}};
 flToggle(rb,round,flRec);assert(round.classList.contains('gfFl'));
 flToggle(btn,cam,flCam);camOvClose();assert(!cam.querySelector('.gfFlO'));assert.equal(rb.attrs['aria-pressed'],'true');
 recStop(false);assert(!round.classList.contains('gfFl'));assert.equal(rb.attrs['aria-pressed'],'false');
 camOvFacing='environment';let finish;camOvS={getVideoTracks:()=>[{getCapabilities:()=>({torch:true}),applyConstraints:({advanced:[{torch}]})=>torch?new Promise(r=>finish=r):Promise.resolve(),getSettings:()=>({torch:false})}]};
 flToggle(btn,cam,flCam);flToggle(btn,cam,flCam);finish();await Promise.resolve();await Promise.resolve();assert(!cam.querySelector('.gfFlO'));
 camOvS={getVideoTracks:()=>[{getCapabilities:()=>({torch:false})}]};flToggle(btn,cam,flCam);assert(cam.querySelector('.gfFlO'));flReset(cam);assert(!cam.querySelector('.gfFlO'));
 console.log('PASS flash activates immediately, camera/circle isolated, close/stop restore, late rear torch result ignored, no-torch screen fallback');
})()`,c))().catch(e=>{console.error(e);process.exit(1)});
