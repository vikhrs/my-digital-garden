'use strict';
const fs=require('node:fs'),path=require('node:path');
const {createPublicKey}=require('node:crypto');
const webPush=require('./vivo-push-deps/node_modules/web-push');
const file=path.join(__dirname,'vivo-vapid.json');
if(!fs.existsSync(file))fs.writeFileSync(file,JSON.stringify(webPush.generateVAPIDKeys()),{mode:0o600,flag:'wx'});
const vapid=JSON.parse(fs.readFileSync(file,'utf8'));webPush.setVapidDetails('https://web.arevchat.com',vapid.publicKey,vapid.privateKey);
const hosts=new Set(['fcm.googleapis.com','updates.push.services.mozilla.com','web.push.apple.com']);
function validate(sub){try{if(!sub||typeof sub.endpoint!=='string'||sub.endpoint.length>2048)return null;const u=new URL(sub.endpoint);if(u.protocol!=='https:'||u.port||u.username||u.password||u.hash||!hosts.has(u.hostname))return null;const {p256dh,auth}=sub.keys||{};if(!/^[A-Za-z0-9_-]{87}$/.test(p256dh)||!/^[A-Za-z0-9_-]{22}$/.test(auth))return null;const pub=Buffer.from(p256dh,'base64url');if(pub.length!==65||pub[0]!==4)return null;createPublicKey({key:{kty:'EC',crv:'P-256',x:pub.subarray(1,33).toString('base64url'),y:pub.subarray(33).toString('base64url')},format:'jwk'});return {endpoint:u.href,keys:{p256dh,auth}}}catch{return null}}
const send=(sub,kind)=>{const s=validate(sub);if(!s)return Promise.reject(Error('Invalid subscription'));return webPush.sendNotification(s,JSON.stringify({kind:kind==='call'?'call':'message'}),{TTL:kind==='call'?90:3600,urgency:'high',timeout:8000,topic:kind==='call'?'arev-call':'arev-message'})};
module.exports={publicKey:vapid.publicKey,validate,send};
