const assert=require("node:assert/strict");
const {readFileSync}=require("node:fs");
const {join}=require("node:path");
const vm=require("node:vm");
const {IDBFactory}=require("fake-indexeddb");
const base="https://vikhrs.github.io/my-digital-garden/";
const listeners={},notices=[],windows=[];
const persist=new IDBFactory();
let opened="",foreground=null;
const scope={location:{href:base+"web-call-push/sw.js"}, navigator:{language:"ru"}, indexedDB:persist, URL, Date, console,
  addEventListener:(type,fn)=>listeners[type]=fn,
  firebase:{initializeApp(){},messaging:()=>({onBackgroundMessage(){}})},
  clients:{
    matchAll:async()=>windows,
    openWindow:async u=>{opened=u}
  },
  registration:{
    getNotifications:async o=>notices.filter(n=>!n.closed&&(!o?.tag||n.tag===o.tag)),
    showNotification:async (title,opts)=>{notices.push({...opts,title,close(){this.closed=true}})}
  }
};
scope.self=scope;
const ctx=vm.createContext(scope);
scope.importScripts=(...paths)=>{
  for(const p of paths)if(p.startsWith("./"))vm.runInContext(readFileSync(join(__dirname,p),"utf8"),ctx,{filename:p});
};
vm.runInContext(readFileSync(join(__dirname,"sw.js"),"utf8"),ctx,{filename:"sw.js"});
const bind={binding:"browser-identifier",owner:"verified-user",expires:Date.now()+86400000,lang:"ru"};
const push=async(type,cid,extra={})=>{
  let done,stopped=false;
  listeners.push({
    data:{json:()=>({data:{type,cid,scope:"arev-web-call-v1",from:"tester",ts:String(Date.now()),binding:bind.binding,recipient:bind.owner,...extra}})},
    waitUntil:p=>done=p,
    stopImmediatePropagation:()=>stopped=true
  });
  assert.ok(stopped);await done;
};
(async()=>{
  await scope.ArevWebBinding.write(bind);
  await push("call","wrong-account",{recipient:"not-this-user"});
  assert.equal(notices.length,0);
  windows.push({url:"https://vikhrs.github.io/unrelated/",visibilityState:"visible"});
  await push("call","one");
  assert.equal(notices[0].title,"Входящий звонок");
  await push("call","one");assert.equal(notices.length,1);
  await push("missed","one");assert.equal(notices[0].closed,true);assert.equal(notices[1].title,"Пропущенный звонок");
  await push("call","one");assert.equal(notices.length,2);
  let wait;
  listeners.notificationclick({notification:notices[1],stopImmediatePropagation(){},waitUntil:p=>wait=p});
  await wait;assert.ok(opened.startsWith(base+"#webcall="));assert.ok(opened.includes("missed"));
  windows.push({url:base,visibilityState:"visible",postMessage:d=>foreground=d});
  await push("call","two");assert.equal(notices.length,2);assert.equal(foreground.recipient,bind.owner);
  windows.pop();
  await push("call","three");await push("answered","three");
  assert.equal(notices.at(-1).closed,true);assert.equal(notices.length,3);
  await scope.ArevWebBinding.write(null);
  await push("missed","four");assert.equal(notices.length,3);
  console.log("PASS worker notification replacement, stale/duplicate/wrong account, closed-tab click, visibility and logout");
})().catch(e=>{console.error(e);process.exitCode=1});
