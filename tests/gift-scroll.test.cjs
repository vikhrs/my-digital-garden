'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
for(const path of ['index.html','android/app/src/main/assets/www/index.html']){
 const html=fs.readFileSync(path,'utf8');
 assert.match(html,/\.agBackdrop \.agbb\{pointer-events:auto;touch-action:none/);
 assert.match(html,/\.agOrbitHost>\.agBackdrop\{z-index:2!important;clip-path:none;overflow:clip\}/);
 assert.match(html,/\.aggrid,\.aggrid \.agc,\.aggrid \.agit\{touch-action:pan-y\}/);
 const code=html.slice(html.indexOf('function orbitGhostPosition('),html.indexOf('function softProfile()'));
 const listeners={},opened=[],frames=new Map();let now=0,id=0,ghosts=0;
 function elem(){const classes=new Set();return{style:{},isConnected:true,closest:()=>bubble,getBoundingClientRect:()=>({width:50,height:50,left:80,top:80,right:130,bottom:130}),classList:{add(x){classes.add(x)},remove(x){classes.delete(x)},contains(x){return classes.has(x)}},removeAttribute(){},setAttribute(){},cloneNode(){return elem()},remove(){ghosts--},setPointerCapture(){},hasPointerCapture(){return false}}}
 const bubble=elem();
 const doc={hidden:false,body:{appendChild(){ghosts++}},addEventListener(n,f){(listeners[n]??=[]).push(f)},querySelector:()=>null};
 const ctx=vm.createContext({document:doc,window:{addEventListener(){}},addEventListener(){},performance:{now:()=>now},openOrbitGift:b=>opened.push(b),orbitDrag:null,requestAnimationFrame:f=>{frames.set(++id,f);return id},cancelAnimationFrame:i=>frames.delete(i),matchMedia:()=>({matches:false}),innerWidth:400,innerHeight:800});
 vm.runInContext(code,ctx);
 const point=(x,y)=>({identifier:1,clientX:x,clientY:y});
 function event(n,x,y,cancelable=true,target=bubble){const t=point(x,y),e={target,touches:n==='touchend'?[]:[t],changedTouches:[t],cancelable,pointerType:'touch',pointerId:1,isPrimary:true,button:0,clientX:x,clientY:y,preventDefault(){this.prevented=true},stopPropagation(){}};for(const f of listeners[n]||[])f(e);return e}
 function flush(){for(const [i,f] of [...frames]){frames.delete(i);f(now+500)}}
 // The first pointerdown activates capture, without a long press.
 assert.equal(event('pointerdown',105,105).prevented,true);assert.equal(ghosts,1);now+=15;
 assert.equal(event('pointermove',105,155).prevented,true);event('pointerup',105,155);flush();assert.equal(opened.length,0);assert.equal(ghosts,0);
 // A touch on another part of the screen leaves native scrolling untouched.
 const outside={closest:()=>null};assert.equal(event('pointerdown',105,155,true,outside).prevented,undefined);now+=15;assert.equal(event('pointermove',99,105,true,outside).prevented,undefined);event('pointerup',99,105,true,outside);assert.equal(opened.length,0);
 // Stationary tap opens exactly one gift.
 event('pointerdown',105,105);now+=65;assert.equal(event('pointerup',105,105).prevented,true);assert.equal(opened.length,1);assert.equal(ghosts,0);
 // No hold required; horizontal and vertical both work.
 event('pointerdown',105,105);now+=10;assert.equal(event('pointermove',105,160).prevented,true);assert.equal(event('pointermove',170,130).prevented,true);event('pointerup',170,130);flush();assert.equal(ghosts,0);assert.equal(opened.length,1);assert.equal(bubble.classList.contains('agBubbleHeld'),false);
 event('pointerdown',105,105);event('pointercancel',105,105);flush();assert.equal(ghosts,0);
 console.log('PASS '+path+': instant bubble drag, taps, release, scroll outside bubble');
}
