/* Dedicated FCM worker. Register under its own folder, not root scope. */
"use strict";
importScripts("./call-events.js", "./firebase-config.js");
const app = new URL("../", self.location.href);
const index = new URL("index.html", app);
const icon = new URL("assets/icons/arevchat-icon.jpg", app).href;
const isApp = url => {
  const x = new URL(url, app);
  return x.origin === app.origin && (x.pathname === app.pathname || x.pathname === index.pathname);
};

self.addEventListener("notificationclick", event => {
  const data = event.notification.data;
  if (!event.notification.tag.startsWith("arev-call:") || !data?.arevCall) return;
  event.stopImmediatePropagation();
  event.notification.close();
  event.waitUntil((async () => {
    const windows = await clients.matchAll({ type: "window", includeUncontrolled: true });
    const target = windows.find(w => isApp(w.url));
    if (target) {
      await target.focus();
      target.postMessage({ arevCall: data.arevCall });
    } else {
      const url = new URL(app);
      url.searchParams.set("from", data.arevCall.from);
      url.searchParams.set("call", data.arevCall.cid);
      await clients.openWindow(url.href);
    }
  })());
});

importScripts("https://www.gstatic.com/firebasejs/12.7.0/firebase-app-compat.js",
  "https://www.gstatic.com/firebasejs/12.7.0/firebase-messaging-compat.js");
firebase.initializeApp(self.arevWebFirebase);
const fcm = firebase.messaging();
let db;
function openState() {
  if (!db) db = new Promise((resolve, reject) => {
    const req = indexedDB.open("arev-web-call-notices", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("calls");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }).catch(err => { db = null; throw err; });
  return db;
}
async function remember(next) {
  const store = (await openState()).transaction("calls", "readwrite");
  return new Promise((resolve, reject) => {
    const calls = store.objectStore("calls"), req = calls.get(next.tag);
    let accepted;
    req.onsuccess = () => {
      accepted = ArevCallEvents.advance(req.result, next);
      if (accepted) calls.put(accepted, next.tag);
      const old = calls.openCursor();
      old.onsuccess = () => {
        const cur = old.result;
        if (!cur) return;
        if (cur.value.at < Date.now() - 3_660_000) cur.delete();
        cur.continue();
      };
    };
    store.oncomplete = () => resolve(accepted);
    store.onabort = store.onerror = () => reject(store.error);
  });
}
let queue = Promise.resolve();
async function receive(payload) {
  const parsed = ArevCallEvents.parse(payload?.data);
  if (!parsed) return;
  if (!await remember(parsed)) return;
  const lang = self.navigator.language?.toLowerCase().startsWith("ru") ? "ru" : "en";
  const info = ArevCallEvents.notice(parsed, lang);
  const old = await self.registration.getNotifications({ tag: parsed.tag });
  for (const n of old) n.close();
  if (info) await self.registration.showNotification(info.title, {
    body: info.body, requireInteraction: info.requireInteraction,
    tag: parsed.tag, icon, data: { arevCall: { from: parsed.from, cid: parsed.cid, type: parsed.type } }
  });
}
fcm.onBackgroundMessage(payload => {
  const work = queue.then(() => receive(payload));
  queue = work.catch(() => {});
  return work;
});
