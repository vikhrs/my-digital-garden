'use strict';
// Complete encrypted snapshots in each user’s private Google Drive appDataFolder.
(()=>{
 const CHUNK=4194304,enc=new TextEncoder(),dec=new TextDecoder('utf-8',{fatal:true});
 const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
 const rand=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
 const key=hex=>crypto.subtle.importKey('raw',Uint8Array.from(hex.match(/../g),b=>parseInt(b,16)),'AES-GCM',false,['encrypt','decrypt']);
 const scope=()=>{const a=users()[me];if(!me||!a?.ruid||!UUID.test(a.publicId||''))throw Error('verified_device_required');return {u:me,r:String(a.ruid),owner:a.publicId.toLowerCase()}};
 const live=q=>me===q.u&&String(users()[q.u]?.ruid||'')===q.r&&String(users()[q.u]?.publicId||'').toLowerCase()===q.owner;
 const check=q=>{if(!live(q))throw Error('account_changed')};
 const slot=(q,n)=>'arev-full-backup/v2/'+JSON.stringify([q.owner,q.r,n]);
 async function localRead(q,n){if(!DEVK)DEVK=await devKey();const row=await guardRead(slot(q,n));if(!row)return null;const p=await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64u(row.iv),additionalData:enc.encode(slot(q,n))},DEVK,unb64u(row.ct));check(q);return JSON.parse(dec.decode(p))}
 async function localWrite(q,n,v){if(!DEVK)DEVK=await devKey();check(q);if(v==null)return guardWrite(slot(q,n),null);const iv=crypto.getRandomValues(new Uint8Array(12));const ct=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(slot(q,n))},DEVK,enc.encode(JSON.stringify(v)));check(q);await guardWrite(slot(q,n),{iv:b64u(iv),ct:b64u(new Uint8Array(ct))})}
 const CLIENT='668784159384-2i05oa7plm5mmkoed8qu2ho0jnohq0q9.apps.googleusercontent.com',SCOPE='https://www.googleapis.com/auth/drive.appdata',DRIVE='https://www.googleapis.com/drive/v3',UPLOAD='https://www.googleapis.com/upload/drive/v3';
 let token='',expires=0,tokenOwner='',authPending=null;
 const hasToken=q=>token&&tokenOwner===q.owner&&Date.now()<expires;
 let authLoading=null;
 function authReady(){return !!(window.AndroidHost||window.google?.accounts?.oauth2)}
 function preload(){if(authReady())return Promise.resolve(true);if(authLoading)return authLoading;authLoading=new Promise(resolve=>{const s=document.createElement('script');s.id='arevGoogleAuth';s.src='https://accounts.google.com/gsi/client';s.async=true;const done=ok=>{clearTimeout(timer);if(!ok)s.remove();resolve(ok)};const timer=setTimeout(()=>done(false),15000);s.onload=()=>done(authReady());s.onerror=()=>done(false);document.head.appendChild(s)}).finally(()=>{authLoading=null});return authLoading}
 // Preload ahead of the menu. A click starts OAuth synchronously whenever the
 // SDK is ready; a cold/slow network never disables the menu beforehand.
 function authorize(q,force=false){check(q);if(!force&&hasToken(q))return Promise.resolve();if(authPending)return Promise.reject(Error('google_busy'));return new Promise((resolve,reject)=>{
  const request={};const finish=(t,e)=>{if(authPending!==request)return;clearTimeout(request.timer);authPending=null;if(!t||!live(q)){reject(Error(e||'google_auth'));return}token=t;tokenOwner=q.owner;expires=Date.now()+45*60*1000;resolve()};
  request.finish=finish;request.timer=setTimeout(()=>finish(null,'google_auth'),180000);authPending=request;
  function start(){if(authPending!==request)return;if(!live(q))return finish(null,'account_changed');try{if(window.AndroidHost){if(typeof window.AndroidHost.authorizeDrive!=='function')return finish(null,'android_google_update');window.AndroidHost.authorizeDrive();return}
   const oauth=window.google?.accounts?.oauth2;if(!oauth)return finish(null,'google_loading');
   oauth.initTokenClient({client_id:CLIENT,scope:SCOPE,include_granted_scopes:false,callback:r=>{if(r?.error||!r?.access_token||!oauth.hasGrantedAllScopes(r,SCOPE))return finish(null,r?.error==='access_denied'?'google_cancelled':'google_auth');finish(r.access_token)},error_callback:e=>finish(null,e?.type==='popup_closed'?'google_cancelled':'google_auth')}).requestAccessToken({prompt:'select_account'});
  }catch(_){finish(null,'google_auth')}}
  if(authReady())start();else preload().then(ok=>ok?start():finish(null,'google_loading'),()=>finish(null,'google_loading'));
 })}
 window.__arevDriveAuthorized=(t,e)=>authPending?.finish(t,e);
 async function drive(q,path,opt={}){check(q);if(!hasToken(q))throw Error('google_auth');const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),120000);let response;try{response=await fetch(path,{...opt,headers:{Authorization:'Bearer '+token,...opt.headers},cache:'no-store',signal:abort.signal})}finally{clearTimeout(timer)}check(q);if(response.status===401){token='';throw Error('google_auth')}if(!response.ok){let reason='';try{reason=(await response.json()).error?.errors?.[0]?.reason||''}catch(_){}throw Error(response.status===404?'not_found':response.status===507||reason==='storageQuotaExceeded'?'storage_full':response.status===412?'claim_busy':'drive_error')}return response}
 const accountTag=async q=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(JSON.stringify(['ArevChat drive v2',q.owner,q.r])))),b=>b.toString(16).padStart(2,'0')).join('');
 const queryProp=(k,v)=>`appProperties has { key='${k}' and value='${v}' }`;
 async function find(q,kind,id){const a=await accountTag(q),rows=[];let page='';do{const filters=['trashed = false',queryProp('arev','backup-v2'),queryProp('account',a),queryProp('kind',kind)];if(id){if(!UUID.test(id))throw Error('corrupt_backup');filters.push(queryProp('id',id))}const params=new URLSearchParams({spaces:'appDataFolder',q:filters.join(' and '),fields:'nextPageToken,files(id,size,createdTime,appProperties)',pageSize:'1000',...(page?{pageToken:page}:{})});const r=await (await drive(q,DRIVE+'/files?'+params)).json();rows.push(...(r.files||[]));page=r.nextPageToken||''}while(page);return rows}
 async function upload(q,id,kind,blob,extra={}){const boundary='arev_'+rand(),meta={name:'arevchat-'+id+'-'+kind,parents:['appDataFolder'],mimeType:'application/octet-stream',appProperties:{arev:'backup-v2',account:await accountTag(q),id,kind,...extra}};const body=new Blob(['--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n',JSON.stringify(meta),'\r\n--'+boundary+'\r\nContent-Type: application/octet-stream\r\n\r\n',blob,'\r\n--'+boundary+'--\r\n']);const r=await (await drive(q,UPLOAD+'/files?uploadType=multipart&fields=id,size,createdTime,appProperties',{method:'POST',headers:{'Content-Type':'multipart/related; boundary='+boundary},body})).json();if(!/^[A-Za-z0-9_-]+$/.test(r.id||'')||Number(r.size)!==blob.size||r.appProperties?.id!==id)throw Error('incomplete');return r}
 async function remove(q,id){try{await drive(q,DRIVE+'/files/'+encodeURIComponent(id),{method:'DELETE'})}catch(e){if(e.message!=='not_found')throw e}}
 async function download(q,id){return new Uint8Array(await (await drive(q,DRIVE+'/files/'+encodeURIComponent(id)+'?alt=media')).arrayBuffer())}
 async function readManifest(q,row){if(!row||row.appProperties?.state!=='ready'||row.appProperties?.account!==await accountTag(q))throw Error('corrupt_backup');const d=JSON.parse(dec.decode(await download(q,row.id)));if(d.version!==2||!UUID.test(d.id)||d.id!==row.appProperties.id||!Number.isSafeInteger(d.bytes)||d.bytes<1||d.parts!==Math.ceil(d.bytes/CHUNK)||!Array.isArray(d.files)||d.files.length!==d.parts||new Set(d.files).size!==d.parts||!d.files.every(x=>typeof x==='string'&&/^[A-Za-z0-9_-]+$/.test(x))||!(/^[a-f0-9]{64}$/.test(d.key||''))||!Number.isSafeInteger(d.savedAt)||!Number.isSafeInteger(d.count)||d.count<0)throw Error('corrupt_backup');return {...d,manifest:row.id}}
 async function latest(q,id){const rows=await find(q,'manifest',id);if(!rows.length)return null;rows.sort((a,b)=>(Date.parse(b.createdTime)||Number(b.appProperties?.created)||0)-(Date.parse(a.createdTime)||Number(a.appProperties?.created)||0)||String(b.id).localeCompare(String(a.id)));return readManifest(q,rows[0])}
 // Only remove this app’s own files for the exact superseded snapshot. Never
 // delete any legacy backup or the current snapshot before a new one is ready.
 async function removeSnapshot(q,id){const manifests=await find(q,'manifest',id);for(const row of manifests)await remove(q,row.id);for(const row of await find(q,'part',id))await remove(q,row.id)}
 function aad(q,id,i,n){return enc.encode(JSON.stringify(['ArevChat complete backup v2',q.owner,q.r,id,i,n]))}
 async function encrypt(q,id,i,n,k,blob){const iv=crypto.getRandomValues(new Uint8Array(12)),ct=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(q,id,i,n)},k,await blob.arrayBuffer());return new Blob([iv,ct],{type:'application/octet-stream'})}
 async function decrypt(q,id,i,n,k,bytes){if(bytes.length<28||bytes.length>CHUNK+28)throw Error('corrupt_backup');return new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12),additionalData:aad(q,id,i,n)},k,bytes.slice(12)))}
 const mime=x=>{const s=String(x||'application/octet-stream').split(';',1)[0].toLowerCase();return /^[a-z0-9.+-]+\/[a-z0-9.+-]+$/.test(s)?s:'application/octet-stream'};
 const safeMid=x=>typeof x==='string'&&/^[A-Za-z0-9_.:-]{1,150}$/.test(x);
 async function media(q,k,m){check(q);const cached=await idbGet(m.mid);if(cached?.size)return cached;
  if(typeof mediaDurableUrl==='function'&&mediaDurableUrl(m.url)){
   const r=await sbFileFetch(m.url);check(q);if(r.ok){const peer=k.split('::').find(u=>u!==q.u)||q.u;const raw=await guardDecryptMedia(new Uint8Array(await r.arrayBuffer()),m,peer);check(q);if(raw?.byteLength)return new Blob([raw],{type:mime(m.mime)})}
  }
  throw Error('missing_media')
 }
 async function archive(q,progress){
  // Freeze the entire retained history, including all references, at button press.
  const s=JSON.parse(JSON.stringify(window.arevHistoryTransfer.collect(q.u)));check(q);
  const found=new Map(),files=[],blobs=[];let total=0;
  const pending=chatIdx().filter(k=>k.split('::').includes(q.u)).some(k=>msgs(k).some(m=>m.from===q.u&&!m.ok&&!m.del&&!m.sch&&m.kind!=='call'&&!m.fav));if(pending)throw Error('pending_messages');
  for(const [k,,ms] of s.rooms)for(const m of ms){
   if(m.del)continue;if(!m.mid){if(['image','photo','video','circle','voice','audio','file'].includes(m.kind))throw Error('missing_media');continue}if(!safeMid(m.mid))throw Error('invalid_media');
   if(!found.has(m.mid)){progress?.('collect',files.length);const b=await media(q,k,m);check(q);total+=b.size;if(!Number.isSafeInteger(total))throw Error('storage_full');found.set(m.mid,files.length);files.push({mid:m.mid,mime:mime(b.type||m.mime),size:b.size,refs:[]});blobs.push(b)}
   files[found.get(m.mid)].refs.push([k,m.id,m.from]);
  }
  const h=enc.encode(JSON.stringify({version:1,owner:q.owner,history:s,files}));if(h.length>0xffffffff)throw Error('storage_full');const size=new Uint8Array(4);new DataView(size.buffer).setUint32(0,h.length);
  return {blob:new Blob([size,h,...blobs]),count:s.rooms.reduce((n,r)=>n+r[2].filter(m=>!m.del).length,0),rooms:s.rooms.length};
 }
 async function decodeArchive(q,blob){
  const n=new DataView(await blob.slice(0,4).arrayBuffer()).getUint32(0);if(n<2||n>blob.size-4)throw Error('corrupt_backup');const h=JSON.parse(dec.decode(await blob.slice(4,4+n).arrayBuffer()));
  const archiveOwner=h.history?.owner,rename=archiveOwner!==q.u;if(h.version!==1||h.owner!==q.owner||h.history?.uid!==q.r||!Array.isArray(h.history.rooms)||!Array.isArray(h.files)||rename&&(!window.AreVOriginalBindings?.active()||!(/^[a-z0-9_]{3,20}$/.test(archiveOwner))))throw Error('wrong_account');
  const refs=new Map();for(const room of h.history.rooms){if(!Array.isArray(room)||!Array.isArray(room[2])||typeof room[0]!=='string'||!room[0].split('::').includes(archiveOwner))throw Error('corrupt_backup');for(const m of room[2])if(!m.del&&m.mid)refs.set(JSON.stringify([room[0],m.id,m.from]),m.mid)}
  let off=4+n;const seen=new Set(),parts=[];for(const f of h.files){if(!safeMid(f.mid)||seen.has(f.mid)||!Number.isSafeInteger(f.size)||f.size<=0||off+f.size>blob.size||!Array.isArray(f.refs)||!f.refs.length)throw Error('corrupt_backup');seen.add(f.mid);for(const r of f.refs){const k=JSON.stringify(r);if(refs.get(k)!==f.mid)throw Error('corrupt_backup');refs.delete(k)}parts.push({f,blob:blob.slice(off,off+f.size,mime(f.mime))});off+=f.size}if(off!==blob.size||refs.size)throw Error('corrupt_backup');if(rename){const kmap=k=>ckey(...k.split('::').map(x=>x===archiveOwner?q.u:x)),nmap=x=>x===archiveOwner?q.u:x;h.history.owner=q.u;delete h.history.account;h.history.rooms=h.history.rooms.map(([k,n,rows,metadata])=>[kmap(k),n,rows.map(m=>{const x={...m,from:nmap(m.from),to:nmap(m.to)};if(x.rp?.n===archiveOwner)x.rp={...x.rp,n:q.u};if(x.rx&&Object.hasOwn(x.rx,archiveOwner)){x.rx={...x.rx,[q.u]:x.rx[archiveOwner]};delete x.rx[archiveOwner]}return x}),metadata?.publicId===q.owner?{...metadata,publicName:q.u}:metadata]);h.history.cutoffs=Object.fromEntries(Object.entries(h.history.cutoffs||{}).map(([k,t])=>[kmap(k),t]));for(const p of parts)p.f.refs=p.f.refs.map(([k,id,from])=>[kmap(k),id,nmap(from)])}return {history:h.history,parts};
 }
 function summary(d){return {id:d.id,savedAt:d.savedAt,bytes:d.bytes,rooms:d.rooms,count:d.count}}
 async function current(){const q=scope();return localRead(q,'last')}
 async function create(progress){const q=scope();if(window.__memStorage)throw Error('local_storage');await authorize(q);
  const pending=await localRead(q,'pending');if(pending&&UUID.test(pending.id)){const done=await latest(q,pending.id);if(done){const info=summary(done);await localWrite(q,'last',info);await localWrite(q,'pending',null);return info}await removeSnapshot(q,pending.id);await localWrite(q,'pending',null)}
  const previous=await latest(q),last=await localRead(q,'last');
  // Prevent a fresh device from replacing the only existing backup without
  // first obtaining that history. The user can restore first, then back up.
  if(previous&&previous.count>0&&last?.id!==previous.id)throw Error('restore_first');
  const archiveData=await archive(q,progress),data=archiveData.blob;check(q);if(previous?.count>0&&!archiveData.count)throw Error('restore_first');
  const parts=Math.ceil(data.size/CHUNK),id=crypto.randomUUID(),secret=rand(),k=await key(secret),files=[],savedAt=Date.now();
  await localWrite(q,'pending',{id});
  try{for(let i=0;i<parts;i++){check(q);progress?.('upload',i,parts);const bytes=await encrypt(q,id,i,parts,k,data.slice(i*CHUNK,(i+1)*CHUNK));const r=await upload(q,id,'part',bytes,{i:String(i)});files.push(r.id)}
   // The random encryption key lives ONLY in the user's private Drive manifest.
   // The account authorizes both the encrypted data and that key, so no recovery code is needed.
   const expected={version:2,id,parts,bytes:data.size,files,key:secret,savedAt,count:archiveData.count,rooms:archiveData.rooms};
   const row=await upload(q,id,'manifest',new Blob([JSON.stringify(expected)]),{state:'ready',created:String(savedAt)});const d=await readManifest(q,row);if(d.id!==id||d.files.join(',')!==files.join(','))throw Error('incomplete');const info=summary(d);await localWrite(q,'last',info);await localWrite(q,'pending',null);
   if(previous&&previous.id!==id)try{await removeSnapshot(q,previous.id)}catch(_){}return info;
  }catch(e){if(live(q)){try{const d=await latest(q,id);if(d){const info=summary(d);await localWrite(q,'last',info);await localWrite(q,'pending',null);return info}await removeSnapshot(q,id);await localWrite(q,'pending',null)}catch(_){}}throw e}
 }
 async function restore(progress){const q=scope();if(window.__memStorage)throw Error('local_storage');await authorize(q,true);
  const d=await latest(q);if(!d){token='';throw Error('no_backup')}const k=await key(d.key),chunks=[];
  for(let i=0;i<d.parts;i++){check(q);progress?.('download',i,d.parts);const encrypted=await download(q,d.files[i]),clear=await decrypt(q,d.id,i,d.parts,k,encrypted);if(clear.length!==Math.min(CHUNK,d.bytes-i*CHUNK))throw Error('corrupt_backup');chunks.push(new Blob([clear]))}
  const {history,parts}=await decodeArchive(q,new Blob(chunks));check(q);let report;const ok=await window.arevHistoryTransfer.apply(q.u,history,r=>report=r);check(q);if(!ok)throw Error('local_storage');
  for(const {f,blob} of parts){for(const [room,id,from] of f.refs){check(q);const m=msgs(room).find(x=>x.id===id&&x.from===from&&!x.del);if(!m||!safeMid(m.mid))throw Error('incomplete_restore');await idbPut(m.mid,blob);if((await idbGet(m.mid))?.size!==blob.size)throw Error('local_storage')}}
  for(const [room,,ms] of history.rooms)for(const m of ms){if(!m.del&&!msgs(room).some(x=>x.id===m.id&&x.from===m.from))throw Error('incomplete_restore')}
  // Keep the complete Drive copy available for another device or another restore.
  await localWrite(q,'last',summary(d));return {rooms:report?.rooms||0,files:parts.length,savedAt:d.savedAt};
 }
 // Keep the original complete chat/media archive codec; Vivo supplies its verified account key.
 async function exportOriginal(user,progress){const q=scope();if(q.owner!==user||!window.AreVOriginalBindings?.active())throw Error('verified_device_required');return archive(q,progress)}
 async function importOriginal(user,blob){const q=scope();if(q.owner!==user||!window.AreVOriginalBindings?.active())throw Error('wrong_account');const {history,parts}=await decodeArchive(q,blob);check(q);let report;const ok=await window.arevHistoryTransfer.apply(q.u,history,r=>report=r);check(q);if(!ok)throw Error('local_storage');for(const {f,blob:data} of parts)for(const [room,id,from] of f.refs){check(q);const m=msgs(room).find(x=>x.id===id&&x.from===from&&!x.del);if(!m||!safeMid(m.mid))throw Error('incomplete_restore');await idbPut(m.mid,data);if((await idbGet(m.mid))?.size!==data.size)throw Error('local_storage')}for(const [room,,ms] of history.rooms)for(const m of ms)if(!m.del&&!msgs(room).some(x=>x.id===m.id&&x.from===m.from))throw Error('incomplete_restore');return {rooms:report?.rooms||0,files:parts.length,count:history.rooms.reduce((n,r)=>n+r[2].filter(m=>!m.del).length,0)}}
 window.AreVOriginalArchive=Object.freeze({export:exportOriginal,import:importOriginal});
 window.arevBackup=Object.freeze({create,restore,current,preload,authReady});
 // Download the official SDK asynchronously while the messenger starts.
 // No account selection or access request is made until the user taps.
 // Load Google authorization only when a user opens an explicit backup or restore action.
})();
