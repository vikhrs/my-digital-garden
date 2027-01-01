'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const html=fs.readFileSync(require.resolve('../index.html'),'utf8'),css=fs.readFileSync(require.resolve('../js/aurora.css'),'utf8');
const first=html.match(/<style id="arevFirstPaint">([\s\S]*?)<\/style>/)?.[1];assert(first,'Critical theme styles must ship in the first HTML bytes');
assert(html.indexOf('id="arevFirstPaint"')<html.indexOf(':root{--font:'));
const preload=html.match(/<link rel="preload" as="style" href="(js\/aurora.css\?[^\"]+)"/),stylesheet=html.match(/<link id="arevAppearanceStyles" rel="stylesheet" href="(js\/aurora.css\?[^\"]+)"/);assert(preload&&stylesheet);assert.equal(preload[1],stylesheet[1]);
const blocks=(text,selector)=>[...text.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(m=>m[1].replace(/\/\*[\s\S]*?\*\//g,'').trim()===selector).map(m=>m[2]);
const read=(text,key)=>text.match(new RegExp(key+':\\s*([^;\\n}]+)'))?.[1].trim();
for(const mode of ['dark','light'])for(const appearance of ['winter','red','blue','cyan','pink','yellow','green','purple']){
 const prefix=appearance==='winter'?'--ar-':'--ap-',selector=appearance==='winter'?`html[data-theme="${mode}"]`:`html[data-appearance="${appearance}"][data-theme="${mode}"]`,actual=blocks(css,selector).filter(b=>b.includes(prefix+'bg:')).at(-1);assert(actual,`${mode}/${appearance}`);
 const inline=blocks(first,`html.arev-theme-pending[data-theme="${mode}"][data-appearance="${appearance}"]`)[0];assert(inline,`${mode}/${appearance}`);
 for(const k of ['bg','wash','text',...(appearance==='winter'?[]:['wash2'])])assert.equal(read(inline,'--arev-first-'+k),read(actual,prefix+k),`${mode}/${appearance} ${k}`);
}
assert(html.includes("if(native)return;"));assert(html.includes("root.classList.remove('arev-theme-pending')"));console.log('PASS early theme palette and preload match final stylesheet for all 16 combinations');
