/* ==========================================================================
   FC FORMULARIOS V4 — SERVICE WORKER (PWA OFFLINE CACHE)
   ========================================================================== */

const CACHE = 'fc-formularios-v4-shell-94';
const CORE = [
  './',
  './index.html',
  './app.css?v=1512',
  './docs/tarjeta-rgb.pdf',
  './manifest.webmanifest',
  './dymo.connect.framework.js',
  './js/firebase-config.js?v=1522',
  './js/seguridad.js?v=149',
  './js/ajustes.js?v=1511',
  './js/auth-service.js?v=152',
  './js/sync-service.js?v=149',
  './js/cola-impresion.js?v=1441',
  './js/wakelock-service.js?v=140',
  './js/actualizar-service.js?v=152',
  './js/foto-color.js?v=147',
  './js/estadisticas-service.js?v=148',
  './js/vendor/qrcode.js?v=1',
  './js/vendor/exceljs.bare.min.js?v=1',
  './js/vendor/jspdf.umd.min.js?v=1',
  './js/vendor/jspdf.plugin.autotable.min.js?v=1',
  './js/constants.js?v=140',
  './js/colores-rgb-data.js?v=140',
  './js/rgb-model.js?v=140',
  './js/color-math.js?v=140',
  './js/paginas-sw.js?v=140',
  './js/datos-service.js?v=148',
  './js/storage-service.js?v=149',
  './js/clients-service.js?v=1522',
  './js/mixer-service.js?v=151',
  './js/etiqueta-service.js?v=1421',
  './js/dymo-service.js?v=1441',
  './js/pdf-service.js?v=152',
  './js/catalog-service.js?v=149',
  './js/app.js?v=1521',
  './js/vendor/qz-tray.js?v=230',
  './js/equipo.js?v=148',
  './js/produccion.js?v=151',
  './js/vista-reportes.js?v=148',
  './js/vendor/pdf.4.10.38.js?v=1',
  './js/vendor/pdf.worker.4.10.38.js?v=1',
  './js/control.js?v=149',
  './js/central.js?v=147',
  './js/conexiones.js?v=151',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png'
];

const PREFIJO = 'fc-formularios-v4-shell-';
const SDK = ['app','auth','firestore'].map(nombre =>
  'https://www.gstatic.com/firebasejs/10.14.1/firebase-'+nombre+'-compat.js');

async function instalar(){
  const anterior=(await caches.keys()).filter(k=>k.startsWith(PREFIJO)&&k!==CACHE).pop();
  const origen=anterior && await caches.open(anterior);
  const destino=await caches.open(CACHE);
  const descargar=[];
  await Promise.all(CORE.map(async ruta=>{
    // Solo reutilizar archivos cuyo identificador de versión no cambió.
    const copia=origen && ruta.includes('?v=') && await origen.match(ruta);
    if(copia && copia.ok && !/text\/html/i.test(copia.headers.get('content-type')||'')){
      await destino.put(ruta,copia);
    } else {
      descargar.push(new Request(ruta,{cache:ruta.includes('?v=')?'reload':'no-cache'}));
    }
  }));
  await destino.addAll(descargar);
  await self.skipWaiting();
}
self.addEventListener('install',e=>e.waitUntil(instalar()));

self.addEventListener('activate',e=>e.waitUntil((async()=>{
  const destino=await caches.open(CACHE);
  // Solo bibliotecas públicas con versión fija. Nunca almacenar datos de usuario.
  await Promise.all(SDK.map(async url=>{
    const copia=await caches.match(url);
    if(copia && copia.ok) await destino.put(url,copia);
  }));
  const claves=await caches.keys();
  await Promise.all(claves.filter(k=>k.startsWith(PREFIJO)&&k!==CACHE).map(k=>caches.delete(k)));
  await self.clients.claim();
  await Promise.all(SDK.map(async url=>{
    if(await destino.match(url)) return;
    const control=new AbortController();
    const limite=setTimeout(()=>control.abort(),6000);
    try {
      const resp=await fetch(url,{signal:control.signal});
      if(resp.ok) await destino.put(url,resp);
    } catch {} finally { clearTimeout(limite); }
  }));
})()));

self.addEventListener('fetch',e=>{
  const req=e.request;
  if(req.method!=='GET') return;
  const url=new URL(req.url);
  const pagina=req.mode==='navigate';
  const sdk=SDK.includes(url.href);
  if(!sdk && (url.origin!==self.location.origin || !url.href.startsWith(self.registration.scope))) return;
  if(!pagina && url.searchParams.has('nc')) return;
  e.respondWith((async()=>{
    const cache=await caches.open(CACHE);
    const copia=await cache.match(req,{ignoreSearch:pagina && url.searchParams.has("u")});
    if(copia) return copia;
    try {
      const resp=await fetch(req);
      if(resp.ok && sdk) {
        try { await cache.put(req,resp.clone()); } catch {}
      }
      return resp;
    } catch(err) {
      if(pagina) return (await cache.match('./index.html')) || Response.error();
      throw err;
    }
  })());
});
