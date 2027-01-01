'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const style=html.match(/#call video#rv\{([^}]+)\}/)?.[1]||'';
for(const rule of ['position:absolute','inset:0','width:100%','height:100%','object-fit:contain','object-position:50% 50%'])assert(style.includes(rule),rule);
assert(!/object-fit:(?:fill|cover)/.test(style));
assert.match(html,/html\.arev-pip #call video#rv\{[^}]*object-fit:contain!important/);
assert.match(html,/<video id="rv" autoplay playsinline/);
console.log('PASS remote camera frame is centered and uses native aspect ratio in both modes');
