'use strict';
(()=>{
 const username=/^[a-z0-9_]{3,20}$/;
 const norm=s=>String(s||'').normalize('NFKC').replace(/[\u200b-\u200f\u202a-\u202e\u2060\u2066-\u2069\ufeff]/g,'').trim().replace(/^@/,'').trim().toLowerCase();
 const locale=(ru,en)=>typeof lang==='string'&&lang==='ru'?ru:en;
 let query=null;
 const valid=(u,profile,pid)=>username.test(u)&&!(profile?regBad(u):!pid&&regBad(u))&&!window.arevAccount.local(u,profile,pid);
 async function lookup(q,{exact=false,signal}={}){
  if(!username.test(q))return [];
  const transport=window.AreVOriginalBindings?.transport();
  if(!transport)throw Error('Sign in to ArevChat first');
  let data;
  try{data=exact?[await transport.lookup(q)]:await transport.search(q)}catch(e){if(exact&&(e.status===404||e.message==='API: HTTP 404'))return [];throw e}
  if(signal?.aborted)throw new DOMException('Aborted','AbortError');
  return data.flatMap(d=>{
   const user=norm(d.username);
   return username.test(user)&&(exact?user===q:user.startsWith(q))?[{user,nick:String(d.name||user).slice(0,40),pid:d.id,profile:d}]:[];
  });
 }
 function paint(list,state,local,q){
  const merged=new Map();
  for(const d of state?.rows||[])if(d.user!==me&&valid(d.user,local[d.user],d.pid))merged.set(d.user,d);
  for(const [u,d] of Object.entries(local))if(d&&u!==me&&u.startsWith(q)&&(username.test(u)||u===SYSU)&&valid(u,d)&&(!state||state.status==='error'||merged.has(u)||u===SYSU))merged.set(u,{user:u,nick:nickOf(u)||u,local:true});
  const sorted=[...merged.values()].sort((a,b)=>(b.user===q)-(a.user===q)||a.user.localeCompare(b.user)).slice(0,40);
  const cards=sorted.map(d=>{
   const u=d.user,n=esc(d.nick);
   const img=local[u]?av(u,46):`<div class="av" style="width:46px;height:46px;font-size:19px">${esc((Array.from(d.nick)[0]||'?').toUpperCase())}</div>`;
   return `<button type="button" class="chat arev-directory-result" data-directory-user="${esc(u)}">${img}<span class="arev-directory-label"><b>${n}${vb(u)}</b><small>@${esc(u)}</small></span></button>`;
  }).join('');
  const msg=state?.status==='pending'?locale('Ищем пользователей…','Searching for people…'):state?.status==='error'?(state.retryable?locale('Нет связи с сервером. Поиск возобновится автоматически.','Server is temporarily unavailable. Search will retry.'):locale('Не удалось выполнить поиск. Попробуй ещё раз.','Search failed. Try again.')):
    !sorted.length&&q?(q.length<3?locale('Введи ещё символы','Type at least 3 characters'):username.test(q)?locale('Пользователь не найден','No users found'):locale('Введи @имя пользователя','Enter a username')):'';
  const notice=msg?`<div class="arev-directory-note" role="status">${esc(msg)}${state?.status==='error'?' <button type="button" data-directory-retry>'+esc(locale('Повторить','Retry'))+'</button>':''}</div>`:'';
  const html=cards+notice;
  if(list.__directoryMarkup!==html||!list.querySelector('[data-directory-user],.arev-directory-note')){list.__directoryMarkup=html;list.innerHTML=html}
 }
 function draw(list,value){
  if(!list)return;
  const q=norm(value),owner=me,canSearch=owner&&username.test(q);
  if(!canSearch){
   query?.ctl.abort();clearTimeout(query?.timer);query=null;
   if(!q){list.__directoryMarkup=null;list.innerHTML='';return}paint(list,null,users(),q);return;
  }
  if(!query||query.q!==q||query.owner!==owner||(query.status==='done'&&Date.now()-query.done>30000)){
   query?.ctl.abort();clearTimeout(query?.timer);
   const state={q,owner,ctl:new AbortController(),status:'pending',rows:[]};query=state;
   state.timer=setTimeout(async()=>{
    const slow=setTimeout(()=>state.ctl.abort(),15000);
    try{state.rows=await lookup(q,{signal:state.ctl.signal});state.status='done';state.done=Date.now()}
    catch(e){state.status='error';state.retryable=e instanceof TypeError||e?.name==='AbortError'||/offline|failed to fetch|network|HTTP 50[234]/i.test(String(e?.message||''));if(state.retryable&&query===state&&me===owner&&view==='chats'&&norm(pq)===q){state.timer=setTimeout(()=>{if(query===state&&me===owner&&view==='chats'&&norm(pq)===q){query=null;drawPeople()}},12000)}}
    finally{clearTimeout(slow)}
    if(query===state&&me===owner&&view==='chats'&&norm(pq)===q)drawPeople();
   },240);
  }
  paint(list,query,users(),q);
 }
 function remember(d){
  const db=users(),u=d.user;if(!valid(u,db[u],d.pid))return false;
  if(!db[u]){db[u]={nick:d.nick,peer:true,hash:'peer:',publicId:d.pid||'',t:Date.now()};saveUsers(db)}
  else if(db[u].peer&&!db[u].publicId&&d.pid){db[u].publicId=d.pid;saveUsers(db)}
  return true;
 }
 let pickSeq=0;
 async function mention(u,button){
  const owner=me,currentChat=chat,seq=++pickSeq;
  const current=()=>seq===pickSeq&&owner===me&&view==='chat'&&currentChat===chat;
  if(!owner||!username.test(u))return;
  if(!valid(u,users()[u])){toast(locale('Профиль недоступен','Profile unavailable'));return}
  {
   const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),6500);button.setAttribute('aria-busy','true');
   try{
    const rows=await lookup(u,{exact:true,signal:ctl.signal});if(!current())return;
    if(!rows[0]||!remember(rows[0])){toast(locale('Пользователь не найден','User not found'));return}
   }catch(e){if(!users()[u]){if(current())toast(locale('Не удалось открыть профиль. Проверь интернет.','Could not open profile. Check your connection.'));return}}
   finally{clearTimeout(timer);button.removeAttribute('aria-busy')}
  }
  if(current())window.arevShowDirectoryProfile?.(u,peerOf(chat)===u);
 }
 document.addEventListener('click',e=>{
  const button=e.target.closest?.('button.arev-mention,button[data-directory-user],button[data-directory-retry]');
  if(!button)return;
  e.preventDefault();e.stopImmediatePropagation();
  if(button.classList.contains('arev-mention')){void mention(button.dataset.username,button);return}
  if(button.hasAttribute('data-directory-retry')){query?.ctl.abort();clearTimeout(query?.timer);query=null;drawPeople();return}
  const u=button.dataset.directoryUser,local=users()[u];
  if(local&&valid(u,local)){openPerson(u);return}
  const d=query?.owner===me&&query.q===norm(pq)?query.rows.find(row=>row.user===u):null;
  if(d&&remember(d))openPerson(u);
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
