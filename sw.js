/* ==========================================================================
   FC FORMULARIOS V4 — SERVICE WORKER (PWA OFFLINE CACHE)
   ========================================================================== */

const CACHE = 'fc-formularios-v4-shell-52';
const CORE = [
  './',
  './index.html',
  './app.css',
  './manifest.webmanifest',
  './dymo.connect.framework.js',
  './js/firebase-config.js',
  './js/ajustes.js',
  './js/auth-service.js',
  './js/sync-service.js',
  './js/cola-impresion.js',
  './js/wakelock-service.js',
  './js/actualizar-service.js',
  './js/foto-color.js',
  './js/estadisticas-service.js',
  './js/vendor/qrcode.js?v=1',
  './js/vendor/exceljs.bare.min.js?v=1',
  './js/vendor/jspdf.umd.min.js?v=1',
  './js/vendor/jspdf.plugin.autotable.min.js?v=1',
  './js/constants.js',
  './js/colores-rgb-data.js',
  './js/rgb-model.js',
  './js/color-math.js',
  './js/paginas-sw.js',
  './js/datos-service.js',
  './js/storage-service.js',
  './js/clients-service.js',
  './js/mixer-service.js',
  './js/etiqueta-service.js',
  './js/dymo-service.js',
  './js/pdf-service.js',
  './js/catalog-service.js',
  './js/app.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(c => c.addAll(CORE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Revisión de versión nueva: siempre directo a internet, sin usar lo guardado
  if (url.origin === self.location.origin && url.searchParams.has('nc')) return;

  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.match(req).then(cached =>
        cached || fetch(req).then(resp => {
          if (resp.ok) {
            const copy = resp.clone();
            caches.open(CACHE).then(c => c.put(req, copy));
          }
          return resp;
        }).catch(() => caches.match('./index.html'))
      )
    );
  } else if ((url.hostname === 'cdnjs.cloudflare.com' && url.pathname.includes('/pdf.js/')) ||
             (url.hostname === 'www.gstatic.com' && url.pathname.startsWith('/firebasejs/'))) {
    // Bibliotecas externas (PDF.js y Firebase): se guardan para funcionar sin internet
    event.respondWith(
      caches.match(req).then(cached =>
        cached || fetch(req).then(resp => {
          if (resp.ok) {
            const copy = resp.clone();
            caches.open(CACHE).then(c => c.put(req, copy));
          }
          return resp;
        })
      )
    );
  }
});
