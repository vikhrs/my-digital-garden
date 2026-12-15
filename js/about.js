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
 const labels={en:['About the app','Website','All ArevChat documents','Close'],
  ru:['О приложении','Сайт','Все документы ArevChat','Закрыть'],
  hy:['Հավելվածի մասին','Կայք','ArevChat-ի բոլոր փաստաթղթերը','Փակել'],
  el:['Σχετικά με την εφαρμογή','Ιστότοπος','Όλα τα έγγραφα του ArevChat','Κλείσιμο'],
  ar:['حول التطبيق','الموقع','جميع وثائق ArevChat','إغلاق']};
 const locale=()=>labels[typeof lang==='string'?lang:'en']||labels.en;
 const icon=(p)=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
 const info=icon('<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>');
 const arrow=icon('<path d="M7 17 17 7M7 7h10v10"/>');
 const site=icon('<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>');
 const note=icon('<path d="M14 4v12.5a3.5 3.5 0 1 1-3.5-3.5M14 4c0 3 2 5 5 5"/>');
 const ext=()=>` rel="noopener noreferrer"${window.AndroidHost?'':' target="_blank"'}`;
 const card=(url,label,hint,symbol)=>`<a class="arev-about-social" href="${url}"${ext()}><span class="arev-about-symbol">${symbol}</span><b>${esc(label)}</b><small>${esc(hint)}</small><span class="arev-about-arrow">${arrow}</span></a>`;
 let opener=null;
 function show(btn){
  const [title,web,all,close]=locale(),ru=lang==='ru';
  const ver=/\bv(\d+\.\d+\.\d+)\b/.exec(document.querySelector('#screen .appVer')?.textContent||'')?.[1];
  opener=btn;
  openSheet(`<section class="arev-about" role="dialog" aria-modal="true" aria-labelledby="arevAboutTitle">
   <header class="arev-about-head"><h2 id="arevAboutTitle">${esc(title)}</h2><button type="button" class="ibtn" data-act="close" aria-label="${esc(close)}">${ic('close')}</button></header>
   <div class="arev-about-hero"><img src="assets/icons/arevchat-icon.jpg" alt="" width="58" height="58"><div><strong>ArevChat</strong>${ver?`<small>v${esc(ver)}</small>`:''}</div></div>
   <div class="arev-about-links">${card('https://arevchat.com',web,'arevchat.com',site)}${card('https://tiktok.com/@arev_chat','TikTok','@arev_chat',note)}</div>
   <h3 id="arevAboutDocs">${esc(all)}</h3>
   <ol class="arev-about-docs" aria-labelledby="arevAboutDocs">${docs.map(([name,en,path],i)=>`<li><a href="https://arevchat.com/${path}"${ext()}><span class="arev-about-number" aria-hidden="true">${i+1}</span><span class="arev-about-copy"><b>${esc(ru?name:en)}</b>${ru?`<small>${esc(en)}</small>`:''}</span><span class="arev-about-arrow">${arrow}</span></a></li>`).join('')}</ol>
   </section>`);
  const section=document.querySelector('.arev-about');const sheet=document.getElementById('sheetBox');
  sheet.scrollTop=0;section.querySelector('button').focus({preventScroll:true});
  const focusBack=new MutationObserver(()=>{
   if(section.isConnected)return;
   focusBack.disconnect();
   if(opener===btn&&btn.isConnected)btn.focus({preventScroll:true});
   if(opener===btn)opener=null;
  });
  focusBack.observe(sheet,{childList:true});
 }
 function append(sc){
  const actions=sc?.querySelector('[data-act="delAcc"]')?.closest('.grp');
  if(!actions||sc.querySelector('#arevAboutSettings'))return;
  const group=document.createElement('div');group.className='grp';group.id='arevAboutSettings';
  const btn=document.createElement('button');btn.type='button';btn.className='arev-about-launch';
  btn.innerHTML=`<span class="arev-about-symbol">${info}</span><strong>${esc(locale()[0])}</strong><span class="arev-about-next" aria-hidden="true">›</span>`;
  btn.addEventListener('click',()=>show(btn));group.append(btn);actions.before(group);
 }
 window.arevAbout=Object.freeze({append});
 if(typeof view==='string'&&view==='settings')append(document.getElementById('screen'));
})();
