(function (root) {
  "use strict";
  let opening;
  function db() {
    if (!opening) opening = new Promise((resolve,reject) => {
      const req=indexedDB.open("arev-web-call-binding",1);
      req.onupgradeneeded=()=>req.result.createObjectStore("settings");
      req.onsuccess=()=>resolve(req.result);
      req.onerror=()=>reject(req.error);
    }).catch(e=>{opening=null;throw e});
    return opening;
  }
  async function access(value,write) {
    const tx=(await db()).transaction("settings",write?"readwrite":"readonly");
    const store=tx.objectStore("settings");
    const req=write?(value?store.put(value,"active"):store.delete("active")):store.get("active");
    return new Promise((resolve,reject)=>{
      tx.oncomplete=()=>resolve(req.result);
      tx.onerror=tx.onabort=()=>reject(tx.error);
    });
  }
  root.ArevWebBinding=Object.freeze({read:()=>access(null,false),write:v=>access(v,true)});
})(globalThis);
