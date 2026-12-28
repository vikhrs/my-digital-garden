'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(process.argv[2]||path.join(__dirname,'..'));
const isArtifact=!!process.argv[2];
const file=p=>path.join(root,p.split('?')[0]);
const index=fs.readFileSync(file('index.html'),'utf8'),admin=fs.readFileSync(file('admin.html'),'utf8'),sw=fs.readFileSync(file('sw.js'),'utf8'),shell=new Set([...sw.split('const SHELL_FILES=[')[1].split('];')[0].matchAll(/"([^"\n]+)"/g)].map(x=>x[1]));
for(const page of [index,admin])for(const x of page.matchAll(/<(?:script|link)\b[^>]*(?:src|href)="([^"\n]+)"/g)){const ref=x[1];if(/^(https?:|data:|#)/.test(ref))continue;assert(fs.statSync(file(ref)).isFile(),'Missing '+ref);if(page===index)assert(shell.has(ref),'Not cached '+ref)}
for(const ref of shell)assert(fs.statSync(file(ref)).isFile(),'Missing shell '+ref);
if(isArtifact)for(const p of ['android','server','supabase','tests','.git','MIGRATION-STATUS.md'])assert(!fs.existsSync(path.join(root,p)),'Non-public file '+p);
console.log('PASS original Pages artifact: '+shell.size+' exact shell assets, all static login/admin references, no server or private source in artifact');
