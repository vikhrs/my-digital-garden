/* Browser push only: VAPID from the owner-operated Vivo server, no Supabase relay. */
'use strict';
(function(root){
 function decode(x){if(typeof x!=='string'||!/^[A-Za-z0-9_-]+$/.test(x))throw Error('Invalid VAPID public key');return Uint8Array.from(atob(x.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0))}
 function equal(a,b){return a&&b&&a.length===b.length&&a.every((x,i)=>x===b[i])}
 async function enable(transport){if(!transport||typeof Notification==='undefined'||Notification.permission!=='granted'||!navigator.serviceWorker||!('PushManager' in root))throw Error('Browser notifications unavailable');const k=decode((await transport.request('/v6/push/key')).publicKey);if(k.length!==65||k[0]!==4)throw Error('Invalid VAPID public key');const reg=await Promise.race([navigator.serviceWorker.ready,new Promise((_,no)=>setTimeout(()=>no(Error('Notification service is not ready')),8000))]);let sub=await reg.pushManager.getSubscription();if(sub&&!equal(new Uint8Array(sub.options.applicationServerKey||[]),k)){await sub.unsubscribe();sub=null}if(!sub)sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:k});await transport.request('/v6/push/subscribe',{subscription:sub.toJSON()});return true}
 async function disable(transport){if(!transport)return;try{await transport.request('/v6/push/unsubscribe',{})}finally{const reg=await navigator.serviceWorker?.getRegistration('./');const sub=await reg?.pushManager.getSubscription();await sub?.unsubscribe()}}
 root.AreVOriginalPush=Object.freeze({enable,disable});
})(globalThis);
