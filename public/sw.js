// Blue Drop Water service worker: makes the app installable, shows a friendly page
// when offline, and shows delivery reminders as phone notifications.
// It never caches customer data: pages always load fresh from the server.
const CACHE = "aqn-shell-v1";
const OFFLINE = "/offline.html";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll([OFFLINE, "/icon-192.png", "/badge-96.png"])));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.mode === "navigate") {
    event.respondWith(fetch(event.request).catch(() => caches.match(OFFLINE)));
  }
});

// Reminder arrives from the server
self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { body: event.data && event.data.text() }; }
  const title = data.title || "Blue Drop Water";
  event.waitUntil(self.registration.showNotification(title, {
    body: data.body || "",
    icon: "/icon-192.png",      // logo in the notification
    badge: "/badge-96.png",     // small drop in the status bar
    tag: data.tag || "aqn-reminder",
    renotify: true,
    requireInteraction: !!data.sticky,
    vibrate: [120, 60, 120],
    timestamp: Date.now(),
    data: { url: data.url || "/" },
  }));
});

// Tap on the notification opens (or focuses) the app on the right page
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL((event.notification.data && event.notification.data.url) || "/", self.location.origin).href;
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of all) {
      if (c.url.startsWith(self.location.origin)) { await c.focus(); return c.navigate(url); }
    }
    return self.clients.openWindow(url);
  })());
});
