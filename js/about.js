'use strict';
(()=>{
 const docs=[
  ['Пользовательское соглашение','Terms of Service','terms'],
  ['Политика конфиденциальности','Privacy Policy','privacy'],
  ['Правила использования','Acceptable Use Policy','acceptable-use'],
  ['Авторские права и DMCA','Copyright and DMCA','dmca'],
  ['Политика безопасности детей','Child Safety','child-safety'],
  ['Порядок обработки запросов правоохранительных органов','Law Enforcement Requests','law-enforcement'],
  ['Политика безопасности','Security Policy','security'],
  ['Экспортный контроль и санкции','Export Compliance','export-compliance'],
  ['Лицензионное соглашение с конечным пользователем','EULA','eula']
 ];
 const labels={en:['About the app','Website','All ArevChat documents','Back'],
  ru:['О приложении','Сайт','Все документы ArevChat','Назад'],
  hy:['Հավելվածի մասին','Կայք','ArevChat-ի բոլոր փաստաթղթերը','Հետ'],
  el:['Σχετικά με την εφαρμογή','Ιστότοπος','Όλα τα έγγραφα του ArevChat','Πίσω'],
  ar:['حول التطبيق','الموقع','جميع وثائق ArevChat','رجوع']};
 const webLabels={ru:'Веб-версия ArevChat',en:'ArevChat for web',hy:'ArevChat-ի վեբ տարբերակը',el:'ArevChat για τον ιστό',ar:'نسخة ArevChat للويب'};
 const locale=()=>labels[typeof lang==='string'?lang:'en']||labels.en;
 const icon=(p)=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
 const info=icon('<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>');
 const arrow=icon('<path d="M7 17 17 7M7 7h10v10"/>');
 const back=icon('<path d="m15 6-6 6 6 6"/>');
 const site=icon('<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>');
 const note=icon('<path d="M14 4v12.5a3.5 3.5 0 1 1-3.5-3.5M14 4c0 3 2 5 5 5"/>');
 const ext=()=>` rel="noopener noreferrer"${window.AndroidHost?'':' target="_blank"'}`;
 const card=(url,label,hint,symbol,variant)=>`<a class="arev-about-social arev-about-social--${variant}" href="${url}"${ext()}><span class="arev-about-symbol">${symbol}</span><b>${esc(label)}</b><small>${esc(hint)}</small><span class="arev-about-arrow">${arrow}</span></a>`;
 let opener=null;
 const close=()=>{const screen=document.querySelector('.gfL[data-about]');if(!screen||screen!==[...document.querySelectorAll('.gfL')].at(-1))return false;screen.remove();return true};
 function show(btn){
  const [title,web,all,close]=locale(),ru=lang==='ru';
  const ver=/\bv(\d+\.\d+\.\d+)\b/.exec(document.querySelector('#screen .appVer')?.textContent||'')?.[1];
  if(document.querySelector('.gfL[data-about]')||typeof window.arevOpenAboutLayer!=='function')return;
  opener=btn;
  const screen=window.arevOpenAboutLayer(`<div class="arev-about-head"><div class="arev-about-topbar">
    <button type="button" class="arev-about-back" data-gf="close" aria-label="${esc(close)}">${back}</button><h2 id="arevAboutTitle">${esc(title)}</h2>
   </div></div><div class="arev-about">
   <div class="arev-about-hero"><img src="assets/icons/arevchat-icon.jpg" alt="" width="58" height="58"><div><strong>ArevChat</strong>${ver?`<small>v${esc(ver)}</small>`:''}</div></div>
   <div class="arev-about-links">${card('https://arevchat.com',web,'arevchat.com',site,'web')}${card('https://web.arevchat.com/',webLabels[lang]||webLabels.en,'web.arevchat.com',site,'web')}${card('https://tiktok.com/@arev_chat','TikTok','@arev_chat',note,'tiktok')}</div>
   <h3 id="arevAboutDocs">${esc(all)}</h3>
   <ol class="arev-about-docs" aria-labelledby="arevAboutDocs">${docs.map(([name,en,path],i)=>`<li><a href="https://arevchat.com/${path}"${ext()}><span class="arev-about-number" aria-hidden="true">${i+1}</span><span class="arev-about-copy"><b>${esc(ru?name:en)}</b>${ru?`<small>${esc(en)}</small>`:''}</span><span class="arev-about-arrow">${arrow}</span></a></li>`).join('')}</ol>
   </div>`);
  const backButton=screen.querySelector('.arev-about-back');backButton.focus({preventScroll:true});
  screen.addEventListener('keydown',e=>{
   if(e.key!=='Tab')return;
   const last=screen.querySelector('.arev-about-docs li:last-child a');
   if(e.shiftKey&&document.activeElement===backButton){e.preventDefault();last?.focus()}
   else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();backButton.focus()}
  });
  const focusBack=new MutationObserver(()=>{
   if(screen.isConnected)return;
   focusBack.disconnect();
   if(opener!==btn)return;
   (btn.isConnected?btn:document.querySelector('#arevAboutSettings button'))?.focus({preventScroll:true});
   opener=null;
  });
  focusBack.observe(document.body,{childList:true});
 }
 function append(sc){
  const actions=sc?.querySelector('[data-act="logout"]')?.closest('.grp');
  if(!actions||sc.querySelector('#arevAboutSettings'))return;
  const group=document.createElement('div');group.className='grp';group.id='arevAboutSettings';
  const btn=document.createElement('button');btn.type='button';btn.className='arev-about-launch';
  btn.innerHTML=`<span class="arev-about-symbol">${info}</span><strong>${esc(locale()[0])}</strong><span class="arev-about-next" aria-hidden="true">›</span>`;
  btn.addEventListener('click',()=>show(btn));group.append(btn);actions.before(group);
 }
 window.arevAbout=Object.freeze({append,close});
 if(typeof view==='string'&&view==='settings')append(document.getElementById('screen'));
})();
