'use strict';
(()=>{
 const $=s=>document.querySelector(s),btn=$('#emojiB'),input=$('#cIn');if(!btn||!input)return;
 const DATA='js/emoji-data.json?v=18.0',groups=['Smileys & Emotion','People & Body','Animals & Nature','Food & Drink','Travel & Places','Activities','Objects','Symbols','Flags'];
 const copy={
 en:['Emoji','Search emoji','Recent','Smileys','People','Animals & nature','Food & drink','Travel & places','Activities','Objects','Symbols','Flags','No recent emoji yet','No emoji found','Delete previous character','Loading emoji…','Retry','More'],
 ru:['Эмодзи','Поиск эмодзи','Недавние','Смайлики','Люди','Животные и природа','Еда и напитки','Путешествия','Активности','Предметы','Символы','Флаги','Вы ещё не использовали эмодзи.','Ничего не найдено','Удалить предыдущий символ','Загрузка эмодзи…','Повторить','Ещё'],
 hy:['Էմոջի','Որոնել էմոջի','Վերջինները','Ժպիտներ','Մարդիկ','Կենդանիներ և բնություն','Ուտելիք և խմիչք','Ճամփորդություն','Գործունեություն','Առարկաներ','Նշաններ','Դրոշներ','Դեռ չեք օգտագործել էմոջի','Էմոջի չի գտնվել','Ջնջել նախորդ նիշը','Բեռնվում է…','Կրկնել','Ավելին'],
 el:['Emoji','Αναζήτηση emoji','Πρόσφατα','Φατσούλες','Άνθρωποι','Ζώα και φύση','Φαγητό και ποτό','Ταξίδια','Δραστηριότητες','Αντικείμενα','Σύμβολα','Σημαίες','Δεν χρησιμοποιήσατε emoji ακόμα','Δεν βρέθηκαν emoji','Διαγραφή προηγούμενου χαρακτήρα','Φόρτωση…','Επανάληψη','Περισσότερα'],
 ar:['الرموز التعبيرية','البحث عن رمز تعبيري','الأخيرة','الوجوه','الأشخاص','الحيوانات والطبيعة','الطعام والشراب','السفر والأماكن','الأنشطة','الأشياء','الرموز','الأعلام','لم تستخدم الرموز التعبيرية بعد','لا توجد نتائج','حذف الحرف السابق','جارٍ التحميل…','إعادة المحاولة','المزيد']};
 const glyph={
 smile:'<circle cx="12" cy="12" r="9"/><path d="M8 14c2 2.8 6 2.8 8 0"/><path d="M9 10h.01M15 10h.01" stroke-width="2.8"/>',
 recent:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
 people:'<circle cx="12" cy="7" r="3"/><path d="M5 20v-2a7 7 0 0 1 14 0v2"/>',
 animals:'<path d="M8.2 14c2.4-3 5.2-3 7.6 0 2.9 3.5.4 6.3-3.8 4.1-4.2 2.2-6.7-.6-3.8-4.1Z"/><circle cx="5" cy="10" r="1.8"/><circle cx="9" cy="6.8" r="1.8"/><circle cx="15" cy="6.8" r="1.8"/><circle cx="19" cy="10" r="1.8"/>',
 food:'<path d="M5 3v7m3-7v7m3-7v7a3 3 0 0 1-3 3v8m9-18c-2.5 3-3 7-3 10h4v8"/>',
 travel:'<circle cx="12" cy="12" r="9"/><path d="m15.8 8.2-2.3 5.3-5.3 2.3 2.3-5.3 5.3-2.3Z"/>',
 activity:'<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3v18M6 5a12 12 0 0 0 0 14M18 5a12 12 0 0 1 0 14"/>',
 objects:'<path d="M9 18h6m-5 3h4M8 15a6 6 0 1 1 8 0c-.5.5-1 1.4-1 2h-6c0-.6-.5-1.5-1-2Z"/>',
 symbols:'<path d="m9 3-2 18m10-18-2 18M4 9h16M3 15h16"/>',
 flags:'<path d="M5 21V4c4-3 8 3 14 0v10c-6 3-10-3-14 0"/>',
 search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>',
 backspace:'<path d="M9 5h12v14H9l-7-7 7-7Z"/><path d="m12 9 6 6m0-6-6 6"/>'};
 const svg=k=>'<svg class="i" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+glyph[k]+'</svg>';
 const categoryGlyphs=['smile','people','animals','food','travel','activity','objects','symbols','flags'];
 let data=null,loading=null,state=null;
 const words=()=>copy[typeof lang==='string'?lang:'en']||copy.en;
 const normalize=s=>String(s||'').toLocaleLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replace(/ё/g,'е');
 const visible=s=>s&&s===state&&s.owner===me&&s.chat===chat&&view==='chat'&&s.panel.isConnected;
 const recentKey=()=>{try{return 'arev-emoji-recent:'+String(users()[me]?.ruid||me||'')}catch(_){return ''}};
 const recent=()=>{try{const arr=JSON.parse(localStorage.getItem(recentKey())||'[]');return Array.isArray(arr)?arr.filter(x=>typeof x==='string').slice(0,40):[]}catch(_){return []}};
 const remember=e=>{try{const k=recentKey();if(k)localStorage.setItem(k,JSON.stringify([e,...recent().filter(x=>x!==e)].slice(0,40)))}catch(_){}};
 function close(){if(!state)return;const s=state;state=null;clearTimeout(s.timer);s.panel.remove();btn.setAttribute('aria-expanded','false');btn.setAttribute('aria-label',words()[0])}
 function load(){
  if(data)return Promise.resolve(data);if(loading)return loading;
  // The catalogue is a versioned public resource. Read the precached copy
  // directly if available, so a failed network or inactive worker cannot hide it.
  const source=async()=>{try{const cached=await window.caches?.match(new URL(DATA,location.href).href);if(cached?.ok){const v=await cached.json();if(v?.version==='18.0'&&Array.isArray(v.groups))return v}}catch(_){}
   const r=await fetch(DATA,{credentials:'same-origin'});if(!r.ok)throw Error('emoji');return r.json()};
  loading=source().then(v=>{
   const all=[],map=new Map(),sets=new Map();
   if(!Array.isArray(v.groups)||!v.annotations||v.groups.length!==9)throw Error('emoji');
   for(const [group,rows] of v.groups){const set=[];for(const [e,name,key] of rows){
    const base=key||e.replace(/\ufe0f/g,''),a=v.annotations[base]||[],entry={e,name,a,group};all.push(entry);set.push(entry);map.set(e,entry)
   }sets.set(group,set)}
   data={all,map,sets,langs:v.languages};return data
  }).finally(()=>{loading=null});return loading
 }
 const label=(r)=>{const i=data?.langs?.indexOf(typeof lang==='string'?lang:'en')??0;return r.a[i]?.[0]||r.name||r.e};
 const searchable=(r)=>r.searchIndex??(r.searchIndex=normalize([r.e,r.name,...r.a.flat()].join(' ')));
 function heading(text){const e=document.createElement('h3');e.textContent=text;return e}
 function tile(s,r){const b=document.createElement('button');b.type='button';b.className='arev-emoji-tile';b.textContent=r.e;b.setAttribute('aria-label',label(r));b.title=label(r);b.addEventListener('pointerdown',e=>{if(e.cancelable)e.preventDefault()});b.addEventListener('click',()=>insert(s,r.e));return b}
 function append(s){
  if(!visible(s)||!s.grid||!s.matches)return;
  const end=Math.min(s.rendered+144,s.matches.length),frag=document.createDocumentFragment();
  for(let i=s.rendered;i<end;i++)frag.append(tile(s,s.matches[i]));s.grid.append(frag);s.rendered=end;
  s.more.hidden=end===s.matches.length;
 }
 function paint(s){
  if(!visible(s)||!data)return;const w=words(),q=normalize(s.search.value.trim()),tokens=q.split(/\s+/).filter(Boolean);s.content.replaceChildren();s.content.scrollTop=0;s.rendered=0;
  const rec=recent().map(x=>data.map.get(x)).filter(Boolean);
  if(!tokens.length&&s.category==='recent'){s.content.append(heading(w[2]));if(rec.length){const g=document.createElement('div');g.className='arev-emoji-grid';rec.forEach(r=>g.append(tile(s,r)));s.content.append(g)}else{const p=document.createElement('p');p.className='arev-emoji-empty';p.textContent=w[12];s.content.append(p)}}
  const group=s.category==='recent'?groups[0]:s.category;
  const matches=tokens.length?data.all.filter(r=>tokens.every(t=>searchable(r).includes(t))):(data.sets.get(group)||[]);
  if(!tokens.length)s.content.append(heading(w[3+groups.indexOf(group)]));else if(!matches.length){const p=document.createElement('p');p.className='arev-emoji-empty';p.textContent=w[13];s.content.append(p)}
  const grid=document.createElement('div');grid.className='arev-emoji-grid';s.content.append(grid);s.grid=grid;s.matches=matches;
  const more=document.createElement('button');more.type='button';more.className='arev-emoji-more';more.textContent=w[17];more.onclick=()=>append(s);s.content.append(more);s.more=more;append(s);
  s.nav.querySelectorAll('[data-category]').forEach(b=>{const on=!tokens.length&&b.dataset.category===s.category;b.classList.toggle('on',on);b.setAttribute('aria-pressed',String(on))})
 }
 function insert(s,e){
  if(!visible(s))return;const start=input.selectionStart??input.value.length,end=input.selectionEnd??start;
  if(input.value.length-(end-start)+e.length>input.maxLength)return;
  input.setRangeText(e,start,end,'end');input.dispatchEvent(new Event('input',{bubbles:true}));remember(e);
  // Search stays open and can select another emoji without opening the chat keyboard.
  if(s.category==='recent'&&!s.search.value)paint(s)
 }
 function erase(s){
  if(!visible(s))return;const a=input.selectionStart??input.value.length,b=input.selectionEnd??a;if(!a&&a===b)return;
  let left=a;if(a===b){const before=input.value.slice(0,a);
   if(typeof Intl.Segmenter==='function'){const parts=Array.from(new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(before));left=parts.at(-1)?.index??0}
   else{const match=data?.all.filter(r=>before.endsWith(r.e)).sort((x,y)=>y.e.length-x.e.length)[0];left=a-(match?.e.length||Array.from(before).at(-1)?.length||1)}
  }
  input.setRangeText('',left,b,'end');input.dispatchEvent(new Event('input',{bubbles:true}))
 }
 function open(){
  if(view!=='chat'||!chat||!me||$('#composer').style.display==='none')return;
  if(state){close();return}if(typeof closePop==='function')closePop();
  if(typeof arevAttachmentFocusEpoch!=='undefined')arevAttachmentFocusEpoch++;
  input.blur();const w=words(),panel=document.createElement('section');panel.id='arevEmojiPanel';panel.setAttribute('aria-label',w[0]);panel.innerHTML='<header class="arev-emoji-title"></header><label class="arev-emoji-search">'+svg('search')+'<input id="arevEmojiSearch" type="search" enterkeyhint="search" autocomplete="off"></label><div class="arev-emoji-content" tabindex="0"></div><footer class="arev-emoji-bottom"><div class="arev-emoji-categories"></div><button type="button" class="arev-emoji-erase">'+svg('backspace')+'</button></footer>';
  panel.querySelector('header').textContent=w[0];const search=panel.querySelector('input');search.placeholder=w[1];search.setAttribute('aria-label',w[1]);const content=panel.querySelector('.arev-emoji-content'),nav=panel.querySelector('.arev-emoji-categories'),eraseBtn=panel.querySelector('.arev-emoji-erase');
  eraseBtn.setAttribute('aria-label',w[14]);const s=state={owner:me,chat,panel,search,content,nav,category:'recent',timer:null,grid:null,matches:[],rendered:0,more:null};
  ['recent',...groups].forEach((group,i)=>{const b=document.createElement('button');b.type='button';b.dataset.category=group;b.innerHTML=svg(i===0?'recent':categoryGlyphs[i-1]);b.setAttribute('aria-label',w[2+i]);b.title=w[2+i];b.addEventListener('pointerdown',e=>{if(e.cancelable)e.preventDefault()});b.onclick=()=>{if(!visible(s))return;search.value='';search.blur();s.category=group;paint(s);b.scrollIntoView({block:'nearest',inline:'nearest'})};nav.append(b)});
  eraseBtn.addEventListener('pointerdown',e=>{if(e.cancelable)e.preventDefault()});eraseBtn.onclick=()=>erase(s);
  search.addEventListener('input',()=>{clearTimeout(s.timer);s.timer=setTimeout(()=>paint(s),70)});
  search.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();search.blur()}});
  content.addEventListener('scroll',()=>{if(visible(s)&&s.more&&!s.more.hidden&&content.scrollHeight-content.scrollTop-content.clientHeight<140)append(s)},{passive:true});
  $('#composer').after(panel);btn.setAttribute('aria-expanded','true');
  content.textContent=w[15];
  const ready=()=>load().then(()=>paint(s)).catch(()=>{if(!visible(s))return;content.replaceChildren();const retry=document.createElement('button');retry.type='button';retry.className='arev-emoji-more';retry.textContent=w[16];retry.onclick=()=>{content.textContent=w[15];void ready()};content.append(retry)});
  void ready();const ml=$('#ml');if(ml&&ml.__stick)requestAnimationFrame(()=>{if(visible(s)&&ml.__stick)ml.scrollTop=ml.scrollHeight})
 }
 btn.innerHTML=svg('smile');btn.setAttribute('aria-label',words()[0]);btn.setAttribute('aria-expanded','false');btn.setAttribute('aria-controls','arevEmojiPanel');
 btn.addEventListener('pointerdown',e=>{if(e.cancelable)e.preventDefault()});btn.addEventListener('mousedown',e=>{if(e.cancelable)e.preventDefault()});btn.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();open()});
 input.addEventListener('focus',close);
 document.addEventListener('pointerdown',e=>{if(state&&!e.target.closest?.('#arevEmojiPanel,#composer'))close()},true);
 document.addEventListener('keydown',e=>{if(state&&e.key==='Escape'){e.preventDefault();close()}},true);
 window.AreVEmojiPicker=Object.freeze({close,open:()=>{if(!state)open()},isOpen:()=>!!state});
})();
