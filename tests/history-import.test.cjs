'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '../js/device-auth.js'), 'utf8');
const now = Date.now();
const originalRecord = () => ({u:'alice',r:'owner-generation',pid:'owner-uuid',t:now,history:{topic:'fixture'}});
async function scenario({record=originalRecord(),latest=record,proof='captcha',state='ok',stored=true,storage=true,afterFetch}={}){
 let reads=0, consumed=0, applied=0, closed=0, checks=0, toasts=[];
 const status={textContent:''}, input={value:'AAAA-BBBB-CCCC'}, button={disabled:false};
 const form={isConnected:true,querySelector(s){
   if(s==='input')return input;
   if(s==='[role=status]')return status;
   if(s==='button[type=submit]')return button;
   throw Error(s);
 }};
 const local={alice:{ruid:'owner-generation',publicId:'owner-uuid',lc:'ZZZZZZZZZZZZ'},other:{ruid:'other'}};
 const context = vm.createContext({
  document:{addEventListener(){}},readRecord:()=>record,readLatest:()=>latest,
  consumeRecord:()=>{consumed++}, me:'alice',regGate:false,DEVK:storage?{}:null,
  users:()=>local, arevCaptchaWord:(a,b)=>b,
  arevCaptchaSolve:async()=>proof, arevCaptchaPost:async(action,p)=>{assert.equal(action,'login');assert.equal(p,proof);checks++;return {row:{}}},
  window:{arevAccount:{state:async()=>state,word:s=>s},arevHistoryTransfer:{fetch:async(u,i,h)=>{
   assert.equal(u,'alice');assert.equal(i,local.alice.ruid);assert.equal(h,record.history);
   reads++;afterFetch?.(context);return {uid:i};
  },apply:async(u,s)=>{assert.equal(u,'alice');assert.equal(s.uid,local.alice.ruid);applied++;return stored}}},
  closeSheet:()=>{closed++;form.isConnected=false},toast:s=>toasts.push(s),render(){},form
 });
 vm.runInContext(source+`
 codeTopic=async()=> 'fixture-topic';
 codeFetch=async()=>readRecord();
 codeLast=async()=>readLatest();
 codeConsume=async()=>consumeRecord();
 `,context);
 await vm.runInContext('historyImport(form)',context);
 assert.equal(button.disabled,false);
 return {reads,consumed,applied,closed,checks,toasts,status:status.textContent};
}
(async()=>{
 const good=await scenario();
 assert.deepEqual([good.reads,good.consumed,good.applied,good.closed],[1,1,1,1]);
 assert.match(good.toasts.join(' '),/Chats imported/);
 for(const opts of [
  {record:{...originalRecord(),u:'other'}},
  {record:{...originalRecord(),r:'different-generation'}},
  {record:{...originalRecord(),pid:'different-uuid'}},
  {record:{...originalRecord(),history:undefined}},
  {record:{...originalRecord(),rev:1}},
  {record:{...originalRecord(),t:now-21*60_000}},
  {state:'stale'},
  {storage:false},
  {proof:null}
 ]) {
   const r=await scenario(opts);assert.deepEqual([r.reads,r.consumed,r.applied],[0,0,0]);
 }
 const revoked=await scenario({latest:{...originalRecord(),rev:1}});assert.equal(revoked.reads,1);assert.equal(revoked.consumed,0);
 const changed=await scenario({afterFetch:c=>{c.me='other'}});assert.equal(changed.reads,1);assert.equal(changed.consumed,0);
 const failed=await scenario({stored:false});assert.equal(failed.applied,1);assert.equal(failed.closed,0);assert.match(failed.status,/Not all chats/);
 console.log('PASS import without logout, account/generation checks, CAPTCHA, revoked and expired codes, missing history, account switching and storage failure');
})().catch(e=>{console.error(e);process.exitCode=1});
