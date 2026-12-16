'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const codeSource=fs.readFileSync(path.join(__dirname,'../js/device-auth.js'),'utf8');
const transferSource=fs.readFileSync(path.join(__dirname,'../js/history-transfer.js'),'utf8');
const owner='alice',generation='generation1',other='person',room=owner+'::'+other,now=Date.now(),c='AAAABBBBCCCC';
const fresh=(name=owner)=>({nick:'Alice',lc:c,lcT:now,ruid:generation,publicId:'owner-id',publicName:name,hash:'code:'+name});
function fixture(){
 const entries=[];
 let unavailable=null;
 function device(account={},data={}){
  let accounts=account,mem=data,idx=Object.keys(mem);
  let forcedStoreResult;
  const err={textContent:''},trace=[],stored={};
  const globals={
   crypto,TextEncoder,TextDecoder,Blob,CompressionStream,DecompressionStream,
   window:{arevAccount:{state:async()=> 'ok',word:x=>x}},document:{addEventListener(){}},SYSU:'system',
   me:account[owner]?owner:null,arevAuthBusy:false,ADS:{},localStorage:{},devKey:async()=>({}),
   arevCaptchaWord:(_a,b)=>b,X:x=>x,arevCaptchaSolve:async()=> 'fixture-proof',
   arevCaptchaPost:async(action,proof,{topic})=>{
    assert.equal(action,'login');assert.equal(proof,'fixture-proof');return {row:entries.findLast(e=>e.topic===topic)};
   },
   users:()=>accounts,saveUsers:a=>{accounts=a},chatIdx:()=>idx,saveIdx:i=>{idx=i},
   msgs:k=>mem[k]||[],MEM:mem,arevHistoryMarks:()=>({}),arevHistoryFilter:(_,m)=>m,
   arevGenerationSince:()=>0,persistMsgs:async k=>{if(forcedStoreResult===false)return false;stored[k]=mem[k]},adSync:async()=>{},
   ckey:(x,y)=>[x,y].sort().join('::'),$:()=>err,
   b64u:x=>Buffer.from(x).toString('base64'),unb64u:x=>Buffer.from(x,'base64'),
   hedgedPost:async body=>{for(const item of JSON.parse(body).rows){
    entries.push({...item,message:item.msg,time:entries.length+1});
   }},
   sbGet:async(topic,since,last,limit)=>{
    if(unavailable?.(topic))throw Error('relay unavailable');
    const rows=entries.filter(e=>e.topic===topic&&e.time>since);
    return last?rows.slice(-limit).reverse():rows.slice(0,limit);
   }
  };
  globals.start=async (u,s)=>{
   assert.equal(Boolean(accounts[u]?.peer),false,'saved contact must become an owner after code login');
   trace.push('start');globals.me=u;
   if(s){assert.equal(await globals.window.arevHistoryTransfer.apply(u,s),true);trace.push('saved');}
   trace.push('open chats')
  };
  const ctx=vm.createContext(globals);
  vm.runInContext(transferSource+'\n'+codeSource,ctx);
  return {ctx,err,trace,stored,accounts:()=>accounts,failStorage:()=>{forcedStoreResult=false},run:js=>vm.runInContext(js,ctx)};
 }
 return {entries,device,failReads:f=>{unavailable=f}};
}
(async()=>{
 const f=fixture(),a=f.device({alice:fresh(),person:{nick:'Dima',ruid:'active-peer',rt:now-86400000,publicId:'a2cdda37-524f-4a73-acdb-28af381ea46a'}},{[room]:[{id:'m1',from:other,text:'first',t:1},{id:'m2',from:owner,text:'second',ok:true,t:2}]});
 const row=a.run('codeRow()');
 assert.deepEqual(Array.from(row.matchAll(/data-act="([^"]+)"/g),m=>m[1]),['codeSheet']);
 assert.doesNotMatch(codeSource,/historyImport|Перенести переписки/);
 assert.equal(await a.run('codePush(false)'),false);assert.equal(f.entries.length,0);
 assert.equal(await a.run('codeSheetPrepare(me,users()[me],codeSheetKey(me,users()[me]))'),'ready');
 assert.ok(f.entries.some(x=>x.topic.startsWith('hist_')));
 const before=f.entries.length;
 assert.equal(await a.run('codeSheetPrepare(me,users()[me],codeSheetKey(me,users()[me]))'),'ready');
 assert.equal(f.entries.length,before,'prepared snapshot must not be republished');
 const b=f.device({alice:{ruid:generation,peer:true,hash:'peer:'}});
 b.ctx.me=null;
 f.failReads(t=>t.startsWith('hist_'));await b.run('login("AAAA-BBBB-CCCC")');
 assert.match(b.err.textContent,/code has not been used/);assert.equal(b.trace.length,0);assert.equal(f.entries.length,before);
 f.failReads(null);await b.run('login("AAAA-BBBB-CCCC")');
 assert.equal(b.err.textContent,'');assert.deepEqual(b.trace,['start','saved','open chats']);
 assert.equal(JSON.stringify(b.stored[room].map(m=>m.text)),JSON.stringify(['first','second']));
 assert.equal(b.accounts().person.ruid,'active-peer');
 assert.equal(b.accounts().person.publicId,'a2cdda37-524f-4a73-acdb-28af381ea46a');
 const recovered=await a.run('codeLast(users()[me].lc)');
 assert.equal(recovered.rev,1);
 const dest=f.device({alice:fresh(),person:{peer:true,ruid:'different-generation'}});
 const sample={owner,generation,uid:generation,rooms:[[room,'New generation',[{id:'must_not_merge',from:other,text:'isolated',t:1}],{ruid:'active-peer'}]]};
 let report;
 assert.equal(await dest.ctx.window.arevHistoryTransfer.apply(owner,sample,r=>{report=r}),true);
 assert.equal(report.rooms,0);
 assert.equal(dest.accounts().person.ruid,'different-generation');
 const unwritable=f.device({alice:fresh()});
 unwritable.failStorage();
 assert.equal(await unwritable.ctx.window.arevHistoryTransfer.apply(owner,sample,r=>{report=r}),false);
 assert.equal(report.rooms,1);assert.equal(report.stored,0);
 const second=f.device();await second.run('login("AAAA-BBBB-CCCC")');
 assert.match(second.err.textContent,/used or expired/);assert.equal(second.trace.length,0);
 const g=fixture(),clean=g.device({alice:fresh()}),newDevice=g.device();
 assert.equal(await clean.run('codeSheetPrepare(me,users()[me],codeSheetKey(me,users()[me]))'),'ready');
 await newDevice.run('login("AAAA-BBBB-CCCC")');
 assert.deepEqual(newDevice.trace,['start','open chats']);
 const h=fixture(),old=h.device({alice:fresh()}),next=h.device();
 await old.run('codeWrite(users()[me].lc,{u:me,r:users()[me].ruid,t:users()[me].lcT})');
 await next.run('login("AAAA-BBBB-CCCC")');
 assert.match(next.err.textContent,/not prepared with chat history/);assert.equal(next.trace.length,0);
 console.log('PASS one-code transfer, prior contact promotion, peer identity and generation isolation, write failure status, empty and legacy codes');
})().catch(e=>{console.error(e);process.exitCode=1});
