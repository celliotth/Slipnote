/* Slipnote service worker — Web Push (iOS 16.4+ installed PWA, Android, desktop) */
self.addEventListener("push", (event) => {
  let data = { title: "Slipnote", body: "", url: "/" };
  try {
    data = { ...data, ...JSON.parse(event.data?.text() ?? "{}") };
  } catch {
    /* ignore */
  }
  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: "/icons/icon-192.svg",
      badge: "/icons/icon-192.svg",
      data: { url: data.url },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = event.notification.data?.url ?? "/";
  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if ("focus" in client && client.url.includes(url)) return client.focus();
      }
      if (clients.openWindow) return clients.openWindow(url);
    }),
  );
});