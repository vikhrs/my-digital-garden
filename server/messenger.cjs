'use strict';
const { randomUUID, createHash, createPublicKey } = require('node:crypto');

function installMessenger(app, db, requireUser, clock = Date.now) {
  db.exec(`CREATE TABLE IF NOT EXISTS messenger_profiles (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    username TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`);
  db.exec(`CREATE TABLE IF NOT EXISTS messenger_identity_keys (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    public_key TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`);
  const keyFor=db.prepare('SELECT public_key FROM messenger_identity_keys WHERE user_id=?');
  const insertKey=db.prepare('INSERT OR IGNORE INTO messenger_identity_keys(user_id,public_key) VALUES (?,?)');
  const publicById=db.prepare('SELECT u.id,p.username,u.name FROM messenger_profiles p JOIN users u ON u.id=p.user_id WHERE u.id=?');
  function canonicalKey(input){
    if(!input||input.kty!=='EC'||input.crv!=='P-256'||input.d!==undefined||typeof input.x!=='string'||typeof input.y!=='string')return null;
    if(!/^[A-Za-z0-9_-]{43}$/.test(input.x)||!/^[A-Za-z0-9_-]{43}$/.test(input.y))return null;
    const pub={kty:'EC',crv:'P-256',x:input.x,y:input.y};
    try{const k=createPublicKey({key:pub,format:'jwk'}).export({format:'jwk'});if(k.x!==pub.x||k.y!==pub.y||k.crv!==pub.crv)return null;}catch{return null;}
    return JSON.stringify(pub);
  }
  function withKey(profile){const row=keyFor.get(profile.id);const details=db.prepare('SELECT display_name,bio FROM vivo_profile_details WHERE user_id=?').get(profile.id),avatar=db.prepare('SELECT image FROM vivo_profile_avatar WHERE user_id=?').get(profile.id);return {...profile,...(details?{name:details.display_name,bio:details.bio}:{}),avatar:avatar?.image||null,publicKey:row?JSON.parse(row.public_key):null};}
  db.exec('CREATE TABLE IF NOT EXISTS vivo6_username_reservations(username TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE)');
  const reservedName=db.prepare('SELECT user_id FROM vivo6_username_reservations WHERE username=?');
  const own = db.prepare('SELECT username, created_at FROM messenger_profiles WHERE user_id = ?');
  const publicProfile = db.prepare('SELECT u.id, p.username, u.name FROM messenger_profiles p JOIN users u ON u.id=p.user_id WHERE p.username=?');
  const existing = db.prepare('SELECT user_id FROM messenger_profiles WHERE user_id = ?');
  const findName = db.prepare('SELECT user_id FROM messenger_profiles WHERE username = ?');
  const insert = db.prepare('INSERT INTO messenger_profiles(user_id, username) VALUES (?,?)');

  app.get('/profile/me', requireUser, (req,res) => {
    res.json({...req.arevUser, ...own.get(req.arevUser.id), username: own.get(req.arevUser.id)?.username ?? null});
  });
  app.post('/profile/me', requireUser, (req,res) => {
    const id=req.arevUser.id, input=req.body?.username;
    if(typeof input!=='string' || !/^[a-z0-9_]{3,20}$/.test(input) || ['admin','arevchat','system','support'].includes(input))
      return res.status(400).json({error:'invalid_username'});
    const prior=own.get(id);
    if(prior) return prior.username===input?res.json({...req.arevUser,...prior}):res.status(409).json({error:'username_already_set'});
    if(findName.get(input)||reservedName.get(input)) return res.status(409).json({error:'username_taken'});
    try { insert.run(id,input); } catch(err) {
      if(findName.get(input)) return res.status(409).json({error:'username_taken'});
      throw err;
    }
    res.status(201).json({...req.arevUser,...own.get(id)});
  });
  app.post('/profile/key',requireUser,(req,res)=>{
    const id=req.arevUser.id;
    if(!existing.get(id))return res.sendStatus(403);
    const key=canonicalKey(req.body?.publicKey);
    if(!key)return res.status(400).json({error:'invalid_public_key'});
    insertKey.run(id,key);
    const row=keyFor.get(id);
    if(!row||row.public_key!==key)return res.status(409).json({error:'identity_key_already_registered'});
    res.json({publicKey:JSON.parse(row.public_key)});
  });
  app.post('/profiles/peer',requireUser,(req,res)=>{
    if(!existing.get(req.arevUser.id))return res.sendStatus(403);
    const id=req.body?.id;if(typeof id!=='string'||id.length>64)return res.sendStatus(400);
    const found=publicById.get(id);if(!found)return res.sendStatus(404);
    res.json(withKey(found));
  });
  app.post('/profiles/lookup',requireUser,(req,res)=>{
    const username=req.body?.username;
    if(!existing.get(req.arevUser.id)) return res.sendStatus(403);
    if(typeof username!=='string'||!/^[a-z0-9_]{3,20}$/.test(username))return res.sendStatus(400);
    const found=publicProfile.get(username);
    if(!found)return res.sendStatus(404);
    res.json(withKey(found));
  });

  // Encrypted pending delivery and bounded media retention, local SQLite only.
  db.exec(`CREATE TABLE IF NOT EXISTS vivo_pending (id TEXT PRIMARY KEY, sender TEXT NOT NULL, recipient TEXT NOT NULL, client_id TEXT NOT NULL, ciphertext TEXT NOT NULL, digest TEXT NOT NULL, kind TEXT NOT NULL, deliver_at INTEGER NOT NULL, expires INTEGER NOT NULL, delivered INTEGER NOT NULL DEFAULT 0, notified INTEGER NOT NULL DEFAULT 0, UNIQUE(sender,client_id));
  CREATE INDEX IF NOT EXISTS vivo_pending_inbox ON vivo_pending(recipient,delivered,deliver_at);
  CREATE TABLE IF NOT EXISTS vivo_media (id TEXT PRIMARY KEY, sender TEXT NOT NULL, recipient TEXT NOT NULL, total INTEGER NOT NULL, bytes INTEGER NOT NULL, expires INTEGER NOT NULL, complete INTEGER NOT NULL DEFAULT 0);
  CREATE TABLE IF NOT EXISTS vivo_media_chunks (media_id TEXT NOT NULL REFERENCES vivo_media(id) ON DELETE CASCADE, idx INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY(media_id,idx));
  CREATE TABLE IF NOT EXISTS vivo_push_subs (user_id TEXT PRIMARY KEY, endpoint TEXT UNIQUE NOT NULL, subscription TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS vivo_blocks (owner TEXT NOT NULL, peer TEXT NOT NULL, PRIMARY KEY(owner,peer));
  CREATE TABLE IF NOT EXISTS vivo_profile_details (user_id TEXT PRIMARY KEY, display_name TEXT NOT NULL, bio TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS vivo_profile_avatar (user_id TEXT PRIMARY KEY, image TEXT NOT NULL);`);
  const DAY=86400000, TTL=7*DAY, CALL_TTL=120000, CHUNK=131072, MAX_MEDIA=8*1024*1024;
  const validId=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{16,80}$/.test(x);
  const isBlocked=(a,b)=>!!db.prepare('SELECT 1 FROM vivo_blocks WHERE (owner=? AND peer=?) OR (owner=? AND peer=?)').get(a,b,b,a);
  const recipient=(from,to)=>typeof to==='string'&&to.length<=64&&from!==to&&!!existing.get(to)&&!isBlocked(from,to);
  function registered(req,res,next){if(!existing.get(req.arevUser.id))return res.sendStatus(403);next()}
  let push=null;try{push=require('./vivo-push.cjs')}catch(e){if(e.code!=='MODULE_NOT_FOUND')console.error('Push setup unavailable')}
  function ping(to,kind){if(!push)return;const row=db.prepare('SELECT subscription FROM vivo_push_subs WHERE user_id=?').get(to);if(!row)return;void push.send(JSON.parse(row.subscription),kind).catch(e=>{if([404,410].includes(e.statusCode))db.prepare('DELETE FROM vivo_push_subs WHERE user_id=? AND subscription=?').run(to,row.subscription)})}
  function clean(){let n=clock();db.prepare('DELETE FROM vivo_pending WHERE expires<=?').run(n);db.prepare('DELETE FROM vivo_media WHERE expires<=?').run(n);
    const due=db.prepare('SELECT id,recipient,kind FROM vivo_pending WHERE delivered=0 AND notified=0 AND deliver_at<=? AND expires>? LIMIT 40').all(n,n);
    for(const item of due){db.prepare('UPDATE vivo_pending SET notified=1 WHERE id=?').run(item.id);if(item.kind!=='signal')ping(item.recipient,item.kind==='invite'?'call':'message')}
  }
  app.get('/messages/capabilities',requireUser,registered,(req,res)=>res.json({version:5,maxMediaBytes:MAX_MEDIA,chunkBytes:CHUNK,push:!!push,scheduled:true,calls:true}));
  app.post('/messages/send',requireUser,registered,(req,res)=>{
    const from=req.arevUser.id,{to,clientId,ciphertext,kind='message',deliverAt}=req.body||{};let now=clock();
    if(!recipient(from,to))return res.status(400).json({error:'invalid_recipient'});
    if(!validId(clientId)||!['message','invite','signal'].includes(kind))return res.status(400).json({error:'invalid_message_id'});
    if(typeof ciphertext!=='string'||!/^e1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(ciphertext)||ciphertext.length>(kind==='message'?12000:60000))return res.status(400).json({error:'invalid_envelope'});
    const at=deliverAt===undefined?now:deliverAt;
    const old=db.prepare('SELECT * FROM vivo_pending WHERE sender=? AND client_id=?').get(from,clientId),digest=createHash('sha256').update(ciphertext).digest('hex');
    if(old){if(old.recipient!==to||old.digest!==digest||old.kind!==kind)return res.status(409).json({error:'message_id_conflict'});return res.status(old.delivered?200:202).json({id:old.id,status:old.delivered?'delivered':old.deliver_at>now?'scheduled':'queued'})}
    if(!Number.isSafeInteger(at)||at<now-60000||at>now+TTL||(kind!=='message'&&deliverAt!==undefined))return res.status(400).json({error:'invalid_schedule'});
    clean();const global=db.prepare('SELECT count(*) AS n FROM vivo_pending').get().n;const ownCount=db.prepare('SELECT count(*) AS n FROM vivo_pending WHERE sender=? AND delivered=0').get(from).n;const targetCount=db.prepare('SELECT count(*) AS n FROM vivo_pending WHERE recipient=? AND delivered=0').get(to).n;
    if(global>=5000||ownCount>=100||targetCount>=100)return res.status(429).json({error:'delivery_busy'});
    const id=randomUUID(),expires=at+(kind==='message'?TTL:CALL_TTL);db.prepare('INSERT INTO vivo_pending(id,sender,recipient,client_id,ciphertext,digest,kind,deliver_at,expires) VALUES(?,?,?,?,?,?,?,?,?)').run(id,from,to,clientId,ciphertext,digest,kind,at,expires);
    res.status(202).json({id,status:at>now?'scheduled':'queued'});clean();
  });
  app.get('/messages/poll',requireUser,registered,(req,res)=>{
    const now=clock(),id=req.arevUser.id;const rows=db.prepare('SELECT id,client_id AS clientId,sender AS "from",ciphertext,kind,deliver_at AS time FROM vivo_pending WHERE recipient=? AND delivered=0 AND deliver_at<=? AND expires>? ORDER BY deliver_at,id LIMIT 30').all(id,now,now).filter(m=>!isBlocked(id,m.from));res.json({messages:rows});
  });
  app.post('/messages/ack',requireUser,registered,(req,res)=>{
    const id=req.body?.id;if(typeof id!=='string'||id.length>64)return res.sendStatus(400);
    const result=db.prepare('UPDATE vivo_pending SET delivered=1,ciphertext=\'\' WHERE id=? AND recipient=?').run(id,req.arevUser.id);if(!result.changes)return res.sendStatus(404);res.sendStatus(204);
  });
  app.post('/messages/media/start',requireUser,registered,(req,res)=>{
    const from=req.arevUser.id,{id,to,total,bytes}=req.body||{};if(!recipient(from,to)||!validId(id)||!Number.isInteger(bytes)||bytes<1||bytes>MAX_MEDIA||total!==Math.ceil(bytes/CHUNK))return res.sendStatus(400);
    clean();const old=db.prepare('SELECT * FROM vivo_media WHERE id=?').get(id);if(old){if(old.sender!==from||old.recipient!==to||old.bytes!==bytes||old.total!==total)return res.sendStatus(409);return res.json({id,total})}
    const userBytes=db.prepare('SELECT coalesce(sum(bytes),0) AS n FROM vivo_media WHERE sender=?').get(from).n,global=db.prepare('SELECT coalesce(sum(bytes),0) AS n FROM vivo_media').get().n;if(userBytes+bytes>32*1024*1024||global+bytes>128*1024*1024)return res.status(429).json({error:'media_storage_full'});
    db.prepare('INSERT INTO vivo_media(id,sender,recipient,total,bytes,expires) VALUES(?,?,?,?,?,?)').run(id,from,to,total,bytes,clock()+TTL);res.status(201).json({id,total});
  });
  app.post('/messages/media/chunk',requireUser,registered,(req,res)=>{
    const {id,index,data}=req.body||{},m=validId(id)?db.prepare('SELECT * FROM vivo_media WHERE id=?').get(id):null;if(!m||m.sender!==req.arevUser.id||m.expires<=clock())return res.sendStatus(404);
    if(!Number.isInteger(index)||index<0||index>=m.total||typeof data!=='string'||data.length>180000||!/^m1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]+$/.test(data))return res.sendStatus(400);
    const enc=Buffer.from(data.split('.')[2],'base64url'),expected=index===m.total-1?m.bytes-CHUNK*index:CHUNK;if(enc.length!==expected+16)return res.sendStatus(400);
    const old=db.prepare('SELECT data FROM vivo_media_chunks WHERE media_id=? AND idx=?').get(id,index);if(old&&old.data!==data)return res.sendStatus(409);if(!old)db.prepare('INSERT INTO vivo_media_chunks VALUES(?,?,?)').run(id,index,data);
    const count=db.prepare('SELECT count(*) AS n FROM vivo_media_chunks WHERE media_id=?').get(id).n;if(count===m.total)db.prepare('UPDATE vivo_media SET complete=1 WHERE id=?').run(id);res.json({complete:count===m.total});
  });
  app.post('/messages/media/get',requireUser,registered,(req,res)=>{
    const {id,index}=req.body||{},m=validId(id)?db.prepare('SELECT * FROM vivo_media WHERE id=?').get(id):null;const who=req.arevUser.id;if(!m||!m.complete||m.expires<=clock()||![m.sender,m.recipient].includes(who)||isBlocked(m.sender,m.recipient))return res.sendStatus(404);
    if(!Number.isInteger(index)||index<0||index>=m.total)return res.sendStatus(400);const row=db.prepare('SELECT data FROM vivo_media_chunks WHERE media_id=? AND idx=?').get(id,index);if(!row)return res.sendStatus(404);res.json({data:row.data});
  });
  app.post('/messages/profile/details',requireUser,registered,(req,res)=>{const {displayName,bio,avatar}=req.body||{};if(typeof displayName!=='string'||displayName.trim().length<1||displayName.length>60||typeof bio!=='string'||bio.length>240)return res.sendStatus(400);if(avatar!==undefined&&avatar!==null){if(typeof avatar!=='string'||avatar.length>11000||!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(avatar))return res.sendStatus(400);const bytes=Buffer.from(avatar.split(',')[1],'base64');if(bytes.length<4||bytes[0]!==255||bytes[1]!==216||bytes[bytes.length-2]!==255||bytes[bytes.length-1]!==217)return res.sendStatus(400)}db.prepare('INSERT INTO vivo_profile_details VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET display_name=excluded.display_name,bio=excluded.bio').run(req.arevUser.id,displayName.trim(),bio.trim());if(avatar===null)db.prepare('DELETE FROM vivo_profile_avatar WHERE user_id=?').run(req.arevUser.id);else if(avatar!==undefined)db.prepare('INSERT INTO vivo_profile_avatar VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET image=excluded.image').run(req.arevUser.id,avatar);res.json({displayName:displayName.trim(),bio:bio.trim()})});
  app.get('/messages/profile/details',requireUser,registered,(req,res)=>{const row=db.prepare('SELECT display_name AS displayName,bio FROM vivo_profile_details WHERE user_id=?').get(req.arevUser.id);res.json({...((row)||{displayName:req.arevUser.name||'',bio:''}),avatar:db.prepare('SELECT image FROM vivo_profile_avatar WHERE user_id=?').get(req.arevUser.id)?.image||null})});
  app.post('/messages/block',requireUser,registered,(req,res)=>{const {id,blocked}=req.body||{},who=req.arevUser.id;if(typeof id!=='string'||id===who||!existing.get(id)||typeof blocked!=='boolean')return res.sendStatus(400);if(blocked){db.prepare('INSERT OR IGNORE INTO vivo_blocks VALUES(?,?)').run(who,id);db.prepare('DELETE FROM vivo_pending WHERE delivered=0 AND ((sender=? AND recipient=?) OR (sender=? AND recipient=?))').run(who,id,id,who)}else db.prepare('DELETE FROM vivo_blocks WHERE owner=? AND peer=?').run(who,id);res.json({blocked})});
  app.get('/messages/blocks',requireUser,registered,(req,res)=>res.json({ids:db.prepare('SELECT peer FROM vivo_blocks WHERE owner=?').all(req.arevUser.id).map(x=>x.peer)}));
  app.get('/messages/push/key',requireUser,registered,(req,res)=>push?res.json({publicKey:push.publicKey}):res.sendStatus(503));
  app.post('/messages/push/subscribe',requireUser,registered,(req,res)=>{if(!push)return res.sendStatus(503);const sub=push.validate(req.body?.subscription);if(!sub)return res.sendStatus(400);const owner=req.arevUser.id;try{db.prepare('INSERT INTO vivo_push_subs VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET endpoint=excluded.endpoint,subscription=excluded.subscription').run(owner,sub.endpoint,JSON.stringify(sub))}catch{return res.status(409).json({error:'subscription_in_use'})}res.sendStatus(204)});
  app.post('/messages/push/unsubscribe',requireUser,registered,(req,res)=>{db.prepare('DELETE FROM vivo_push_subs WHERE user_id=?').run(req.arevUser.id);res.sendStatus(204)});
  const timer=setInterval(clean,5000);timer.unref();return {clean,close:()=>clearInterval(timer)};
}
module.exports=installMessenger;
