// SuperTech AI service worker. v10 refreshes the Appwrite shell and holiday branding.
const CACHE_NAME = 'supertech-ai-shell-v10';
const CACHE_PREFIX = 'supertech-ai-shell-';
const HOLIDAY_START = new Date('2026-12-24T00:00:00+03:00').getTime();
const HOLIDAY_END = new Date('2026-12-31T00:00:00+03:00').getTime();
const isHolidayBrandingActive = () => Date.now() >= HOLIDAY_START && Date.now() < HOLIDAY_END;
const BRAND_LOGO = isHolidayBrandingActive() ? '/supertechai-christmas.svg?v=20261225' : '/supertechai-icon.png?v=5752d4b0';
const SHELL_ASSETS = ['/', '/index.html', '/manifest.webmanifest', '/manifest-holidays.webmanifest', BRAND_LOGO, '/supertechai-christmas.svg?v=20261225', '/supertechai-logo.png?v=32bbfde1'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME).map((key) => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener('push', (event) => {
  let payload = {};
  try { payload = event.data ? event.data.json() : {}; }
  catch { payload = { body: event.data ? event.data.text() : '' }; }
  const notificationLogo = isHolidayBrandingActive() ? '/supertechai-christmas.svg?v=20261225' : '/supertechai-icon.png?v=5752d4b0';
  event.waitUntil(self.registration.showNotification(payload.title || 'SuperTech AI', {
    body: payload.body || '', tag: payload.tag, icon: notificationLogo, badge: notificationLogo,
    silent: false, data: { url: payload.url || '/' },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const requestedUrl = (event.notification.data && event.notification.data.url) || '/';
  const parsedTarget = new URL(requestedUrl, self.location.origin);
  const target = (parsedTarget.origin === self.location.origin ? parsedTarget : new URL('/', self.location.origin)).href;
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (windows) => {
    const existing = windows.find((client) => client.url.startsWith(self.location.origin));
    if (existing) {
      if (typeof existing.navigate === 'function') await existing.navigate(target);
      await existing.focus();
      return;
    }
    await self.clients.openWindow(target);
  }));
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || req.mode === 'websocket' || url.protocol === 'ws:' || url.protocol === 'wss:') return;

  if (req.mode === 'navigate') {
    event.respondWith(fetch(req).then((response) => {
      if (response.ok && response.type === 'basic') {
        const copy = response.clone();
        event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.put('/index.html', copy)));
      }
      return response;
    }).catch(async () => {
      const cache = await caches.open(CACHE_NAME);
      return (await cache.match('/index.html')) || (await cache.match('/')) || Response.error();
    }));
    return;
  }

  const isStaticAsset = ['script', 'style', 'image', 'font'].includes(req.destination) || url.pathname.startsWith('/assets/');
  if (!isStaticAsset) return;
  event.respondWith(fetch(req).then((response) => {
    if (response.ok && response.type === 'basic') {
      const copy = response.clone();
      event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)));
    }
    return response;
  }).catch(async () => {
    const cache = await caches.open(CACHE_NAME);
    return (await cache.match(req)) || Response.error();
  }));
});

// Notification click navigation fix release trigger.
