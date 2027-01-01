'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
(async()=>{
 // Exercise the production pump's scope without having to race browser focus
 // events. A different tab owns inbound calls, but this visible chat has an
 // already durable queued text after its first network request failed.
 const src=fs.readFileSync(require.resolve('../js/vivo-original-bindings.js'),'utf8'),start=src.indexOf('  const textJobs=new Set()'),end=src.indexOf('  root.AreVWakeDelivery=wake;',start);
 assert(start>0&&end>start);
 let leader=false,hidden=false;const k='alice::bobby',other='alice::carol',rows={[k]:[{id:'one',from:'alice',text:'pending',ok:false,t:Date.now()}],[other]:[{id:'other',from:'alice',text:'unrelated',ok:false,t:Date.now()}]},sent=[],ctx=vm.createContext({
   Map,Set,Date,Math,view:'chat',chat:k,owner:'alice',get document(){return {hidden}},msgs:key=>rows[key],pending:false,lastPoll:0,pollBackoff:0,active:()=>true,root:{__fast:{}},sendForeground:()=>{},refreshPresence:()=>{},tabSync:{isLeader:()=>leader},syncJournal:()=>{throw Error('Follower must not run inbox maintenance')},syncBadges:()=>{},favorites:null,gifts:null,stories:null,savedKey:'alice::alice',chatIdx:()=>Object.keys(rows),statusAt:new Map(),receiptEvents:true,current:{send:async(chat,id)=>{sent.push([chat,id]);rows[chat].find(x=>x.id===id).ok=true;return true}},handleDenial:async e=>{throw e}
 });
 vm.runInContext(src.slice(start,end)+'globalThis.runPump=pump;',ctx);
 await ctx.runPump();await new Promise(r=>setTimeout(r,0));assert.deepEqual(sent,[[k,'one']]);
 rows[k][0].ok=false;ctx.lastPoll=0;hidden=true;await ctx.runPump();await new Promise(r=>setTimeout(r,0));assert.equal(sent.length,1,'Hidden follower must not duplicate leader retries');
 console.log('PASS active follower retries durable text in its chat independently; hidden follower does not duplicate background work');
})().catch(e=>{console.error(e);process.exitCode=1});
