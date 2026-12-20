'use strict';
// Encrypted one-code and linked-device account state. Never accept state for
// another server UUID or registration; no account secrets or device settings.
(()=>{
 const fields=['nick','bio','avatar','bd','loc'];
 const prefs=['aGC','aR','aTk','aT','aGm','psAl','psArch','psArchHide','psPinC','psMute','psBlk','psPriv'];
 const id=/^[A-Za-z0-9_.:-]{1,150}$/,device=/^d[a-z0-9]{8,40}$/,uuid=/^[0-9a-f-]{36}$/i;
 const json=x=>JSON.stringify(x),clone=x=>JSON.parse(json(x));
 const has=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
 const scope=owner=>{
  const a=users()[owner];return owner===me&&a&&!a.peer&&a.ruid&&uuid.test(a.publicId||'')?[owner,String(a.ruid),String(a.publicId).toLowerCase()]:null
 };
 const key=q=>'arevAccountData/v1/'+json(q);
 const read=(k,f)=>{try{return JSON.parse(localStorage.getItem(k))??f}catch(_){return f}};
 function state(q){const o=read(key(q),{});return o&&o.entries&&typeof o.entries==='object'?o:{entries:{},clock:0}}
 const cmp=(a,b)=>a.t-b.t||a.d.localeCompare(b.d);
 function valid(k,v){
  if(k.startsWith('g:'))return id.test(k.slice(2))&&(v===null||!!v&&typeof v==='object'&&v.id===k.slice(2)&&/^[A-Za-z0-9_-]{1,40}$/.test(v.k||'')&&json(v).length<=6000);
  if(k.startsWith('p:'))return fields.includes(k.slice(2))&&(v===null||typeof v==='string'&&v.length<350000);
  if(k.startsWith('s:'))return prefs.includes(k.slice(2))&&(v===null||typeof v==='string'&&v.length<350000);
  if(k.startsWith('a:'))return id.test(k.slice(2))&&v===1;
  return false
 }
 function local(q){
  const [u]=q,a=users()[u],o={};
  for(const f of fields)if(typeof a[f]==='string'&&a[f]!=='')o['p:'+f]=a[f];
  for(const f of prefs){const v=localStorage.getItem(f+'_'+u);if(v!==null)o['s:'+f]=v}
  const gifts=read('aG_'+u,[]);if(Array.isArray(gifts))for(const g of gifts)if(g&&valid('g:'+g.id,g))o['g:'+g.id]=g;
  try{for(const [k,v] of Object.entries(ADS.gr||{}))if(v===1&&k.endsWith(':'+u)&&valid('a:'+k,1))o['a:'+k]=1}catch(_){}
  return o
 }
 function capture(owner){
  const q=scope(owner);if(!q)return null;
  const s=state(q),o=local(q),d=devId();
  for(const k of new Set([...Object.keys(o),...Object.keys(s.entries)])){
   const old=s.entries[k],v=has(o,k)?o[k]:null;
   if(!valid(k,v)||old&&json(old.v)===json(v)||!old&&v===null)continue;
   // Legacy values have no operation timestamps. Existing nonempty inventory
   // can be rescued from either device, but missing legacy data isn't a delete.
   const t=old||s.initialized?Math.max(Date.now(),s.clock+1):0;
   s.clock=Math.max(s.clock,t);s.entries[k]={v:clone(v),t,d};
  }
  s.initialized=true;localStorage.setItem(key(q),json(s));return {v:1,q,entries:s.entries}
 }
 function apply(owner,snapshot){
  const q=scope(owner);if(!q||snapshot?.v!==1||json(snapshot.q)!==json(q)||!snapshot.entries||typeof snapshot.entries!=='object')return false;
  // Observe local changes before merging, even if the device was offline.
  capture(owner);const s=state(q);let changed=false;
  for(const [k,e] of Object.entries(snapshot.entries).slice(0,4000)){
   if(!e||!Number.isSafeInteger(e.t)||e.t<0||e.t>Date.now()+300000||!device.test(e.d||'')||!valid(k,e.v))continue;
   const old=s.entries[k];
   if(old&&k.startsWith('g:')&&old.v===null&&e.v!==null)continue;
   if(old&&!(k.startsWith('g:')&&e.v===null&&old.v!==null)&&cmp(e,old)<=0)continue;
   s.entries[k]=clone(e);s.clock=Math.max(s.clock,e.t);changed=true
  }
  if(!changed)return true;
  const db=users(),a=db[owner],gifts=[];
  for(const [k,e] of Object.entries(s.entries)){
   if(k.startsWith('g:')){if(e.v!==null)gifts.push(e.v);continue}
   if(k.startsWith('p:')){if(e.v===null)delete a[k.slice(2)];else a[k.slice(2)]=e.v;continue}
   if(k.startsWith('s:')){const sk=k.slice(2)+'_'+owner;if(e.v===null)localStorage.removeItem(sk);else localStorage.setItem(sk,e.v);continue}
   if(k.startsWith('a:'))try{ADS.gr=ADS.gr||{};ADS.gr[k.slice(2)]=1}catch(_){}
  }
  // A delete is a persistent tombstone, not an empty-inventory overwrite.
  gifts.sort((a,b)=>(Number(b.t)||0)-(Number(a.t)||0)||String(a.id).localeCompare(String(b.id)));
  if(Object.keys(s.entries).some(k=>k.startsWith('g:'))){localStorage.setItem('aG_'+owner,json(gifts.slice(0,300)));localStorage.setItem('aGv_'+owner,'3')}
  saveUsers(db);try{adSave()}catch(_){}
  localStorage.setItem(key(q),json(s));
  try{updateMeAv();if(view==='profile'||view==='settings'||view==='chats')render();pubHello()}catch(_){}
  return true
 }
 window.arevAccountData=Object.freeze({capture,apply});
})();
