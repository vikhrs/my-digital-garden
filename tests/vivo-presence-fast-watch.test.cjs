'use strict';
// Verify stale offline presence cannot be held for a 10–30s event polling
// interval. The active chat uses one priority-authenticated watch, no overlap.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const src=fs.readFileSync('js/vivo-original-bindings.js','utf8');
const slice=(a,b)=>src.slice(src.indexOf(a),src.indexOf(b,src.indexOf(a)));
let now=100000,requests=[],lookups=[],db={alice:{publicId:'alice-id',vivoSeen:99000,vivoSeenChecked:100000,vivoOnline:false}};
const mk=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return {promise,resolve,reject}};
const ctx=vm.createContext({root:{__fast:{},AreVConnectionInfo:{}},deliveryController:new AbortController(),owner:'owner',profile:{id:'owner-id'},active:()=>true,tabSync:null,view:'chat',chat:'alice',users:()=>db,peerOf:k=>k,document:{hidden:false,querySelectorAll:()=>[]},Date:{now:()=>now},crypto,callTraffic:()=>false,SYSU:'sys',chatState:()=>{},arevPaintListPresence:()=>{},rememberReceipts:()=>{},applyPresence:p=>{if(p?.id==='alice-id'){Object.assign(db.alice,{vivoSeen:p.lastSeen,vivoOnline:p.online,vivoSeenChecked:now})}},setTimeout:()=>1,transport:{request:(path,body,opts)=>{const d=mk();requests.push({path,body,opts,...d});return d.promise},byId:(id,options)=>{const d=mk();lookups.push({id,options,...d});return d.promise}},host:{remember:async()=>{}}});
vm.runInContext(slice('  let foregroundSupported=false','  // Keep the dedicated call'),ctx);
vm.runInContext(slice('  let presenceAt=0;','  const wake=()=>'),ctx);
const run=s=>vm.runInContext(s,ctx);
const flush=async()=>{for(let i=0;i<10;i++)await Promise.resolve()};
(async()=>{
 run('foregroundSupported=true;refreshPresence()');
 assert.equal(requests.length,1);assert.equal(requests[0].opts.priority,true);
 requests[0].resolve({presence:{id:'alice-id',lastSeen:now-1000,online:false}});await flush();
 now+=2999;run('refreshPresence()');assert.equal(requests.length,1);
 now++;run('refreshPresence()');assert.equal(requests.length,2,'stale offline state must trigger watch within 3 seconds');
 run('refreshPresence();refreshPresence()');assert.equal(requests.length,2,'one active watch only');
 requests[1].resolve({presence:{id:'alice-id',lastSeen:now,online:true}});await flush();assert.equal(db.alice.vivoOnline,true);assert.equal(lookups.length,0);
 now+=3001;run('refreshPresence()');assert.equal(requests.length,3);
 requests[2].reject(new Error('network failure'));await flush();
 now+=100;run('refreshPresence()');assert.equal(requests.length,3,'failed watch has bounded retry backoff');
 now+=1500;run('refreshPresence()');assert.equal(requests.length,4);
 requests[3].resolve({presence:{id:'alice-id',lastSeen:null,online:null}});await flush();assert.equal(db.alice.vivoSeen,null,'privacy-hidden status stays hidden');
 ctx.document.hidden=true;run('sendForeground(false,true,true)');assert.equal(requests.at(-1).body.presence.visible,false);assert.equal(requests.at(-1).opts.keepalive,true);
 const hidden=requests.at(-1);
 ctx.document.hidden=false;run('sendForeground(true,true)');assert.equal(requests.at(-1).body.presence.visible,true,'foreground transition sent at once even while hidden update is held');
 assert(requests.at(-1).body.presence.seq>hidden.body.presence.seq,'server can reject older visibility transition');
 requests.at(-1).resolve({});hidden.resolve({});await flush();
 // The fallback path refreshes an offline watch sooner, and a hung
 // watch cannot suppress a bounded direct read of the verified peer.
 for(const lookup of lookups)lookup.resolve({id:'alice-id'});await flush();run('presenceChecked.clear()');
 ctx.root.AreVConnectionInfo.receiveMode='fallback-poll';
 now+=2500;run('refreshPresence()');const held=requests.at(-1),beforeLookups=lookups.length;
 now+=2600;run('refreshPresence()');assert.equal(lookups.length,beforeLookups+1);
 run('refreshPresence()');assert.equal(lookups.length,beforeLookups+1);held.resolve({});lookups.at(-1).resolve({id:'alice-id'});await flush();
 // Independent startup/receive callers share a single verified capabilities
 // request; as soon as it resolves the foreground report is sent.
 run('foregroundSupported=false;capabilityValue=null;foregroundFlight=null;foregroundAt=0;foregroundVisible=null');const before=requests.length;
 const checks=[run('readCapabilities()'),run('readCapabilities()')];assert.equal(requests.length,before+1);
 assert.equal(requests.at(-1).path,'/v6/capabilities');assert.equal(requests.at(-1).opts.priority,true);
 requests.at(-1).resolve({foregroundPresence:true,receiptEvents:true,realtimeWait:true});await Promise.all(checks);await flush();
 assert.equal(requests.at(-1).path,'/v6/messages/status');assert.equal(requests.at(-1).body.presence.visible,true);requests.at(-1).resolve({});
 console.log('PASS priority presence watch updates stale offline state at 3s, single flight, failure backoff, visibility and privacy');
})().catch(e=>{console.error(e);process.exitCode=1});
