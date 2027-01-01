'use strict';
const assert=require('node:assert/strict');
require('../js/vivo-original-gifts.js');
(async()=>{
 let releaseProfile,releaseMutation,profileCalls=0,refreshPeer=0,denied=false;
 const host={peerId:async u=>u+'-id',refreshPeer:()=>refreshPeer++};
 const t={profile:{id:'own',username:'alice'},request:async(path,body,options)=>{
  if(path==='/v6/gifts/send'){await new Promise(r=>releaseMutation=r);return {id:'receipt'}}
  if(path==='/v6/gifts/profile'){profileCalls++;assert.equal(options.priority,true);if(denied)throw Object.assign(Error('HTTP 404'),{httpStatus:404});return new Promise(r=>releaseProfile=()=>r({items:[{id:'one',gift:'heart'}]}))}
  if(path==='/v6/gifts/catalog')return {standard:[],limited:[]};
  if(path==='/v6/gifts/mine')return {wallet:{rays:0},items:[]};
  if(path==='/v6/gifts/games')return {rays:0,tickets:0};
  throw Error(path)
 }};
 const srv=AreVOriginalGifts.attach(t,host);
 const send=srv.send('bobby','heart','',false);
 await new Promise(r=>setImmediate(r));assert(releaseMutation);
 const first=srv.prefetch('bobby','bobby-id'),second=srv.view('bobby');
 await new Promise(r=>setImmediate(r));assert.equal(profileCalls,1);assert.equal(srv.peerState('bobby'),'loading');
 releaseProfile();assert.deepEqual(await first,[{id:'one',gift:'heart'}]);await second;
 assert.equal(refreshPeer,1);assert.equal(srv.peerState('bobby'),'ready');assert.equal(srv.peer('bobby').length,1);
 await srv.prefetch('bobby','bobby-id');assert.equal(profileCalls,1);
 denied=true;await assert.rejects(srv.view('bobby'));assert.deepEqual(srv.peer('bobby'),[]);assert.equal(profileCalls,2);
 releaseMutation();await send;srv.close();assert.deepEqual(srv.peer('bobby'),[]);
 console.log('PASS gifts: priority read outside mutation queue, deduplicated prefetch, cached display and privacy denial invalidation');
})().catch(e=>{console.error(e);process.exitCode=1});
