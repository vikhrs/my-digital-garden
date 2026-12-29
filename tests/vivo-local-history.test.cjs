'use strict';
const assert=require('node:assert/strict'),{generateKeyPairSync,randomBytes,createHash}=require('node:crypto'),fixture=require('./vivo-contract-v6.cjs');
const f=fixture(),{db,call}=f,tokens={};
try{
 for(const u of ['a','b','c']){const k=generateKeyPairSync('ec',{namedCurve:'prime256v1'}).publicKey.export({format:'jwk'}),token=randomBytes(32).toString('base64url');tokens[u]=token;assert.equal(call('POST','/v6/device/first',u,{publicKey:k,deviceId:u+'_device_1234567890',deviceToken:token,label:'Phone'}).status,201)}
 const post=(u,p,b,token=tokens[u])=>call('POST','/v6/'+p,u,b,token),get=(u,p,token=tokens[u])=>call('GET','/v6/'+p,u,{},token);
 // Use only fake fixture accounts; second device shares the same authenticated account.
 const second=randomBytes(32).toString('base64url');
 db.prepare('INSERT INTO vivo6_devices VALUES(?,?,?,?,?,?,0)').run('b_second_device_123456','b',createHash('sha256').update(second).digest('hex'),'Other',Date.now(),Date.now());
 const id='media_test_local_1234',other='unrelated_media_123456',payload='m1.'+randomBytes(12).toString('base64url')+'.'+randomBytes(19).toString('base64url');
 for(const m of [id,other]){assert.equal(post('a','media/start',{id:m,to:'b',total:1,bytes:3}).status,201);assert.equal(post('a','media/chunk',{id:m,index:0,data:payload}).status,200)}
 const body={to:'b',clientId:'local_message_test_1234',ciphertext:'e1.YWJj.ZGVm',mediaId:id},sent=post('a','messages/send',body);
 assert.equal(sent.status,202);assert.equal(get('a','messages/poll').out.messages.length,0);assert.equal(get('b','messages/poll').out.messages.length,1);assert.equal(post('c','messages/ack',{id:sent.out.id,localStored:true}).status,404);assert.equal(post('a','messages/ack',{id:sent.out.id,localStored:true}).status,404);
 assert.equal(post('b','media/get',{id,index:0}).out.data,payload);assert.equal(db.prepare('SELECT count(*) n FROM vivo6_media_chunks WHERE media_id=?').get(id).n,1);
 assert.equal(post('b','messages/ack',{id:sent.out.id,localStored:true}).status,204);
 assert.equal(post('b','media/get',{id,index:0}).status,404);assert.equal(db.prepare('SELECT count(*) n FROM vivo6_media_chunks WHERE media_id=?').get(id).n,0);assert.equal(db.prepare('SELECT ciphertext FROM vivo6_messages WHERE id=?').get(sent.out.id).ciphertext,'');assert.equal(db.prepare('SELECT count(*) n FROM vivo6_media WHERE id=?').get(other).n,1);
 assert.equal(get('b','messages/poll',second).out.messages.length,0);
 assert.equal(post('b','messages/ack',{id:sent.out.id,localStored:true}).status,204);assert.equal(post('a','messages/send',body).out.status,'delivered');assert.equal(post('b','messages/read',{id:sent.out.id}).status,204);assert.equal(post('a','messages/send',body).out.status,'read');
 // Legacy favorites are only recoverable on explicit backup. No new cloud writes.
 const note='legacy_saved_note_1234';
 db.prepare("INSERT INTO vivo6_saved_notes(owner,note_id,ciphertext,digest,created,revision,kind) VALUES(?,?,?,?,?,?,?)").run('b',note,'f1.old.payload','fake',Date.now(),7,'media');
 db.prepare('INSERT INTO vivo6_saved_files VALUES(?,?,?,?,?,1)').run('b',note,3,1,Date.now());
 db.prepare('INSERT INTO vivo6_saved_chunks VALUES(?,?,?,?)').run('b',note,0,'legacy_encrypted_payload');
 assert.equal(post('b','favorites/save',{id:'new_saved_note_123456',ciphertext:'fake'}).status,410);
 assert.equal(post('b','favorites/media/start',{id:'new_saved_media_123456',bytes:3}).status,410);
 assert.equal(post('b','favorites/list',{after:0}).status,410);
 assert.equal(post('b','favorites/list',{after:0,legacyRecovery:true}).out.items.length,1);
 assert.equal(post('b','favorites/media/get',{id:note,index:0}).status,410);
 assert.equal(post('b','favorites/media/get',{id:note,index:0,legacyRecovery:true}).out.data,'legacy_encrypted_payload');
 assert.equal(post('c','favorites/localize',{items:[{id:note,revision:7}]}).out.removed,0);
 assert.equal(post('b','favorites/localize',{items:[{id:note,revision:6}]}).out.removed,0);
 assert.equal(post('b','favorites/localize',{items:[{id:note,revision:7}]}).out.removed,1);
 assert.equal(db.prepare('SELECT count(*) n FROM vivo6_saved_notes').get().n,0);
 assert.equal(db.prepare('SELECT count(*) n FROM vivo6_saved_files').get().n,0);
 assert.equal(db.prepare('SELECT count(*) n FROM vivo6_saved_chunks').get().n,0);
 console.log('PASS local history: recipient-only durable ACK, media chunks removed, compact receipts, new device no replay, legacy favorites manual recovery and owner/revision-bound cleanup');
}finally{f.close()}
