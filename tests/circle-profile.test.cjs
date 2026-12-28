'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const roots=['','android/app/src/main/assets/www/'];
for(const root of roots){
 const source=fs.readFileSync(root+'js/media-target.js','utf8');
 const cfg=vm.runInNewContext(source+'\nJSON.stringify([CIRCLE_PROFILE,circleRecorderOptions()])');
 const [profile,opts]=JSON.parse(cfg);
 assert.deepEqual(profile,{side:720,fps:30,videoBitsPerSecond:2400000,audioBitsPerSecond:64000});
 assert.deepEqual(opts,{videoBitsPerSecond:2400000,audioBitsPerSecond:64000});
 const html=fs.readFileSync(root+'index.html','utf8');
 assert.match(html,root?/js\/media-target\.js\?v=161/:/js\/media-target\.js\?v=original-vivo-1/);
 assert.match(html,/captureStream\(CIRCLE_PROFILE\.fps\)/);
 assert.match(html,/Math\.min\(CIRCLE_PROFILE\.side,vid\.videoWidth,vid\.videoHeight\)/);
 assert.match(html,/kind==='circle'\?circleRecorderOptions\(\):\{audioBitsPerSecond:32000\}/);
 assert.match(html,/tb==='circle'\?circleRecorderOptions\(\):isV\?\{videoBitsPerSecond:6500000,audioBitsPerSecond:96000\}/);
 assert.match(html,/const weight=m=>m\.kind==='circle'\?-1/);
 assert.match(html,/sort\(\(a,b\)=>weight\(a\)-weight\(b\)\)/);
}
console.log('PASS circle recording settings, both recording routes, and outbound queue priority');
