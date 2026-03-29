// ================================================================
// Arcos EIT GmbH — Zeiterfassung Service Worker
// ================================================================

const CACHE_NAME = 'arcos-zeiterfassung-v2';
const OFFLINE_QUEUE_KEY = 'arcos_offline_queue';

// App-Shell: diese Dateien werden beim Install gecacht
const APP_SHELL = [
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png'
];

// ---- INSTALL: App-Shell cachen ----
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(APP_SHELL);
    }).then(() => self.skipWaiting())
  );
});

// ---- ACTIVATE: alten Cache aufräumen ----
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      );
    }).then(() => self.clients.claim())
  );
});

// ---- FETCH: Cache-first für App-Shell, Network-first für API ----
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // Google Apps Script API: immer live, kein Cache
  if (url.hostname === 'script.google.com') {
    event.respondWith(
      fetch(event.request).catch(() => {
        return new Response(JSON.stringify({ error: 'offline' }), {
          headers: { 'Content-Type': 'application/json' }
        });
      })
    );
    return;
  }

  // App-Shell: Cache-first
  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request).then((response) => {
        // Erfolgreiche Antworten in den Cache aufnehmen
        if (response && response.status === 200 && response.type === 'basic') {
          const cloned = response.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, cloned);
          });
        }
        return response;
      }).catch(() => {
        // Fallback: gecachtes index.html (für Navigation)
        if (event.request.mode === 'navigate') {
          return caches.match('./index.html');
        }
        return new Response('Offline', { status: 503 });
      });
    })
  );
});

// ---- SYNC: Offline-Queue verarbeiten ----
self.addEventListener('sync', (event) => {
  if (event.tag === 'arcos-sync-queue') {
    event.waitUntil(processPendingQueue());
  }
});

async function processPendingQueue() {
  // Queue aus allen Clients lesen (über postMessage)
  const clients = await self.clients.matchAll();
  clients.forEach((client) => {
    client.postMessage({ type: 'PROCESS_QUEUE' });
  });
}

// ---- PUSH: Benachrichtigungen ----
self.addEventListener('push', (event) => {
  let data = { title: 'Zeiterfassung', body: 'Neue Benachrichtigung', icon: './icon-192.png' };
  try { data = event.data.json(); } catch(e) {}
  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: data.icon || './icon-192.png',
      badge: './icon-192.png',
      vibrate: [100, 50, 100]
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    clients.openWindow('./')
  );
});

// ---- MESSAGE: Kommunikation mit der App ----
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});
