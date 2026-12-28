/* Report evidence is encrypted for the administrator before it leaves this device. */
'use strict';
const REPORT_TOPIC='arevchat_report_v1';
const REPORT_REASONS=['Spam','Insults','Fraud','Prohibited content','Terrorism','Violence','Sexual content','Fake account','Other'];
const REPORT_JPEG=/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/;

async function reportPreparePhoto(file){
 if(!file.size||file.size>20*1024*1024||!/^image\/(?:jpeg|png|webp|heic|heif|avif)$/i.test(file.type||'')&&
     (!!file.type&&file.type!=='application/octet-stream'||!/\.(?:jpe?g|png|webp|heic|heif|avif)$/i.test(file.name)))throw Error('format');
 const url=URL.createObjectURL(file);
 try{
  const im=new Image();im.src=url;await im.decode();
  if(!im.naturalWidth||!im.naturalHeight||im.naturalWidth*im.naturalHeight>65e6)throw Error('size');
  const cv=document.createElement('canvas'),ctx=cv.getContext('2d',{alpha:false});
  if(!ctx)throw Error('canvas');
  for(const [edge,q] of [[1600,.89],[1600,.74],[1280,.74],[1024,.69],[800,.66],[640,.62]]){
   const s=Math.min(1,edge/Math.max(im.naturalWidth,im.naturalHeight));
   cv.width=Math.max(1,Math.round(im.naturalWidth*s));cv.height=Math.max(1,Math.round(im.naturalHeight*s));
   ctx.fillStyle='#fff';ctx.fillRect(0,0,cv.width,cv.height);ctx.drawImage(im,0,0,cv.width,cv.height);
   const img=cv.toDataURL('image/jpeg',q);
   if(img.length<=360000&&REPORT_JPEG.test(img))return img;
  }
  throw Error('size');
 }finally{URL.revokeObjectURL(url)}
}

async function reportSealer(cur){
 const alg={name:'ECDH',namedCurve:'P-256'};
 const eph=await crypto.subtle.generateKey(alg,true,['deriveKey']);
 const pub=await crypto.subtle.importKey('jwk',adJ(cur.e),alg,false,[]);
 const key=await crypto.subtle.deriveKey({name:'ECDH',public:pub},eph.privateKey,{name:'AES-GCM',length:256},false,['encrypt']);
 const {x,y}=await crypto.subtle.exportKey('jwk',eph.publicKey),te=new TextEncoder();
 return async(topic,value)=>{
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const ct=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:te.encode(topic)},key,te.encode(JSON.stringify(value)));
  return JSON.stringify({v:2,q:cur.seq,x,y,iv:adE(iv),c:adE(ct)});
 };
}

function complaintSheet(target){
 if(!me||!target||target===me||target===SYSU||users()[target]?.bot)return;
 const owner=me,rl=guardLabel,x=k=>esc(X(k));
 openSheet(`<div class="bar" style="justify-content:space-between"><b>${x('Report on @')}${esc(target)}</b><button type="button" class="ibtn" data-act="close" aria-label="${esc(rl('Закрыть','Close'))}">${ic('close')}</button></div>
 <form id="crForm" class="grp" style="border:0;box-shadow:none">
 <label class="sub" for="crReason">${x('Reason for the report')}</label>
 <select id="crReason" class="inp" required><option value="">${x('Choose a reason for the report')}</option>${REPORT_REASONS.map(r=>`<option value="${esc(r)}">${r==='Terrorism'?esc(rl('Терроризм','Terrorism')):x(r)}</option>`).join('')}</select>
 <label class="sub" style="display:block;margin-top:12px" for="crT">${x('Explanation')}</label>
 <textarea id="crT" class="inp" rows="4" maxlength="3000" required placeholder="${x('Describe what happened')}"></textarea>
 <input id="crFile" type="file" accept="image/*" hidden>
 <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:10px">
 <button class="pill" id="crPickPhoto" type="button">＋ ${esc(rl('Приложить фото','Attach photo'))}</button>
 <button class="pill" id="crRemovePhoto" type="button" hidden>${esc(rl('Убрать фото','Remove photo'))}</button>
 </div>
 <img id="crPreview" alt="${esc(rl('Фото к жалобе','Report photo'))}" hidden style="max-width:100%;max-height:160px;object-fit:contain;margin-top:8px;border-radius:10px">
 <div class="sub" style="margin-top:8px">${esc(rl('Описание и фото получит администратор. Фото необязательно.','The administrator will receive your description and photo. The photo is optional.'))}</div>
 <div class="sub" id="crStatus" role="status" aria-live="polite"></div>
 <button class="btn" id="crSubmit" type="submit" style="margin-top:12px">${x('Send report')}</button></form>`);
 const form=$('#crForm'),reason=$('#crReason'),note=$('#crT'),file=$('#crFile'),pick=$('#crPickPhoto'),remove=$('#crRemovePhoto'),preview=$('#crPreview'),status=$('#crStatus'),send=$('#crSubmit');
 let photo='',busy=false,reading=false,id='',rev=0,vivoPacket=null;
 const current=()=>form.isConnected&&me===owner;
 const buttons=()=>{send.disabled=busy||reading;pick.disabled=busy;remove.disabled=busy;reason.disabled=busy;note.disabled=busy};
 const paint=()=>{preview.hidden=!photo;remove.hidden=!photo&&!reading;if(photo)preview.src=photo;else preview.removeAttribute('src');buttons()};
 reason.onchange=note.oninput=()=>{id='';vivoPacket=null};
 pick.onclick=()=>{file.value='';file.click()};
 remove.onclick=()=>{rev++;photo='';id='';vivoPacket=null;reading=false;file.value='';status.textContent='';paint()};
 file.onchange=async()=>{
  const selected=file.files?.[0];file.value='';if(!selected||busy)return;
  const n=++rev;reading=true;status.textContent=rl('Подготавливаем фото…','Preparing photo…');paint();
  try{const img=await reportPreparePhoto(selected);if(current()&&rev===n){photo=img;id='';vivoPacket=null;status.textContent=''}}
  catch(e){if(current()&&rev===n)status.textContent=rl('Не удалось открыть фото. Попробуй JPG или PNG до 20 МБ.','Could not open the photo. Try a JPG or PNG up to 20 MB.')}
  finally{if(current()&&rev===n){reading=false;paint()}}
 };
 form.onsubmit=async e=>{
  e.preventDefault();if(!current()||busy||reading)return;
  const r=reason.value,body=note.value.trim();
  if(!REPORT_REASONS.includes(r)){status.textContent=X('Choose a reason for the report');reason.focus();return}
  if(!body){status.textContent=X('Describe the reason in more detail');note.focus();return}
  busy=true;buttons();status.textContent=rl('Отправляем жалобу…','Sending report…');
  try{
   const tr=window.AreVOriginalBindings?.transport();if(tr){const peer=await tr.lookup(target);if(!current()||tr!==window.AreVOriginalBindings.transport())return;if(users()[target]?.publicId!==peer.id)throw Error('Report recipient changed');if(!vivoPacket)vivoPacket=await window.AreVOriginalReport.pack(tr,peer.id,{reason:r,text:body,photo:photo||''});if(!current())return;await window.AreVOriginalReport.send(tr,vivoPacket);if(current()){closeSheet();toast(X('Report sent'))}return}
   if(!id)id=adE(crypto.getRandomValues(new Uint8Array(16)));
   const seal=await reportSealer(ADS.keys[ADS.keys.length-1]);
   const rows=[{topic:REPORT_TOPIC,msg:await seal(REPORT_TOPIC,{id,from:owner,to:target,reason:r,text:body,photo:!!photo,ts:Date.now()})}];
   if(photo){const topic='arevchat_report_photo_'+id;rows.push({topic,msg:await seal(topic,photo)})}
   if(!current())return;
   await hedgedPost(JSON.stringify({action:'post',rows}),24000,[0,4500]);
   if(current()){closeSheet();toast(X('Report sent'))}
  }catch(e){if(current())status.textContent=rl('Не удалось отправить жалобу. Проверь соединение и попробуй снова.','Could not send the report. Check your connection and try again.')}
  finally{busy=false;if(current())buttons()}
 };
}
