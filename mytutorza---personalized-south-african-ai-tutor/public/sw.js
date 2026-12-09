// MyTutorZA PWA service worker
// - Precaches the app shell (/, /index.html)
// - Runtime caching: static assets (cache-first) + session data GETs (/api/tutoring/sessions*, /api/study/sessions*)
//   network-first with cache fallback (offline access to past sessions / study sessions)
// - AI chat (POST /api/tutoring/chat) and exam generation (POST /api/exam/generate) are POSTs, so they are
//   never served from cache and stay online-only.
// - Background Sync: refreshes cached session data when connectivity returns.
// - Web Push: handles push events + notification click.

const CACHE_NAME = 'mytutorza-pwa-v1';
const SHELL_CACHE_KEYS = ['/', '/index.html'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(SHELL_CACHE_KEYS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

const CACHEABLE_API_PREFIXES = ['/api/tutoring/sessions', '/api/study/sessions'];

function isCacheableApiPath(pathname) {
  const okPrefix = CACHEABLE_API_PREFIXES.some(
    (p) => pathname === p || pathname.startsWith(p + '/')
  );
  if (!okPrefix) return false;
  if (pathname.endsWith('/ingest') || pathname.endsWith('/progress')) return false;
  return true;
}

function isStaticAssetPath(pathname) {
  return /\.(?:css|js|mjs|json|png|jpg|jpeg|svg|webp|ico|woff2?|ttf|otf|map|webmanifest|wasm|mp3|mp4|txt|xml|pdf)$/.test(pathname);
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.method !== 'GET') return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put('/index.html', copy)).catch(() => {});
          }
          return res;
        })
        .catch(() =>
          caches.match('/index.html').then((r) => r || caches.match('/').then((r2) => r2 || Response.error()))
        )
    );
    return;
  }

  const pathname = url.pathname;

  if (isStaticAssetPath(pathname)) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((res) => {
            if (res) {
              const copy = res.clone();
              caches.open(CACHE_NAME).then((c) => c.put(request, copy)).catch(() => {});
            }
            return res;
          })
      )
    );
    return;
  }

  if (isCacheableApiPath(pathname)) {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(request, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(request).then((r) => r || Response.error()))
    );
    return;
  }

  event.respondWith(fetch(request));
});

self.addEventListener('sync', (event) => {
  if (event.tag !== 'mytutorza-data-sync') return;
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      const targets = ['/api/tutoring/sessions', '/api/study/sessions'];
      await Promise.all(
        targets.map(async (url) => {
          try {
            const res = await fetch(url, { credentials: 'include' });
            if (res && res.ok) {
              const copy = res.clone();
              cache.put(new Request(url, { method: 'GET', credentials: 'include' }), copy).catch(() => {});
            }
          } catch (err) {
            // Offline - keep serving the cached copy.
          }
        })
      );
      const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of clients) {
        client.postMessage({ type: 'MYTUTORZA_SYNC_COMPLETE' });
      }
    })()
  );
});

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = (event.data && event.data.json && event.data.json()) || {};
  } catch (err) {
    data = {};
  }
  const title = String(data.title || 'MyTutorZA');
  const options = {
    body: String(data.body || 'You have a new tutoring moment waiting.'),
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    tag: String(data.tag || 'mytutorza'),
    renotify: true,
    data: { url: String((data && data.url) || '/') },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = String((event.notification.data && event.notification.data.url) || '/');
  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if (client.focus) {
            client.focus();
            return client.navigate(url);
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(url);
        }
        return undefined;
      })
  );
});
