'use strict';
// Renewable, device-bound sessions. The bearer is short lived; only a
// hashed rotating refresh credential is retained indefinitely in SQLite.
const jwt=require('jsonwebtoken'),{createHash,timingSafeEqual}=require('node:crypto');
const hash=s=>createHash('sha256').update(s).digest('hex');
const validSecret=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{43}$/.test(s);
const validId=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{16,80}$/.test(s);
const eq=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.length===64&&b.length===64&&timingSafeEqual(Buffer.from(a,'ascii'),Buffer.from(b,'ascii'));
function create(db,{secret=process.env.JWT_SECRET,now=Date.now}={}){
 if(typeof secret!=='string'||secret.length<64)throw Error('Missing secure JWT configuration');
 const options={algorithms:['HS256'],issuer:'arevchat',audience:'arevchat-api'};
 db.exec('CREATE TABLE IF NOT EXISTS vivo_session_refresh (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, device_id TEXT NOT NULL UNIQUE, current_hash TEXT NOT NULL, previous_hash TEXT, changed INTEGER NOT NULL)');
 const row=id=>db.prepare('SELECT * FROM vivo_session_refresh WHERE id=?').get(id);
 const eligible=(user,device)=>!!db.prepare('SELECT 1 FROM vivo6_devices d JOIN users u ON u.id=d.user_id JOIN messenger_profiles p ON p.user_id=u.id WHERE d.user_id=? AND d.id=? AND d.revoked=0 AND NOT EXISTS (SELECT 1 FROM vivo6_suspended s WHERE s.user_id=u.id)').get(user,device);
 const getDevice=(user,token)=>typeof user==='string'&&validSecret(token)?db.prepare('SELECT id FROM vivo6_devices WHERE user_id=? AND token_hash=? AND revoked=0').get(user,hash(token)):null;
 const deny=res=>res.status(403).json({error:'persistent_session_revoked'});
 const response=(res,session)=>{res.set?.('Cache-Control','no-store');const token=jwt.sign({sub:session.user_id,sid:session.id},secret,{algorithm:'HS256',expiresIn:'1h',issuer:'arevchat',audience:'arevchat-api'});return res.json({sessionId:session.id,token})};
 // Check the server-side session for every renewed JWT, including old
 // non-v6 routes. The original auth middleware still performs verification.
 function guardAccess(req,res,next){
  const bearer=String(req.headers?.authorization||'');
  if(!bearer.startsWith('Bearer '))return next();
  let payload;try{payload=jwt.verify(bearer.slice(7),secret,options)}catch{return next()}
  if(payload.sid===undefined)return next();
  const session=validId(payload.sid)?row(payload.sid):null;
  if(!session||session.user_id!==payload.sub||!eligible(session.user_id,session.device_id))return deny(res);
  // Device proof is required by v6 routes already. Do not remove any
  // existing authorization checks for older routes.
  return next();
 }
 function install(app,requireUser){
  app.post('/v6/session/start',requireUser,(req,res)=>{
   const user=req.arevUser?.id,{id,refresh}=req.body||{},device=getDevice(user,req.headers?.['x-arev-device']);
   if(!device||!eligible(user,device.id))return deny(res);
   if(!validId(id)||!validSecret(refresh))return res.sendStatus(400);
   const digest=hash(refresh),existing=row(id);
   if(existing){if(existing.user_id!==user||existing.device_id!==device.id||!eq(existing.current_hash,digest))return res.sendStatus(409);return response(res,existing)}
   db.exec('BEGIN IMMEDIATE');try{
    // One session per device. A fresh successful sign-in replaces the
    // old session and invalidates JWTs previously issued for it.
    db.prepare('DELETE FROM vivo_session_refresh WHERE device_id=?').run(device.id);
    db.prepare('INSERT INTO vivo_session_refresh VALUES(?,?,?,?,NULL,?)').run(id,user,device.id,digest,now());db.exec('COMMIT');
   }catch(e){db.exec('ROLLBACK');throw e}
   return response(res,row(id));
  });
  app.post('/v6/session/renew',(req,res)=>{
   const {id,refresh,next}=req.body||{};if(!validId(id)||!validSecret(refresh)||!validSecret(next)||refresh===next)return res.sendStatus(400);
   const session=row(id);if(!session||!eligible(session.user_id,session.device_id))return deny(res);
   const device=getDevice(session.user_id,req.headers?.['x-arev-device']);if(!device||device.id!==session.device_id)return deny(res);
   const oldHash=hash(refresh),nextHash=hash(next);
   // Exact retries after a lost response are safe only if the caller
   // already knows the new secret. A stale token cannot choose a new one.
   if(eq(session.previous_hash,oldHash)&&eq(session.current_hash,nextHash))return response(res,session);
   if(!eq(session.current_hash,oldHash))return deny(res);
   const r=db.prepare('UPDATE vivo_session_refresh SET previous_hash=current_hash,current_hash=?,changed=? WHERE id=? AND current_hash=?').run(nextHash,now(),id,oldHash);
   if(!r.changes)return res.status(409).json({error:'session_retry'});
   return response(res,row(id));
  });
  app.post('/v6/session/end',(req,res)=>{
   const {id,refresh,next}=req.body||{};if(!validId(id)||!validSecret(refresh))return res.sendStatus(400);
   const session=row(id);if(!session)return res.sendStatus(204);
   const device=getDevice(session.user_id,req.headers?.['x-arev-device']);if(!device||device.id!==session.device_id)return deny(res);
   const oldHash=hash(refresh);
   if(!eq(session.current_hash,oldHash)&&!(validSecret(next)&&eq(session.previous_hash,oldHash)&&eq(session.current_hash,hash(next))))return deny(res);
   db.prepare('DELETE FROM vivo_session_refresh WHERE id=?').run(id);return res.sendStatus(204);
  });
 }
 return Object.freeze({guardAccess,install});
}
module.exports={create};
