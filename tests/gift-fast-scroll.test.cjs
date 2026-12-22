'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
for(const path of ['index.html','android/app/src/main/assets/www/index.html']){
 const html=fs.readFileSync(path,'utf8');
 assert.match(html,/layer\.addEventListener\('touchmove',handleOrbitTouchMove,\{passive:false\}\)/);
 assert.doesNotMatch(html,/else if\(!e.isIntersecting\)\{if\(slot\?\.firstElementChild\)slot\.replaceChildren/);
 const start=html.indexOf('const agWindowMeta=new Map();'),end=html.indexOf("document.addEventListener('keydown',e=>{if((e.key===' '",start);
 const handlers={},timers=new Map(),frames=new Map();let id=0,now=0,top=0,created=0,removed=0,applied=0;
 const classes=new Set();
 const root={isConnected:true,clientTop:0,clientHeight:500,scrollTop:0,matches:()=>true,classList:{add(x){classes.add(x)},remove(x){classes.delete(x)},contains(x){return classes.has(x)}},getBoundingClientRect:()=>({top:0,bottom:500})};
 const grid={clientWidth:400,style:{},isConnected:true,getBoundingClientRect:()=>({width:400,top:-top,bottom:9000-top}),insertBefore(row){row.parent=grid}};
 const rowTarget={closest(sel){return sel==='.agVLine'?grid.__agWindow.rows.get(Math.floor(top/101)):root}};
 const card=()=>{const flags=new Set();return{hasAttribute:k=>flags.has(k),toggleAttribute(k,v){if(v)flags.add(k);else flags.delete(k)}}};
 const document={hidden:false,activeElement:null,addEventListener(n,f){(handlers[n]??=[]).push(f)},createElement(){created++;return{style:{},children:Array.from({length:4},card),contains:()=>false,remove(){removed++},closest:()=>grid}}};
 const ctx=vm.createContext({document,window:{},innerHeight:500,performance:{now:()=>now},setTimeout:(fn,delay)=>{timers.set(++id,{fn,at:now+delay});return id},clearTimeout:id=>timers.delete(id),requestAnimationFrame:fn=>{frames.set(++id,fn);return id},cancelAnimationFrame:id=>frames.delete(id),ALL:{g:{}},pcard:()=>'<div/>',esc:x=>x,nm:()=>'gift',EYE:'',root,grid});
 vm.runInContext(html.slice(start,end),ctx);
 function invoke(code){return vm.runInContext(code,ctx)}
 function event(n,x){for(const fn of handlers[n]||[])fn(x)}
 function advance(ms){now+=ms;for(const [i,t] of [...timers])if(t.at<=now){timers.delete(i);t.fn()}}
 function draw(){for(const [i,f] of [...frames]){frames.delete(i);f(now)}}
 function scroll(v){top=root.scrollTop=v;event('scroll',{target:root});draw()}
 function touch(n){event(n,{target:rowTarget,changedTouches:[{identifier:1}]})}
 function mount(n){grid.__agWindow={el:root,meta:{list:Array.from({length:n},(_,i)=>({id:i,k:'g'})),attrFn:()=>'',pin:''},rows:new Map(),width:0,h:0};invoke('agActiveGrids.add(grid);drawProfileWindows()')}
 mount(48);const stable=[...grid.__agWindow.rows.values()];assert.equal(stable.length,12);
 scroll(700);scroll(0);assert.equal(created,12);assert.equal(removed,0);assert.deepEqual([...grid.__agWindow.rows.values()],stable);
 touch('touchstart');assert.equal(classes.has('gift-swipe'),true);
 invoke('waitForProfileIdle(root,()=>{root.didRefresh=true})');
 advance(500);assert.equal(root.didRefresh,undefined,'never refresh while a finger is held');
 touch('touchend');advance(160);touch('touchstart');scroll(650);advance(200);scroll(120);advance(500);
 assert.equal(root.didRefresh,undefined,'the second opposing swipe must not be interrupted');
 touch('touchend');advance(301);assert.equal(root.didRefresh,true);assert.equal(classes.has('gift-swipe'),false);
 // A huge collection keeps virtualisation but never destroys the row touched during a reversal.
 top=root.scrollTop=0;mount(400);const row=grid.__agWindow.rows.get(0);touch('touchstart');scroll(6000);assert.equal(grid.__agWindow.rows.get(0),row);scroll(0);assert.equal(grid.__agWindow.rows.get(0),row);touch('touchend');advance(301);
 console.log('PASS '+path+': stable cards, rapid reversals, deferred profile refresh and large-collection touch row');
}
