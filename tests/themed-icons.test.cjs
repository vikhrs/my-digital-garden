'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const css=fs.readFileSync('js/aurora.css','utf8');
assert.equal(css,fs.readFileSync('android/app/src/main/assets/www/js/aurora.css','utf8'));
assert.match(css,/--ar-ui-icon-bg:linear-gradient\(140deg,#286547,#19432e\)/);
assert.match(css,/--ar-ui-icon-ink:#ffdf9a/);
assert.match(css,/:is\(\.r2 \.ico,\.ray-launch \.ray-icon,\.arev-about-symbol,\.arev-about-number,\.agtask \.agti,\.csBig:not\(\.orgb\)\)/);
assert.match(css,/\.r2\[data-gf="verOpen"\] \.ico \[fill="#fff"\] \{fill:currentColor!important\}/);
assert.match(css,/\.r2\[data-gf="verOpen"\] \.ico \[stroke="#2f9bff"\] \{stroke:var\(--ar-ui-icon-cut\)!important\}/);
assert.match(css,/\[data-act="deleteAccount"\].*background:#9e3e3a!important/);
assert.match(css,/\.gfL:is\(\[data-cs\],\[data-ver\]\) \{\n  background:var\(--ar-festive-snow\)/);
assert.match(css,/\.gfL\[data-cs\] \.csPv:not\(\[style\*="background"\]\)/);
assert.match(css,/:is\(\.gfL\[data-cs\] \.csC,\.gfL\[data-ver\] \.vkO,\.gfL\.sh \.gfS\)/);
assert.match(css,/\.gfL\[data-ver\] \.vkO\.on \{\n  background:var\(--ar-raised\)!important;border-color:var\(--ar-accent\)/);
assert.match(css,/\.arev-logout-confirm>div>button\.btn\[data-y\] \{\n  background:#9e3e3a!important;color:#fff4e8!important/);
for(const path of ['index.html','android/app/src/main/assets/www/index.html']){
 const html=fs.readFileSync(path,'utf8');
 const block=html.slice(html.indexOf('function themedSettingGlyph('),html.indexOf('const swRow='));
 const ctx=vm.createContext({});vm.runInContext(block,ctx);
 const names=['all','snow','petal','leaf','rain','conf','heart','fire','meteor','fly','spark','rConf','rHeart','rStar','rSnow','read','hide','report','mute','circle'];
 for(const key of names){const svg=ctx.themedSettingGlyph(key);assert.match(svg,/<svg .*stroke="currentColor"/);assert.match(svg,/<(?:path|circle)/)}
 assert.equal(ctx.themedSettingGlyph('rSnow'),ctx.themedSettingGlyph('snow'));
 assert.match(html,/const swRow=.*themedSettingGlyph\(v\)/);
 // Actual animations and real verification artwork are still present.
 assert.match(html,/function fxMsg\(/);assert.match(html,/badgeSvg=/);
 assert.match(html,/const GBOX=/);assert.match(html,/row\('lock','#34c759','Privacy'/);assert.match(html,/class="verUploadIcon"/);assert.match(html,/badgeSvg\(VK_COL\[k\]\)/);
 console.log('PASS '+path+': scoped UI icon theme, distinct decoration glyphs, preserve real gifts and effects');
}
assert.match(fs.readFileSync('index.html','utf8'),/js\/aurora.css\?v=159-themed-subpages/);
assert.match(fs.readFileSync('sw.js','utf8'),/js\/aurora.css\?v=159-themed-subpages/);

for(const path of ["js/device-auth.js","android/app/src/main/assets/www/js/device-auth.js"]){const auth=fs.readFileSync(path,"utf8");assert.match(auth,/function codeRow\(\).*return row\('lock',/);assert.doesNotMatch(auth,/function codeRow\(\).*🔒/)}
