/* ==========================================================================
   FC FORMULARIOS V4 — SINCRONIZACIÓN EN LA NUBE (Firebase / Firestore)
   - Clientes, fórmulas propias e historial: se sincronizan entre aparatos.
   - Catálogo de fábrica: el admin lo sube; los demás lo descargan una vez.
   - Folio de tickets compartido (con folio provisional sin internet).
   Se carga DESPUÉS de auth-service.js. Requiere fcDb (firebase-config.js).
   ========================================================================== */

const SYNC_VENTANA_HISTORIAL_DIAS = 30;   // el historial de la nube cubre los últimos 30 días
const SYNC_MAX_BATCH = 400;
const SYNC_MAX_CHUNK_BYTES = 600000;      // máx. por documento de catálogo (límite de Firestore: 1 MB)

const SYNC_COLS = {
  clientes: {
    clave: "fc_clientes", col: "clientes", prefijo: "cli_",
    get: () => window.CLIENTES, set: a => { window.CLIENTES = a; },
    ts: () => Date.now(), ventana: false
  },
  propias: {
    clave: "fc_formulas_propias", col: "formulasPropias", prefijo: "fp_",
    get: () => window.FORMULAS_PROPIAS, set: a => { window.FORMULAS_PROPIAS = a; },
    ts: () => Date.now(), ventana: false
  },
  agregadas: {
    // Fórmulas que el admin agrega al catálogo porque faltaban (se ven como de fábrica)
    clave: "fc_formulas_agregadas", col: "catalogoAgregado", prefijo: "ag_",
    get: () => window.FORMULAS_AGREGADAS, set: a => { window.FORMULAS_AGREGADAS = a; },
    ts: () => Date.now(), ventana: false
  },
  compartidas: {
    // Fórmulas propias que una sucursal comparte con TODAS (colección global, no por sucursal)
    clave: "fc_formulas_compartidas", col: "formulasCompartidas", prefijo: "cp_", global: true,
    get: () => window.FORMULAS_COMPARTIDAS, set: a => { window.FORMULAS_COMPARTIDAS = a; },
    ts: () => Date.now(), ventana: false
  },
  historial: {
    clave: "fc_hist_prep", col: "historial", prefijo: "h_",
    get: () => window.HISTORIAL_PREP, set: a => { window.HISTORIAL_PREP = a; },
    ts: it => _msSync(it.timestamp) || _msSync(it.fechaCreacion) || Date.now(), ventana: true
  }
};
/* ==================== SUCURSALES: RUTA DE LOS DATOS ==================== */
// Shagún conserva sus datos donde siempre estuvieron (colecciones de la raíz).
// Las demás sucursales usan: sucursales/{id}/{coleccion}
const SUCURSAL_ORIGEN = "shagun";

function sucursalDestino() {
  const perfil = (typeof FC_AUTH !== "undefined" && FC_AUTH.perfil) || null;
  const propia = (perfil && perfil.sucursal) || SUCURSAL_ORIGEN;
  if (perfil && perfil.esAdmin) {
    try { const v = localStorage.getItem("fc_suc_vista"); if (v) return v; } catch (e) {}
  }
  return propia;
}
function sucursalTrabajo() { return (typeof SYNC !== "undefined" && SYNC.sucursal) || sucursalDestino(); }
function fcColSync(c) { return c.global ? fcDb.collection(c.col) : fcCol(c.col); }
function fcCol(base, sid) {
  sid = sid || sucursalTrabajo();
  return sid === SUCURSAL_ORIGEN ? fcDb.collection(base) : fcDb.collection("sucursales").doc(sid).collection(base);
}

const SYNC_CLAVE_A_COL = {};
Object.keys(SYNC_COLS).forEach(k => { SYNC_CLAVE_A_COL[SYNC_COLS[k].clave] = k; });

const SYNC = {
  sucursal: null,
  activo: false, listo: false, ciclo: 0, fallidas: new Set(),
  unsubs: [],
  known: {},          // { colKey: { id: hash } }
  aplicando: false,   // true mientras se guarda algo que vino de la nube
  timers: {},
  primeraCarga: {},
  bajandoCatalogo: false
};

const _guardarOriginal = window.guardarEnStorage;

/* ==================== UTILIDADES ==================== */

function _msSync(v) {
  if (typeof v === "number") return v;
  const n = Date.parse(v);
  return isNaN(n) ? 0 : n;
}
function _hashSync(str) {
  let h = 5381;
  for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36) + "_" + str.length.toString(36);
}
function _hashItem(it) { return _hashSync(JSON.stringify(it)); }

function _leerKnown(k) {
  try { return JSON.parse(localStorage.getItem("fc_sync_known_" + k) || "null"); } catch (e) { return null; }
}
function _guardarKnown(k) {
  try { localStorage.setItem("fc_sync_known_" + k, JSON.stringify(SYNC.known[k] || {})); } catch (e) {}
}
function _quienSync() {
  return (typeof FC_AUTH !== "undefined" && FC_AUTH.perfil && FC_AUTH.perfil.nombre) || "";
}
function _estadoNube(txt) {
  const el = document.getElementById("estadoNube");
  if (el) el.textContent = txt;
}

/* ==================== IDENTIFICADORES ==================== */

// Asigna id a los registros que no lo tienen (determinista para registros viejos)
function asignarIds(k, arr) {
  const c = SYNC_COLS[k];
  if (!Array.isArray(arr)) return false;
  const usados = new Set(arr.filter(x => x && x.id).map(x => String(x.id)));
  let cambio = false;
  arr.forEach(it => {
    if (!it || typeof it !== "object" || it.id) return;
    let id = c.prefijo + _hashItem(it);
    let n = 2;
    while (usados.has(id)) id = c.prefijo + _hashItem(it) + "_" + (n++);
    usados.add(id);
    it.id = id;
    cambio = true;
  });
  return cambio;
}

/* ==================== INTERCEPTAR GUARDADO LOCAL ==================== */

window.guardarEnStorage = function (clave, valor) {
  const k = SYNC_CLAVE_A_COL[clave];
  if (k && Array.isArray(valor)) asignarIds(k, valor);
  _guardarOriginal(clave, valor);
  if (k && SYNC.activo && !SYNC.aplicando) programarEnvio(k);
};

function programarEnvio(k) {
  clearTimeout(SYNC.timers[k]);
  SYNC.timers[k] = setTimeout(() => empujar(k).catch(e => console.warn("Sync envío:", k, e)), 700);
}

/* ==================== ENVIAR CAMBIOS A LA NUBE ==================== */

async function empujar(k, todo = false) {
  if (!fcDb || !SYNC.activo || !SYNC.listo) return { escritos: 0, borrados: 0 };
  const c = SYNC_COLS[k];
  const arr = c.get() || [];
  const known = SYNC.known[k] = SYNC.known[k] || {};
  const por = _quienSync();
  const desde = Date.now() - SYNC_VENTANA_HISTORIAL_DIAS * 86400000;

  const escribir = [];
  const presentes = new Set();
  arr.forEach(it => {
    if (!it || typeof it !== "object" || !it.id) return;
    if (presentes.has(String(it.id))) throw Error("ID duplicado en "+k+". Revisa los registros antes de enviar.");
    presentes.add(String(it.id));
    const h = _hashItem(it);
    if (known[it.id] === h) return;
    if (todo && c.ventana && c.ts(it) < desde) return;   // en la migración solo se sube lo reciente
    escribir.push({ id: String(it.id), item: it, hash: h });
  });

  // Una ausencia por falta de espacio o descarga incompleta nunca autoriza una baja.
  const borrar = Object.keys(known).filter(id => !presentes.has(id) &&
    known[id] === "pendiente");
  if (borrar.length > 20 && borrar.length > Object.keys(known).length * 0.5) {
    const ok = confirm(`⚠️ Este cambio borraría ${borrar.length} registros de la nube para TODOS los aparatos.\n\n¿Es lo que quieres?`);
    if (!ok) return {escritos:0,borrados:0};
  }

  if (!escribir.length && !borrar.length) return { escritos: 0, borrados: 0 };

  const ops = [];
  escribir.forEach(e => ops.push({
    id: e.id, hash: e.hash, restaurar:known[e.id]==="restaurar",
    data: { d: JSON.stringify(e.item), t: c.ts(e.item), por, act: firebase.firestore.FieldValue.serverTimestamp() }
  }));
  // El marcador conserva solo la dosis necesaria para inventario, sin los datos del cliente.
  const consumos=new Map();
  if(k==='historial'&&borrar.length){
    const diario=await idbGet('diario139:'+sucursalTrabajo());
    for(const e of diario?.papelera||[]){
      if(e.k!=='historial'||consumos.has(e.registro.id)) continue;
      const {id,tipo,formula,cantidad,copias,tipo_pintura,linea,producto,marca,timestamp,fechaCreacion}=e.registro;
      if(!formula||tipo==='conversion') continue;
      const consumido=_msSync(timestamp||fechaCreacion);
      if(consumido) consumos.set(id,{consumido,dosis:JSON.stringify({tipo,formula,cantidad,copias,tipo_pintura,linea,producto,marca,timestamp:consumido})});
    }
  }
  borrar.forEach(id => ops.push({
    id, borrar: true,
    data: { ...consumos.get(id), borrado: true, t: Date.now(), por, act: firebase.firestore.FieldValue.serverTimestamp() }
  }));

  for (let i = 0; i < ops.length; i += SYNC_MAX_BATCH) {
    const lote = ops.slice(i, i + SYNC_MAX_BATCH);
    if (!SYNC.activo || known !== SYNC.known[k]) throw Error("Cambió la sesión");
    const batch = fcDb.batch();
    lote.forEach(o => batch.set(fcColSync(c).doc(o.id), o.data));
    // Reservar solo este lote en memoria y persistir al confirmar.
    lote.forEach(o => { if (o.borrar) delete known[o.id]; else known[o.id] = o.hash; });
    try {
      lotesMovil.set(lote, known);
      requestAnimationFrame(pintarEnviosMovil);
      await batch.commit();
      if (known === SYNC.known[k]) {
        usoSync.enviados += lote.length;
        if (!SYNC.fallidas.has(k)) erroresSync.delete(k);
      }
      if (known === SYNC.known[k] && SYNC.activo) _guardarKnown(k);
    } catch (err) {
      if (known !== SYNC.known[k] || !SYNC.activo) throw err;
      erroresSync.set(k,err.code || err.message);
      console.warn("La nube rechazó el envío:", k, err && err.code);
      lote.forEach(o => {
        if (o.borrar && !(o.id in known)) known[o.id] = "pendiente";
        if (!o.borrar && known[o.id] === o.hash) {
          if (o.restaurar) known[o.id]="restaurar";
          else delete known[o.id];
        }
      });
      _guardarKnown(k);
      _estadoNube("⚠️ No se pudo enviar a la nube: " + (err && err.code ? err.code : "error"));
      if (k === "agregadas" && !SYNC._avisoAgregadas) {
        SYNC._avisoAgregadas = true;
        alert("⚠️ La fórmula agregada al catálogo NO se pudo subir a la nube (" + (err && err.code ? err.code : "error") + ").\n\nSolo se ve en este aparato. Revisa las reglas de Firebase (colección catalogoAgregado) y luego pulsa Config → 🔄 Revisar fórmulas agregadas.");
      }
      throw err;
    } finally {
      lotesMovil.delete(lote);
      requestAnimationFrame(pintarEnviosMovil);
    }
  }
  return { escritos: escribir.length, borrados: borrar.length };
}

/* ==================== RECIBIR CAMBIOS DE LA NUBE ==================== */

function iniciarEscucha(k) {
  const c = SYNC_COLS[k];
  let ref = fcColSync(c);
  if (c.ventana) ref = ref.where("t", ">=", Date.now() - SYNC_VENTANA_HISTORIAL_DIAS * 86400000);
  const ciclo=SYNC.ciclo;
  SYNC.fallidas.delete(k);
  const unsub = ref.onSnapshot({includeMetadataChanges:true},snap => {
    if (ciclo!==SYNC.ciclo) return;
    const cambios=snap.docChanges();
    if (!snap.metadata.fromCache) usoSync.recibidos+=cambios.filter(ch=>!ch.doc.metadata.hasPendingWrites).length;
    aplicarRemoto(k, cambios);
    if (!SYNC.primeraCarga[k] && !snap.metadata.fromCache) {
      SYNC.primeraCarga[k] = true;
      erroresSync.delete(k);
      revisarCopia();
      _estadoNube("☁️ Sincronizado");
      if (typeof estado === "function") estado("Sincronizado");
    }
  }, err => {
    if (ciclo!==SYNC.ciclo) return;
    SYNC.fallidas.add(k);
    SYNC.primeraCarga[k]=false;
    erroresSync.set(k,err.code || err.message);
    console.warn("Sync escucha:", k, err && err.code);
    if (k === "agregadas") return;   // si aún no se actualizaron las reglas de la nube, no molestar
    _estadoNube("⚠️ Sin sincronizar (" + (err && err.code ? err.code : "error") + ")");
  });
  SYNC.unsubs.push(unsub);
}

function aplicarRemoto(k, cambios) {
  const c = SYNC_COLS[k];
  let arr = c.get();
  if (!Array.isArray(arr)) { arr = []; c.set(arr); }
  const known = SYNC.known[k] = SYNC.known[k] || {};
  let hubo = false;

  cambios.forEach(ch => {
    if (ch.type === "removed") return;               // los borrados llegan como "borrado: true"
    if (ch.doc.metadata.hasPendingWrites) return;    // es un cambio mío que todavía no se confirma
    const id = ch.doc.id;
    const data = ch.doc.data();
    const idx = arr.findIndex(x => x && String(x.id) === id);

    if (data.borrado && known[id] === "restaurar") return;
    if (data.borrado) {
      if (idx >= 0) { arr.splice(idx, 1); hubo = true; }
      delete known[id];
      return;
    }
    if (!data.d || known[id] === "pendiente") return;
    let item;
    try { item = JSON.parse(data.d); } catch (e) { return; }
    item.id = id;
    const h = _hashItem(item);
    if (known[id] === h && idx >= 0) return;
    known[id] = h;
    if (idx >= 0) arr[idx] = item; else arr.push(item);
    hubo = true;
  });

  if (!hubo) { _guardarKnown(k); return; }

  if (k === "historial") arr.sort((a, b) => (_msSync(b.timestamp) || 0) - (_msSync(a.timestamp) || 0));
  else if (k === "propias") arr.sort((a, b) => (_msSync(b.fechaCreacion) || 0) - (_msSync(a.fechaCreacion) || 0));

  SYNC.aplicando = true;
  try { _guardarOriginal(c.clave, arr); } finally { SYNC.aplicando = false; }
  _guardarKnown(k);
  if (k === "propias") reconciliarPropias();
  if (k === "agregadas") reconciliarAgregadas();
  if (k === "compartidas") reconciliarCompartidas();
  refrescarVistas(k);
}

// Mantiene las fórmulas propias dentro de la base de búsqueda (DATABASE_SW) como el mismo objeto
function reconciliarPropias() {
  const propias = window.FORMULAS_PROPIAS || [];
  if (!Array.isArray(window.DATABASE_SW)) window.DATABASE_SW = [];
  const db = window.DATABASE_SW;
  let cambio = false;

  const idsPropias = new Set(propias.map(p => String(p.id)));
  propias.forEach(p => {
    if (!p.tipo_pintura) p.tipo_pintura = p.linea || "BASE AGUA";
    if (!p.base_color) p.base_color = p.base || "EXTRA WHITE";
    let idx = db.findIndex(x => x && x.id && String(x.id) === String(p.id));
    if (idx < 0) {
      idx = db.findIndex(x => x && x.esPropia && !x.id && claveFormula(x) === claveFormula(p) && normalizar(x.nombre) === normalizar(p.nombre));
    }
    if (idx >= 0) { if (db[idx] !== p) { db[idx] = p; cambio = true; } }
    else { db.unshift(p); cambio = true; }
  });
  // Propias que ya no existen en la nube/lista (borradas en otro aparato)
  for (let i = db.length - 1; i >= 0; i--) {
    const x = db[i];
    if (x && x.esPropia && x.id && String(x.id).startsWith("fp_") && !idsPropias.has(String(x.id))) { db.splice(i, 1); cambio = true; }
  }
  if (cambio) _guardarOriginal("fc_conv_db", db);
  return cambio;
}

// Fórmulas que OTRAS sucursales compartieron: se meten en la base de búsqueda con la etiqueta "compartida"
function reconciliarCompartidas() {
  const lista = window.FORMULAS_COMPARTIDAS || [];
  if (!Array.isArray(window.DATABASE_SW)) window.DATABASE_SW = [];
  const db = window.DATABASE_SW, mia = sucursalTrabajo();
  let cambio = false;
  const ids = new Set();
  lista.forEach(p => {
    if (!p || !p.id || p.compartidaDe === mia) return;     // las de mi propia sucursal ya están como propias
    ids.add(String(p.id));
    p.esPropia = false;
    if (!p.tipo_pintura) p.tipo_pintura = p.linea || "BASE AGUA";
    if (!p.base_color) p.base_color = p.base || "EXTRA WHITE";
    const idx = db.findIndex(x => x && x.id && String(x.id) === String(p.id));
    if (idx >= 0) { if (db[idx] !== p) { db[idx] = p; cambio = true; } } else { db.push(p); cambio = true; }
  });
  for (let i = db.length - 1; i >= 0; i--) {
    const x = db[i];
    if (x && x.id && String(x.id).startsWith("cp_") && !ids.has(String(x.id))) { db.splice(i, 1); cambio = true; }
  }
  if (cambio) _guardarOriginal("fc_conv_db", db);
  return cambio;
}

// Mantiene las fórmulas agregadas al catálogo dentro de la base de búsqueda (DATABASE_SW)
function reconciliarAgregadas() {
  const ag = window.FORMULAS_AGREGADAS || [];
  if (!Array.isArray(window.DATABASE_SW)) window.DATABASE_SW = [];
  const db = window.DATABASE_SW;
  let cambio = false;
  const ids = new Set(ag.map(p => String(p.id)));
  ag.forEach(p => {
    if (!p) return;
    p.agregadaAdmin = true;
    if (!p.tipo_pintura) p.tipo_pintura = p.linea || "BASE AGUA";
    if (!p.base_color) p.base_color = p.base || "EXTRA WHITE";
    const idx = db.findIndex(x => x && x.id && String(x.id) === String(p.id));
    if (idx >= 0) { if (db[idx] !== p) { db[idx] = p; cambio = true; } }
    else { db.push(p); cambio = true; }
  });
  for (let i = db.length - 1; i >= 0; i--) {
    const x = db[i];
    if (x && x.agregadaAdmin && x.id && String(x.id).startsWith("ag_") && !ids.has(String(x.id))) { db.splice(i, 1); cambio = true; }
  }
  if (cambio) _guardarOriginal("fc_conv_db", db);
  return cambio;
}

/** Revisa (y si hace falta sincroniza) las fórmulas agregadas al catálogo. Muestra qué pasa, sin adivinar. */
async function revisarFormulasAgregadas() {
  if (!fcDb || !SYNC.activo) return alert("Esta sesión no está conectada a la nube. Inicia sesión e intenta de nuevo.");
  const esAdm = typeof esAdminActual === "function" && esAdminActual();
  const c = SYNC_COLS.agregadas;
  if (!Array.isArray(c.get())) c.set([]);
  let snap;
  try { snap = await fcColSync(c).get({ source: "server" }); }
  catch (e) {
    const code = e && e.code ? e.code : String(e);
    return alert("❌ No se pudo leer la nube (" + code + ").\n\n" + (code === "permission-denied" ? "Firebase no está dejando leer la colección 'catalogoAgregado'. Revisa que el bloque de reglas esté DENTRO de 'match /databases/{database}/documents' y que le diste Publicar." : "Revisa tu conexión a internet."));
  }
  const enNube = snap.docs.filter(d => !d.data().borrado);
  // Traer a este aparato lo que falte
  const antes = c.get().length;
  aplicarRemoto("agregadas", snap.docChanges());
  const despues = (window.FORMULAS_AGREGADAS || []).length;
  let msg = "☁️ En la nube hay " + enNube.length + " fórmula(s) agregada(s).\n📱 En este aparato había " + antes + " y ahora hay " + despues + ".";
  if (esAdm) {
    const idsNube = new Set(enNube.map(d => d.id));
    const faltan = (c.get() || []).filter(f => f && f.id && !idsNube.has(String(f.id)));
    if (faltan.length) {
      try {
        const batch = fcDb.batch();
        const por = _quienSync();
        faltan.forEach(f => batch.set(fcColSync(c).doc(String(f.id)), { d: JSON.stringify(f), t: Date.now(), por, act: firebase.firestore.FieldValue.serverTimestamp() }));
        await batch.commit();
        faltan.forEach(f => { SYNC.known.agregadas[f.id] = _hashItem(f); });
        _guardarKnown("agregadas");
        msg += "\n\n✅ Subí " + faltan.length + " fórmula(s) que solo estaban en este aparato. Ya deben verse en los demás.";
      } catch (e) {
        const code = e && e.code ? e.code : String(e);
        msg += "\n\n❌ No pude subir " + faltan.length + " fórmula(s) (" + code + ").\n" + (code === "permission-denied" ? "Firebase rechazó la escritura: revisa que tu usuario sea administrador activo y que las reglas estén publicadas." : "Revisa tu conexión.");
      }
    }
  }
  alert(msg);
  if (typeof renderAgregadasCatalogo === "function") renderAgregadasCatalogo();
}

// Varias colecciones pueden llegar juntas al abrir la app o recuperar la conexión.
const vistasPendientes = new Set();
let _timerVistas = null;
function refrescarVistas(k) {
  vistasPendientes.add(k);
  if (_timerVistas !== null) return;
  _timerVistas = setTimeout(() => {
    _timerVistas = null;
    const cambios = new Set(vistasPendientes);
    vistasPendientes.clear();
    const t = fn => { try { if (typeof window[fn] === "function") window[fn](); } catch (e) { console.warn(fn, e); } };
    if (cambios.has("clientes")) t("llenarSelectoresClientes");
    if (["clientes","historial","propias","agregadas","compartidas"].some(k=>cambios.has(k)))
      t("renderizarListaClientes");
    if (cambios.has("historial")) { t("accesosPreparar"); t("inicializarFiltrosHistorial"); t("aplicarFiltrosHistorial"); }
    if (["propias", "compartidas", "agregadas"].some(k => cambios.has(k))) {
      t("renderGestorCatalogo"); t("actualizarResumenDB"); t("llenarDatalistComparar");
    }
    if (cambios.has("agregadas")) t("renderAgregadasCatalogo");
    t("actualizarDashboard");
  }, 300);
}

/* ==================== DATOS LOCALES POR SUCURSAL ==================== */
// Los datos guardados en este aparato son de UNA sucursal (marca fc_data_sucursal).
// Si el aparato cambia de sucursal (o el admin cambia de vista), los datos anteriores se
// guardan aparte (IndexedDB) y se cargan los de la sucursal nueva. Nada se pierde.
const _CLAVES_SUC = ["fc_formulas_agregadas", "fc_sync_known_agregadas", "fc_clientes", "fc_formulas_propias", "fc_hist_prep", "fc_contador", "fc_sync_known_clientes", "fc_sync_known_propias", "fc_sync_known_historial"];

async function prepararDatosSucursal(sid) {
  let marca = SUCURSAL_ORIGEN;
  try { marca = localStorage.getItem("fc_data_sucursal") || SUCURSAL_ORIGEN; } catch (e) {}
  if (marca === sid) return false;

  // 1) guardar lo de la sucursal anterior
  for (const k of _CLAVES_SUC) {
    let v = null;
    try { v = localStorage.getItem(k); } catch (e) {}
    if (v == null && typeof idbGet === "function") { try { const r = await idbGet(k); if (r != null) v = typeof r === "string" ? r : JSON.stringify(r); } catch (e) {} }
    if (v != null) await idbSet("stash:" + marca + ":" + k, v);
  }
  // 2) cargar lo de la sucursal nueva (o vacío)
  for (const k of _CLAVES_SUC) {
    let v = null;
    try { v = await idbGet("stash:" + sid + ":" + k); } catch (e) {}
    try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {}
    if (typeof idbSet === "function") { try { if (v == null) await idbSet(k, null); else await idbSet(k, v); } catch (e) {} }
  }
  const leer = (k, def) => { try { const x = JSON.parse(localStorage.getItem(k) || "null"); return Array.isArray(x) ? x : def; } catch (e) { return def; } };
  window.CLIENTES = leer("fc_clientes", []);
  window.FORMULAS_AGREGADAS = leer("fc_formulas_agregadas", []);
  window.FORMULAS_PROPIAS = leer("fc_formulas_propias", []);
  window.HISTORIAL_PREP = leer("fc_hist_prep", []);
  window.CONTADOR_SUCURSAL = parseInt(localStorage.getItem("fc_contador") || "0", 10) || 0;
  try { localStorage.setItem("fc_data_sucursal", sid); } catch (e) {}
  if (typeof reconciliarPropias === "function") reconciliarPropias();
  if (typeof reconciliarCompartidas === "function") reconciliarCompartidas();
  ["llenarSelectoresClientes", "renderizarListaClientes", "inicializarFiltrosHistorial", "aplicarFiltrosHistorial", "actualizarDashboard", "renderGestorCatalogo", "actualizarResumenDB"].forEach(fn => { try { if (typeof window[fn] === "function") window[fn](); } catch (e) {} });
  return true;
}

/** El admin cambia a qué sucursal está viendo/atendiendo. Recarga la app para empezar limpio. */
function cambiarSucursalVista(sid) {
  if (!(typeof esAdminActual === "function" && esAdminActual())) return;
  try { localStorage.setItem("fc_suc_vista", sid); } catch (e) {}
  location.reload();
}

/* ==================== INICIO / FIN DE LA SINCRONIZACIÓN ==================== */

/**
 * v1.36 rev 3: la versión 1.35 tenía un error que marcaba como "ya enviado" lo que en realidad no
 * se subía a la nube (historial, clientes y fórmulas propias creados entre el 15-dic 10:21 y la
 * corrección). Una sola vez por aparato y sucursal se vuelve a marcar como pendiente para que suba.
 */
function _repararEnviosPerdidos() {
  const flag = "fc_fix_envios_136r3_" + (SYNC.sucursal || "x");
  try { if (localStorage.getItem(flag)) return; } catch (e) { return; }
  const corte = new Date(2026, 11, 14).getTime();
  Object.keys(SYNC_COLS).forEach(k => {
    const c = SYNC_COLS[k], known = SYNC.known[k] || (SYNC.known[k] = {});
    if (c.ventana) (c.get() || []).forEach(it => { if (it && it.id && c.ts(it) >= corte) delete known[it.id]; });
    else Object.keys(known).forEach(id => { if (!["pendiente","restaurar"].includes(known[id])) delete known[id]; });
    _guardarKnown(k);
  });
  try { localStorage.setItem(flag, "1"); } catch (e) {}
}

async function iniciarSync() {
  if (SYNC.activo || !fcDb) return;
  const ciclo = ++SYNC.ciclo;
  SYNC.activo = true;
  SYNC.sucursal = sucursalDestino();
  actualizarColaImpresion();

  // Esperar a que los clientes locales terminen de cargar
  for (let i = 0; i < 50 && !window.__clientesListo; i++) await new Promise(r => setTimeout(r, 100));
  await window._respaldoListo;
  if (ciclo!==SYNC.ciclo) return;
  try { await prepararDatosSucursal(SYNC.sucursal); } catch (e) {
    if (ciclo===SYNC.ciclo) { detenerSync(); _estadoNube("Error al cargar la sucursal. Vuelve a iniciar sesión."); }
    return;
  }
  if (ciclo!==SYNC.ciclo) return;

  Object.keys(SYNC_COLS).forEach(k => {
    const c = SYNC_COLS[k];
    if (!Array.isArray(c.get())) c.set([]);
    if (asignarIds(k, c.get())) _guardarOriginal(c.clave, c.get());
    const guardado = _leerKnown(k);
    if (guardado) SYNC.known[k] = guardado;
    else {
      // Primera vez en este aparato: lo que ya hay aquí se toma como punto de partida
      // (NO se sube solo; el admin usa "Subir mis datos a la nube").
      SYNC.known[k] = {};
      c.get().forEach(it => { if (it && it.id) SYNC.known[k][it.id] = _hashItem(it); });
      _guardarKnown(k);
    }
  });
  _repararEnviosPerdidos();
  if (reconciliarPropias()) refrescarVistas("propias");
  if (reconciliarAgregadas()) refrescarVistas("agregadas");
  if (reconciliarCompartidas()) refrescarVistas("compartidas");

  SYNC.listo=true;
  Object.keys(SYNC_COLS).forEach(k => iniciarEscucha(k));
  // Reintento automático: sube lo que se quedó sin enviar (por ejemplo, si antes faltaban permisos)
  setTimeout(() => { if (ciclo===SYNC.ciclo) Object.keys(SYNC_COLS).forEach(k => empujar(k).catch(() => {})); }, 4000);
  escucharCatalogo();
  _estadoNube("☁️ Conectando…");
}

function detenerSync() {
  SYNC.ciclo++;
  SYNC.listo=false;
  SYNC.known={};
  SYNC.fallidas.clear();
  erroresSync.clear();
  Object.values(SYNC.timers).forEach(clearTimeout);
  clearTimeout(_timerVistas);
  _timerVistas = null;
  vistasPendientes.clear();
  if (typeof cerrarEstacion === "function") cerrarEstacion();
  SYNC.unsubs.forEach(u => { try { u(); } catch (e) {} });
  SYNC.unsubs = [];
  SYNC.activo = false;
  SYNC.primeraCarga = {};
}

/* ==================== CATÁLOGO DE FÁBRICA ==================== */

function hayCatalogoLocal() {
  return (window.DATABASE_SW || []).some(f => f && !f.esPropia && !f.agregadaAdmin && !f.compartidaDe);
}

function escucharCatalogo() {
  const ciclo=SYNC.ciclo;
  const unsub = fcDb.collection("catalogo").doc("meta").onSnapshot(async snap => {
    if (!snap.exists) { SYNC.errorCatalogo = "El administrador todavía no ha subido el catálogo a la nube."; _pintarEstadoCatalogo(); return; }
    const meta = snap.data();
    try { await window._respaldoListo; } catch (e) {}   // primero termina de leer lo guardado en este aparato
    if (ciclo!==SYNC.ciclo) return;
    const local = localStorage.getItem("fc_catalogo_version") || "";
    // Se descarga si hay versión nueva O si este aparato no tiene catálogo (aunque crea tener la versión)
    if (String(meta.version) !== local || !hayCatalogoLocal()) bajarCatalogo(meta);
    else _pintarEstadoCatalogo();
  }, err => {
    console.warn("Catálogo meta:", err && err.code);
    SYNC.errorCatalogo = "No se pudo consultar el catálogo (" + ((err && err.code) || "error") + ").";
    _pintarEstadoCatalogo();
  });
  SYNC.unsubs.push(unsub);
}

function _pintarEstadoCatalogo() {
  const el = document.getElementById("estadoCatalogoLocal");
  if (!el) return;
  const n = (window.DATABASE_SW || []).filter(f => f && !f.esPropia && !f.agregadaAdmin && !f.compartidaDe).length;
  el.textContent = n
    ? "✅ Este aparato tiene " + n.toLocaleString() + " fórmulas de fábrica."
    : "⚠️ Este aparato no tiene catálogo. " + (SYNC.errorCatalogo || "Toca el botón para descargarlo.");
}

/** Botón manual: descarga el catálogo de la nube ahora mismo (para cualquier usuario) */
async function descargarCatalogoAhora() {
  if (typeof fcDb === "undefined" || !fcDb || !(typeof fcAuth !== "undefined" && fcAuth && fcAuth.currentUser)) {
    return alert("Primero inicia sesión y revisa que tengas internet.");
  }
  try {
    const snap = await fcDb.collection("catalogo").doc("meta").get();
    if (!snap.exists) return alert("El administrador todavía no ha subido el catálogo a la nube.\n\nSi eres el administrador: Configuración → Nube → ⬆️ Subir catálogo de fábrica.");
    localStorage.removeItem("fc_catalogo_version");
    const ok = await bajarCatalogo(snap.data());
    if (!ok) alert("❌ No se pudo descargar el catálogo:\n" + (SYNC.errorCatalogo || "error desconocido") + "\n\nRevisa tu internet e intenta de nuevo.");
  } catch (e) {
    alert("❌ No se pudo descargar el catálogo:\n" + (e.code || "") + " " + (e.message || e));
  }
  _pintarEstadoCatalogo();
}

async function bajarCatalogo(meta) {
  const ciclo=SYNC.ciclo;
  if (SYNC.bajandoCatalogo) {
    SYNC.catalogoPendiente={meta,ciclo};
    return false;
  }
  SYNC.bajandoCatalogo = true;
  SYNC.errorCatalogo = "";
  try {
    _estadoNube("⬇️ Descargando catálogo…");
    if (typeof mostrarToast === "function") mostrarToast("⬇️ Descargando catálogo nuevo…");
    const qs = await fcDb.collection("catalogo").get();
    if (ciclo!==SYNC.ciclo) return false;
    const chunks = [];
    let eq = null;
    qs.forEach(d => {
      if (/^c\d+$/.test(d.id)) chunks.push({ id: d.id, d: d.data().d });
      else if (d.id === "equivalencias") { try { eq = JSON.parse(d.data().d); } catch (e) {} }
    });
    chunks.sort((a, b) => a.id.localeCompare(b.id));
    if (chunks.length !== Number(meta.chunks)) throw new Error("Catálogo incompleto (" + chunks.length + "/" + meta.chunks + ")");
    let lista = [];
    chunks.forEach(ch => { lista = lista.concat(JSON.parse(ch.d)); });
    if (lista.length !== Number(meta.total)) throw new Error("Catálogo incompleto (" + lista.length + "/" + meta.total + ")");

    const propias = (window.DATABASE_SW || []).filter(f => f && (f.esPropia || f.agregadaAdmin || f.compartidaDe));
    window.DATABASE_SW = propias.concat(lista);
    _guardarOriginal("fc_conv_db", window.DATABASE_SW);
    if (eq && typeof eq === "object" && !Array.isArray(eq)) {
      DB_EQUIVALENCIAS = agregarFaltantesEmerald(eq,DB_EQUIVALENCIAS).resultado;
      _guardarOriginal("fc_equivalencias", DB_EQUIVALENCIAS);
    }
    localStorage.setItem("fc_catalogo_version", String(meta.version));
    _estadoNube("☁️ Sincronizado · catálogo " + lista.length.toLocaleString() + " fórmulas");
    if (typeof mostrarToast === "function") mostrarToast("✅ Catálogo actualizado: " + lista.length.toLocaleString() + " fórmulas");
    ["actualizarResumenDB", "llenarDatalistComparar", "renderGestorCatalogo", "actualizarDashboard"].forEach(fn => {
      try { if (typeof window[fn] === "function") window[fn](); } catch (e) {}
    });
    _pintarEstadoCatalogo();
    return true;
  } catch (e) {
    if (ciclo!==SYNC.ciclo) return false;
    console.warn("Catálogo:", e);
    SYNC.errorCatalogo = (e.code ? e.code + " · " : "") + (e.message || e);
    _estadoNube("⚠️ No se pudo descargar el catálogo: " + (e.message || e));
    _pintarEstadoCatalogo();
    return false;
  } finally {
    SYNC.bajandoCatalogo = false;
    const pendiente=SYNC.catalogoPendiente;
    SYNC.catalogoPendiente=null;
    if (pendiente && pendiente.ciclo===SYNC.ciclo &&
        (pendiente.ciclo!==ciclo || pendiente.meta.version!==meta.version))
      bajarCatalogo(pendiente.meta);
  }
}

// Solo admin: sube el catálogo de fábrica (todo lo que NO es fórmula propia)
async function subirCatalogoNube() {
  if (typeof esAdminActual === "function" && !esAdminActual()) return alert("Solo el administrador puede subir el catálogo.");
  const lista = (window.DATABASE_SW || []).filter(f => f && !f.esPropia && !f.agregadaAdmin && !f.compartidaDe);
  if (!lista.length) return alert("No hay catálogo de fábrica cargado en este aparato. Impórtalo primero (Cargar Catálogo desde Archivo).");

  const porMarca = {};
  lista.forEach(f => { const m = (f.marca || "SHERWIN WILLIAMS") + " · " + String(f.tipo_pintura || "").replace("BASE ", ""); porMarca[m] = (porMarca[m] || 0) + 1; });
  const resumen = Object.keys(porMarca).sort().map(m => `• ${m}: ${porMarca[m].toLocaleString()}`).join("\n");
  if (!confirm(`Vas a subir el catálogo de fábrica a la nube.\nTodos los aparatos lo descargarán y reemplazará el que tengan.\n\n${lista.length.toLocaleString()} fórmulas:\n${resumen}\n\n¿Continuar?`)) return;

  try {
    _estadoNube("⬆️ Subiendo catálogo…");
    const enc = new TextEncoder();
    const trozos = [];
    let actual = [], bytes = 2;
    lista.forEach(f => {
      const s = JSON.stringify(f);
      const b = enc.encode(s).length + 1;
      if (bytes + b > SYNC_MAX_CHUNK_BYTES && actual.length) { trozos.push(actual); actual = []; bytes = 2; }
      actual.push(f); bytes += b;
    });
    if (actual.length) trozos.push(actual);

    const metaPrevio = await fcDb.collection("catalogo").doc("meta").get();
    const chunksPrevios = metaPrevio.exists ? Number(metaPrevio.data().chunks) || 0 : 0;

    for (let i = 0; i < trozos.length; i++) {
      _estadoNube(`⬆️ Subiendo catálogo… ${i + 1}/${trozos.length}`);
      await fcDb.collection("catalogo").doc("c" + String(i).padStart(3, "0")).set({ d: JSON.stringify(trozos[i]) });
    }
    for (let i = trozos.length; i < chunksPrevios; i++) {
      await fcDb.collection("catalogo").doc("c" + String(i).padStart(3, "0")).delete().catch(() => {});
    }
    if (typeof DB_EQUIVALENCIAS !== "undefined" && DB_EQUIVALENCIAS && Object.keys(DB_EQUIVALENCIAS).length) {
      const ref = fcDb.collection("catalogo").doc("equivalencias");
      await fcDb.runTransaction(async tx => {
        const remoto = await tx.get(ref);
        const previo = remoto.exists ? JSON.parse(remoto.data().d) : {};
        if (!previo || typeof previo!=="object" || Array.isArray(previo)) throw Error("Revisa el catálogo Emerald de la nube.");
        const {resultado} = agregarFaltantesEmerald(DB_EQUIVALENCIAS,previo);
        tx.set(ref,{d:JSON.stringify(resultado)});
      });
    }
    const version = String(Date.now());
    await fcDb.collection("catalogo").doc("meta").set({
      version, total: lista.length, chunks: trozos.length, subidoPor: _quienSync(),
      fecha: firebase.firestore.FieldValue.serverTimestamp()
    });
    localStorage.setItem("fc_catalogo_version", version);
    _estadoNube(`☁️ Catálogo subido: ${lista.length.toLocaleString()} fórmulas en ${trozos.length} partes`);
    alert(`✅ Catálogo subido (${lista.length.toLocaleString()} fórmulas).\nLos demás aparatos lo descargarán solos al abrir la app.`);
  } catch (e) {
    console.error(e);
    _estadoNube("⚠️ Error al subir el catálogo");
    alert("❌ No se pudo subir el catálogo:\n" + (e.message || e));
  }
}

/* ==================== MIGRACIÓN: SUBIR MIS DATOS ==================== */

async function subirDatosANube() {
  if (typeof esAdminActual === "function" && !esAdminActual()) return alert("Solo el administrador puede hacer esto.");
  if (!SYNC.listo || !SYNC.activo || !fcDb || !navigator.onLine) return alert("Espera a tener conexión con la nube.");
  const nCli = (window.CLIENTES || []).length;
  const nFp = (window.FORMULAS_PROPIAS || []).length;
  const desde = Date.now() - SYNC_VENTANA_HISTORIAL_DIAS * 86400000;
  const nHist = (window.HISTORIAL_PREP || []).filter(h => SYNC_COLS.historial.ts(h) >= desde).length;
  const nHistTotal = (window.HISTORIAL_PREP || []).length;
  if (!confirm(`Vas a copiar los datos de ESTE aparato a la nube:\n\n• ${nCli} clientes\n• ${nFp} fórmulas propias\n• ${nHist} registros de historial de los últimos ${SYNC_VENTANA_HISTORIAL_DIAS} días (de ${nHistTotal} en total; lo anterior se queda en este aparato)\n• El contador de tickets (${window.CONTADOR_SUCURSAL || 0})\n\nNo se borra nada. ¿Continuar?`)) return;

  try {
    _estadoNube("⬆️ Subiendo tus datos…");
    Object.keys(SYNC_COLS).forEach(k => { SYNC.known[k] = {}; });
    const r = {};
    for (const k of Object.keys(SYNC_COLS)) r[k] = await empujar(k, true);

    // Contador: se queda con el mayor entre este aparato y la nube
    const ref = fcCol("contadores").doc("folio");
    await fcDb.runTransaction(async tx => {
      const s = await tx.get(ref);
      const nube = s.exists ? Number(s.data().valor) || 0 : 0;
      tx.set(ref, { valor: Math.max(nube, window.CONTADOR_SUCURSAL || 0) });
    });

    _estadoNube("☁️ Datos subidos");
    alert(`✅ Listo. Se enviaron:\n• ${r.clientes.escritos} clientes\n• ${r.propias.escritos} fórmulas propias\n• ${r.historial.escritos} registros de historial\n\nLos demás aparatos los recibirán al abrir la app.`);
  } catch (e) {
    console.error(e);
    _estadoNube("⚠️ Error al subir datos");
    alert("❌ No se pudieron subir los datos:\n" + (e.message || e));
  }
}

/* ==================== FOLIO COMPARTIDO ==================== */

function _codigoAparato() {
  let c = localStorage.getItem("fc_codigo_aparato");
  if (!c) { c = String.fromCharCode(65 + Math.floor(Math.random() * 26)); localStorage.setItem("fc_codigo_aparato", c); }
  return c;
}

// Devuelve el folio como texto: "No. 0123" (o "No. PK012" si no hubo conexión)
async function siguienteFolio() {
  if (typeof fcDb !== "undefined" && fcDb && navigator.onLine && (typeof FC_AUTH === "undefined" || (FC_AUTH.perfil && FC_AUTH.perfil.estado === "activo"))) {
    try {
      const ref = fcCol("contadores").doc("folio");
      const tx = fcDb.runTransaction(async t => {
        const s = await t.get(ref);
        const base = s.exists ? Number(s.data().valor) || 0 : (window.CONTADOR_SUCURSAL || 0);
        const v = base + 1;
        t.set(ref, { valor: v });
        return v;
      });
      const n = await Promise.race([tx, new Promise((_, rej) => setTimeout(() => rej(new Error("tiempo")), 5000))]);
      window.CONTADOR_SUCURSAL = n;
      try { localStorage.setItem("fc_contador", n); } catch { /* El folio ya quedó reservado en Firebase. */ }
      return "No. " + (typeof prefijoSucursal === "function" ? prefijoSucursal(sucursalTrabajo()) + "-" : "") + String(n).padStart(4, "0");
    } catch (e) {
      console.warn("Folio provisional:", e && (e.code || e.message));
    }
  }
  const p = (parseInt(localStorage.getItem("fc_folio_prov") || "0", 10) + 1) % 1000;
  try {
    localStorage.setItem("fc_folio_prov", p);
    return "No. P" + _codigoAparato() + String(p).padStart(3, "0");
  } catch {
    // Sin contador local persistente, evita repetir el mismo folio provisional.
    return "No. P" + crypto.randomUUID().slice(0,12).toUpperCase();
  }
}

// Usar las mismas huellas locales que empujar(), sin consultas adicionales a Firestore.
const lotesMovil = new Map();
function pintarEnviosMovil() {
  const panel = document.getElementById("inicioMovil");
  if (!panel?.offsetWidth) return;
  const activo = SYNC.activo && SYNC.sucursal === sucursalDestino();
  const detalle = document.getElementById("detalleEnvios");
  const grupos = {clientes:"Clientes", propias:"Fórmulas propias", agregadas:"Catálogo",
    compartidas:"Compartidas", historial:"Historial"};
  let total = 0;
  const lineas = [];
  if (activo) for (const [k,c] of Object.entries(SYNC_COLS)) {
    const known = SYNC.known[k] || {};
    const ids = new Set();
    const espera = new Set();
    for (const it of c.get() || []) {
      if (!it?.id) continue;
      ids.add(String(it.id));
      if (known[it.id] !== _hashItem(it)) espera.add(String(it.id));
    }
    for (const id of Object.keys(known)) if (!ids.has(id) && known[id]==="pendiente") espera.add(id);
    for (const [lote, origen] of lotesMovil) {
      if (origen === known) lote.forEach(o => espera.add(o.id));
    }
    total += espera.size;
    if (espera.size) lineas.push((grupos[k] || k) + ": " + espera.size);
  }
  document.getElementById("cuentaEnvios").textContent = activo ? total : "—";
  document.getElementById("resumenEnvios").textContent = !activo ? "Sincronización no disponible" :
    !navigator.onLine ? "Sin conexión. Se enviarán al reconectar." :
    total ? total + (total === 1 ? " cambio por confirmar" : " cambios por confirmar") : "Sin cambios locales pendientes.";
  detalle.hidden = !total;
  detalle.querySelector("div").textContent = lineas.join(" · ");
}
