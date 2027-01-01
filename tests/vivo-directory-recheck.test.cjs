'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const src=fs.readFileSync(require.resolve('../js/directory.js'),'utf8');
(async()=>{
 let now=0,id=0,searches=0,lookups=0,rows=[],ctx;
 const timers=new Map(),eventHandlers={},list={isConnected:true,innerHTML:'',querySelector:()=>true};
 const input={id:'pIn',isConnected:true},doc={hidden:false,activeElement:input,addEventListener:(n,fn)=>eventHandlers[n]=fn};
 const driver={search:async()=>{searches++;const out=rows.slice();Object.defineProperties(out,{directoryVersion:{value:2},refine:{value:false}});return out},lookup:async()=>{lookups++;return rows[0]}};
 const setTimeout=(fn,delay)=>{const slot=++id;timers.set(slot,{fn,at:now+delay});return slot};
 const clearTimeout=slot=>timers.delete(slot);
 const W={AreVOriginalBindings:{transport:()=>driver},arevAccount:{local:()=>''},addEventListener:(n,fn)=>eventHandlers[n]=fn};
 const global={window:W,document:doc,navigator:{onLine:true},Date:{now:()=>now},setTimeout,clearTimeout,AbortController,DOMException,TypeError,me:'owner',view:'directory',pq:'newuser',lang:'en',SYSU:'arevchat',users:()=>({}),regBad:()=>false,esc:s=>String(s),nickOf:s=>s,av:()=>'',vb:()=>'',drawPeople:()=>W.arevDirectory.draw(list,ctx.pq)};
 ctx=vm.createContext(global);vm.runInContext(src,ctx);
 async function step(until=Infinity){const next=[...timers].sort((a,b)=>a[1].at-b[1].at)[0];if(!next||next[1].at>until)return false;timers.delete(next[0]);now=next[1].at;await next[1].fn();return true}
 const drain=async()=>{while(await step()){}};
 W.arevDirectory.draw(list,ctx.pq);await drain();
 assert.equal(searches,4,'initial search plus at most three active negative rechecks');
 assert.equal(lookups,0,'new server specifically supports exact prefix, no redundant lookups');
 assert(list.innerHTML.includes('data-directory-retry'));
 // Clearing/retyping the same query starts a fresh search; leaving field
 // unfocused stops the bounded background checks immediately.
 ctx.pq='othername';W.arevDirectory.draw(list,ctx.pq);await step();doc.activeElement={id:'elsewhere',isConnected:true};await drain();
 assert.equal(searches,5);
 doc.activeElement=input;doc.hidden=true;eventHandlers.visibilitychange();await drain();assert.equal(searches,5);
 // Returning to visible, focused search can discover the newly registered user.
 rows=[{username:'othername',name:'New friend',id:'fixture-peer'}];doc.hidden=false;eventHandlers.visibilitychange();await drain();
 assert.equal(searches,6);assert(list.innerHTML.includes('data-directory-user="othername"'));
 // One letter search does not automatically retry empty results.
 ctx.pq='z';rows=[];W.arevDirectory.draw(list,ctx.pq);await drain();assert.equal(searches,7);
 // A search screen that has been left may not schedule or paint new work.
 ctx.pq='leaving';W.arevDirectory.draw(list,ctx.pq);ctx.view='chats';await drain();assert.equal(searches,7);
 console.log('PASS negative-result recheck bounded, focus and visibility guarded, manual retry visible, no broad-query polling');
})().catch(e=>{console.error(e);process.exitCode=1});
