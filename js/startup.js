'use strict';
(()=>{
 const root=document.documentElement,splash=document.getElementById('arevBoot'),status=document.getElementById('arevBootStatus');
 if(!splash)return;
 const ru=typeof lang!=='undefined'&&lang==='ru';
 const timeout=new Promise((_,reject)=>setTimeout(()=>reject(new Error('startup')),12000));
 const ready=async()=>{
  if(typeof authPage!=='function'||typeof codeEnsure!=='function'||typeof window.arevSignupConsent?.read!=='function')throw Error('startup assets');
  await window.arevInitialRender;
  if(!document.getElementById('pageLogin')?.querySelector('[data-act=loginMenu]'))throw Error('startup layout');
 };
 Promise.race([ready(),timeout]).then(()=>{
  root.classList.remove('arev-boot');
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
   try{window.AndroidHost?.startupRendered?.()}catch(e){}
  }));
 },()=>{
  status.textContent=ru?'Не удалось открыть ArevChat.':'Could not open ArevChat.';
  const retry=document.getElementById('arevBootRetry');retry.hidden=false;retry.textContent=ru?'Повторить':'Try again';retry.onclick=()=>location.reload();
 });
})();
