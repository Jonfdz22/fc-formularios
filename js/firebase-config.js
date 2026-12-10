const FC_VERSION = "1.27";
const FC_REV = 2;   // sube con cada arreglo que NO cambia el número de versión visible
const FC_BUILD = "v" + FC_VERSION + " · 10-dic-2026 · Lista de productos, se borra al preparar, código exacto visible";
/* ==========================================================================
   FC FORMULARIOS V4 — CONEXIÓN A FIREBASE
   Proyecto: fc-formularios-relma (cuenta de Google de la tienda)
   Estos datos NO son contraseñas: la seguridad está en las Reglas de Firestore.
   ========================================================================== */

const FIREBASE_CONFIG = {
  apiKey: "AIzaSyAx_VdzMEBVNFw8MwaO8-EUcuujWP9ozV8",
  authDomain: "fc-formularios-relma.firebaseapp.com",
  projectId: "fc-formularios-relma",
  storageBucket: "fc-formularios-relma.firebasestorage.app",
  messagingSenderId: "710047841215",
  appId: "1:710047841215:web:b5c63cdd096d2a54493f0a"
};

// Correo del administrador principal (no se le puede quitar el admin)
const ADMIN_PRINCIPAL = "formucherwin@gmail.com";

let fcAuth = null;
let fcDb = null;

(function iniciarFirebase() {
  if (typeof firebase === "undefined") {
    console.error("Firebase no cargó (¿sin internet la primera vez?).");
    return;
  }
  try {
    firebase.initializeApp(FIREBASE_CONFIG);
    fcAuth = firebase.auth();
    fcAuth.languageCode = "es";
    fcDb = firebase.firestore();
    // Algunas redes/antivirus bloquean la conexión continua de Firestore y la app se queda "cargando":
    // con esto la app detecta el problema y cambia sola a otro tipo de conexión.
    try { fcDb.settings({ experimentalAutoDetectLongPolling: true, merge: true }); } catch (e) { console.warn("settings:", e); }
    // Guardar copia local para que la app funcione sin internet.
    // Una sola pestaña a la vez (más estable en la PC que pasa todo el turno prendida);
    // si hay otra pestaña abierta, esta trabaja sin la copia local pero sigue sincronizando.
    fcDb.enablePersistence().catch(err => {
      console.warn("Persistencia sin conexión no disponible:", err && err.code);
    });
  } catch (e) {
    console.error("Error iniciando Firebase:", e);
  }
})();

/* ==================== REPARACIÓN DE LA CONEXIÓN CON LA NUBE ====================
   Si Firestore marca "INTERNAL ASSERTION FAILED", su copia local del navegador quedó
   en mal estado. Se borra SOLO esa copia (nunca los datos de la app) y se recarga. */
function _revisarErrorFirestore(msg) {
  if (!msg || !/INTERNAL ASSERTION FAILED/i.test(String(msg))) return false;
  if (document.getElementById("avisoNube")) return true;
  const d = document.createElement("div");
  d.id = "avisoNube";
  d.style.cssText = "position:fixed;left:8px;right:8px;top:8px;z-index:9000;background:#7c2d12;color:#fff;border-radius:10px;padding:10px 12px;display:flex;gap:10px;align-items:center;flex-wrap:wrap;font-size:0.9rem;box-shadow:0 6px 20px rgba(0,0,0,.4)";
  d.innerHTML = '<span style="flex:1;min-width:180px;">⚠️ La conexión con la nube se trabó. Tus datos de la app están a salvo.</span>' +
    '<button type="button" style="padding:8px 12px;border:0;border-radius:8px;font-weight:bold;cursor:pointer;" onclick="repararConexionNube()">🧹 Reparar</button>' +
    '<button type="button" style="padding:8px 10px;border:0;border-radius:8px;cursor:pointer;" onclick="this.parentNode.remove()">✕</button>';
  (document.body || document.documentElement).appendChild(d);
  return true;
}
window.addEventListener("error", e => _revisarErrorFirestore(e && (e.message || (e.error && e.error.message))));
window.addEventListener("unhandledrejection", e => _revisarErrorFirestore(e && e.reason && (e.reason.message || String(e.reason))));

async function repararConexionNube() {
  if (!confirm("Se va a reparar la conexión con la nube y la app se recargará.\n\nNo se borra ningún dato tuyo (clientes, fórmulas, historial). ¿Continuar?")) return;
  const espera = (p, ms) => Promise.race([p, new Promise(r => setTimeout(r, ms))]);
  try { if (fcDb) await espera(fcDb.terminate(), 3000); } catch (e) {}
  try { if (fcDb) await espera(fcDb.clearPersistence(), 3000); } catch (e) {}
  try {
    if (indexedDB && indexedDB.databases) {
      const lista = await espera(indexedDB.databases(), 2000) || [];
      await Promise.all(lista.filter(d => d && /^firestore\//.test(d.name || "")).map(d => espera(new Promise(res => {
        const r = indexedDB.deleteDatabase(d.name); r.onsuccess = r.onerror = r.onblocked = () => res();
      }), 3000)));
    }
  } catch (e) {}
  try { Object.keys(localStorage).filter(k => k.startsWith("firestore/")).forEach(k => localStorage.removeItem(k)); } catch (e) {}
  location.reload();
}
