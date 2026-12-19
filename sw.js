/* ==========================================================================
   FC FORMULARIOS V4 — SERVICE WORKER (PWA OFFLINE CACHE)
   ========================================================================== */

const CACHE = 'fc-formularios-v4-shell-61';
const CORE = [
  './',
  './index.html',
  './app.css?v=28',
  './docs/tarjeta-rgb.pdf',
  './manifest.webmanifest',
  './dymo.connect.framework.js',
  './js/firebase-config.js?v=1391',
  './js/seguridad.js?v=139',
  './js/ajustes.js?v=139',
  './js/auth-service.js?v=1391',
  './js/sync-service.js?v=139',
  './js/cola-impresion.js?v=139',
  './js/wakelock-service.js?v=139',
  './js/actualizar-service.js?v=139',
  './js/foto-color.js?v=139',
  './js/estadisticas-service.js?v=139',
  './js/vendor/qrcode.js?v=1',
  './js/vendor/exceljs.bare.min.js?v=1',
  './js/vendor/jspdf.umd.min.js?v=1',
  './js/vendor/jspdf.plugin.autotable.min.js?v=1',
  './js/constants.js?v=139',
  './js/colores-rgb-data.js?v=139',
  './js/rgb-model.js?v=139',
  './js/color-math.js?v=139',
  './js/paginas-sw.js?v=139',
  './js/datos-service.js?v=139',
  './js/storage-service.js?v=139',
  './js/clients-service.js?v=139',
  './js/mixer-service.js?v=139',
  './js/etiqueta-service.js?v=139',
  './js/dymo-service.js?v=139',
  './js/pdf-service.js?v=139',
  './js/catalog-service.js?v=139',
  './js/app.js?v=139',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(c => c.addAll(CORE.map(path => new Request(path, {cache:"reload"}))))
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
