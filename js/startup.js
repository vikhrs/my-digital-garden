'use strict';
(()=>{
 const root=document.documentElement,splash=document.getElementById('arevBoot'),status=document.getElementById('arevBootStatus');
 if(!splash)return;
 const ru=typeof lang!=='undefined'&&lang==='ru';
 const animate=()=>!!window.AndroidHost&&!document.hidden&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
 let finished=false,failed=false,fadeFallback;
 const finish=()=>{
  if(failed||finished)return;
  finished=true;clearTimeout(fadeFallback);
  root.classList.remove('arev-boot','arev-opened');
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
   try{window.AndroidHost?.startupRendered?.()}catch(e){}
  }));
 };
 const fail=()=>{
  if(finished||failed)return;
  failed=true;clearTimeout(guard);
  if(root.classList.contains('arev-web')){root.classList.remove('arev-web-restore');const app=document.getElementById('app');if(app)app.inert=false;const err=document.getElementById('lErr');if(err)err.textContent=ru?'Не удалось открыть ArevChat. Обнови страницу.':'Could not open ArevChat. Refresh the page.';return;}
  splash.dataset.failed='1';
  status.textContent=ru?'Не удалось открыть ArevChat.':'Could not open ArevChat.';
  const retry=document.getElementById('arevBootRetry');retry.hidden=false;retry.textContent=ru?'Повторить':'Try again';retry.onclick=()=>location.reload();
 };
 const started=Date.now();let guard=setTimeout(function waitForRestore(){if(window.__arevRestoringSession&&Date.now()-started<120000){guard=setTimeout(waitForRestore,5000);return}fail()},12000);
 const content=async()=>{
  if(typeof authPage!=='function'||typeof codeEnsure!=='function'||typeof window.arevSignupConsent?.read!=='function')throw Error('startup assets');
  await window.arevInitialRender;
  if(!root.classList.contains('hasme')&&window.__arevGoogleReady)await window.__arevGoogleReady;
  if(!document.getElementById('pageLogin')?.querySelector('[data-act=loginMenu], #vivoGoogleButton'))throw Error('startup layout');
 };
 Promise.all([content(),root.classList.contains('arev-web')?undefined:window.__arevLaunchReady]).then(()=>{
  if(failed)return;
  clearTimeout(guard);
  if(!animate()){finish();return}
  // The actual screen is ready underneath before the logo moves. No second loading stage.
  splash.addEventListener('animationend',e=>{if(e.target===splash&&e.animationName==='arevLaunchOut')finish()});
  root.classList.replace('arev-boot','arev-opened');
  fadeFallback=setTimeout(finish,325);
 },fail);
})();
