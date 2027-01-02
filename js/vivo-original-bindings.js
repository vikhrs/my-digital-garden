/* Bind the unchanged original composer, chat index, and renderer to the verified migration transport. */
'use strict';
(function(root){
 let current=null,source=null,prefs=null,startSync=null,stopDelivery=null,interval=0,epoch=0,publicBadges=new Map();
 function rememberBadges(username,p){if(!source)return;publicBadges.set(username,{verification:['genuine','partner','face','official'].includes(p.verification)?p.verification:null,organizations:Array.isArray(p.organizations)?p.organizations:[]})}
 function disconnect(){root.AreVCallDeliveryWake=null;root.AreVRefreshPresence=null;root.AreVCachePeerPresence=null;root.__arevOriginalIce=null;root.__arevOriginalIceAt=0;root.__arevOriginalIceSource=null;root.AreVWakeDelivery=null;root.AreVClaimInbox=null;root.AreVNotifyLocalHistory=null;root.AreVOriginalFavorites?.disconnect();root.AreVOriginalStories?.disconnect();root.AreVOriginalGifts?.disconnect();stopDelivery?.();root.AreVPrimeForeground=null;root.AreVCancelForegroundPrime=null;epoch++;stopDelivery=null;publicBadges.clear();clearInterval(interval);interval=0;startSync=null;current?.close();current=null;source=null;prefs?.close();prefs=null}
 // Migrate only the verified UUID's own history. Persist new encrypted slots before switching the index.
 async function migrateName(from,to,id,ownRename=false){if(from===to)return;const db=users(),owner=me,ownId=db[owner]?.ruid;if(!ownId||!db[from]||db[from].publicId!==id||ownRename!==(from===owner))throw Error('Name identity changed');if(db[to]&&db[to].publicId!==id)throw Error('Username conflicts with local identity');const nextOwner=ownRename?to:owner,kmap=k=>ckey(...k.split('::').map(x=>x===from?to:x)),rewrite=m=>{const x={...m};for(const k of ['from','to'])if(x[k]===from)x[k]=to;if(x.rp?.n===from)x.rp={...x.rp,n:to};if(x.rx&&Object.hasOwn(x.rx,from)){x.rx={...x.rx,[to]:x.rx[from]};delete x.rx[from]}return x};const keys=chatIdx().filter(k=>k.split('::').includes(from)&&k.split('::').includes(owner)),next=new Map();
  for(const k of keys){clearTimeout(MSGQ[k]);delete MSGQ[k];if(MSGWR[messageSlot(owner,k)])await MSGWR[messageSlot(owner,k)].catch(()=>{});const nk=kmap(k),a=msgs(k).map(rewrite),rows=next.get(nk)||(!ownRename&&nk!==k?structuredClone(msgs(nk)):[]);for(const m of a)if(!rows.some(n=>n.id===m.id))rows.push(m);next.set(nk,rows)}
  for(const [k,rows] of next){const slot='arev-local-history/v3/'+JSON.stringify([nextOwner,ownId,k]),iv=crypto.getRandomValues(new Uint8Array(12)),ct=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:new TextEncoder().encode(slot)},DEVK,new TextEncoder().encode(JSON.stringify(rows)));await guardWrite(slot,{v:3,iv:b64u(iv),ct:b64u(new Uint8Array(ct))})}
  const marks={};for(const [k,value] of Object.entries(arevHistoryMarks(owner)))marks[k.split('::').includes(from)?kmap(k):k]=value;localStorage['arevChatCutoffs:'+nextOwner+':'+ownId]=JSON.stringify(marks);
  for(const prefix of ['psArch_','psPinC_','psMute_','psBlk_','psAl_','psPriv_','psStSeen_','psArchHide_','gFavW_','gSysW_']){const raw=localStorage[prefix+owner];if(raw===undefined)continue;let value=raw;try{const v=JSON.parse(raw);if(['psArch_','psPinC_'].includes(prefix))value=JSON.stringify(v.map(k=>k.split('::').includes(from)?kmap(k):k));else if(['psMute_','psBlk_'].includes(prefix))value=JSON.stringify(v.map(n=>n===from?to:n));else if(prefix==='psAl_'&&Object.hasOwn(v,from)){v[to]=v[from];delete v[from];value=JSON.stringify(v)}}catch{}localStorage[prefix+nextOwner]=value}
  const schedSlot='psVivoSched_'+ownId,a=J(schedSlot,[]);if(Array.isArray(a)){for(const s of a){if(!s?.target)continue;if(s.chat?.split('::').includes(from))s.chat=kmap(s.chat);if(s.target.k?.split('::').includes(from))s.target.k=kmap(s.target.k);if(s.target.owner===from)s.target.owner=to;if(s.target.peer===from)s.target.peer=to}localStorage[schedSlot]=JSON.stringify(a)}
  db[to]={...db[from],publicName:to};delete db[from];saveUsers(db);const index=chatIdx().map(k=>keys.includes(k)?kmap(k):k);saveIdx([...new Set(index)]);for(const k of keys)delete MEM[k];for(const [k,rows] of next)MEM[k]=rows;if(ownRename){me=to;localStorage[vivoAccountStorageKey('ownerUsername')]=to}else if(chat&&keys.includes(chat))chat=kmap(chat);if(window.__M)window.__M=null
 }
 function attach({profile,transport,store,deferSync=false}){
  if(!profile?.id||profile.username!==me||!store?.get||!store?.put||!transport||users()[me]?.ruid!==profile.id)throw Error('Verified original account context required');disconnect();const version=epoch,owner=me;if(root.AreVConnectionInfo){for(const k of ['send','sendAt','call','callAt','recv_chat','recv_call','recv_all'])delete root.AreVConnectionInfo[k];Object.assign(root.AreVConnectionInfo,root.AreVReadDiagnostic?.()||{})}
  const assertActive=()=>{if(version!==epoch||owner!==me||users()[me]?.ruid!==profile.id)throw Error('Account changed')};
  const peerCache=new Map(),receiptCache=new Map(),receiptJobs=new Set();let noticeAt=0,receiveFailureSince=0,tabSync=null,roleController=null;
  // A receipt can arrive while the original send response is still in flight.
  // Keep the authenticated status briefly and apply it after the message's
  // durable local ID is available; never replace read with delivered.
  function applyCachedReceipts(){
   if(version!==epoch||owner!==me||!current)return;
   for(const k of chatIdx().filter(k=>k.split('::').includes(owner))){
    if(receiptJobs.has(k))continue;const updates=Object.create(null);
    for(const m of msgs(k)){if(m.from!==owner||m.del||!m.vivoCid)continue;const value=receiptCache.get(m.vivoCid);if(value==='read'&&!m.rd||value==='delivered'&&!m.dl)updates[m.vivoCid]=value}
    if(!Object.keys(updates).length)continue;
    const bridge=current;receiptJobs.add(k);void bridge.applyStatuses(k,updates).then(()=>{if(version===epoch&&current===bridge){receiptJobs.delete(k);if(msgs(k).some(m=>m.from===owner&&!m.del&&m.vivoCid&&receiptCache.has(m.vivoCid)&&receiptCache.get(m.vivoCid)!==updates[m.vivoCid]&&(receiptCache.get(m.vivoCid)==='read'?!m.rd:!m.dl)))applyCachedReceipts()}}).catch(()=>receiptJobs.delete(k))
   }
  }
  function rememberReceipts(statuses){if(!statuses||typeof statuses!=='object')return;for(const [id,state] of Object.entries(statuses)){if(!/^[A-Za-z0-9_-]{16,80}$/.test(id)||!['delivered','read'].includes(state))continue;const old=receiptCache.get(id);receiptCache.delete(id);receiptCache.set(id,old==='read'?'read':state)}while(receiptCache.size>500)receiptCache.delete(receiptCache.keys().next().value);applyCachedReceipts()}

  function presenceFields(p,old={}){if(!Object.hasOwn(p,'lastSeen'))return {};const observed=Number(p.observedAt||p.presenceAt)||0;if(observed&&old.vivoPresenceAt>=observed)return {};return {vivoSeen:Number.isFinite(p.lastSeen)&&p.lastSeen>0?p.lastSeen:null,vivoSeenChecked:Date.now(),vivoOnline:typeof p.online==='boolean'?p.online:null,vivoPresenceAt:observed}}
  function applyPresence(p){if(!p?.id||!Object.hasOwn(p,'lastSeen'))return;const db=users(),name=Object.keys(db).find(n=>n!==owner&&db[n]?.publicId===p.id);if(!name)return;Object.assign(db[name],presenceFields(p,db[name]));saveUsers(db);if(view==='chat'&&chat&&peerOf(chat)===name)chatState();else if(view==='chats')arevPaintListPresence()}
  root.AreVCachePeerPresence=p=>{if(active())applyPresence(p)};
  const host={
   incomingFailure:pending=>{assertActive();if(!pending){noticeAt=0;receiveFailureSince=0;return}const now=Date.now();if(!receiveFailureSince)receiveFailureSince=now;if(!document.hidden&&now-receiveFailureSince>=12000&&now-noticeAt>=60000){noticeAt=now;toast(({ru:'Некоторые сообщения пока не удалось получить. Повторяем попытки.',hy:'Որոշ հաղորդագրություններ դեռ չեն ստացվել։ Կրկին փորձում ենք։',el:'Ορισμένα μηνύματα δεν έχουν ληφθεί ακόμη. Γίνεται νέα προσπάθεια.',ar:'تعذّر استلام بعض الرسائل حتى الآن. تجري إعادة المحاولة.'})[lang]||'Some messages could not be received yet. Retrying.')}},
   read:async k=>{assertActive();return structuredClone(msgs(k))},
   write:async(k,rows)=>{assertActive();if(!k.split('::').includes(owner))throw Error('Wrong account');const i=chatIdx();if(!i.includes(k)){i.push(k);saveIdx(i)}saveMsgs(k,rows);clearTimeout(MSGQ[k]);delete MSGQ[k];if(!await persistMsgs(k))throw Error('Message was not saved');assertActive()},
   // A new/confirmed simple text is durable in the encrypted account vault.
   // Whole-chat saves continue in the background without delaying the network.
   writeText:async(k,rows,row,received=false)=>{assertActive();if(!k.split('::').includes(owner))throw Error('Wrong account');
    try{await saveMessageJournal(k,row)}catch(_){return host.write(k,rows)}
    assertActive();const i=chatIdx();if(!i.includes(k)){i.push(k);saveIdx(i)}
    const live=msgs(k),old=live.find(m=>m.id===row.id);
    // Awaiting encryption must not replace messages typed during that write.
    if(!old&&row.from===owner&&!received){forgetMessageJournal(k,row.id);return}
    if(old?.del){forgetMessageJournal(k,row.id);return}
    const merged=old?{...row,...old}:row;
    if(old){for(const key of ['ok','dl','rd','r','s'])if(row[key]===true)merged[key]=true;for(const key of ['vivoId','vivoCid'])if(row[key])merged[key]=row[key]}
    saveMsgs(k,old?live.map(m=>m.id===row.id?merged:m):[...live,merged]);root.AreVNotifyLocalHistory?.(k);assertActive()
   },
   remember:async p=>{assertActive();if(!p?.id||p.username===owner||!(/^[a-z0-9_]{3,20}$/.test(p.username)))throw Error('Invalid peer');let db=users();const previous=Object.keys(db).find(n=>n!==p.username&&n!==owner&&db[n]?.publicId===p.id);if(previous){await migrateName(previous,p.username,p.id,false);assertActive();peerCache.delete(previous);db=users()}const old=db[p.username];if(old?.publicId&&old.publicId!==p.id)throw Error('Profile identity changed');if(p.compact===true){db[p.username]={...old,peer:true,hash:'peer:',publicId:p.id,publicName:p.username,nick:p.name||old?.nick||p.username,reg:Date.parse(p.createdAt)||old?.reg||0,t:old?.t||Date.now()};saveUsers(db);peerCache.set(p.username,p);if(!old?.publicId){void transport.byId(p.id).then(full=>host.remember(full)).then(()=>{if(version===epoch&&owner===me&&view==='chats'&&$('#clist'))drawChatList()}).catch(()=>{})}return}db[p.username]={...old,peer:true,hash:'peer:',publicId:p.id,publicName:p.username,nick:p.name||p.username,bio:p.bio||'',avatar:p.avatar||'',bd:p.birthday||'',loc:p.location||'',pbg:p.cover||'',uid:p.uid||old?.uid||'',uidCanonical:!!p.uid,reg:Date.parse(p.createdAt)||old?.reg||0,t:old?.t||Date.now(),...presenceFields(p,old)};saveUsers(db);rememberBadges(p.username,p);peerCache.set(p.username,p)},
   peer:async n=>{assertActive();return peerCache.get(n)||((users()[n]?.publicId)?{id:users()[n].publicId}:null)},
   get:async k=>{assertActive();const row=await store.get(k);if(!row)return null;if(row.v!==1||!DEVK)throw Error('Local event store unavailable');const bytes=await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64u(row.iv),additionalData:new TextEncoder().encode(k)},DEVK,unb64u(row.ct));assertActive();return JSON.parse(new TextDecoder().decode(bytes))},
   put:async(k,v)=>{assertActive();if(!DEVK)throw Error('Local event store unavailable');const iv=crypto.getRandomValues(new Uint8Array(12)),ct=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:new TextEncoder().encode(k)},DEVK,new TextEncoder().encode(JSON.stringify(v)));assertActive();await store.put(k,{v:1,iv:b64u(iv),ct:b64u(new Uint8Array(ct))})},
   media:async(row,blob,info)=>{assertActive();const mid='vivo_'+profile.id+'_'+row.clientId;await idbPut(mid,blob);assertActive();return {mid,name:info.name||'Attachment',size:blob.size,kind:info.circle?'circle':blob.type.startsWith('image/')?'image':blob.type.startsWith('video/')?'video':blob.type.startsWith('audio/')?'voice':'file'}},
   refresh:()=>{assertActive();if(view==='chat'&&chat&&$('#ml'))drawMsgs();else if(view==='chats'&&$('#clist'))drawChatList();updateNavBadge();applyCachedReceipts()},
   readVisible:k=>{if(view==='chat'&&chat===k&&!document.hidden&&$('#ml'))markRead(k)},
   clear:async(k,ts)=>{assertActive();wipeChat(k,ts);await persistMsgs(k);assertActive()},
   signal:async event=>{assertActive();if(tabSync&&!tabSync.isLeader())throw Error('Inbox moved to another tab');await onSig(event);assertActive()},
   confirmed:(u,p,id)=>window.arevSentSound?.confirmed(u,p,id)
  };
  current=root.AreVOriginalChat.create({profile,transport,host});source=transport;const savedKey=ckey(owner,owner),savedHost={pending:async()=>{assertActive();return msgs(savedKey).filter(m=>m.from===owner&&!m.vivoFavId&&!m.fav&&!m.sys&&!m.del&&!m.sch&&m.kind!=='call'&&!String(m.text||'').startsWith('\u2063GF\u2063')&&(m.mid||m.text))},file:id=>idbGet(id),find:async id=>(await host.read(savedKey)).find(m=>m.vivoFavId===id||m.id===id),mark:async(local,id,revision)=>{const a=await host.read(savedKey),m=a.find(x=>x.id===local);if(m){Object.assign(m,{vivoFavId:id,vivoFavRev:revision,ok:true,dl:true});await host.write(savedKey,a);host.confirmed(owner,owner,local);host.refresh()}},has:async id=>(await host.read(savedKey)).some(m=>m.vivoFavId===id&&!m.del&&m.mid),received:async(row,text,blob,meta)=>{assertActive();const a=await host.read(savedKey),old=a.find(x=>x.vivoFavId===row.id);if(old&&old.vivoFavRev>=row.revision&&!row.recoverMissing)return;let m=old||{id:row.id,vivoFavId:row.id,from:owner,to:owner,t:row.created,ok:true,dl:true};if(blob){const mid='favorite-'+row.id;await idbPut(mid,blob);Object.assign(m,{mid,name:meta.name,kind:blob.type.startsWith('image/')?'image':blob.type.startsWith('video/')?(meta.kind==='circle'?'circle':'video'):blob.type.startsWith('audio/')?'voice':'file',dur:Number.isFinite(meta.dur)?Math.max(0,Math.min(300,meta.dur)):0,size:blob.size})}else{if(old&&old.text!==text)m.ed=true;m.text=text} m.vivoFavRev=Math.max(m.vivoFavRev||0,row.revision);if(row.localEdit)m.vivoFavLocal=true;if(!old)a.push(m);await host.write(savedKey,a);host.refresh()},deleted:async id=>{const a=await host.read(savedKey),m=a.find(x=>x.vivoFavId===id);if(m){m.del=Date.now();await host.write(savedKey,a);host.refresh()}},error:e=>root.dispatchEvent(new CustomEvent('arev-vivo-sync-error',{detail:e.message}))};const favorites=root.AreVOriginalFavorites?.attach(transport,savedHost,store);if(favorites&&!deferSync)void favorites.sync().catch(()=>{});let favoritesChecked=Date.now();const stories=root.AreVOriginalStories?.attach(transport,{remember:host.remember,audience:()=>storyAudience().map(u=>users()[u]?.publicId).filter(Boolean),refresh:rows=>{assertActive();const seen=J('psStSeen_'+owner,{});for(const x of rows)if(x.viewed)seen[x.id]=1;localStorage['psStSeen_'+owner]=JSON.stringify(seen);drawStories()}});if(stories)void stories.refresh().catch(()=>{});let storyChecked=Date.now(),giftChecked=Date.now();const gifts=root.AreVOriginalGifts?.attach(transport,{peerId:async username=>{assertActive();return users()[username]?.publicId||null},refresh:()=>root.__arevOriginalGiftRefresh?.(),refreshPeer:u=>root.__arevOriginalGiftPeerRefresh?.(u),getCursor:()=>store.get(profile.id+'|gift-events-cursor'),putCursor:v=>store.put(profile.id+'|gift-events-cursor',v),event:async e=>{assertActive();if(!e?.id||![e.sender,e.recipient].includes(profile.id))throw Error('Unrelated gift event');const historyStart=await root.AreVVault.get('vault',profile.id+'|history-start');assertActive();if(Number.isSafeInteger(historyStart)&&e.created<historyStart)return;const peerId=e.sender===profile.id?e.recipient:e.sender;let other=owner;if(peerId!==profile.id){let p;try{p=await transport.byId(peerId)}catch{return}assertActive();await host.remember(p);other=p.username}const k=ckey(owner,other);if(msgs(k).some(m=>m.id===e.id)||!arevHistoryAfter(k,e.created))return;const marker=root.__arevOriginalGiftEventText?.(e);if(!marker)throw Error('Invalid gift event');addMsg(k,{id:e.id,from:e.sender===profile.id?owner:other,to:e.recipient===profile.id?owner:other,text:marker,t:e.created,ok:true,dl:true,vivoGiftVerified:true},false);if(!await persistMsgs(k))throw Error('Gift receipt not saved');host.refresh()}});if(gifts)void gifts.refresh().catch(()=>{});prefs=root.AreVOriginalSettings.create(transport,{peerId:async username=>{assertActive();return users()[username]?.publicId||null}});let badgeChecked=0,badgePending=false;const syncBadges=async()=>{if(badgePending||Date.now()-badgeChecked<30000)return;badgePending=true;badgeChecked=Date.now();try{const own=await transport.request('/v6/profile/details');assertActive();if(own.username&&own.username!==owner){location.reload();return}rememberBadges(owner,own)}finally{badgePending=false}};let journalChecked=0,journalPending=false;const syncJournal=async()=>{if(journalPending||Date.now()-journalChecked<10000)return;journalPending=true;journalChecked=Date.now();try{const result=await transport.request('/v6/account/events'),historyStart=await root.AreVVault.get('vault',profile.id+'|history-start');assertActive();sysEnsure();for(const e of (result.items||[]).filter(x=>(!Number.isSafeInteger(historyStart)||x.created>=historyStart)&&x.kind==='device'&&/^[0-9a-f]{64}$/.test(x.eventId)).reverse()){sysNotify({did:e.eventId,since:e.created,name:e.label,cur:e.current,serverJournal:true})}const k=ckey(me,SYSU);await persistMsgs(k)}finally{journalPending=false}};let pending=false,lastPoll=0,pollBackoff=0,mediaRetry=false,lastMediaRetry=0;const statusAt=new Map();const deliveryController=new AbortController(),active=()=>version===epoch&&owner===me&&!deliveryController.signal.aborted;let wakeSleep=null,waitingMode=false;
  const pause=ms=>new Promise(resolve=>{if(!active())return resolve();const finish=()=>{clearTimeout(timer);if(wakeSleep===finish)wakeSleep=null;resolve()};const timer=setTimeout(finish,ms);wakeSleep=finish});
  const handleDenial=async e=>{if(!active())return;const denied=['device_revoked_or_invalid','device_required','account_suspended','persistent_session_revoked'].includes(e?.code)||e?.httpStatus===401||e?.message==='API: HTTP 401';if(denied&&await(root.AreVConfirmSessionDenial?.(e)??Promise.resolve(['device_revoked_or_invalid','device_required','account_suspended'].includes(e.code)))&&active()){toast('Session expired. Sign in again.');await leave()}};
  // Separate delivery lanes from outgoing retry/status maintenance. A slow
  // media download cannot delay a new call invite or ICE/answer.
  let foregroundSupported=false,receiptEvents=false,foregroundSeq=0,foregroundAt=0,foregroundVisible=null,foregroundWatch=null,foregroundFlight=null,foregroundRetryAt=0;
  let foregroundBootstrap=null,foregroundWasEarly=false,foregroundPageHidden=false;
  const foregroundIsVisible=()=>!document.hidden&&!foregroundPageHidden;
  const foregroundTab=crypto.randomUUID().replace(/-/g,'');
  const meta=r=>{if(!active())return;applyPresence(r?.presence);rememberReceipts(r?.statuses)};
  const foregroundTarget=visible=>visible&&(!tabSync||tabSync.isLeader())&&view==='chat'&&chat?users()[peerOf(chat)]?.publicId||null:null;
  const sendForeground=(visible,force=false,keepalive=false)=>{
   visible=!!visible&&foregroundIsVisible();const early=!!root.__arevOriginalOffline;
   if(!active()||early&&!foregroundBootstrap||!foregroundSupported&&!foregroundBootstrap)return;
   const watch=early?null:foregroundTarget(visible),canWatch=!early&&(!tabSync||tabSync.isLeader());
   // On promotion a bootstrap request has no watch and can safely be
   // superseded immediately. Ordinary watches retain one in-flight request.
   if(foregroundFlight&&!keepalive&&visible===foregroundVisible&&!(foregroundWasEarly&&!early))return;
   if(!keepalive&&visible===foregroundVisible&&watch===foregroundWatch&&Date.now()<foregroundRetryAt)return;
   const cadence=visible?6000:15000;if(!force&&visible===foregroundVisible&&watch===foregroundWatch&&Date.now()-foregroundAt<cadence)return;
   const seq=++foregroundSeq,body={ids:[],presence:{tab:foregroundTab,seq,visible},...(canWatch?{watch:watch===profile.id?null:watch}:{})};
   foregroundAt=Date.now();foregroundVisible=visible;foregroundWatch=watch;foregroundWasEarly=early;
   const req=early?foregroundBootstrap(body,{keepalive}):transport.request('/v6/messages/status',body,{keepalive,priority:true});
   const flight=req.then(r=>{if(seq===foregroundSeq)foregroundRetryAt=0;if(!early)meta(r)}).catch(()=>{if(seq===foregroundSeq){foregroundRetryAt=Date.now()+1000;foregroundAt=Date.now()-cadence+1000}}).finally(()=>{
    if(foregroundFlight!==flight)return;foregroundFlight=null;if(!active()||root.__arevOriginalOffline&&!foregroundBootstrap)return;
    const nowVisible=foregroundIsVisible(),nowWatch=root.__arevOriginalOffline?null:foregroundTarget(nowVisible);
    if(nowVisible!==foregroundVisible||nowWatch!==foregroundWatch)void sendForeground(nowVisible)
   });foregroundFlight=flight;return flight
  };
  // Only called by auth after the saved device and account key match.
  // This uses exactly the live tab and sequence, never a second online
  // lease, and does not create a peer watch or expose local data.
  root.AreVPrimeForeground=request=>{if(active()&&root.__arevOriginalOffline&&typeof request==='function'){foregroundBootstrap=request;sendForeground(!document.hidden,true,document.hidden)}};
  root.AreVCancelForegroundPrime=()=>{if(foregroundBootstrap&&root.__arevOriginalOffline){sendForeground(false,true,true);foregroundBootstrap=null}};
  let capabilityFlight=null,capabilityValue=null,capabilityAt=0;
  function readCapabilities(){
   if(capabilityValue&&Date.now()-capabilityAt<10000)return Promise.resolve(capabilityValue);
   if(capabilityFlight)return capabilityFlight;
   const pending=transport.request('/v6/capabilities',undefined,{priority:true,signal:deliveryController.signal}).then(c=>{
    if(!active())throw Error('Account changed');
    capabilityValue=c;capabilityAt=Date.now();transport.setCapabilities?.(c);
    foregroundSupported=c?.foregroundPresence===true;receiptEvents=c?.receiptEvents===true;foregroundBootstrap=null;
    if(root.AreVConnectionInfo)root.AreVConnectionInfo.eventStatus=foregroundSupported&&receiptEvents;
    // The device is already verified. Announce real foreground presence as
    // soon as capabilities are known, before waiting for UI hydration.
    sendForeground(!document.hidden,true);return c
   }).finally(()=>{if(capabilityFlight===pending)capabilityFlight=null});
   capabilityFlight=pending;return pending
  }
  // Keep the dedicated call and chat wait lanes during negotiation, as
  // in version 241. Only an actual failed request activates short polling.
  const callTraffic=()=>!!(call||pendingCall||callSetupPending);
  const receiveLoop=async(signal,handoff=false)=>{let retryAt=handoff?Date.now()+20000:0,backoff=0;const bridge=current,live=()=>active()&&!signal.aborted;
    while(live()){
      if(Date.now()>=retryAt){let supported=false;try{const capabilities=await readCapabilities();supported=capabilities?.realtimeWait===true}catch(e){if(live())await handleDenial(e)}
        if(!live())return;
        let cooldown=20000;
        if(supported){if(root.AreVConnectionInfo)root.AreVConnectionInfo.receiveMode='wait';waitingMode=true;const laneController=new AbortController(),abort=()=>laneController.abort();signal.addEventListener('abort',abort,{once:true});
          const lane=async kind=>{while(live()&&!laneController.signal.aborted){const before=Date.now();const count=await bridge.poll({lane:kind,signal:laneController.signal,onMeta:meta,backgroundAcks:true,onAckError:handleDenial});if(root.AreVConnectionInfo)root.AreVConnectionInfo['recv_'+kind]=Date.now();if(!count&&Date.now()-before<350)await new Promise(r=>setTimeout(r,350))}};
          const tasks=['call','chat'].map(kind=>lane(kind).catch(async e=>{if(!laneController.signal.aborted){if(e?.httpStatus===429||e?.status===429||e?.code==='realtime_busy')cooldown=30000;laneController.abort();if(live())await handleDenial(e)}}));
          await Promise.allSettled(tasks);signal.removeEventListener('abort',abort);waitingMode=false;if(!live())return;
        }
        retryAt=Date.now()+cooldown;
      }
      try{if(root.AreVConnectionInfo)root.AreVConnectionInfo.receiveMode=callTraffic()?'call-poll':'fallback-poll';await bridge.poll({signal,onMeta:meta,backgroundAcks:true,onAckError:handleDenial});if(root.AreVConnectionInfo)root.AreVConnectionInfo.recv_all=Date.now();backoff=0}catch(e){if(!live())return;await handleDenial(e);backoff=Math.min(30000,Math.max(callTraffic()?400:1000,backoff*2))}
      if(live())await pause(Math.max(backoff,callTraffic()?500:document.hidden?6000:view==='chat'?350:1000));
    }
  };
  root.AreVCallDeliveryWake=()=>{if(!active())return;if(!waitingMode)wakeSleep?.()};
  const historyJobs=new Map();
  const onHistory=k=>{if(!active()||typeof k!=='string'||!k.split('::').includes(owner))return;const existing=historyJobs.get(k);if(existing){existing.dirty=true;return}const state={dirty:true};historyJobs.set(k,state);void (async()=>{while(active()&&state.dirty){state.dirty=false;try{await root.AreVSyncLocalHistory?.(k);host.readVisible(k)}catch{}}})().finally(()=>historyJobs.delete(k))};
  function onInboxRole(leader,handoff){roleController?.abort();roleController=null;wakeSleep?.();if(root.AreVConnectionInfo)root.AreVConnectionInfo.receiver=leader?'leader':'shared';if(!leader||!active())return;sendForeground(!document.hidden,true);if(view==='chat'&&chat)onHistory(chat);
    const controller=new AbortController();roleController=controller;const abort=()=>controller.abort();deliveryController.signal.addEventListener('abort',abort,{once:true});void receiveLoop(controller.signal,handoff).catch(()=>{}).finally(()=>deliveryController.signal.removeEventListener('abort',abort))
  }
  function startInbox(){if(root.AreVTabSync){tabSync=root.AreVTabSync.create({account:profile.id,active,busy:()=>!!(call||pendingCall||callSetupPending),onRole:onInboxRole,onHistory});root.AreVClaimInbox=()=>tabSync.claim();root.AreVNotifyLocalHistory=k=>tabSync.notify(k);tabSync.start()}else onInboxRole(true,false)}
  stopDelivery=()=>{sendForeground(false,true,true);deliveryController.abort();roleController?.abort();tabSync?.close();tabSync=null;wakeSleep?.()};
  let presenceAt=0;const presenceChecked=new Map(),presenceFlights=new Set();
  const refreshPresence=()=>{if(!active()||root.__arevOriginalOffline||!foregroundIsVisible())return;
   const db=users(),now=Date.now();let candidates=[];
   if(view==='chat'&&chat){const peer=peerOf(chat),pid=db[peer]?.publicId;if(foregroundSupported&&(!tabSync||tabSync.isLeader())){
     // Never let a previous chat's in-flight watch delay the new header.
     // The current watch supplies the initial status when it is already in flight.
     // The watch response is a small authenticated presence query. Do not
     // trust an old offline snapshot for 30 seconds when event wait stalls.
     const delay=root.AreVConnectionInfo?.receiveMode==='fallback-poll'?1500:3000;
     const stale=now-(db[peer]?.vivoSeenChecked||0)>=delay;
     sendForeground(true,!!pid&&stale&&now-foregroundAt>=delay);
     // A watch that has stalled must not suppress a bounded direct read of
     // the current peer. Both responses still obey the server's timestamps.
     if((foregroundFlight&&foregroundWatch===pid&&now-foregroundAt<2000)||!stale)return;
   }candidates=[peer]}
   else if(view==='chats'&&now-presenceAt>=500&&!callTraffic()&&!Object.keys(root.__fast||{}).length){const box=$('#screen')?.getBoundingClientRect();if(!box)return;candidates=[...document.querySelectorAll('#clist .chat[data-chat]')].filter(el=>{const r=el.getBoundingClientRect();return r.bottom>=box.top&&r.top<=box.bottom}).slice(0,16).map(el=>peerOf(el.dataset.chat))}
   const priorityContacts=new Set(candidates.filter(n=>n!==owner&&n!==SYSU&&db[n]?.publicId&&db[n].publicId!==profile.id).slice(0,2));
   const eligible=[...new Set(candidates)].filter(n=>{const d=db[n],pid=d?.publicId,fast=view==='chat'||priorityContacts.has(n);return n!==owner&&n!==SYSU&&pid&&pid!==profile.id&&!presenceFlights.has(pid)&&now-(presenceChecked.get(pid)||0)>=(fast?2500:5000)&&now-(d.vivoSeenChecked||0)>=(view==='chat'?2500:fast?3000:d.vivoOnline===true?12000:10000)}).sort((x,y)=>(db[x]?.vivoSeenChecked||0)-(db[y]?.vivoSeenChecked||0));
   // Bounded prefetch: unknown visible conversations first. Successful cache
   // entries need no extra request; failed lookups retry without fake presence.
   for(const next of eligible.slice(0,Math.max(0,2-presenceFlights.size))){const pid=db[next].publicId;presenceAt=now;presenceChecked.set(pid,now);presenceFlights.add(pid);void transport.byId(pid,view==='chat'||priorityContacts.has(next)?{priority:true,presence:true}:{presence:true}).then(p=>host.remember(p)).then(()=>{if(!active())return;if(view==='chat'&&chat)chatState();else if(view==='chats')arevPaintListPresence()}).catch(()=>{}).finally(()=>{presenceFlights.delete(pid);if(active()&&view==='chats')setTimeout(refreshPresence,500)})}
  };
  root.AreVRefreshPresence=()=>refreshPresence();
  const wake=()=>{if(!active())return;sendForeground(!document.hidden,true,document.hidden);lastPoll=0;if(view==='chat'&&chat)onHistory(chat);void pump();refreshPresence();if(!waitingMode)wakeSleep?.()};
  const presenceTimer=setInterval(()=>{if(!active()||!foregroundIsVisible())return;if(root.__arevOriginalOffline){if(foregroundBootstrap)sendForeground(true)}else refreshPresence()},750);deliveryController.signal.addEventListener('abort',()=>clearInterval(presenceTimer),{once:true});
  // Limit competing requests and never put queued messages behind slow
  // status/old call-history requests. One failed chat cannot starve another.
  const textJobs=new Set(),retryAfter=new Map();let recordBusy=false,statusBusy=false,recordAfter=0;
  const reportSend=(e)=>root.AreVNoteDiagnostic?.('send',e?(e.code||e.httpStatus||'network_error'):'ok');
  const pump=async()=>{const recent=!!(view==='chat'&&chat&&msgs(chat).some(m=>m.from===owner&&!m.rd&&!m.del&&m.vivoCid&&Date.now()-m.t<15000));const cadence=document.hidden?6000:view==='chat'?(recent?500:1500):2500;if(pending||!active()||root.__arevOriginalOffline||Date.now()-lastPoll<Math.max(cadence,pollBackoff))return;pending=true;lastPoll=Date.now();
   try{sendForeground(!document.hidden);refreshPresence();if(view==='chat'&&chat&&!document.hidden&&msgs(chat).some(m=>m.from!==owner&&m.s&&!m.r&&m.vivoId))void current.read(chat).catch(()=>{});void root.arevFlushInterruptedCall?.();const leader=!tabSync||tabSync.isLeader();if(leader&&!Object.keys(root.__fast||{}).length){void syncJournal().catch(()=>{});void syncBadges().catch(()=>{});if(favorites&&Date.now()-favoritesChecked>2500){favoritesChecked=Date.now();void favorites.sync().catch(()=>{})}if(gifts&&Date.now()-giftChecked>5000){giftChecked=Date.now();void gifts.syncEvents().catch(()=>{})}if(stories&&Date.now()-storyChecked>15000){storyChecked=Date.now();void stories.refresh().catch(()=>{})}}
    pollBackoff=0;const bridge=current,now=Date.now(),keys=chatIdx().filter(k=>k.split('::').includes(owner)&&(leader||!document.hidden&&k===chat));if(keys.includes(chat))keys.splice(keys.indexOf(chat),1),keys.unshift(chat);
    for(const k of keys){for(const m of msgs(k).filter(x=>k!==savedKey&&x.from===owner&&!x.ok&&!x.del&&!x.err&&!x.sch)){
     if(m.mid&&m.kind!=='call'){if(leader&&!mediaRetry&&now-lastMediaRetry>=1500){mediaRetry=true;lastMediaRetry=now;void (async()=>{try{const blob=await idbGet(m.mid);if(active()&&blob)await bridge.media(k,m.id,blob,{kind:m.kind,circle:m.kind==='circle'})}catch(e){await handleDenial(e)}finally{mediaRetry=false}})()}continue}
     if(m.kind||root.__fast?.[m.id]||textJobs.size>=2||textJobs.has(m.id)||now<(retryAfter.get(m.id)||0))continue;
     textJobs.add(m.id);void bridge.send(k,m.id).then(sent=>{if(sent){retryAfter.delete(m.id);reportSend()}}).catch(async e=>{retryAfter.set(m.id,Date.now()+1500);reportSend(e);await handleDenial(e)}).finally(()=>textJobs.delete(m.id));
    }}
    if(!leader)return; // inbox ownership must not suppress this tab's durable text retries
    if(!recordBusy&&now>=recordAfter){const k=keys.find(k=>msgs(k).some(x=>x.from===owner&&x.kind==='call'&&x.vivoCallPending)),m=k&&msgs(k).find(x=>x.from===owner&&x.kind==='call'&&x.vivoCallPending);if(m){recordBusy=true;recordAfter=now+2000;void bridge.callRecord(m.to||k.split('::').find(x=>x!==owner),{id:m.id.slice(1),video:!!m.video,st:m.st,dur:m.dur||0,ts:m.t,outcome:m.outcome}).catch(handleDenial).finally(()=>recordBusy=false)}}
    if(!statusBusy){const k=keys.find(k=>msgs(k).some(x=>x.from===owner&&x.vivoCid&&!x.rd&&!x.del)&&now-(statusAt.get(k)||0)>=(view==='chat'&&chat===k?(recent?1000:receiptEvents?3500:750):10000));if(k){statusAt.set(k,now);statusBusy=true;void bridge.statuses(k).catch(handleDenial).finally(()=>statusBusy=false)}}
    if(retryAfter.size>500)for(const [id,t] of retryAfter)if(t<now)retryAfter.delete(id);
   }catch(e){if(active()){pollBackoff=Math.min(30000,Math.max(2000,pollBackoff*2));await handleDenial(e)}}finally{pending=false}
  };
  root.AreVWakeDelivery=wake;
  startSync=()=>{if(interval)return;interval=setInterval(pump,500);startInbox();void readCapabilities().then(()=>sendForeground(!document.hidden)).catch(()=>{});void pump()};if(!root.__arevOriginalOffline&&!root.__arevOriginalPreview)void readCapabilities().catch(()=>{});if(!deferSync)startSync();
  const wakeEvent=e=>{if(e.type!=='message'||e.data?.type==='arev-vivo-wake')wake()};
  navigator.serviceWorker?.addEventListener('message',wakeEvent,{signal:deliveryController.signal});document.addEventListener('visibilitychange',wakeEvent,{signal:deliveryController.signal});root.addEventListener('online',wakeEvent,{signal:deliveryController.signal});root.addEventListener('focus',wakeEvent,{signal:deliveryController.signal});root.addEventListener('pagehide',()=>{foregroundPageHidden=true;sendForeground(false,true,true)},{signal:deliveryController.signal});root.addEventListener('pageshow',()=>{foregroundPageHidden=false;sendForeground(!document.hidden,true)},{signal:deliveryController.signal});return current
 }
 let onLeave=null;
 async function hydrateCurrent(owner){
  const version=epoch,settings=prefs,pinRevision=root.arevPinRevision?.(),state=await settings.hydrate();
  if(version!==epoch||me!==owner||settings!==prefs)throw Error('Account changed');
  const next=users();Object.assign(next[owner],{nick:state.details.displayName||owner,bio:state.details.bio||'',avatar:state.details.avatar||'',bd:state.details.birthday||'',loc:state.details.location||'',pbg:state.details.cover||'',uid:state.details.uid||'',uidCanonical:!!state.details.uid,reg:Date.parse(state.details.createdAt)||0});saveUsers(next);rememberBadges(owner,state.details);localStorage['psPriv_'+owner]=JSON.stringify({msg:state.settings.whoCanMessage||'all',seen:state.settings.lastSeenMode||(state.settings.lastSeen?'all':'none')});localStorage['psBlk_'+owner]=JSON.stringify((state.blocks||[]).map(x=>x.username));const archived=[],pinned=[],muted=[];for(const p of state.chatPrefs||[]){const peer=Object.keys(next).find(n=>next[n].publicId===p.chat);if(!peer)continue;const k=ckey(owner,peer);if(p.archived)archived.push(k);if(p.pinned)pinned.push(k);if(p.muted)muted.push(peer)}localStorage['psArch_'+owner]=JSON.stringify(archived);if(root.arevMergePinPrefs)root.arevMergePinPrefs(owner,pinned,pinRevision);else localStorage['psPinC_'+owner]=JSON.stringify(pinned);localStorage['psMute_'+owner]=JSON.stringify(muted);void root.arevFlushChatPins?.()
 }
 // A cached, locally verified account already has its UI and message store.
 // Promote that same binding once the server has authorized this device.
 function resumeOffline(transport){
  if(source!==transport||!current||!root.__arevOriginalOffline)throw Error('Account changed');
  const owner=me,version=epoch;
  root.__arevOriginalOffline=false;root.__arevOriginalPreview=false;if(root.AreVConnectionInfo)root.AreVConnectionInfo.phase='online';
  startSync?.();
  void root.AreVOriginalGifts?.active()?.refresh().catch(()=>{});void root.AreVOriginalStories?.active()?.refresh().catch(()=>{});
  void transport.request('/v6/call/config').then(cfg=>{if(epoch===version){root.__arevOriginalIce=cfg?.iceServers||null;root.__arevOriginalIceAt=cfg?Date.now():0;root.__arevOriginalIceSource=transport}}).catch(()=>{});
  void hydrateCurrent(owner).then(()=>{if(epoch!==version||me!==owner)return;updateMeAv();if(view==='chats'&&$('#clist'))drawChatList()}).catch(()=>{});
 }
 async function enter({profile,transport,store,onSignOut,restoreView=false}){window.__arevOriginalOffline=false;
  if(!profile?.id||!profile.username||transport?.profile?.id!==profile.id||transport.profile.username!==profile.username)throw Error('Verified account required');
  // Recheck the authorized device before displaying any cached account data.
  await transport.request('/v6/device/list');if(me&&me!==profile.username)throw Error('Sign out before switching accounts');
  disconnect();window.__arevOriginalOwnerId=profile.id;const owner=profile.username;const cached=users(),prior=localStorage[vivoAccountStorageKey('ownerUsername')]||Object.keys(cached).find(n=>cached[n]?.ruid===profile.id&&cached[n]?.hash==='vivo-authorized');if(prior&&prior!==owner&&cached[prior]?.ruid===profile.id){me=prior;for(const k of Object.keys(MEM))delete MEM[k];await loadMsgStore();await migrateName(prior,owner,profile.id,true)}me=owner;localStorage[vivoAccountStorageKey('ownerUsername')]=owner;
  const db=users(),previous=db[owner]||{},created=Date.parse(profile.created_at||transport.profile.createdAt)||1;db[owner]={...previous,ruid:profile.id,publicId:profile.id,publicName:owner,nick:profile.name||owner,hash:'vivo-authorized',peer:false,generationSince:created,t:previous.t||created};saveUsers(db);
  for(const k of Object.keys(MEM))delete MEM[k];await loadMsgStore();if(window.__arevOriginalOwnerId!==profile.id||me!==owner)throw Error('Account changed');
  const bridge=attach({profile,transport,store,deferSync:true});onLeave=onSignOut||null;
  const version=epoch;void transport.request('/v6/call/config').then(cfg=>{if(version===epoch&&source===transport&&Array.isArray(cfg?.iceServers)){root.__arevOriginalIce=cfg.iceServers;root.__arevOriginalIceAt=Date.now();root.__arevOriginalIceSource=transport}}).catch(()=>{});const hydration=hydrateCurrent(owner).then(()=>{if(version===epoch&&me===owner){updateMeAv();if(view==='chats'&&$('#clist'))drawChatList()}}).catch(()=>{setTimeout(()=>{if(version===epoch&&me===owner)void hydrateCurrent(owner).catch(()=>{})},5000)});await Promise.race([hydration,new Promise(r=>setTimeout(r,1600))]);if(version!==epoch||me!==owner)throw Error('Account changed')
  if(window.AreVVault?.stagedOriginal&&window.AreVOriginalArchive){const staged=await window.AreVVault.stagedOriginal(profile.id);if(staged){await window.AreVOriginalArchive.import(profile.id,staged.blob);await window.AreVVault.clearStagedOriginal(profile.id,staged.id)}}
  document.documentElement.classList.add('hasme');$('#auth').style.display='none';$('#app').style.display='flex';updateMeAv();window.__arevOriginalPreview=false;if(restoreView)goRestore();else go('chats');if(root.AreVConnectionInfo)root.AreVConnectionInfo.phase='online';startSync?.();return bridge
 }
 async function enterOffline({profile,transport,store,onSignOut,preview=false,quiet=false}){if(!profile?.id||!profile.username||transport.profile.id!==profile.id)throw Error('Cached identity missing');disconnect();window.__arevOriginalOwnerId=profile.id;const owner=profile.username,db=users();if(db[owner]?.ruid!==profile.id||db[owner]?.hash!=='vivo-authorized'){window.__arevOriginalOwnerId=null;throw Error('No previously verified account on this device')}window.__arevOriginalPreview=!!preview;me=owner;for(const k of Object.keys(MEM))delete MEM[k];await loadMsgStore();if(me!==owner)throw Error('Account changed');window.__arevOriginalOffline=true;window.__arevOriginalPreview=!!preview;attach({profile,transport,store,deferSync:true});onLeave=onSignOut;document.documentElement.classList.add('hasme');$('#auth').style.display='none';$('#app').style.display='flex';updateMeAv();goRestore();if(!preview&&!quiet)toast('Offline. Saved chat history is available.')}
 function clearPreview(){if(!window.__arevOriginalPreview)return;window.arevCloseRouteLayers?.();document.documentElement.classList.remove('arev-route-wait');disconnect();window.__arevOriginalPreview=false;window.__arevOriginalOffline=false;me=null;chat=null;view='chats';window.__arevOriginalOwnerId=null;for(const k of Object.keys(MEM))delete MEM[k];document.documentElement.classList.remove('hasme');$('#screen').replaceChildren();$('#app').style.display='none';$('#auth').style.display='';}
 async function leave(keep=false){window.arevCloseRouteLayers?.();document.documentElement.classList.remove('arev-route-wait');if(typeof call!=='undefined'&&call)endCall();else if(typeof pendingCall!=='undefined'&&pendingCall)declineCall();closeSheet();window.__arevOriginalPreview=false;window.__arevOriginalOffline=false;const callback=onLeave;onLeave=null;const old=source;if(old&&root.AreVOriginalPush)try{await Promise.race([root.AreVOriginalPush.disable(old),new Promise(r=>setTimeout(r,2000))])}catch{}disconnect();root.AreVOriginalTransport?.disconnect();const user=me;me=null;chat=null;view='chats';resetChatUI();window.__arevOriginalOwnerId=null;for(const k of Object.keys(MEM))delete MEM[k];$('#screen').replaceChildren();document.documentElement.classList.remove('hasme');$('#auth').style.display='';$('#app').style.display='none';if(callback)await callback(keep);else if(user)location.reload()}
 root.AreVOriginalBindings=Object.freeze({attach,enter,enterOffline,resumeOffline,clearPreview,leave,disconnect,active:()=>current,transport:()=>source,settings:()=>prefs,badges:u=>publicBadges.get(u)||null,rememberBadges});
})(globalThis);
