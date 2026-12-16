const assert=require('node:assert/strict'),vm=require('node:vm'),path=require('node:path');
const src=require('node:fs').readFileSync(process.env.AREV_HTML||path.join(__dirname,'index.html'),'utf8');
function section(a,b){const x=src.indexOf(a),y=src.indexOf(b,x+1);assert(x>=0&&y>x);return src.slice(x,y)}
function vmEnv(ctx){ctx.window=ctx;return vm.createContext(ctx)}
const slice=(a,b)=>{try{return section(a,b)}catch(e){throw Error(a+' → '+b,{cause:e})}};
const msg=slice('async function fastSend(k,id){','function sendMsg(){');
const start=slice('async function startCall(video){','async function onSig(o)');
const accept=slice('async function acceptCall(){','function declineCall(expired=');
const decline=slice('function declineCall(expired=','function endCall(){');
const signal=slice('function sendSig(u,cid,k,d,x){','async function zipS');
const tick=async()=>{for(let i=0;i<16;i++)await Promise.resolve()};
const dv=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return {promise,resolve,reject}};
(async()=>{
 for(const mode of ['accept','fail','switch','recipient-acked']){
  const pub=dv(),row={id:'m1',from:'alice',text:'hello',t:4242,ok:false},events=[];
  const ctx=vmEnv({me:'alice',fam:{topic:'f'},peerOf:()=> 'bob',msgs:()=>[row],view:'chat',chat:'c',__fast:{m1:1},
    __to:p=>p,guardSafeReply:()=>undefined,encText:async()=> 'encrypted',signPayload:async()=> 'signed',
    pub:()=>{events.push('relay');return pub.promise},saveMsgs:()=>events.push('save'),drawMsgs:()=>{},nickOf:x=>x,t:x=>x,
    pushRemote:(...args)=>events.push(args.at(-1)),flushRelay:()=>events.push('retry'),flushErr:()=>events.push('error')});
  const result=vm.runInContext(msg+';fastSend("c","m1")',ctx);await tick();
  assert.deepEqual(events,['relay']);assert.equal(row.ok,false);
  if(mode==='switch')ctx.me='other';
  if(mode==='recipient-acked'){row.dl=true;row.ok=true}
  if(mode==='fail')pub.reject(new Error('offline'));else pub.resolve(true);
  await result;
  assert.equal(row.ok,mode==='accept'||mode==='recipient-acked');
  assert.equal(events.filter(x=>x==='m1').length,mode==='accept'?1:0);
  assert.equal(events.includes('retry'),mode!=='switch');
 }
 console.log('PASS sends: wait for durable response, retain failed draft, retry, no push after account switch, avoid duplicate push with real receipt');
 const base=(h,evts)=>vmEnv({me:'alice',fam:{},call:null,cs:null,callTimer:null,chat:'c',peerOf:()=> 'bob',SYSU:'bot',
  pendingCall:{cid:'c1',u:'bob',nick:'BOB',sdp:'sdp',cq:[]},AndroidPush:{presented:()=>{},done:()=>{}},
  getMedia:async()=>({getVideoTracks:()=>[]}),showCall:()=>{},ringStart:()=>{},ringStop:()=>{},closeSheet:()=>{},
  callObj:(cid,u,video)=>({cid,u,video,q:[],out:[{candidate:'ice'}]}),uid:()=> 'c1',nickOf:x=>x,
  canMessage:()=>true,users:()=>({}),sendCallPush:async()=>{},setTimeout:()=>0,clearTimeout:()=>{},
  '$':()=>({style:{}}),t:x=>x,toast:()=>{},newPC:c=>{const pc={createOffer:async()=>({sdp:'offer'}),
    createAnswer:async()=>({sdp:'answer'}),setLocalDescription:async()=>{},setRemoteDescription:async()=>{}};
    c.pc=pc;return pc},zipS:async x=>x,addIce:async()=>{},pub:x=>{evts.push(x.k);return h.promise},
  flushOut:c=>{assert(c.ready);evts.push('ice')},endCall:()=>evts.push('end')});
 for(const initiator of [true,false]){
  const delivery=dv(),evts=[],ctx=base(delivery,evts);
  const p=vm.runInContext((initiator?start+'\nstartCall(false)':accept+'\nacceptCall()'),ctx);
  await tick();assert.deepEqual(evts,[initiator?'offer':'answer','ice']);
  ctx.call.up=true;
  delivery.reject(Error('slow fallback failed'));await p;
  assert(!evts.includes('end'));
 }
 console.log('PASS calls: ICE goes out on both sides before HTTP confirmation; late HTTP failure cannot terminate a connected call');
 for(const expired of [false,true]){
  const evts=[],tombs=new Map(),earlyIce={'bob:c1':{list:[1]}};
  const ctx=vmEnv({ringStop:()=>{},callRoute:()=>{},AndroidCall:{},pendingCall:{cid:'c1',u:'bob',close:()=>evts.push('relay-decline')},
    signalEnds:tombs,earlyIce,closeSheet:()=>evts.push('close'),
    AndroidPush:{incomingOutcome:()=>{evts.push('native');throw Error('test native bridge unavailable')},presented:()=>{},done:()=>{}}});
  vm.runInContext(decline+'\ndeclineCall('+expired+')',ctx);
  assert.deepEqual(evts,expired?['native','close']:['relay-decline','native','close']);
  assert.equal(tombs.has('bob:c1'),!expired);
  assert.equal(ctx.pendingCall,null);
 }
 const evts=[],jobs=[],retryCtx=vmEnv({me:'alice',fam:{},pub:x=>{evts.push(x.from);return Promise.resolve()},setTimeout:f=>jobs.push(f)});
 vm.runInContext(signal+'\nsendSig("bob","c1","decline");me="someone_else"',retryCtx);jobs.forEach(f=>f());await tick();
 assert.deepEqual(evts,['alice']);
 assert.match(src,/<div id="arevBoot"><span id="arevBootStatus"/);
 assert.doesNotMatch(src,/<div id="arevBoot"><img/);
 console.log('PASS decline: send relay first, drop replayed offers, never turn timeout into decline, no account-crossing retry; no custom startup logo');
})().catch(e=>{console.error(e);process.exitCode=1});
