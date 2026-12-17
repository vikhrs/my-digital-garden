'use strict';
const app=new URL(self.registration.scope);
const icon=new URL('assets/icons/arevchat-pwa-192.png',app).href;
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>{
 if(event.request.mode!=='navigate'||event.request.method!=='GET')return;
 const url=new URL(event.request.url);
 if(url.origin!==app.origin||(url.pathname!==app.pathname&&url.pathname!==app.pathname+'index.html'))return;
 // Always load the current site from the network. Do not retain account
 // responses, chat history or attachments in a service-worker cache.
 event.respondWith(fetch(event.request).catch(()=>new Response(
  '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ArevChat</title><body style="background:#0d0e12;color:#eee;font:18px system-ui;padding:24px"><h1>ArevChat</h1><p>Нет подключения к интернету / No internet connection</p><a style="color:#adafff" href="./">Повторить / Try again</a></body>',
  {status:503,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}}
 )));
});
self.addEventListener('push',event=>{
 let p={};
 try{p=event.data?.json()||{}}catch(_){}
 const title=typeof p.title==='string'?p.title:'ArevChat';
 const body=typeof p.body==='string'?p.body:'Откройте приложение, чтобы прочитать сообщение.';
 event.waitUntil(self.registration.showNotification(title,{body,icon,badge:icon}));
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 event.waitUntil((async()=>{
  for(const client of await self.clients.matchAll({type:'window'})){
   const url=new URL(client.url);
   if(url.origin===app.origin&&(url.pathname===app.pathname||url.pathname===app.pathname+'index.html'))return client.focus()
  }
  await self.clients.openWindow(app.href)
 })());
});
