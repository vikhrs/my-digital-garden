'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
for(const path of ['index.html','android/app/src/main/assets/www/index.html']){
 const html=fs.readFileSync(path,'utf8');
 // An overflow:hidden descendant with contain overscroll consumes native pan.
 assert.doesNotMatch(html,/#ml \*\{overscroll-behavior:contain/);
 assert.match(html,/\.agc\{overscroll-behavior:auto!important\}@supports\(overflow:clip\)\{\.agc\{overflow:clip!important\}\}/);
 assert.match(html,/#ml \.agm \.agc\{contain:layout paint style;content-visibility:auto\}/);
 assert.match(html,/pcard\(p\.k,p\.n,'',agIO\?'data-ag-paused':'',p\.at,!!agIO\)/);
 assert.match(html,/root\.querySelectorAll\('\.agov \.aggrid \.agc,\.agbg,#ml \.agm \.agc'\)/);
 assert.match(html,/V\(\)\.addEventListener\('touchmove'/);
 assert.match(html,/if\(chatPanBusy\(ml\)\)/);
 assert.match(html,/atTop:b\.scrollTop<=1&&!scrollable/);
 const listeners={};let now=1000;
 const ml={__stick:true,scrollHeight:1000,clientHeight:500,scrollTop:480,isConnected:true,addEventListener:(n,f)=>listeners[n]=f},window={__forceBottom:12,__fb:1};
 let idle;const c=vm.createContext({ml,window,Date:{now:()=>now},Math,setTimeout:f=>{idle=f;return 1},clearTimeout:()=>{}});
 vm.runInContext(html.slice(html.indexOf('function chatAtBottom('),html.indexOf('let arevDayLocale'))+';bindChatMediaPan(ml);',c);
 const touch=(n,y)=>listeners[n]({touches:n==='touchend'||n==='touchcancel'?[]:[{clientX:25,clientY:y}]});
 touch('touchstart',100);assert.equal(ml.__finger,true);
 touch('touchmove',50);assert.equal(ml.__stick,false);assert.equal(window.__forceBottom,0);assert.equal(ml.__mediaPan,now);
 now+=50;touch('touchmove',120);assert.equal(ml.__mediaPan,now,'reverse swipe keeps pending draws deferred');
 now+=100;touch('touchend',0);assert.equal(ml.__finger,false);assert.equal(ml.__mediaPan,now);
 touch('touchstart',10);touch('touchcancel',10);assert.equal(ml.__finger,false);now+=400;idle();assert.equal(ml.__stick,false,'twenty pixels from newest must not enable auto-follow');ml.scrollTop=500;touch('touchstart',10);touch('touchend',10);now+=400;idle();assert.equal(ml.__stick,true,'auto-follow resumes only at true bottom');
 console.log('PASS '+path+': native gift-card scroll chaining, lazy chat art, swipe state, detail scrolling and cleanup');
}
