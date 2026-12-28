'use strict';
const assert=require('node:assert/strict'),{randomBytes,generateKeyPairSync}=require('node:crypto'),fixture=require('./vivo-main.cjs'),catalog=require('../server/gift-catalog.json');
const f=fixture(),{call,db}=f,tokens={};for(const u of ['a','b','c']){const k=generateKeyPairSync('ec',{namedCurve:'prime256v1'}).publicKey.export({format:'jwk'}),token=randomBytes(32).toString('base64url');tokens[u]=token;assert.equal(call('POST','/v6/device/first',u,{publicKey:k,deviceId:u+'_device_1234567890',deviceToken:token,label:'Phone'}).status,201)}
const get=(u,p)=>call('GET','/v6/gifts/'+p,u,{},tokens[u]),post=(u,p,b)=>call('POST','/v6/gifts/'+p,u,b,tokens[u]);
const game=()=>get('a','games').out,task=id=>post('a','task',{id});
assert.equal(call('GET','/v6/gifts/games','a').status,403);
assert.equal(game().tickets,0);
assert.equal(task('t_message5').status,409);
assert.equal(post('a','spin',{clientId:'spin_operation_123456'}).status,409);
assert.equal(task('t_visit').out.tickets,1);
assert.equal(task('t_visit').out.tickets,1);
assert.equal(get('b','games').out.tickets,0);
assert.equal(task('r_daily').out.rays,120);
assert.equal(post('a','daily',{}).out.rays,120);
assert.equal(task('r_daily').out.rays,120);
for(let i=0;i<5;i++){const m={to:'b',clientId:'test_message_task_'+i,ciphertext:'e1.YWJj.ZGVm'};assert.equal(call('POST','/v6/messages/send','a',m,tokens.a).status,202)}
assert.equal(game().tasks.find(t=>t.id==='t_message5').progress,5);
assert.equal(task('t_message5').out.tickets,2);
assert.equal(task('t_message5').out.tickets,2);
let r=post('a','spin',{clientId:'spin_operation_123456'});assert.equal(r.status,200);assert.equal(r.out.tickets,1);assert.equal(post('a','spin',{clientId:'spin_operation_123456'}).out.id,r.out.id);assert.equal(game().tickets,1);
assert.equal(game().spinsToday,1);assert.equal(get('a','mine').out.items.length,1);
const grant=db.prepare('UPDATE vivo6_reward_tickets SET tickets=10 WHERE user_id=?');grant.run('a');
assert.equal(post('a','spin',{clientId:'spin_operation_123457'}).status,200);assert.equal(post('a','spin',{clientId:'spin_operation_123458'}).status,200);assert.equal(post('a','spin',{clientId:'spin_operation_123459'}).status,409);assert.equal(game().tickets,8);
const d=post('b','task',{id:'t_visit'});assert.equal(d.out.tickets,1);const set=db.prepare('INSERT INTO vivo6_gift_counts VALUES(?,?) ON CONFLICT(gift) DO UPDATE SET issued=excluded.issued');
for(const g of catalog.filter(x=>x.kind==='limited'))set.run(g.id,g.cap);
assert.equal(post('b','spin',{clientId:'sold_out_spin_123456'}).status,409);assert.equal(get('b','games').out.tickets,1);
assert.equal(get('a','mine').out.items.length,3);
f.close();console.log('PASS free ticket tasks, no repeat credits, per-account authorization, accepted message count, spin idempotency and daily cap, sold-out no debit');
