'use strict';
(()=>{
 const root=document.getElementById('rConsent'),btn=document.querySelector('#pageReg [data-act="register"]');
 if(!root||!btn)return;
 const urls=['https://arevchat.com/terms/','https://arevchat.com/acceptable-use/','https://arevchat.com/privacy/'];
 const words={
 en:['I accept the |Terms of Use| and the |Acceptable Use Policy| and confirm that I have read the |Privacy Policy|.','I confirm that I am at least 13 years old and meet the minimum age required by the laws of my country.'],
 ru:['Я принимаю |Условия использования| и |Правила использования|, а также ознакомился с |Политикой конфиденциальности|.','Подтверждаю, что мне исполнилось 13 лет и я достиг минимального возраста, установленного законодательством моей страны.'],
 hy:['Ես ընդունում եմ |Օգտագործման պայմանները| և |Օգտագործման կանոնները| և հաստատում եմ, որ կարդացել եմ |Գաղտնիության քաղաքականությունը|։','Հաստատում եմ, որ առնվազն 13 տարեկան եմ և հասել եմ իմ երկրի օրենքով սահմանված նվազագույն տարիքին։'],
 el:['Αποδέχομαι τους |Όρους Χρήσης| και την |Πολιτική Αποδεκτής Χρήσης| και επιβεβαιώνω ότι έχω διαβάσει την |Πολιτική Απορρήτου|.','Επιβεβαιώνω ότι είμαι τουλάχιστον 13 ετών και πληρώ την ελάχιστη ηλικία που προβλέπει η νομοθεσία της χώρας μου.'],
 ar:['أوافق على |شروط الاستخدام| و|سياسة الاستخدام المقبول| وأؤكد أنني قرأت |سياسة الخصوصية|.','أؤكد أن عمري 13 سنة على الأقل وأنني أستوفي الحد الأدنى للسن المحدد في قانون بلدي.']
 };

 function row(id){
  const label=document.createElement('label'),box=document.createElement('input'),body=document.createElement('span');
  box.type='checkbox';box.id=id;box.autocomplete='off';box.required=true;box.checked=false;label.append(box,body);root.append(label);return [box,body];
 }
 const [legal,l]=row('rLegal'),[years,y]=row('rAge');
 function setLanguage(requested){
  const locale=Object.hasOwn(words,requested)?requested:'en';if(root.dataset.language===locale&&l.hasChildNodes())return;
  root.dataset.language=locale;const [notice,age]=words[locale];l.replaceChildren();notice.split('|').forEach((part,i)=>{
   if(i%2===0){l.append(document.createTextNode(part));return}
   const a=document.createElement('a');a.textContent=part;a.href=urls[(i-1)/2];a.rel='noopener noreferrer';
   if(!window.AndroidHost)a.target='_blank';l.append(a);
  });y.textContent=age;reset();
 }
 const read=()=>legal.checked&&years.checked?{legal:true,age:true,version:'arevchat-legal-v1'}:null;
 const sync=()=>{btn.disabled=!read()};
 const reset=()=>{legal.checked=years.checked=false;sync()};
 root.addEventListener('change',sync);window.addEventListener('pageshow',e=>{if(e.persisted&&!window.AndroidHost)sync()});
 window.arevSignupConsent=Object.freeze({read,reset,setLanguage});setLanguage(typeof lang==='string'?lang:'en');reset();
})();
