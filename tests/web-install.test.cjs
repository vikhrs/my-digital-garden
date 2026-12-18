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
assert.doesNotMatch(fs.readFileSync('sw.js','utf8'),/caches\.open|web-call-push/);
const redirect=html.match(/<head>\s*<script>([\s\S]+?)<\/script>/)[1];
let replacement;
const g={document:{documentElement:{style:{}}},location:{protocol:'http:',hostname:'web.arevchat.com',href:'http://web.arevchat.com/?x=1#test',replace:x=>{replacement=x}}};
vm.runInNewContext(redirect,g);
assert.equal(replacement,'https://web.arevchat.com/?x=1#test');
assert.equal(g.document.documentElement.style.display,'none');
console.log('PASS stable PWA scope, valid icons, deployed worker and exact-host HTTPS redirect');
