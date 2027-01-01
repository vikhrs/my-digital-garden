'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {webcrypto:crypto}=require('node:crypto');
const source=fs.readFileSync('js/full-backup.js','utf8'),hist=fs.readFileSync('js/history-transfer.js','utf8'),auth=fs.readFileSync('js/device-auth.js','utf8');
const owner='alice',uid='generation-1',publicId='af107225-e2a7-4af3-bc4b-65909959e65a',room='alice::person',t=Date.now();
const rows=new Map(),CHUNK=4194304;let quota=true,uploads=0;
const ok=o=>new Response(JSON.stringify(o),{status:200}),bad=(reason,status=409)=>new Response(JSON.stringify({error:{errors:[{reason}]}}),{status});
async function server(url,o){const google=o.headers.Authorization;assert.match(google,/^Bearer fixture-google-/);assert.match(url,/^https:\/\/www.googleapis.com\//);const u=new URL(url),id=u.pathname.split('/').pop();
 if(o.method==='POST'){if(!quota)return bad('storageQuotaExceeded',403);const b=new Uint8Array(await o.body.arrayBuffer()),buf=Buffer.from(b),sep=Buffer.from('\r\n\r\n'),start=buf.indexOf(sep)+4,end=buf.indexOf('\r\n--',start),meta=JSON.parse(buf.subarray(start,end).toString()),dataStart=buf.indexOf(sep,end)+4,dataEnd=buf.lastIndexOf('\r\n--');const data=buf.subarray(dataStart,dataEnd),id=crypto.randomUUID();assert.deepEqual(meta.parents,['appDataFolder']);rows.set(id,{id,size:String(data.length),appProperties:meta.appProperties,data,google});if(meta.appProperties.kind==='part')uploads++;return ok({id,size:String(data.length),appProperties:meta.appProperties})}
 if(o.method==='DELETE'){if(rows.get(id)?.google!==google)return bad('notFound',404);rows.delete(id);return new Response(null,{status:204})}
 if(u.searchParams.get('alt')==='media'){if(rows.get(id)?.google!==google)return bad('notFound',404);return new Response(rows.get(id).data)}
 if(u.pathname.endsWith('/files')){assert.equal(u.searchParams.get('spaces'),'appDataFolder');const matches=[...u.searchParams.get('q').matchAll(/key='([^']+)' and value='([^']+)'/g)];return ok({files:[...rows.values()].filter(r=>r.google===google&&matches.every(m=>r.appProperties[m[1]]===m[2])).map(({data,google,...r})=>r)})}
 throw Error(url)
}
async function device({primary=false,pid=publicId,data={},google='token'}={}){const vault=new Map(),media=new Map(),db={alice:{ruid:uid,publicId:pid,nick:'Alice'},person:{ruid:'peer-1',nick:'Person',peer:true}},mem=structuredClone(data);let failSave=false;
 const globals={crypto,TextEncoder,TextDecoder,Blob,Response,AbortController,setTimeout,clearTimeout,Date,DEVK:await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']),me:owner,window:{google:{accounts:{oauth2:{initTokenClient:({callback})=>({requestAccessToken:()=>callback({access_token:'fixture-google-'+google})}),hasGrantedAllScopes:()=>true}}}},document:{addEventListener(){}},URLSearchParams,SYSU:'system',localStorage:{},SB_URL:'https://fixture.invalid',SBH:{apikey:'fixture'},fetch:server,
 getSupabase:()=>({auth:{getSession:async()=>({data:{session:primary?{user:{id:pid},access_token:'verified'}:null}})}}),
 guardRead:async k=>vault.get(k),guardWrite:async(k,v)=>vault.set(k,structuredClone(v)),
 users:()=>db,saveUsers:()=>{},chatIdx:()=>Object.keys(mem),saveIdx:()=>{},msgs:k=>mem[k]||[],MEM:mem,arevHistoryMarks:()=>({}),arevHistoryFilter:(_,a)=>a,arevHistoryOwner:()=>true,persistMsgs:async()=>!failSave,
 ckey:(a,b)=>[a,b].sort().join('::'),idbGet:async id=>media.get(id),idbPut:async(id,b)=>media.set(id,b),b64u:x=>Buffer.from(x).toString('base64'),unb64u:x=>Buffer.from(x,'base64'),mediaDurableUrl:()=>false};
 vm.createContext(globals);vm.runInContext(hist+'\n'+source,globals);return {api:globals.window.arevBackup,mem,media,vault,globals,failSave:x=>failSave=x}
}
(async()=>{
 const types=['image/jpeg','video/mp4','video/webm','audio/ogg','application/pdf'],kinds=['image','video','circle','voice','file'];const messages=[{id:'text',from:'person',text:'private words',t,ok:true}];for(let i=0;i<types.length;i++)messages.push({id:'m'+i,mid:'f'+i,from:'person',kind:kinds[i],mime:types[i],t:t+i+1,ok:true});
 const a=await device({primary:true,data:{[room]:messages}}),b=await device();for(let i=0;i<types.length;i++){const bytes=new Uint8Array(i===1?13*1024*1024:11+i);bytes[bytes.length-1]=70+i;a.media.set('f'+i,new Blob([bytes],{type:types[i]}))}
 // Missing one attachment must never produce a partial code.
 const original=a.media.get('f4');a.media.delete('f4');await assert.rejects(a.api.create(),/missing_media/);assert.equal(rows.size,0);a.media.set('f4',original);
 quota=false;await assert.rejects(a.api.create(),/storage_full/);assert.equal(rows.size,0);quota=true;
 const backup=await a.api.create();assert.equal(backup.count,6);assert.ok(uploads>=4);assert.ok(rows.size>=5);assert.equal('code' in backup,false);assert.equal(a.api.normalize,undefined);
 assert.ok([...rows.values()].every(r=>!r.data.includes('private words')));
 const originalManifest=[...rows.values()].find(r=>r.appProperties.kind==='manifest');assert.equal(JSON.parse(originalManifest.data).key.length,64);assert.ok([...a.vault.values()].every(v=>!JSON.stringify(v).includes(JSON.parse(originalManifest.data).key)));
 // No source device involved after upload, and no secret to type. Google account and ArevChat generation must both match.
 const wrong=await device({pid:'11111111-2222-4333-8444-555555555555'});await assert.rejects(wrong.api.restore(),/no_backup/);
 const otherGoogle=await device({google:'different'});await assert.rejects(otherGoogle.api.restore(),/no_backup/);
 const fresh=await device();await assert.rejects(fresh.api.create(),/restore_first/);
 b.failSave(true);await assert.rejects(b.api.restore(),/local_storage/);assert.ok(rows.has(originalManifest.id));b.failSave(false);
 const restored=await b.api.restore();assert.equal(restored.rooms,1);assert.equal(restored.files,5);assert.equal(b.mem[room].length,6);assert.equal(b.mem[room][0].text,'private words');
 for(let i=0;i<types.length;i++){const got=b.media.get('f'+i);assert.equal(got.type,types[i]);assert.equal(got.size,a.media.get('f'+i).size);assert.equal(new Uint8Array(await got.slice(-1).arrayBuffer())[0],70+i)}
 assert.ok(rows.has(originalManifest.id));assert.equal((await fresh.api.restore()).files,5);assert.equal(fresh.mem[room].length,6);await fresh.api.restore();assert.equal(fresh.mem[room].length,6);
 // Failed replacement does not delete the previous good copy; only a verified new copy replaces it.
 b.mem[room].push({id:'later',from:'person',text:'later',t:t+100,ok:true});quota=false;await assert.rejects(b.api.create(),/storage_full/);assert.ok(rows.has(originalManifest.id));quota=true;const next=await b.api.create();assert.notEqual(backup.id,next.id);assert.equal(next.count,7);assert.equal(rows.has(originalManifest.id),false);const c=await device();assert.equal((await c.api.restore()).files,5);assert.equal(c.mem[room].length,7);
 console.log('PASS Google-only restoration; all media including 13 MB video; source offline; account isolation, missing file, full storage, repeated restore and safe replacement');
 const html=fs.readFileSync('index.html','utf8');assert.match(html,/\$\{codeRow\(\)\}\$\{backupRow\(\)\}/);assert.doesNotMatch(html,/id="backupChatMenu"/);assert.doesNotMatch(auth,/backupSheet\(true\)/);assert.match(auth,/function backupRow\(\).*'backupSheet'\).*'backupMenu'/);assert.doesNotMatch(source,/document\.head\)void preload\(\)/);assert.doesNotMatch(auth,/Резервный код|backupInput|backupCopy/);assert.doesNotMatch(source,/code=normalize|backup proof|consume\(/);assert.match(html,/async function cloudSave\(\)\{\}/);assert.doesNotMatch(source,/SB_URL|arev-backup|Client Secret/);assert.match(source,/drive\.appdata/);assert.match(source,/2i05oa7plm5mmkoed8qu2ho0jnohq0q9/);
 for(const f of ['index.html','sw.js','js/full-backup.js','js/device-auth.js','js/history-transfer.js','js/linked-text.js'])assert.equal(fs.readFileSync(f,'utf8'),fs.readFileSync('android/app/src/main/assets/www/'+f,'utf8'));
})().catch(e=>{console.error(e);process.exitCode=1});
