/* OneQR order alerts: shows browser notifications for new orders, even when the dashboard is closed. */

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let msg = {};
  try {
    msg = event.data ? event.data.json() : {};
  } catch {
    msg = { title: 'OneQR', body: event.data ? event.data.text() : '' };
  }

  const options = {
    body: msg.body || '',
    tag: msg.tag || 'oneqr',
    renotify: !!msg.renotify,
    requireInteraction: !!msg.requireInteraction,
    silent: !!msg.silent,
    icon: '/android-chrome-192x192.png',
    badge: '/favicon-32x32.png',
    // Android: vibrate pattern for new orders. Newer Android versions use the phone's notification
    // setting for Chrome (or the installed app) instead, so vibration must also be on there.
    vibrate: msg.silent ? undefined : [500, 200, 500, 200, 900],
    data: { url: msg.url || '/dashboard/orders' },
  };

  event.waitUntil((async () => {
    // Tell open dashboards so they refresh and ring at once.
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    windows.forEach((w) => w.postMessage({ type: 'oneqr-push', kind: msg.kind, tag: msg.tag }));
    await self.registration.showNotification(msg.title || 'OneQR', options);
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || '/dashboard/orders', self.location.origin).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const w of windows) {
      if (w.url.startsWith(self.location.origin + '/dashboard')) {
        await w.focus();
        if ('navigate' in w) await w.navigate(target).catch(() => {});
        return;
      }
    }
    await self.clients.openWindow(target);
  })());
});
