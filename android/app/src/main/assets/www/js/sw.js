self.addEventListener("install", event => {
  self.skipWaiting();
});

self.addEventListener("activate", event => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", event => {
  let data = {};

  try {
    data = event.data.json();
  } catch (error) {
    data = {
      title: "Новое сообщение",
      body: "Откройте приложение, чтобы прочитать сообщение."
    };
  }

  event.waitUntil(
    self.registration.showNotification(data.title || "Новое сообщение", {
      body: data.body || "Откройте приложение.",
      icon: "./icon.png",
      badge: "./icon.png",
      data
    })
  );
});

self.addEventListener("notificationclick", event => {
  event.notification.close();

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then(clientList => {
        for (const client of clientList) {
          if ("focus" in client) return client.focus();
        }

        return self.clients.openWindow("/");
      })
  );
});
