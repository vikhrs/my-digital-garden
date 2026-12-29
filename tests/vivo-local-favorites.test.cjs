'use strict';
const assert=require('node:assert/strict');
require('../js/vivo-original-favorites.js');
(async()=>{
 const user='fixture-user', key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},true,['encrypt','decrypt']), enc=new TextEncoder(),b64=b=>Buffer.from(b).toString('base64url'),id='legacy_favorite_123456',file='legacy_file_123456789';
 async function seal(id,bytes,index){const iv=crypto.getRandomValues(new Uint8Array(12)),aad=enc.encode(JSON.stringify(index===undefined?['favorites-f1',user,id]:['favorites-media-f2',user,id,index]));return (index===undefined?'f1.':'f2.')+b64(iv)+'.'+b64(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad},key,bytes))}
 const old=[{id,revision:1,created:1,kind:'text',ciphertext:await seal(id,enc.encode('legacy note'))},{id:file,revision:2,created:1,kind:'media',ciphertext:await seal(file,enc.encode(JSON.stringify({bytes:3,total:1,mime:'application/octet-stream',name:'original.bin'})))}],chunk=await seal(file,new Uint8Array([5,12,42]),0),calls=[],rows=[{id:'local',text:'new note',t:2}],blobs=new Map();
 let retire=false;const transport={profile:{id:user},favoritesKey:async()=>key,request:async(p,b)=>{calls.push([p,b]);if(p.endsWith('/list'))return{items:old,more:false,cursor:2};if(p.endsWith('/get'))return{data:chunk};if(p.endsWith('/localize')){retire=true;return{removed:b.items.length}}throw Error('unexpected network write') }};
 const host={pending:async()=>rows.filter(m=>!m.vivoFavId&&!m.del),file:async id=>blobs.get(id),find:async id=>rows.find(m=>m.vivoFavId===id||m.id===id),mark:async(local,id,revision)=>Object.assign(rows.find(m=>m.id===local),{vivoFavId:id,vivoFavRev:revision}),received:async(row,text,blob,meta)=>{let r=rows.find(m=>m.vivoFavId===row.id);if(!r){r={id:row.id,vivoFavId:row.id};rows.push(r)}if(blob){r.mid=row.id;blobs.set(r.mid,blob)}else r.text=text;r.vivoFavRev=row.revision},deleted:async id=>{rows.find(m=>m.vivoFavId===id).del=true}};
 const fav=globalThis.AreVOriginalFavorites.attach(transport,host,{});
 await fav.sync();assert.equal(calls.length,0);assert(rows[0].vivoFavId);
 await fav.edit(rows[0],'edited');assert.equal(rows[0].text,'edited');
 await fav.remove(rows[0]);assert(rows[0].del);assert.equal(calls.length,0);
 const receipts=await fav.recoverLegacy();assert(!retire);assert.equal(rows.find(m=>m.id===id).text,'legacy note');assert.deepEqual([...new Uint8Array(await blobs.get(file).arrayBuffer())],[5,12,42]);assert(calls.every(([p,b])=>b.legacyRecovery===true));
 // Successful backup, then explicit acknowledgement; never retire on the download alone.
 await fav.retireLegacy(receipts);assert(retire);assert.equal(receipts.length,2);
 globalThis.AreVOriginalFavorites.disconnect();console.log('PASS local favorites: save/edit/delete offline, explicit legacy recovery, retire only after caller confirms backup');
})().catch(e=>{console.error(e);process.exitCode=1});
