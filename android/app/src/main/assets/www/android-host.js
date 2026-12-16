/* Native notifications for the bundled Android WebView only. */
(() => {
    if (!window.AndroidHost) return;
    let next = 0;
    const pending = new Map();
    function NativeNotification(title, options = {}) {
        AndroidHost.postNotification(String(title), String(options.body || ''), String(options.tag || 'arevchat'),String(options.data?.account || ''));
    }
    Object.defineProperty(NativeNotification, 'permission', {get: () => AndroidHost.notificationState()});
    NativeNotification.requestPermission = callback => {
        const id = ++next;
        const request = new Promise(resolve => {
            pending.set(id, resolve);
            try { AndroidHost.requestNotification(id); }
            catch (_) { pending.delete(id); resolve('denied'); }
        });
        if (typeof callback === 'function') request.then(callback);
        return request;
    };
    window.__arevNotificationResult = (id, value) => {
        const resolve = pending.get(id);
        if (!resolve) return;
        pending.delete(id);
        resolve(value);
    };
    Object.defineProperty(window, 'Notification', {configurable: true, writable: true, value: NativeNotification});
})();
