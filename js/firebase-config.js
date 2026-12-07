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
    // Guardar copia local para que la app funcione sin internet
    fcDb.enablePersistence({ synchronizeTabs: true }).catch(err => {
      console.warn("Persistencia sin conexión no disponible:", err && err.code);
    });
  } catch (e) {
    console.error("Error iniciando Firebase:", e);
  }
})();
