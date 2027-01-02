'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http'),{chromium}=require('playwright');
(async()=>{
 const source=fs.readFileSync(path.resolve(__dirname,'../js/vivo-device-vault.js'));
 const server=http.createServer((req,res)=>{if(req.url==='/vault.js'){res.setHeader('Content-Type','text/javascript');res.end(source)}else{res.setHeader('Content-Type','text/html');res.end('<!doctype html><script src="/vault.js"></script>')}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.AREV_CHROMIUM_PATH||'/tmp/chromium',headless:true,args:['--no-sandbox']});
  for(const [platform,userAgent] of [['iPad','Mozilla/5.0 (iPad; CPU OS 18_5 like Mac OS X) AppleWebKit/605.1.15 Version/18.5 Mobile/15E148 Safari/604.1'],['Android','Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36']]){
  const context=await browser.newContext({userAgent,viewport:{width:1024,height:1366},hasTouch:true});
  const page=await context.newPage();await page.goto('http://127.0.0.1:'+server.address().port);
  const probe=await page.evaluate(async()=>{
   const V=AreVVault,u='test-account',jwk=await V.generate();await V.storeIdentity(u,jwk,{id:V.newId(),token:V.newId()});
   // A competing IDB transaction is unavailable while text is being submitted.
   // Prove neither the wrapping-key lookup nor message-store transaction is needed.
   const original=IDBDatabase.prototype.transaction;let attempted=0;
   IDBDatabase.prototype.transaction=function(...args){attempted++;throw Error('busy IndexedDB');};
   const row={id:'msg1',from:'alice',to:'bobby',text:'secret-iPad-body',t:Date.now(),ok:false};
   let id;
   try{id=await V.writeHistoryJournal(u,'alice::bobby',row)}
   finally{IDBDatabase.prototype.transaction=original}
   const encrypted=localStorage.getItem(id);
   if(!encrypted||encrypted.includes(row.text))throw Error('Plaintext or missing durable record');
   const parsed=JSON.parse(encrypted);
   return {id,attempted,encrypted:!!parsed.iv&&!!parsed.data};
  });
  assert.equal(probe.attempted,0);assert(probe.encrypted);assert.match(probe.id,/^arev-sealed-journal-v1\|test-account\|/);
  // Fresh JavaScript context must recover the immutable encrypted journal.
  await page.reload();await page.waitForFunction(()=>!!window.AreVVault);
  const restored=await page.evaluate(async id=>{
   const rows=await AreVVault.readHistoryJournal('test-account'),other=await AreVVault.readHistoryJournal('different-account');
   const prior=rows.find(x=>x.id===id);
   await AreVVault.clearHistoryJournal('different-account',id);const isolated=!!localStorage.getItem(id);
   await AreVVault.clearHistoryJournal('test-account',id);
   return {text:prior?.row.text,chat:prior?.chat,other:other.length,isolated,removed:localStorage.getItem(id)===null};
  },probe.id);
  assert.deepEqual(restored,{text:'secret-iPad-body',chat:'alice::bobby',other:0,isolated:true,removed:true});
  console.log('PASS '+platform+' saves encrypted text without any IndexedDB transaction; reload recovery, account isolation and retirement preserved');await context.close();
  }
 }finally{await browser?.close();server.closeAllConnections();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
