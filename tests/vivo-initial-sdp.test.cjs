'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync('index.html','utf8'),slice=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
(async()=>{
 const c={out:[]},base='v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\na=mid:0\r\n',candidate='candidate:1 1 UDP 2122260223 127.0.0.1 4000 typ host';
 const pc={iceGatheringState:'gathering',localDescription:{sdp:base},addEventListener(_e,fn){this.listener=fn},removeEventListener(){}};c.pc=pc;
 const ctx=vm.createContext({call:c,setTimeout,clearTimeout,zipS:async s=>'r'+s});
 vm.runInContext(slice('function callIceKey','function flushOut'),ctx);
 vm.runInContext(slice('async function callInitialSdp','async function callLocalSdp'),ctx);
 const result=vm.runInContext("callInitialSdp(call,call.pc,{sdp:'v=0'})",ctx);
 setTimeout(()=>{pc.localDescription.sdp+=('a='+candidate+'\r\n');pc.iceGatheringState='complete';pc.listener()},40);
 assert((await result).includes(candidate),'gathered candidate must be in initial SDP');
 assert.equal(c.out.length,1);
 ctx.sdp=pc.localDescription.sdp;vm.runInContext('absorbSdpIce(call,sdp)',ctx);assert(c.iceSeen.has(JSON.stringify([candidate,'0',0])));
 const before=Date.now();pc.iceGatheringState='gathering';await vm.runInContext("callInitialSdp(call,call.pc,{sdp:'v=0'})",ctx);assert(Date.now()-before<2100,'gathering must have bounded timeout');
 console.log('PASS initial SDP includes gathered ICE, embedded deduplication and bounded gathering deadline');
})().catch(e=>{console.error(e);process.exitCode=1});
