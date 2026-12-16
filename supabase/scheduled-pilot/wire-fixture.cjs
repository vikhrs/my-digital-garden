const {readFileSync}=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {webcrypto}=require('node:crypto'),assert=require('node:assert/strict');
const exact=readFileSync(process.env.AREV_HTML||path.join(__dirname,'../../index.html'),'utf8');
const read=(a,b)=>{const i=exact.indexOf(a),j=exact.indexOf(b,i);assert(i>=0&&j>i);return exact.slice(i,j)};
const adapter=readFileSync(path.join(__dirname,'client-pilot.js'),'utf8');
const topicSource=read('const KDF_ITER=600000;','async function encFamText').replace(/const famDec=.*\n/,'');
const names=['encText','decText','signPayload','verifyPayload'];
let cryptoSource='';
for(const n of names){
 const line=exact.split('\n').find(l=>l.startsWith('async function '+n+'('));
 assert(line);cryptoSource+=line+'\n';
}
async function fixture(a,b,when,requireExtra){
 const keys=await webcrypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
 const pair=await webcrypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 const extra=await webcrypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 const context=side=>vm.createContext({crypto:webcrypto,TextEncoder,TextDecoder,Uint8Array,btoa,atob,keys,pair,extra,a,b,when,side,requireExtra});
 const common=`
  const window=globalThis, users=()=>({alice:{publicId:a,publicName:'alice'},bob:{publicId:b,publicName:'bob'}});
  const me=side,recip=me==='alice'?'bob':'alice';let fam;
  const b64u=x=>btoa(String.fromCharCode(...new Uint8Array(x))).replace(/\\+/g,'-').replace(/\\//g,'_').replace(/=+$/g,'');
  const unb64u=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),x=>x.charCodeAt(0));
  const hasContent=v=>!!v.trim();
  const IDSIG=keys.privateKey,verifyKey=async()=>keys.publicKey,chatKey=async()=>pair;
  const mediaAllowed=d=>d.owner===me&&d.peer===recip;
  const arevAccount=window.arevAccount={uuid:x=>/^[0-9a-f-]{36}$/.test(x),profile:async()=>({state:'ok',id:b})};
  const getSupabase=()=>({auth:{getUser:async()=>({data:{user:{id:a}}})}});
  const nickOf=x=>x;
  const chatGuardTypes=new Set(['msg']),chatGuardId=/^[A-Za-z0-9_-]+$/,chatGuardName=/^[a-z0-9_]+$/;
  const guardOwner=()=>true,guardRecord=async()=>requireExtra?{}:null,guardCryptoKey=async()=>extra;
  const guardAad=(...x)=>new TextEncoder().encode(x.join(':')),guardBytes=x=>new TextEncoder().encode(x),allowIn=()=>true;
 `;
 const add=common+topicSource+cryptoSource+read('async function guardWrap','async function guardDecryptMedia');
 let sender=context('alice');vm.runInContext(add+adapter,sender);
 const expected='Проверка защищённой доставки с закрытым приложением';
 const ticket=await vm.runInContext(`(async()=>{await famInit('arevchat-public-v1');return arevScheduledServer.prepare({owner:'alice',peer:'bob',ownId:'fixture-a',peerId:'fixture-b'},${JSON.stringify(expected)},when)})()`,sender);
 sender=null;
 assert(!ticket.p_sealed.includes(expected));
 return {ticket,verify:async sealed=>{
  const r=context('bob');r.payload=sealed;vm.runInContext(add,r);
  const event=await vm.runInContext(`(async()=>{await famInit('arevchat-public-v1');let o=await unseal(payload);if(o.t==='protected1')o=await guardUnwrap(o);
   const clear=await decText(o.from,o.et),valid=await verifyPayload(o.from,{t:'msg',id:o.id,from:o.from,to:me,et:o.et,ts:o.ts,rp:o.rp,fw:o.fw},o.sg); return {clear,valid,id:o.id,ts:o.ts,guard:o.guardVerified===true}
  })()`,r);
  assert.equal(event.clear,expected);assert.equal(event.valid,true);assert.equal(event.id,ticket.p_id);assert.equal(event.ts,when);assert.equal(event.guard,requireExtra);
 }};
}
module.exports=fixture;
