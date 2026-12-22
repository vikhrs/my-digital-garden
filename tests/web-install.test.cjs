'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),vm=require('node:vm');
const html=fs.readFileSync('index.html','utf8'),manifest=JSON.parse(fs.readFileSync('manifest.webmanifest','utf8'));
const workflow=fs.readFileSync('.github/workflows/arevchat-pages.yml','utf8');
assert.equal(manifest.display,'standalone');assert.equal(manifest.id,'./');
assert.ok(html.includes('<link rel="manifest" href="manifest.webmanifest?v=2">'), "preserve installed Chrome manifest URL");
for(const host of ['https://web.arevchat.com/','https://vikhrs.github.io/my-digital-garden/']){
 const root=new URL('manifest.webmanifest',host);
 assert.equal(new URL(manifest.start_url,root).href,host);
 assert.equal(new URL(manifest.scope,root).href,host);
 assert.equal(new URL(manifest.id,root).href,host);
 assert.deepEqual(manifest.icons.map(i=>i.sizes),['192x192','512x512']);
 for(const {src,sizes,type,purpose} of manifest.icons){
  assert.ok(new URL(src,root).href.startsWith(host));
  assert.equal(type,'image/png');assert.equal(purpose,'any');
  const png=fs.readFileSync(new URL(src,root).pathname.split('/').slice(-3).join('/'));
  assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  assert.equal(png[25],6,'splash icon supports transparent corners');
  assert.equal(png.readUInt32BE(16)+'x'+png.readUInt32BE(20),sizes);
 }
}
assert.match(workflow,/manifest\.webmanifest sw\.js assets/);
assert.match(html,/serviceWorker\.register\('sw\.js',\{scope:'\.\/'\}\)/);
const worker=fs.readFileSync('sw.js','utf8');
assert.match(worker,/SHELL_CACHE/);
assert.doesNotMatch(worker,/web-call-push\/sw\.js/,'do not include the separate push worker in the offline shell');
const redirect=html.match(/<head>\s*<script>([\s\S]+?)<\/script>/)[1];
let replacement;
const g={document:{documentElement:{style:{}}},location:{protocol:'http:',hostname:'web.arevchat.com',href:'http://web.arevchat.com/?x=1#test',replace:x=>{replacement=x}}};
vm.runInNewContext(redirect,g);
assert.equal(replacement,'https://web.arevchat.com/?x=1#test');
assert.equal(g.document.documentElement.style.display,'none');
console.log('PASS stable PWA scope, valid icons, deployed worker and exact-host HTTPS redirect');

// Execute the actual worker with a faithful public-cache/network model.
(async()=>{
 const base='https://web.arevchat.com/',handlers={},stores=new Map(),fetches=[];
 let online=true,failPath='',status=200,skip=0,claim=0;
 const cacheStorage={async open(name){if(!stores.has(name))stores.set(name,new Map());const m=stores.get(name);return{async put(key,res){m.set(String(key),res)},async match(key){return m.get(String(key))}}},async keys(){return [...stores.keys()]},async delete(name){return stores.delete(name)}};
 const fetcher=async(req,options={})=>{const url=typeof req==='string'?req:req.url;fetches.push({url,options});if(!online)throw Error('offline');if(failPath&&url.includes(failPath))return new Response('missing',{status:404});return new Response('network:'+url,{status,headers:{'Content-Type':'text/plain'}})};
 const self={registration:{scope:base},addEventListener(n,fn){handlers[n]=fn},skipWaiting(){skip++},clients:{claim(){claim++}}};
 const nav={onLine:true};const ctx={self,navigator:nav,caches:cacheStorage,fetch:fetcher,URL,Response,AbortController,setTimeout,clearTimeout};
 vm.runInNewContext(worker,ctx);
 async function lifecycle(name){let wait;handlers[name]({waitUntil(p){wait=p}});await wait}
 function dispatch(path,{method='GET',mode='navigate',clientId='client',resultingClientId='next'}={}){let reply;handlers.fetch({request:{url:new URL(path,base).href,method,mode},clientId,resultingClientId,respondWith(p){reply=p}});return reply}
 await lifecycle('install');assert.equal(skip,1,'only activate once the complete bundle was fetched');await lifecycle('activate');assert.equal(claim,1);
 const cacheName=[...stores.keys()][0],cache=stores.get(cacheName);assert.ok(cache.has(base+'index.html'));
 for(const match of html.matchAll(/<script[^>]+src="((?:js|web-call-push)\/[^"]+)"|<link[^>]+href="((?:js|assets|manifest.webmanifest)[^"]+)"/g))assert.ok(cache.has(new URL(match[1]||match[2],base).href),'missing public app asset '+(match[1]||match[2]));
 assert.ok(fetches.every(f=>f.options.credentials==='omit'&&f.url.startsWith(base)),'installation never sends credentials');
 const n=cache.size;let live=await dispatch('/?theme=150');assert.equal(await live.text(),'network:'+base+'?theme=150');assert.equal(cache.size,n,'no navigation responses are cached dynamically');
 online=false;nav.onLine=false;const cached=await dispatch('/?random=1',{resultingClientId:'offline-client'});assert.equal(cached.status,200);assert.equal(await cached.text(),'network:'+base+'index.html');
 const calls=fetches.length;const js=await dispatch('js/account-status.js?v=170-offline',{mode:'same-origin',clientId:'offline-client'});assert.equal(js.status,200);assert.equal(fetches.length,calls,'offline static shell is served without waiting on network');
 for(const p of ['/admin.html','/rest/v1/profiles?select=*','/functions/v1/relay','/media/avatar.png'])assert.equal(dispatch(p),undefined,'private and unrelated paths must not be intercepted');
 assert.equal(dispatch('js/account-status.js?v=unlisted',{mode:'same-origin'}),undefined);assert.equal(dispatch('js/account-status.js?v=170-offline',{mode:'same-origin',method:'POST'}),undefined);assert.equal(dispatch('https://another.example/index.html'),undefined);
 nav.onLine=true;online=true;status=503;const degraded=await dispatch('/');assert.equal(degraded.status,200,'network failure should reopen installed shell');status=403;assert.equal((await dispatch('/')).status,403,'do not conceal access denial');
 status=200;online=false;nav.onLine=false;stores.clear();assert.equal((await dispatch('/')).status,503,'first visit without a bundle cannot load the messenger');
 online=true;nav.onLine=true;failPath='account-status.js';await assert.rejects(lifecycle('install'));assert.equal(skip,1,'never activate a partial cache');assert.equal(stores.size,0,'discard incomplete new cache');
 console.log('PASS offline application shell, exact public asset allowlist, reconnect and access denial, failed installation isolation');
 const local=new Map(),account={ruid:'fixture',publicId:'fe90d8a3-30ce-4f22-9e19-d5820691b1d8'};
 let requests=0;const localStorage={getItem:k=>local.get(k)||null,setItem:(k,v)=>local.set(k,v)};
 const statusRuntime={navigator:{onLine:false},window:{},localStorage,SYSU:'arevchat',ADS:{u:{},accountDel:{}},adStatus:()=>({}),fetch:()=>{requests++;throw Error('unexpected network')},setTimeout,clearTimeout,URL};
 vm.runInNewContext(fs.readFileSync('js/account-status.js','utf8'),statusRuntime);
 const state=statusRuntime.window.arevAccount;assert.equal(await state.state('fixture',account,{fresh:true}),'unknown');
 for(const denial of ['deleted','missing','stale','blocked']){state.mark('fixture',account,denial);assert.equal(await state.state('fixture',account,{fresh:true}),denial)}
 assert.equal(requests,0,'saved session must not wait on a network timeout in airplane mode');
 assert.equal(fs.readFileSync('js/account-status.js','utf8'),fs.readFileSync('android/app/src/main/assets/www/js/account-status.js','utf8'));
 console.log('PASS offline saved account opening; recorded block/deletion still enforced on both sources');
})().catch(error=>{console.error(error);process.exitCode=1});

// Check the gift store in the existing deployment regression step as well.
require("./holiday-market.test.cjs");

require("./gift-scroll.test.cjs");

require("./gift-fast-scroll.test.cjs");

require("./gift-native-scroll.test.cjs");

require("./section-scroll.test.cjs");

require("./themed-icons.test.cjs");

require("./relay-pressure.test.cjs");
require("./realtime-receive.test.cjs");
