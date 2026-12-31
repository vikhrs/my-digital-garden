'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),Chat=require('../js/vivo-original-chat.js');
(async()=>{
 const s=fs.readFileSync('js/vivo-original-bindings.js','utf8'),src=s.slice(s.indexOf('function applyCachedReceipts'),s.indexOf('  function presenceFields'));
 const k='alice::bobby',rows=[{id:'local-first',from:'alice',ok:false}],cid='receipt_fixture_123456789';let applied=0;
 const ctx=vm.createContext({version:1,epoch:1,owner:'alice',me:'alice',receiptCache:new Map(),receiptJobs:new Set(),chatIdx:()=>[k],msgs:()=>rows,current:{applyStatuses:async(_k,values)=>{applied++;for(const m of rows)if(values[m.vivoCid]==='read'){m.rd=true;m.dl=true;m.ok=true}}}});
 vm.runInContext(src,ctx);ctx.cid=cid;vm.runInContext("rememberReceipts({[cid]:'read'})",ctx);assert.equal(applied,0);
 rows[0].vivoCid=cid;vm.runInContext('applyCachedReceipts()',ctx);await new Promise(r=>setTimeout(r,0));assert(rows[0].rd);assert.equal(applied,1);
 vm.runInContext("rememberReceipts({[cid]:'delivered'})",ctx);assert.equal(ctx.receiptCache.get(cid),'read');
 // A second seen message must start its own read while the first request is stalled.
 const local=[{id:'one',vivoId:'row-one',from:'alice',s:true,r:false}],calls=[];let release;const gate=new Promise(r=>release=r);
 const bridge=Chat.create({profile:{id:'b',username:'bobby'},transport:{request:async(_p,body)=>{calls.push(body.id);if(body.id==='row-one')await gate}},host:{read:async()=>structuredClone(local),write:async(_k,a)=>{local.splice(0,local.length,...a)},remember:async()=>{},get:async()=>null,put:async()=>{}}});
 const first=bridge.read(k);await new Promise(r=>setTimeout(r,0));local.push({id:'two',vivoId:'row-two',from:'alice',s:true,r:false});await bridge.read(k);assert.deepEqual(calls,['row-one','row-two']);assert(local.find(m=>m.id==='two').r);release();await first;assert(local.every(m=>m.r));
 console.log('PASS receipt arriving before send response is preserved; new read not blocked by slow first receipt');
})().catch(e=>{console.error(e);process.exitCode=1});
