const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

async function run(file) {
 const html = fs.readFileSync(file, 'utf8');
 const block = (start,end) => html.slice(html.indexOf(start),html.indexOf(end,html.indexOf(start)+start.length));
 const events = {},timers = [];
 const classes = new Set();
 const row = {dataset:{chat:'me::peer'},isConnected:true,style:{removeProperty(key){delete this[key]}},
   classList:{add:k=>classes.add(k),remove:k=>classes.delete(k)}};
 const panel={style:{display:'none'},classList:{toggle:(k,on)=>on?classes.add(k):classes.delete(k),remove:k=>classes.delete(k)}};
 const preview = {},cancel={},button={setAttribute(){classes.add("busy")},removeAttribute(){classes.delete("busy")}};
 let called = 0,requestCamera,showError = 0;
 const ctx = vm.createContext({window:{},view:'chats',me:'me',SYSU:'system',AT:s=>s,t:s=>s,AbortController,
   fam:{},peerOf:()=> 'peer',mediaTarget:()=>({}),mediaAllowed:()=>true,mediaCancelled(){},
   $:s=>({'#rec':panel,'#recPrev':preview,'#recX':cancel,'#recCB':button}[s]),
   document:{addEventListener:(name,f)=>events[name]=f},
   setTimeout:f=>timers.push(f),requestAnimationFrame:()=>1,cancelAnimationFrame(){},
   stopCapture(){},toast(){showError++},circleStart:(el,valid,opt)=>new Promise((resolve,reject)=>{assert.equal(opt.canvas,preview);requestCamera={resolve,reject}})});
 ctx.window.swipeAct=()=>{called++;assert.equal(row.style.transform,undefined);assert.equal(classes.has('swpback'),false)};
 vm.runInContext(block('/* short swipe (either direction) to archive */','/* decor */')+
                 block('let rec=null,recPending=null;','const TH='),ctx);
 const gesture=(end)=>{events.touchstart({target:{closest:()=>row},touches:[{clientX:0,clientY:0}]});
   events.touchmove({touches:[{clientX:80,clientY:0}]});events[end]();timers.shift()()};
 gesture('touchend');assert.equal(called,1);
 gesture('touchcancel');assert.equal(called,1);
 assert.match(html,/key:\(window\.__arch\?'archived-chat:':'chat:'\)\+it\.k/);

 const first = vm.runInContext("recStart('circle')",ctx);
 assert.equal(panel.style.display,'none');assert(classes.has('busy'));assert(requestCamera);
 assert(!html.includes('id="recCameraStatus"'));
 vm.runInContext('recStop(false)',ctx);
 assert.equal(panel.style.display,'none');assert(!classes.has('busy'));
 let stopped = 0;
 requestCamera.resolve({out:{},stop(){stopped++}});
 await first;
 assert.equal(stopped,1);
 assert.equal(showError,0);
 const second = vm.runInContext("recStart('circle')",ctx);
 assert.equal(panel.style.display,'none');
 requestCamera.reject(new Error('permission denied'));
 await second;
 assert.equal(panel.style.display,'none');assert(!classes.has('busy'));
 assert.equal(showError,1);
}
Promise.all(['index.html','android/app/src/main/assets/www/index.html'].map(run)).then(
 ()=>console.log('PASS swipe cleanup, cancelled gesture, archive row scope, no empty viewfinder and cancel on both clients'),
 err=>{console.error(err);process.exitCode=1});
