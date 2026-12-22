const fs=require('node:fs');const path=require('node:path');const cp=require('node:child_process');const assert=require('node:assert/strict');const vm=require('node:vm');
const root=process.argv[2]||process.cwd();
const old=[['heart',5],['candy',6],['balloon',8],['rose',10],['star',12],['cat',14],['bear',15],['cake',18],['bouquet',20],['champ',24],['rocket',27],['trophy',30]];
const holidays=[['ny_tree',16,'Новогодняя ёлка'],['ny_globe',22,'Снежный шар'],['ny_bells',26,'Золотые колокольчики']];
const expected=[...holidays.map(([k,p])=>[k,p]),...old];
const from=(s,a,b)=>{let i=s.indexOf(a),j=s.indexOf(b,i);assert(i>=0&&j>i,`${a} not found`);return s.slice(i,j)};
const line=(s,a)=>from(s,a,'\n');
for(const prefix of ['', 'android/app/src/main/assets/www/']){
 const html=fs.readFileSync(path.join(root,prefix+'index.html'),'utf8'),admin=fs.readFileSync(path.join(root,prefix+'admin.html'),'utf8');
 const fullGiftScript=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(x=>x.includes('const REG=['));assert(fullGiftScript);new vm.Script(fullGiftScript);new vm.Script([...admin.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(x=>x.includes('const MKT=[')));
 const artDefs=html.match(/const HOLIDAY_ART_DEFS=`([\s\S]*?)`;/)[1];
 // XML parser supplies actual SVG element counts for the production layer builder.
 const groups=JSON.parse(cp.execFileSync('python',['-c',`import xml.etree.ElementTree as etree\nimport sys,json\nr=etree.fromstring(('<svg xmlns="http://www.w3.org/2000/svg">'+sys.stdin.read()+'</svg>').encode())\nprint(json.dumps({x.get('id'):len(x) for x in r if (x.get('id') or '').startswith('arev-art-')}))`],{input:artDefs,encoding:'utf8'}));
 const layerIds=new Set();const defs={querySelector:q=>groups[q.slice(1)]?{children:Array.from({length:groups[q.slice(1)]},()=>({cloneNode:()=>({})}))}:null,appendChild:x=>layerIds.add(x.id)};
 let balance=100,gifts=[],events=[];const document={getElementById:()=>null,createElementNS:()=>({appendChild(){}})};
 const globals={window:{UI_PACK:{},arevAccount:{hidden:()=>false}},document,localStorage:{},lang:'ru',me:'alice',SYSU:'system',console,bal:()=>balance,setBal:v=>balance=v,rayChip:()=>'<span>Rays</span>',toName:()=> 'Alice',esc:s=>String(s),agWatch:()=>{},users:()=>({alice:{},bob:{}}),canMessage:()=>true,toast:()=>{},TS:()=>({}),setTS:()=>{},mark:()=>{},ckey:()=> 'saved',uid:()=>String(events.length+1),addMsg:(k,m)=>events.push({k,m}),postGift:(u,text)=>events.push({u,text}),myG:()=>gifts.slice(),setG:v=>{gifts=v},pubHello:()=>{},refreshProfile:()=>{},flyFx:()=>{},view:'profile',chat:'',HS:{}};
 const ctx=vm.createContext(globals);ctx.defs=defs;
 const src=[from(html,"const MARK=",'const rd='),from(html,'const G=(k,n,p,c)','const SP='),from(html,'const GS=Object.create(null);','const RAY_MARK='),line(html,'const RAY_MARK='),line(html,'const RI='),from(html,'const HOLIDAY_ART_DEFS=', 'const GIFT_CHOREO='),line(html,'const AREV_MOTION='),line(html,'const GIFT_PART_SCENES='),line(html,'const GIFT_FIGURE_MOTION='),from(html,'const giftArtLayers=Object.create(null);',"if(!document.getElementById('arevGiftArtDefs'))"),"buildGiftArtLayers(defs);for(const k of AREV_ART_MARKET)GS[k]=arevGiftGraphic(k);",line(html,'const nm=g=>'),line(html,'const fmtN=n=>'),from(html,'const pcard=(k,n,cls,attr,at,lazy=false)=>','const pinTag='),line(html,'const SH={'),from(html,'function drawShop(b)','function postGift(u,text)'),from(html,'function sendGift(u,g,hide,cm)','const XF=')].join('\n');
 vm.runInContext(src,ctx);
 const result=vm.runInContext('JSON.stringify(REG.map(g=>[g.k,g.p]))',ctx);assert.deepEqual(JSON.parse(result),expected);
 const counts=vm.runInContext('JSON.stringify(REG.map(g=>[g.k,g.nft,Boolean(g.lim)]))',ctx);assert.ok(JSON.parse(counts).every(([k,nft,lim])=>nft===0&&!lim));
 const b={isConnected:true,innerHTML:''};ctx.box=b;
 vm.runInContext("SH.to='alice';SH.scope='settings-buy';SH.step='shop';drawShop(box)",ctx);
 assert.deepEqual([...b.innerHTML.matchAll(/data-ag="pick" data-k="([^"]+)"/g)].map(m=>m[1]),expected.map(x=>x[0]));
 for(const [k,p,ru] of holidays){assert(b.innerHTML.includes(ru));const svg=vm.runInContext(`gsvg('${k}')`,ctx);assert(svg.includes('giftBody'));assert(svg.includes('data-gift-action'));assert(!svg.includes('arev-art-star'));for(const m of svg.matchAll(/href="#([^"]+)"/g))assert(layerIds.has(m[1]),`Missing ${m[1]}`);}
 assert.equal(vm.runInContext("SH.sel='ny_globe';SH.step='sel';drawShop(box);box.innerHTML.includes('Купить за')",ctx),true);
 assert.ok(b.innerHTML.includes('22'));
 balance=0;vm.runInContext('drawShop(box)',ctx);assert(b.innerHTML.includes('data-ag="send" disabled'));
 balance=100;for(const [k,p] of holidays){let before=balance;assert.equal(vm.runInContext(`sendGift('alice',ALL['${k}'],false,'')`,ctx),true);assert.equal(balance,before-p);assert.equal(gifts[0].k,k);assert(!gifts[0].n);let payload=JSON.parse(events.at(-1).m.text.split('\u2063GF\u2063')[1]);assert.equal(payload.k,k);}
 assert.equal(balance,36);
 // New standard gifts keep the existing gift payload format when sent to a peer.
 let before=balance;assert(vm.runInContext("sendGift('bob',ALL.ny_tree,false,'Ура!')",ctx));assert.equal(balance,before-16);assert.equal(JSON.parse(events.at(-1).text.split('\u2063GF\u2063')[1]).k,'ny_tree');
 for(const locale of ['en','hy','el','ar']){ctx.lang=locale;let names=JSON.parse(vm.runInContext('JSON.stringify(REG.slice(0,3).map(nm))',ctx));assert.ok(names.every(x=>typeof x==='string'&&x.trim()));if(locale!=='en')assert.notEqual(names[0],'New Year Tree');}
 let adminList=JSON.parse(vm.runInNewContext(line(admin,'const MKT=')+'\nJSON.stringify(MKT.map(g=>[g[0],g[2]]))'));assert.deepEqual(adminList,expected);
 console.log(`${prefix||'web/'}: first 3 correctly ordered; 15 standard gifts total; SVG layers, UI purchase, balances, payload, locale and admin catalog verified`);
}
