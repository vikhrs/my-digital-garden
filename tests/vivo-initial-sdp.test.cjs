'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync('index.html','utf8'),slice=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
(async()=>{
 const sdp='v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\na=mid:0\r\na=candidate:1 1 UDP 2122260223 127.0.0.1 4000 typ host\r\n',c={out:[],pc:{localDescription:{sdp}}};
 const ctx=vm.createContext({call:c});
 vm.runInContext(slice('async function zipS','function callIceKey'),ctx);
 vm.runInContext(slice('function gatherSdpIce','function flushOut'),ctx);
 assert.equal(await vm.runInContext('zipS(call.pc.localDescription.sdp)',ctx),'r'+sdp);
 vm.runInContext('gatherSdpIce(call);gatherSdpIce(call)',ctx);assert.equal(c.out.length,1);
 assert(html.includes("d:await zipS(pc.localDescription?.sdp||off.sdp)"));
 assert(html.includes("const d=await zipS(pc.localDescription?.sdp||ans.sdp)"));
 console.log('PASS original immediate local SDP encoding and candidate deduplication (241)');
})().catch(e=>{console.error(e);process.exitCode=1});
