import "./firebase-config.js";

const sdk = "https://www.gstatic.com/firebasejs/12.7.0/";
const appScope = new URL("./", import.meta.url);

export function supportsWebCallPush() {
  return globalThis.isSecureContext && "serviceWorker" in navigator &&
    "PushManager" in globalThis && "Notification" in globalThis &&
    window.top === window && !window.AndroidHost && !window.AndroidPush &&
    !window.Capacitor?.isNativePlatform?.();
}

/* Call directly from the opt-in button. bindVerifiedToken is supplied by the
   messenger after it has verified the signed-in account on its own server. */
export async function connectWebCallPush(bindVerifiedToken, onForeground = () => {}) {
  if (typeof bindVerifiedToken !== "function" || !supportsWebCallPush()) return { ok:false, reason:"unsupported" };
  const permission = Notification.permission === "default"
    ? await Notification.requestPermission()
    : Notification.permission;
  if (permission !== "granted") return { ok:false, reason:permission };
  const [firebase, fcm] = await Promise.all([
    import(sdk + "firebase-app.js"), import(sdk + "firebase-messaging.js")
  ]);
  if (!await fcm.isSupported()) return { ok:false, reason:"unsupported" };
  const name = "arev-web-calls";
  const fbApp = firebase.getApps().find(a => a.name === name)
    || firebase.initializeApp(globalThis.arevWebFirebase, name);
  const messaging = fcm.getMessaging(fbApp);
  const serviceWorkerRegistration = await navigator.serviceWorker.register(new URL("sw.js", appScope), { scope: appScope.href });
  const token = await fcm.getToken(messaging, {
    vapidKey: globalThis.arevWebVapid,
    serviceWorkerRegistration
  });
  const result = await bindVerifiedToken(token);
  if (!result?.ok) {
    await fcm.deleteToken(messaging).catch(() => {});
    return { ok:false, reason:"account_binding_failed" };
  }
  const stop = fcm.onMessage(messaging, onForeground);
  return { ok:true, stop, forget: async () => { stop(); await fcm.deleteToken(messaging); } };
}
