'use strict';
const assert=require('node:assert/strict'),{generateKeyPairSync,randomBytes}=require('node:crypto'),fixture=require('./vivo-contract-v6.cjs'),catalog=require('../server/gift-catalog.json');
const limited=catalog.filter(x=>x.kind==='limited');
assert.equal(limited.length,40);assert(limited.every(x=>x.cap===15000));assert(catalog.filter(x=>x.kind==='standard').every(x=>x.cap===undefined));
const f=fixture(),u='a',token=randomBytes(32).toString('base64url'),publicKey=generateKeyPairSync('ec',{namedCurve:'prime256v1'}).publicKey.export({format:'jwk'});
try{
assert.equal(f.call('POST','/v6/device/first',u,{publicKey,deviceId:'mint_fixture_device_1',deviceToken:token,label:'Fixture'}).status,201);
const get=p=>f.call('GET','/v6/gifts/'+p,u,{},token),post=(p,b)=>f.call('POST','/v6/gifts/'+p,u,b,token);
assert.equal(get('catalog').out.collection.length,40);
assert(get('catalog').out.collection.every(x=>x.cap===15000));
assert.deepEqual(get('games').out.available.map(x=>x.id),Array.from({length:10},(_,i)=>'N'+(i+1)));
assert.equal(post('task',{id:'t_visit'}).status,200);
// Simulate existing editions without creating tens of thousands of gifts.
const count=f.db.prepare('INSERT INTO vivo6_gift_counts(gift,issued) VALUES (?,?) ON CONFLICT(gift) DO UPDATE SET issued=excluded.issued');
count.run('N1',5000);assert.equal(get('games').out.available[0].issued,5000);
for(const x of limited)count.run(x.id,15000);
count.run('N1',14999);const before=get('games').out.tickets;
const spin=post('spin',{clientId:'mint_boundary_test_001'});assert.equal(spin.status,200);assert.equal(spin.out.gift,'N1');assert.equal(spin.out.serial,15000);
assert.equal(post('spin',{clientId:'mint_boundary_test_001'}).out.id,spin.out.id);
assert.equal(get('games').out.tickets,before-1);
assert.equal(post('spin',{clientId:'mint_boundary_test_002'}).status,409);
assert.equal(get('games').out.tickets,before-1);
count.run('N40',14999);assert.equal(get('games').out.available[0].id,'N40');assert.equal(get('games').out.available[0].cap,15000);
assert.equal(post('spin',{clientId:'mint_boundary_test_003'}).out.serial,15000);
assert.equal(post('spin',{clientId:'mint_boundary_test_004'}).status,409);
assert.equal(get('games').out.tickets,before-2);
console.log('PASS all 40 editions: existing 5000 not exhausted, hidden N40, exact 15000 cap, retry and no ticket charge after exhaustion');
}finally{f.close()}
