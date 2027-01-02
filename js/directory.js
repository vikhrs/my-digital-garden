'use strict';
(()=>{
 const username=/^[a-z0-9_]{3,20}$/,searchTerm=/^[a-z0-9_]{1,20}$/;
 const norm=s=>String(s||'').normalize('NFKC').replace(/[\u200b-\u200f\u202a-\u202e\u2060\u2066-\u2069\ufeff]/g,'').trim().replace(/^@/,'').trim().toLowerCase();
 const directoryWords={
  'Searching for people…':['Օգտատերերի որոնում…','Αναζήτηση χρηστών…','جارٍ البحث عن المستخدمين…'],
  'Single-character search requires a server update.':['Մեկ նիշով որոնման համար անհրաժեշտ է թարմացնել սերվերը։','Η αναζήτηση με έναν χαρακτήρα απαιτεί ενημέρωση του διακομιστή.','يتطلب البحث بحرف واحد تحديث الخادم.'],
  'Too many requests. Wait and try again.':['Չափազանց շատ հարցումներ։ Սպասիր և նորից փորձիր։','Πάρα πολλά αιτήματα. Περιμένετε και δοκιμάστε ξανά.','طلبات كثيرة جدًا. انتظر وحاول مجددًا.'],
  'Server is temporarily unavailable. Search will retry.':['Սերվերը ժամանակավորապես անհասանելի է։ Որոնումը կկրկնվի։','Ο διακομιστής δεν είναι προσωρινά διαθέσιμος. Η αναζήτηση θα επαναληφθεί.','الخادم غير متاح مؤقتًا. ستُعاد محاولة البحث.'],
  'Search failed. Try again.':['Որոնումը ձախողվեց։ Նորից փորձիր։','Η αναζήτηση απέτυχε. Δοκιμάστε ξανά.','فشل البحث. حاول مجددًا.'],
  'No users found':['Օգտատերեր չեն գտնվել','Δεν βρέθηκαν χρήστες','لم يتم العثور على مستخدمين'],
  'Enter a username':['Մուտքագրիր օգտանունը','Εισαγάγετε όνομα χρήστη','أدخل اسم مستخدم'],
  'Refine the username (up to 24 results shown).':['Մանրամասնիր օգտանունը (ցուցադրվում է մինչև 24 արդյունք)։','Πληκτρολογήστε περισσότερους χαρακτήρες (έως 24 αποτελέσματα).','حدّد اسم المستخدم بدقة أكبر (تُعرض حتى 24 نتيجة).'],
  'Retry':['Կրկնել','Επανάληψη','إعادة المحاولة'],
  'Profile unavailable':['Պրոֆիլն անհասանելի է','Το προφίλ δεν είναι διαθέσιμο','الملف الشخصي غير متاح'],
  'User not found':['Օգտատերը չի գտնվել','Ο χρήστης δεν βρέθηκε','لم يتم العثور على المستخدم'],
  'Could not open profile. Check your connection.':['Չհաջողվեց բացել պրոֆիլը։ Ստուգիր կապը։','Δεν ήταν δυνατό το άνοιγμα του προφίλ. Ελέγξτε τη σύνδεσή σας.','تعذّر فتح الملف الشخصي. تحقق من اتصالك.'],
  'Could not verify the profile. Try again.':['Չհաջողվեց ստուգել պրոֆիլը։ Նորից փորձիր։','Δεν ήταν δυνατή η επαλήθευση του προφίλ. Δοκιμάστε ξανά.','تعذّر التحقق من الملف الشخصي. حاول مجددًا.'],
  'The profile has changed. Check the contact.':['Պրոֆիլը փոխվել է։ Ստուգիր կոնտակտը։','Το προφίλ έχει αλλάξει. Ελέγξτε την επαφή.','تغيّر الملف الشخصي. تحقق من جهة الاتصال.']
 };
 const locale=(ru,en)=>typeof lang!=='string'?en:lang==='ru'?ru:lang==='en'?en:directoryWords[en]?.[['hy','el','ar'].indexOf(lang)]??window.AT?.(ru,en)??en;
 const activeTransport=()=>window.AreVOriginalBindings?.transport();
 const code=e=>e?.httpStatus||e?.status||Number(String(e?.message||'').match(/HTTP (\d{3})/)?.[1]);
 const abort=()=>new DOMException('Aborted','AbortError');
 function wait(promise,signal){
  if(!signal)return promise;
  if(signal.aborted){void promise.catch(()=>{});return Promise.reject(abort())}
  return new Promise((resolve,reject)=>{const stop=()=>reject(abort());signal.addEventListener('abort',stop,{once:true});promise.then(resolve,reject).finally(()=>signal.removeEventListener('abort',stop))});
 }
 let query=null;
 const valid=(u,profile,pid)=>username.test(u)&&!(pid?window.arevAccount.local(u,profile,pid):regBad(u)||window.arevAccount.local(u,profile,pid));
 async function lookup(q,{exact=false,signal,transport=activeTransport(),priority=false,expectedId=null,reusePrepared=false}={}){
  if(!(exact?username:searchTerm).test(q))return [];
  if(!transport)throw Error('Sign in to ArevChat first');
  let data;
  try{
   data=exact?[await wait(transport.lookup(q,{priority,expectedId,reusePrepared}),signal)]:await wait(transport.search(q),signal);
   // Older Vivo installs only search prefixes. A full valid nickname can
   // still be verified through their exact lookup until updated.
   if(!exact&&!data.length&&data.directoryVersion!==2&&username.test(q))try{data=[await wait(transport.lookup(q),signal)]}catch(e){if(code(e)!==404)throw e}
  }catch(e){if(exact&&code(e)===404)return [];throw e}
  if(signal?.aborted||transport!==activeTransport())throw abort();
  const result=data.flatMap(d=>{
   const user=norm(d.username);
   return username.test(user)&&(exact?user===q:user.includes(q))?[{user,nick:String(d.name||user).slice(0,40),pid:d.id,profile:d}]:[];
  });
  Object.defineProperty(result,'refine',{value:data.refine===true});
  return result;
 }
 const current=state=>query===state&&me===state.owner&&view==='directory'&&norm(pq)===state.q&&state.list.isConnected&&state.transport===activeTransport();
 const activeInput=state=>current(state)&&!document.hidden&&navigator.onLine!==false&&document.activeElement?.id==='pIn'&&document.activeElement.isConnected;
 const stopQuery=()=>{query?.ctl.abort();clearTimeout(query?.timer);query=null};
 function paint(list,state,local,q){
  const merged=new Map();
  for(const d of state?.rows||[])if(d.user!==me&&valid(d.user,local[d.user],d.pid))merged.set(d.user,d);
  // Cached directory entries must not override fresh server visibility.
  // Local saved conversations are still accessible when offline via the chat list.
  if(SYSU!==me&&SYSU.includes(q)&&local[SYSU]&&valid(SYSU,local[SYSU]))merged.set(SYSU,{user:SYSU,nick:nickOf(SYSU)||SYSU,local:true});
  const sorted=[...merged.values()].sort((a,b)=>(b.user===q)-(a.user===q)||Number(b.user.startsWith(q))-Number(a.user.startsWith(q))||a.user.localeCompare(b.user)).slice(0,25);
  const cards=sorted.map(d=>{
   const u=d.user,n=esc(d.nick),at=u.indexOf(q),shown=at<0?esc(u):esc(u.slice(0,at))+'<mark>'+esc(u.slice(at,at+q.length))+'</mark>'+esc(u.slice(at+q.length));
   const img=local[u]&&(!d.pid||local[u].publicId===d.pid)?av(u,38):`<div class="av arev-directory-avatar-placeholder" aria-hidden="true">${esc((Array.from(d.nick.trim())[0]||u[0]||'?').toUpperCase())}</div>`;
   return `<button type="button" class="chat arev-directory-result" data-directory-user="${esc(u)}">${img}<span class="arev-directory-label"><span class="arev-directory-name"><b><bdi>${n}</bdi></b>${vb(u)}</span><small><bdi dir="ltr">@${shown}</bdi></small></span></button>`;
  }).join('');
  let msg='';
  if(state?.status==='pending')msg=locale('Ищем пользователей…','Searching for people…');
  else if(state?.status==='error')msg=state.updateRequired?locale('Поиск по первой букве требует обновления сервера.','Single-character search requires a server update.'):state.rateLimited?locale('Слишком много запросов. Подожди и повтори.','Too many requests. Wait and try again.'):state.willRetry?locale('Нет связи с сервером. Поиск возобновится автоматически.','Server is temporarily unavailable. Search will retry.'):locale('Не удалось выполнить поиск. Попробуй ещё раз.','Search failed. Try again.');
  else if(!sorted.length&&q)msg=searchTerm.test(q)?locale('Пользователь не найден','No users found'):locale('Введи @имя пользователя','Enter a username');
  else if(state?.rows.refine||state?.rows.length>=24)msg=locale('Уточни имя пользователя (показано до 24 результатов).','Refine the username (up to 24 results shown).');
  const kind=state?.status==='pending'?'loading':state?.status==='error'?'error':!sorted.length?'empty':'refine';
  const notice=msg?`<div class="arev-directory-note" data-kind="${kind}" role="status">${kind==='loading'?'<span class="arev-directory-spinner" aria-hidden="true"></span>':''}<span class="arev-directory-note-text">${esc(msg)}</span>${(state?.status==='error'||state?.status==='done'&&!sorted.length)?'<button type="button" data-directory-retry>'+esc(locale('Повторить','Retry'))+'</button>':''}</div>`:'';
  const html=cards+notice;
  if(window.arevDeferTapList?.(list,()=>{if(list.isConnected&&view==='directory'&&norm(pq)===q)drawPeople()}))return;
  if(list.__directoryMarkup!==html||!list.querySelector('[data-directory-user],.arev-directory-note')){list.__directoryMarkup=html;list.innerHTML=html}
 }
 // A username can become discoverable moments after registration. Recheck
 // a visible empty full-name search at bounded intervals; never cache the
 // negative result indefinitely or bulk-refresh background searches.
 const newAccountIntervals=[2500,5000,10000];
 function startQuery(list,q,owner,tr,attempt=0){
  stopQuery();
  const state={q,owner,list,transport:tr,ctl:new AbortController(),status:'pending',rows:[],attempt};query=state;
  const previousAttempt=()=>newAccountIntervals[state.attempt];
  function scheduleAgain(delay,autoAttempt){
   state.timer=setTimeout(()=>{
    if(!activeInput(state)||state.selecting)return;
    startQuery(list,q,owner,tr,autoAttempt);paint(list,query,users(),q);
   },delay);
  }
  state.timer=setTimeout(async()=>{
   if(!current(state))return;
   const slow=setTimeout(()=>state.ctl.abort(),16000);
   try{
    state.rows=await lookup(q,{signal:state.ctl.signal,transport:tr});state.status='done';state.done=Date.now();const candidate=state.rows.find(d=>d.user===q&&valid(d.user,users()[d.user],d.pid))||(q.length>=3&&state.rows.length===1&&valid(state.rows[0].user,users()[state.rows[0].user],state.rows[0].pid)?state.rows[0]:null);if(candidate&&current(state)){void tr.prefetchLookup?.(candidate.user,candidate.pid);window.arevPrefetchPeerGifts?.(candidate.user,candidate.pid);}
    const nextDelay=previousAttempt();if(!state.rows.length&&username.test(q)&&nextDelay!==undefined&&activeInput(state))scheduleAgain(nextDelay,state.attempt+1);
   }catch(e){
    state.status='error';state.updateRequired=q.length<3&&code(e)===400;state.rateLimited=code(e)===429;
    state.retryable=!state.updateRequired&&!state.rateLimited&&(e instanceof TypeError||e?.name==='AbortError'||/offline|failed to fetch|network|HTTP 50[234]/i.test(String(e?.message||'')));
    state.willRetry=state.retryable&&state.attempt<newAccountIntervals.length&&activeInput(state);if(state.willRetry)scheduleAgain(12000,state.attempt+1);
   }finally{clearTimeout(slow)}
   if(current(state))drawPeople();
  },220);
 }
 function draw(list,value){
  if(!list)return;
  const q=norm(value),owner=me,tr=activeTransport(),canSearch=owner&&searchTerm.test(q);
  if(!canSearch){
   stopQuery();
   if(!q){list.__directoryMarkup=null;list.innerHTML='';return}paint(list,null,users(),q);return;
  }
  if(!query||query.q!==q||query.owner!==owner||query.list!==list||query.transport!==tr||(query.status==='done'&&query.rows.length&&!query.selecting&&Date.now()-query.done>10000)){
   startQuery(list,q,owner,tr);
  }
  paint(list,query,users(),q);
 }
 function visibleRecheck(){
  const state=query;if(!state||!activeInput(state)||state.status==='pending'||state.selecting)return;
  if(state.status==='done'&&(!state.rows.length||Date.now()-state.done>10000)||state.status==='error'&&state.retryable){startQuery(state.list,state.q,state.owner,state.transport);paint(state.list,query,users(),state.q)}
 }
 window.addEventListener('focus',visibleRecheck);
 window.addEventListener('online',visibleRecheck);
 document.addEventListener('visibilitychange',visibleRecheck);
 document.addEventListener('focusin',e=>{if(e.target.id==='pIn')visibleRecheck()});
 function remember(d){
  const full=arguments[1]===true;
  const db=users(),u=d.user,old=db[u];if(!valid(u,old,d.pid))return false;
  // Do not redirect messages/chat history tied to an existing identity
  // if someone else now has the same username.
  if(old?.publicId&&old.publicId!==d.pid)return false;
  if(old&&!old.peer&&!d.local&&old.ruid!==d.pid)return false;
  if(!old)db[u]={nick:d.nick,peer:true,hash:'peer:',publicName:u,publicId:d.pid||'',t:Date.now()};
  else if(old.peer){old.publicId=d.pid||old.publicId;old.publicName=u;old.nick=d.nick}
  if(full&&d.profile?.id===d.pid&&d.profile.username===u&&db[u]?.publicId===d.pid){
   const p=d.profile,record=db[u];Object.assign(record,{nick:p.name||u,bio:p.bio||'',avatar:p.avatar||'',bd:p.birthday||'',loc:p.location||'',pbg:p.cover||'',uid:p.uid||record.uid||'',uidCanonical:!!p.uid,reg:Date.parse(p.createdAt)||record.reg||0});
   window.AreVOriginalBindings?.rememberBadges?.(u,p);
  }
  if(d.pid&&db[u]?.publicId===d.pid)window.arevAccount.mark?.(u,db[u],'');
  saveUsers(db);if(d.profile?.id===d.pid&&db[u]?.publicId===d.pid)window.AreVCachePeerPresence?.(d.profile);return true;
 }
 let pickSeq=0;
 async function mention(u,button){
  const owner=me,currentChat=chat,seq=++pickSeq,tr=activeTransport();
  const live=()=>seq===pickSeq&&owner===me&&view==='chat'&&currentChat===chat&&tr===activeTransport();
  if(!owner||!username.test(u))return;
  if(!valid(u,users()[u])){toast(locale('Профиль недоступен','Profile unavailable'));return}
  {
   const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),6500);button.setAttribute('aria-busy','true');
   try{
    const rows=await lookup(u,{exact:true,signal:ctl.signal,transport:tr});if(!live())return;
    if(!rows[0]||!remember(rows[0])){toast(locale('Пользователь не найден','User not found'));return}
   }catch(e){if(!users()[u]){if(live())toast(locale('Не удалось открыть профиль. Проверь интернет.','Could not open profile. Check your connection.'));return}}
   finally{clearTimeout(timer);button.removeAttribute('aria-busy')}
  }
  if(live())window.arevShowDirectoryProfile?.(u,peerOf(chat)===u);
 }
 async function pick(u,button){
  const state=query,d=state?.rows.find(row=>row.user===u);
  if(u===SYSU&&valid(u,users()[u])){openPerson(u);return}
  if(!d||!current(state)||!valid(u,users()[u],d.pid)||button.getAttribute('aria-busy')==='true')return;
  // Search results are authenticated but may become stale. Paint safe, already
  // visible identity fields immediately, then keep the real verification.
  if(users()[u]?.publicId&&users()[u].publicId!==d.pid){toast(locale('Профиль изменился. Проверь контакт.','The profile has changed. Check the contact.'));return}
  const seq=++pickSeq,tr=state.transport;
  let preview=null,shown=false;
  const live=()=>seq===pickSeq&&current(state)&&(!preview||preview.isConnected);
  const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),8000);
  state.selecting=true;button.setAttribute('aria-busy','true');
  try{
   preview=window.arevOpenDirectoryPreview?.(d)||null;
   window.arevPrefetchPeerGifts?.(u,d.pid);
   const rows=await lookup(u,{exact:true,signal:ctl.signal,transport:tr,priority:true,expectedId:d.pid,reusePrepared:true});
   if(!live())return;
   const hit=rows[0];if(!hit){toast(locale('Пользователь не найден','User not found'));return}
   if(hit.pid!==d.pid||!remember(hit,true)){toast(locale('Профиль изменился. Проверь контакт.','The profile has changed. Check the contact.'));return}
   if(preview){shown=!!window.arevCompleteDirectoryPreview?.(preview,u,d.pid);if(!shown)toast(locale('Профиль недоступен','Profile unavailable'))}
   else openPerson(u);
  }catch(e){if(live())toast(locale('Не удалось проверить профиль. Попробуй ещё раз.','Could not verify the profile. Try again.'))}
  finally{if(!shown&&preview?.isConnected)preview.remove();state.selecting=false;clearTimeout(timer);button.removeAttribute('aria-busy')}
 }
 // Empty input takes the normal chat-list path; invalidate its old query too.
 for(const name of ['input','search'])document.addEventListener(name,e=>{if(e.target.id==='pIn'&&query&&norm(e.target.value)!==query.q)stopQuery()},true);
 document.addEventListener('click',e=>{
  const button=e.target.closest?.('button.arev-mention,button[data-directory-user],button[data-directory-retry]');
  if(!button)return;
  e.preventDefault();e.stopImmediatePropagation();
  if(button.classList.contains('arev-mention')){void mention(button.dataset.username,button);return}
  if(button.hasAttribute('data-directory-retry')){stopQuery();drawPeople();return}
  void pick(button.dataset.directoryUser,button);
 },true);
 function highlight(s){
  const term=String(window.__cq||'').trim();if(!term)return esc(s);
  const re=new RegExp('('+term.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+')','gi');
  return s.split(re).map((part,i)=>i%2?`<span class="hl">${esc(part)}</span>`:esc(part)).join('');
 }
 function text(value){
  const s=String(value||'');
  const tokens=/https?:\/\/[^\s<>"']+|(?<![\p{L}\p{M}\p{N}_.+@-])@[a-z0-9_]{3,20}(?![\p{L}\p{M}\p{N}_@])/giu;
  let html='',i=0;
  for(const m of s.matchAll(tokens)){
   html+=highlight(s.slice(i,m.index));const raw=m[0];i=m.index+raw.length;
   if(raw[0]==='@'){
    const u=norm(raw);if(window.arevAccount.hidden(u,users()[u])){html+=highlight(raw);continue}html+=`<button type="button" class="arev-mention" data-username="${esc(u)}">${highlight(raw)}</button>`;
   }else{
    const u=raw.replace(/[.,;:!?)}\]]+$/g,'');
    html+=`<a class="mlink" href="${esc(u)}" data-u="${esc(u)}">${highlight(u)}</a>`+highlight(raw.slice(u.length));
   }
  }
  return html+highlight(s.slice(i));
 }
 window.arevDirectory=Object.freeze({draw,text});
})();
