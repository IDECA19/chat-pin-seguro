/**
 * sw.js - Service Worker robusto para KERIX_SECURE
 */

var CACHE_NAME = 'kerix-secure-v15';
var ASSETS = [
  './',
  './index.html',
  './css/styles.css',
  './manifest.json',
  './icon.png',
  './badge.png',
  './icon-512.png',
  './translations.js',
  './js/app.js',
  './js/crypto.js',
  './js/security.js',
  './js/supabase-client.js',
  './js/notifications.js',
  './js/webrtc.js',
  './js/event-listeners.js'
];

// Instalación con tolerancia a fallos individuales de archivos
self.addEventListener('install', function(e) {
  console.log('sw: Instalando service worker y asegurando entorno...');
  e.waitUntil(
    caches.open(CACHE_NAME).then(function(cache) {
      // Usamos promesas individuales para que si un archivo da 404, no rompa la instalación
      return Promise.all(
        ASSETS.map(function(url) {
          return cache.add(url).catch(function(err) {
            console.warn('sw: No se pudo pre-cargar en caché el archivo de la ruta: ' + url, err);
          });
        })
      );
    }).then(function() {
      return self.skipWaiting();
    })
  );
});

// Activación y purga de cachés obsoletos
self.addEventListener('activate', function(e) {
  e.waitUntil(
    caches.keys().then(function(keys) {
      return Promise.all(
        keys.map(function(k) {
          if (k !== CACHE_NAME) {
            console.log('sw: Eliminando caché obsoleto:', k);
            return caches.delete(k);
          }
        })
      );
    }).then(function() {
      return self.clients.claim();
    })
  );
});

// Notificaciones push (requiere servidor push/VAPID para llegar con app cerrada)
self.addEventListener('push', function(event) {
  var data = {};
  try { data = event.data ? event.data.json() : {}; } catch (e) { data = { body: event.data ? event.data.text() : '' }; }
  var title = data.title || 'Kerix Secure';
  var options = {
    body: data.body || 'Nuevo mensaje',
    icon: './icon.png',
    badge: './badge.png',
    tag: data.tag || 'kerix-msg',
    data: data.url || './'
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', function(event) {
  event.notification.close();
  event.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function(list) {
    for (var i = 0; i < list.length; i++) {
      if ('focus' in list[i]) return list[i].focus();
    }
    if (clients.openWindow) return clients.openWindow('./');
  }));
});

// Estrategia: Network First, Fallback to Cache
self.addEventListener('fetch', function(e) {
  if (e.request.method !== 'GET') return;

  var url = new URL(e.request.url);
  // Evitar interceptar llamadas externas (Supabase, CDNs, websockets, etc.)
  if (url.origin !== self.location.origin) {
    return;
  }

  e.respondWith(
    fetch(e.request).then(function(res) {
      if (res && res.status === 200 && res.type === 'basic') {
        var resClone = res.clone();
        caches.open(CACHE_NAME).then(function(cache) {
          cache.put(e.request, resClone);
        });
      }
      return res;
    }).catch(function() {
      return caches.match(e.request).then(function(cached) {
        if (cached) return cached;
        // Fallback de navegación para uso offline.
        if (e.request.mode === 'navigate') {
          return caches.match('./index.html');
        }
        return undefined;
      });
    })
  );
});
