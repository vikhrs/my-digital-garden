'use strict';
const assert=require('node:assert/strict'),{create}=require('../js/vivo-original-chat.js');
const {merge}=require('../js/vivo-tab-sync.js');
const base=[{id:'a',t:1,text:'before',ok:false}],local=[{id:'a',t:1,text:'edited',ok:false},{id:'b',t:2,text:'new local'}],latest=[{id:'a',t:1,text:'before',ok:true,dl:true},{id:'c',t:3,text:'new remote'}];
assert.deepEqual(merge(base,local,latest),[{id:'a',t:1,text:'edited',ok:true,dl:true},{id:'b',t:2,text:'new local'},{id:'c',t:3,text:'new remote'}]);
assert.deepEqual(merge(base,[],latest),[{id:'c',t:3,text:'new remote'}]);assert.deepEqual(merge(base,[{...base[0],ok:true}],[]),[]);

(async()=>{
 const k='alice::bobby',peer={id:'b',username:'bobby'},profile={id:'a',username:'alice'},rows=[{id:'old',vivoCid:'old-client-123456789',from:'alice',to:'bobby',ok:true},{id:'new',from:'alice',to:'bobby',text:'New text',ok:false}],stable=structuredClone(rows);
 let resolveStatus,startStatus;const statusStarted=new Promise(r=>startStatus=r),statusGate=new Promise(r=>resolveStatus=r);
 const host={read:async()=>structuredClone(stable),write:async(_,v)=>stable.splice(0,stable.length,...structuredClone(v)),remember:async()=>{},peer:async()=>peer,get:async()=>null,put:async()=>{}};
 const transport={byId:async()=>peer,deliver:async()=>({id:'new-id',clientId:'new-client-123456789',status:'queued'}),request:async(path)=>{if(path==='/v6/messages/status'){startStatus();return statusGate}throw Error(path)}};
 const bridge=create({profile,transport,host});const old=bridge.statuses(k);await statusStarted;
 let done=false;const send=bridge.send(k,'new').then(x=>{done=x});await new Promise(r=>setTimeout(r,20));assert.equal(done,true,'A held status request blocked sending');
 resolveStatus({statuses:{'old-client-123456789':'delivered'}});await Promise.all([old,send]);assert(stable.find(x=>x.id==='new').ok&&stable.find(x=>x.id==='old').dl);bridge.close();
 console.log('PASS held status request does not block new text, completion merges both durable rows');
})().catch(e=>{console.error(e);process.exitCode=1});
