'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
for(const path of ['index.html','android/app/src/main/assets/www/index.html']){
 const html=fs.readFileSync(path,'utf8');
 assert.match(html,/\.agBackdrop \.agbb\{pointer-events:auto;touch-action:auto/);
 assert.match(html,/\.aggrid,\.aggrid \.agc,\.aggrid \.agit\{touch-action:pan-y\}/);
 const code=html.slice(html.indexOf('function orbitGhostPosition('),html.indexOf('function softProfile()'));
 const listeners={},opened=[],frames=new Map();let now=0,id=0,ghosts=0;
 function elem(){const classes=new Set();return{style:{},isConnected:true,closest:()=>bubble,getBoundingClientRect:()=>({width:50,height:50,left:80,top:80,right:130,bottom:130}),classList:{add(x){classes.add(x)},remove(x){classes.delete(x)},contains(x){return classes.has(x)}},removeAttribute(){},setAttribute(){},cloneNode(){return elem()},remove(){ghosts--},setPointerCapture(){},hasPointerCapture(){return false}}}
 const bubble=elem();
 const doc={hidden:false,body:{appendChild(){ghosts++}},addEventListener(n,f){(listeners[n]??=[]).push(f)},querySelector:()=>null};
 const ctx=vm.createContext({document:doc,window:{addEventListener(){}},addEventListener(){},performance:{now:()=>now},openOrbitGift:b=>opened.push(b),orbitDrag:null,requestAnimationFrame:f=>{frames.set(++id,f);return id},cancelAnimationFrame:i=>frames.delete(i),matchMedia:()=>({matches:false}),innerWidth:400,innerHeight:800});
 vm.runInContext(code,ctx);
 const point=(x,y)=>({identifier:1,clientX:x,clientY:y});
 function event(n,x,y,cancelable=true){const t=point(x,y),e={target:bubble,touches:n==='touchend'?[]:[t],changedTouches:[t],cancelable,pointerType:'touch',pointerId:1,isPrimary:true,button:0,clientX:x,clientY:y,preventDefault(){this.prevented=true},stopPropagation(){}};for(const f of listeners[n]||[])f(e);if(n==='touchmove')ctx.handleOrbitTouchMove(e);return e}
 function flush(){for(const [i,f] of [...frames]){frames.delete(i);f(now+500)}}
 // Touch pointerdown is not captured, so the browser can start even a vertical scroll over a bubble.
 assert.equal(event('pointerdown',105,105).prevented,undefined);
 event('touchstart',105,105);now+=30;assert.equal(event('touchmove',105,155).prevented,undefined);event('touchend',105,155);assert.equal(opened.length,0);assert.equal(ghosts,0);
 // Both directions scroll, as does a diagonal gesture.
 event('touchstart',105,155);now+=30;assert.equal(event('touchmove',99,105).prevented,undefined);event('touchend',99,105);assert.equal(opened.length,0);
 // Stationary tap opens exactly one gift.
 event('touchstart',105,105);now+=65;assert.equal(event('touchend',105,105).prevented,true);assert.equal(opened.length,1);
 // Hold then drag freely; release and animation remove the floating copy.
 event('touchstart',105,105);now+=300;assert.equal(event('touchmove',105,160).prevented,true);assert.equal(ghosts,1);assert.equal(event('touchmove',170,130).prevented,true);event('touchend',170,130);flush();assert.equal(ghosts,0);assert.equal(opened.length,1);assert.equal(bubble.classList.contains('agBubbleHeld'),false);
 // If the browser already owns a scroll, never cancel or start a drag.
 event('touchstart',105,105);now+=300;assert.equal(event('touchmove',105,190,false).prevented,undefined);event('touchend',105,190);assert.equal(ghosts,0);
 console.log('PASS '+path+': normal vertical swipes, taps, hold-drag-release, browser-owned scroll');
}
