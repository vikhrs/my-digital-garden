'use strict';
// Complete encrypted snapshots in each user’s private Google Drive appDataFolder.
(()=>{
 const CHUNK=4194304,AL='ABCDEFGHJKLMNPQRSTUVWXYZ23456789',enc=new TextEncoder(),dec=new TextDecoder('utf-8',{fatal:true});
 const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
 const rand=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
 const normalize=c=>String(c||'').normalize('NFKC').toUpperCase().replace(/[^A-Z0-9]/g,'');
 const valid=c=>c.length===32&&[...c].every(x=>AL.includes(x));
 const proof=async c=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode('ArevChat backup proof v1:'+c))),b=>b.toString(16).padStart(2,'0')).join('');
 const key=async c=>crypto.subtle.importKey('raw',await crypto.subtle.digest('SHA-256',enc.encode('ArevChat backup encryption v1:'+c)),'AES-GCM',false,['encrypt','decrypt']);
 const scope=()=>{const a=users()[me];if(!me||!a?.ruid||!UUID.test(a.publicId||''))throw Error('verified_device_required');return {u:me,r:String(a.ruid),owner:a.publicId.toLowerCase()}};
 const live=q=>me===q.u&&String(users()[q.u]?.ruid||'')===q.r&&String(users()[q.u]?.publicId||'').toLowerCase()===q.owner;
 const check=q=>{if(!live(q))throw Error('account_changed')};
 const slot=(q,n)=>'arev-full-backup/v1/'+JSON.stringify([q.owner,q.r,n]);
 async function localRead(q,n){if(!DEVK)DEVK=await devKey();const row=await guardRead(slot(q,n));if(!row)return null;const p=await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64u(row.iv),additionalData:enc.encode(slot(q,n))},DEVK,unb64u(row.ct));check(q);return JSON.parse(dec.decode(p))}
 async function localWrite(q,n,v){if(!DEVK)DEVK=await devKey();check(q);if(v==null)return guardWrite(slot(q,n),null);const iv=crypto.getRandomValues(new Uint8Array(12));const ct=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(slot(q,n))},DEVK,enc.encode(JSON.stringify(v)));check(q);await guardWrite(slot(q,n),{iv:b64u(iv),ct:b64u(new Uint8Array(ct))})}
 const CLIENT='668784159384-2i05oa7plm5mmkoed8qu2ho0jnohq0q9.apps.googleusercontent.com',SCOPE='https://www.googleapis.com/auth/drive.appdata',DRIVE='https://www.googleapis.com/drive/v3',UPLOAD='https://www.googleapis.com/upload/drive/v3';
 let token='',expires=0,tokenOwner='',authPending=null;
 const hasToken=q=>token&&tokenOwner===q.owner&&Date.now()<expires;
 function preload(){if(window.AndroidHost||window.google?.accounts?.oauth2||document.getElementById?.('arevGoogleAuth'))return;const s=document.createElement('script');s.id='arevGoogleAuth';s.src='https://accounts.google.com/gsi/client';s.async=true;document.head.appendChild(s)}
 // This must run synchronously in the click handler, before any async disk work.
 function authorize(q){check(q);if(hasToken(q))return Promise.resolve();if(authPending)return Promise.reject(Error('google_busy'));return new Promise((resolve,reject)=>{
  const finish=(t,e)=>{if(!authPending)return;clearTimeout(authPending.timer);authPending=null;if(!t||!live(q)){reject(Error(e||'google_auth'));return}token=t;tokenOwner=q.owner;expires=Date.now()+45*60*1000;resolve()};
  authPending={finish,timer:setTimeout(()=>finish(null,'google_auth'),180000)};
  try{if(window.AndroidHost){if(typeof window.AndroidHost.authorizeDrive!=='function')return finish(null,'android_google_update');window.AndroidHost.authorizeDrive();return}
   const oauth=window.google?.accounts?.oauth2;if(!oauth){preload();return finish(null,'google_loading')}
   oauth.initTokenClient({client_id:CLIENT,scope:SCOPE,include_granted_scopes:false,callback:r=>{if(r?.error||!r?.access_token||!oauth.hasGrantedAllScopes(r,SCOPE))return finish(null,'google_auth');finish(r.access_token)},error_callback:()=>finish(null,'google_auth')}).requestAccessToken({prompt:'select_account'});
  }catch(_){finish(null,'google_auth')}
 })}
 window.__arevDriveAuthorized=(t,e)=>authPending?.finish(t,e);
 async function drive(q,path,opt={}){check(q);if(!hasToken(q))throw Error('google_auth');const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),120000);let response;try{response=await fetch(path,{...opt,headers:{Authorization:'Bearer '+token,...opt.headers},cache:'no-store',signal:abort.signal})}finally{clearTimeout(timer)}check(q);if(response.status===401){token='';throw Error('google_auth')}if(!response.ok){let reason='';try{reason=(await response.json()).error?.errors?.[0]?.reason||''}catch(_){}throw Error(response.status===404?'invalid_code':response.status===507||reason==='storageQuotaExceeded'?'storage_full':response.status===412?'claim_busy':'drive_error')}return response}
 const accountTag=async q=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(JSON.stringify(['ArevChat drive v1',q.owner,q.r])))),b=>b.toString(16).padStart(2,'0')).join('');
 const queryProp=(k,v)=>`appProperties has { key='${k}' and value='${v}' }`;
 async function find(q,p,kind){const a=await accountTag(q),rows=[];let page='';do{const params=new URLSearchParams({spaces:'appDataFolder',q:['trashed = false',queryProp('arev', 'backup-v1'),queryProp('account',a),queryProp('proof',p),queryProp('kind',kind)].join(' and '),fields:'nextPageToken,files(id,size,appProperties)',pageSize:'1000',...(page?{pageToken:page}:{})});const r=await (await drive(q,DRIVE+'/files?'+params)).json();rows.push(...(r.files||[]));page=r.nextPageToken||''}while(page);return rows}
 async function upload(q,p,id,kind,blob,extra={}){const boundary='arev_'+rand(),meta={name:'arevchat-'+id+'-'+kind,parents:['appDataFolder'],mimeType:'application/octet-stream',appProperties:{arev:'backup-v1',account:await accountTag(q),proof:p,id,kind,...extra}};const body=new Blob(['--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n',JSON.stringify(meta),'\r\n--'+boundary+'\r\nContent-Type: application/octet-stream\r\n\r\n',blob,'\r\n--'+boundary+'--\r\n']);const r=await (await drive(q,UPLOAD+'/files?uploadType=multipart&fields=id,size,appProperties',{method:'POST',headers:{'Content-Type':'multipart/related; boundary='+boundary},body})).json();if(!/^[A-Za-z0-9_-]+$/.test(r.id||'')||Number(r.size)!==blob.size||r.appProperties?.id!==id)throw Error('incomplete');return r}
 async function remove(q,id){try{await drive(q,DRIVE+'/files/'+encodeURIComponent(id),{method:'DELETE'})}catch(e){if(e.message!=='invalid_code')throw e}}
 async function download(q,id){return new Uint8Array(await (await drive(q,DRIVE+'/files/'+encodeURIComponent(id)+'?alt=media')).arrayBuffer())}
 async function manifest(q,p){const rows=await find(q,p,'manifest');if(!rows.length)return null;if(rows.length!==1)throw Error('corrupt_backup');const row=rows[0];if(row.appProperties?.state!=='ready')throw Error('used_code');const d=JSON.parse(dec.decode(await download(q,row.id)));if(!UUID.test(d.id)||d.id!==row.appProperties.id||!Number.isSafeInteger(d.bytes)||d.bytes<1||d.parts!==Math.ceil(d.bytes/CHUNK)||!Array.isArray(d.files)||d.files.length!==d.parts||new Set(d.files).size!==d.parts||!d.files.every(x=>typeof x==='string'&&/^[A-Za-z0-9_-]+$/.test(x)))throw Error('corrupt_backup');return {...d,manifest:row.id}}
 function aad(q,id,i,n){return enc.encode(JSON.stringify(['ArevChat complete backup v1',q.owner,q.r,id,i,n]))}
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
  return new Blob([size,h,...blobs]);
 }
 async function decodeArchive(q,blob){
  const n=new DataView(await blob.slice(0,4).arrayBuffer()).getUint32(0);if(n<2||n>blob.size-4)throw Error('corrupt_backup');const h=JSON.parse(dec.decode(await blob.slice(4,4+n).arrayBuffer()));
  if(h.version!==1||h.owner!==q.owner||h.history?.owner!==q.u||h.history?.uid!==q.r||!Array.isArray(h.history.rooms)||!Array.isArray(h.files))throw Error('wrong_account');
  const refs=new Map();for(const room of h.history.rooms){if(!Array.isArray(room)||!Array.isArray(room[2])||typeof room[0]!=='string'||!room[0].split('::').includes(q.u))throw Error('corrupt_backup');for(const m of room[2])if(!m.del&&m.mid)refs.set(JSON.stringify([room[0],m.id,m.from]),m.mid)}
  let off=4+n;const seen=new Set(),parts=[];for(const f of h.files){if(!safeMid(f.mid)||seen.has(f.mid)||!Number.isSafeInteger(f.size)||f.size<=0||off+f.size>blob.size||!Array.isArray(f.refs)||!f.refs.length)throw Error('corrupt_backup');seen.add(f.mid);for(const r of f.refs){const k=JSON.stringify(r);if(refs.get(k)!==f.mid)throw Error('corrupt_backup');refs.delete(k)}parts.push({f,blob:blob.slice(off,off+f.size,mime(f.mime))});off+=f.size}if(off!==blob.size||refs.size)throw Error('corrupt_backup');return {history:h.history,parts};
 }
 async function current(){const q=scope(),b=await localRead(q,'issued');if(!b||b.state!=='ready'||!valid(b.code))return null;if(!hasToken(q))return {...b,state:'unverified'};const d=await manifest(q,await proof(b.code));if(!d){await localWrite(q,'issued',null);return null}return b}
 async function create(progress){const q=scope();if(window.__memStorage)throw Error('local_storage');await authorize(q);const old=await localRead(q,'issued');if(old&&valid(old.code)){const p=await proof(old.code),d=await manifest(q,p);if(d){const issued={...old,id:d.id,state:'ready',bytes:d.bytes};await localWrite(q,'issued',issued);return issued}if(old.state==='pending'){for(const f of await find(q,p,'part'))await remove(q,f.id)}await localWrite(q,'issued',null)}
  const data=await archive(q,progress);check(q);const parts=Math.ceil(data.size/CHUNK),id=crypto.randomUUID(),code=Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>AL[x%32]).join(''),p=await proof(code),k=await key(code),files=[];
  await localWrite(q,'issued',{code,id,state:'pending'});
  try{for(let i=0;i<parts;i++){check(q);progress?.('upload',i,parts);const bytes=await encrypt(q,id,i,parts,k,data.slice(i*CHUNK,(i+1)*CHUNK));const r=await upload(q,p,id,'part',bytes,{i:String(i)});files.push(r.id)}
   // Publish a manifest only once ALL encrypted bytes were acknowledged by Drive.
   const expected={id,parts,bytes:data.size,files};await upload(q,p,id,'manifest',new Blob([JSON.stringify(expected)]),{state:'ready'});const d=await manifest(q,p);if(!d||d.id!==id||d.files.join(',')!==files.join(','))throw Error('incomplete');const issued={code,id,state:'ready',bytes:data.size};await localWrite(q,'issued',issued);return issued;
  }catch(e){if(live(q)){try{const d=await manifest(q,p);if(d){const b={code,id,state:'ready',bytes:d.bytes};await localWrite(q,'issued',b);return b}for(const f of await find(q,p,'part'))await remove(q,f.id);await localWrite(q,'issued',null)}catch(_){}}throw e}
 }
 async function consume(q,d){await remove(q,d.manifest);for(const id of d.files)await remove(q,id)}
 async function restore(code,progress){const q=scope();code=normalize(code);if(!valid(code))throw Error('invalid_code');if(window.__memStorage)throw Error('local_storage');await authorize(q);const p=await proof(code),k=await key(code);let job=await localRead(q,'restore').catch(()=>null);if(job?.proof===p&&job.applied){await consume(q,job.data);await localWrite(q,'restore',null);return job.result}
  const d=await manifest(q,p);if(!d){token='';throw Error('invalid_code')}const chunks=[];
  for(let i=0;i<d.parts;i++){check(q);progress?.('download',i,d.parts);const encrypted=await download(q,d.files[i]),clear=await decrypt(q,d.id,i,d.parts,k,encrypted);if(clear.length!==Math.min(CHUNK,d.bytes-i*CHUNK))throw Error('corrupt_backup');chunks.push(new Blob([clear]))}
  const {history,parts}=await decodeArchive(q,new Blob(chunks));check(q);let report;const ok=await window.arevHistoryTransfer.apply(q.u,history,r=>report=r);check(q);if(!ok)throw Error('local_storage');
  for(const {f,blob} of parts){for(const [room,id,from] of f.refs){check(q);const m=msgs(room).find(x=>x.id===id&&x.from===from&&!x.del);if(!m||!safeMid(m.mid))throw Error('incomplete_restore');await idbPut(m.mid,blob);if((await idbGet(m.mid))?.size!==blob.size)throw Error('local_storage')}}
  for(const [room,,ms] of history.rooms)for(const m of ms){if(!m.del&&!msgs(room).some(x=>x.id===m.id&&x.from===m.from))throw Error('incomplete_restore')}
  job={proof:p,applied:true,data:d,result:{rooms:report?.rooms||0,files:parts.length}};await localWrite(q,'restore',job);await consume(q,d);await localWrite(q,'restore',null);return job.result;
 }
 window.arevBackup=Object.freeze({create,restore,current,valid,normalize,preload});
})();
