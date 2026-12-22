'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
for(const path of ['index.html','android/app/src/main/assets/www/index.html']){
 const html=fs.readFileSync(path,'utf8');
 const sc={scrollTop:300,scrollLeft:10,scrollTo(p){assert.equal(p.behavior,'instant');this.scrollTop=p.top;this.scrollLeft=p.left}},frames=[];
 let rendered=0,saved=0;
 const ctx=vm.createContext({$:s=>{assert.equal(s,'#screen');return sc},$$:()=>[],view:'games',chat:null,localStorage:{removeItem(){}},window:{},closeScheduledCapture(){},drfSave(){saved++},cancelCircleRequest(){},resetChatUI(){},render(){assert.equal(sc.scrollTop,0,'old view offset must not reach the new render');sc.scrollTop=150;rendered++},requestAnimationFrame:f=>frames.push(f),drfPaint(){}});
 vm.runInContext(html.slice(html.indexOf('function resetSectionScroll()'),html.indexOf('const grads=')),ctx);
 for(const from of ['games','settings','profile','chats'])for(const to of ['games','settings','profile','chats']){
  ctx.view=from;sc.scrollTop=999;sc.scrollLeft=15;ctx.go(to);
  assert.equal(sc.scrollTop,0,'navigation must finish at the top');assert.equal(sc.scrollLeft,0);assert.equal(ctx.view,to);
  // A later animation-frame update must not reset an intentional new swipe.
  sc.scrollTop=37;frames.shift()();assert.equal(sc.scrollTop,37);
 }
 assert.equal(rendered,16);assert.equal(saved,16);
 assert.match(html,/resetSectionScroll\(\);chat=k;view='chat';render\(\);resetSectionScroll\(\)/);
 // Updates to the current screen retain the existing scroll-management wrappers.
 assert.match(html,/same=window\.__lastV===view&&view==='settings'/);
 assert.match(html,/function refreshGamesPage\(\).*const top=sc\.scrollTop;gamesPage\(\);sc\.scrollTop=top/);
 console.log('PASS '+path+': all 16 nav transitions reset once, normal screen refresh does not steal scrolling');
}
