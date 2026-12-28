/* ==========================================================================
   FC FORMULARIOS V4 — SERVICIO DE ALMACENAMIENTO (INDEXEDDB & LOCALSTORAGE)
   ========================================================================== */

const IDB_NAME = 'fc_formularios_v4';
const IDB_STORE = 'respaldo';
const DIR_DB = 'fc-folder-handle-v1';

let directorioCatalogo = null;

/**
 * Abre la base de datos IndexedDB para respaldo persistente.
 */
function abrirIDB() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) return reject(new Error('IndexedDB no disponible'));
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(IDB_STORE)) {
        req.result.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/**
 * Guarda un registro clave-valor en IndexedDB.
 */
async function idbSet(k, v) {
  try {
    const db = await abrirIDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(v, k);
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    });
  } catch (e) {
    console.warn('Error al guardar en IndexedDB:', k, e);
  }
}

/**
 * Obtiene un valor desde IndexedDB por clave.
 */
async function idbGet(k) {
  try {
    const db = await abrirIDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const rq = tx.objectStore(IDB_STORE).get(k);
      rq.onsuccess = () => { db.close(); resolve(rq.result); };
      rq.onerror = () => { db.close(); reject(rq.error); };
    });
  } catch (e) {
    console.warn('Error al leer de IndexedDB:', k, e);
    return null;
  }
}

/**
 * Lee un JSON desde localStorage de forma segura con respaldo por defecto.
 */
function leerJSONSeguro(clave, respaldo) {
  try {
    const valor = localStorage.getItem(clave);
    return valor ? JSON.parse(valor) : respaldo;
  } catch (error) {
    console.warn("Dato local dañado o inaccesible:", clave, error);
    return respaldo;
  }
}

/**
 * Guarda en localStorage y sincroniza en segundo plano con IndexedDB.
 */
function guardarEnStorage(clave, valor) {
  const str = typeof valor === 'string' ? valor : JSON.stringify(valor);
  try {
    localStorage.setItem(clave, str);
  } catch (err) {
    console.warn('LocalStorage superó cuota, guardando exclusivamente en IndexedDB:', clave, err);
  }
  // Respaldo en IndexedDB sin bloquear UI
  idbSet(clave, str).catch(e => console.warn('Fallo sync IDB:', clave, e));
}

/**
 * Recupera datos desde IndexedDB si localStorage fue borrado accidentalmente.
 */
async function recuperarRespaldoLocal() {
  // En celulares localStorage tiene poco espacio (~5 MB) y el catálogo pesa ~9 MB:
  // si no cabe, los datos se quedan en IndexedDB y aquí se recuperan sin que un error corte lo demás.
  let changed = false;
  const recuperar = async (clave, asignar) => {
    try {
      if (localStorage.getItem(clave)) return;
      const crudo = await idbGet(clave);
      if (!crudo) return;
      asignar(JSON.parse(crudo));
      changed = true;
      try { localStorage.setItem(clave, crudo); } catch (e) { /* no cabe en localStorage: queda en IndexedDB */ }
    } catch (e) {
      console.warn('No se pudo recuperar', clave, e);
    }
  };
  try {
    const copia = await idbGet('fc_equivalencias');
    if (copia) DB_EQUIVALENCIAS = agregarFaltantesEmerald(DB_EQUIVALENCIAS,
      typeof copia==='string' ? JSON.parse(copia) : copia).resultado;
  } catch(e) { console.warn('Copia Emerald no disponible',e); }
  await recuperar('fc_conv_db', v => { window.DATABASE_SW = v; });
  await recuperar('fc_hist_prep', v => { window.HISTORIAL_PREP = v; });
  await recuperar('fc_formulas_propias', v => { window.FORMULAS_PROPIAS = v; });
  await recuperar('fc_formulas_agregadas', v => { window.FORMULAS_AGREGADAS = v; });
  await recuperar('fc_formulas_compartidas', v => { window.FORMULAS_COMPARTIDAS = v; });
  if (changed) {
    ['actualizarResumenDB', 'aplicarFiltrosHistorial', 'actualizarDashboard', 'llenarDatalistComparar'].forEach(fn => {
      try { if (typeof window[fn] === 'function') window[fn](); } catch (e) {}
    });
  }
}

/* ==================== IDENTIDAD Y FUSIÓN DE CATÁLOGO ==================== */

function claveFormula(f) {
  return [
    normalizar(f.codigo),
    normalizar(f.base_color),
    normalizar(f.tipo_pintura),
    normalizar(f.marca || 'SHERWIN WILLIAMS')
  ].join('|');
}

function validarFormula(f) {
  return !!(
    f && typeof f === 'object' &&
    String(f.codigo || '').trim() &&
    String(f.nombre || '').trim() &&
    String(f.tipo_pintura || '').trim() &&
    Array.isArray(f.colorantes)
  );
}

function extraerArrayJson(data) {
  if (Array.isArray(data)) return data;
  if (data && Array.isArray(data.fc_conv_db)) {
    try { return JSON.parse(data.fc_conv_db); } catch { return data.fc_conv_db; }
  }
  if (data && Array.isArray(data.formulas)) return data.formulas;
  if (data && data.catalogo && Array.isArray(data.catalogo)) return data.catalogo;
  throw new Error('No es un catálogo JSON reconocible.');
}

function mostrarResultadoImport(r) {
  const el = document.getElementById('resultadoImportacionCatalogo');
  if (el) {
    el.hidden = false;
    el.innerHTML = `<strong>Importación completada.</strong> ${r.added} nuevas · ${r.updated} actualizadas · ${r.invalid} omitidas por formato · ${window.DATABASE_SW.length.toLocaleString()} en total.`;
  }
  if (typeof estado === 'function') estado('Catálogo actualizado');
  if (typeof mostrarToast === 'function') mostrarToast(`✅ Importadas ${r.added} fórmulas`);
}

function fusionarCatalogo(lista, origen = 'Importación') {
  if (!Array.isArray(lista)) throw new Error('El archivo debe contener un arreglo de fórmulas.');
  const validas = lista.filter(validarFormula);
  if (!validas.length) throw new Error('No encontré fórmulas con estructura válida.');

  let added = 0, updated = 0, invalid = lista.length - validas.length;
  const existing = new Set((window.DATABASE_SW || []).map(f => claveFormula(f)));
  const incoming = new Set();
  let nuevasPrevias = 0, actualizablesPrevios = 0;

  validas.forEach(raw => {
    const f = { ...raw, marca: raw.marca || 'SHERWIN WILLIAMS' };
    const k = claveFormula(f);
    if (existing.has(k) || incoming.has(k)) actualizablesPrevios++;
    else { incoming.add(k); nuevasPrevias++; }
  });

  const muestras = validas.slice(0, 5).map(f => `${f.codigo} — ${f.nombre}`).join('\n');
  const mensajeConfirm = `Revisión de ${origen}:\n\n` +
    `Fórmulas nuevas: ${nuevasPrevias}\n` +
    `Fórmulas que actualizarán una existente: ${actualizablesPrevios}\n` +
    `Registros omitidos por formato: ${invalid}\n\n` +
    `Ejemplos:\n${muestras}\n\n¿Deseas continuar?`;

  if (!confirm(mensajeConfirm)) {
    return { cancelled: true, added: 0, updated: 0, invalid, total: validas.length, origen };
  }

  const map = new Map((window.DATABASE_SW || []).map((f, i) => [claveFormula(f), i]));
  validas.forEach(raw => {
    const f = {
      ...raw,
      marca: raw.marca || 'SHERWIN WILLIAMS',
      colorantes: (raw.colorantes || []).map(c => ({ ...c }))
    };
    const k = claveFormula(f);
    if (map.has(k)) {
      window.DATABASE_SW[map.get(k)] = f;
      updated++;
    } else {
      map.set(k, window.DATABASE_SW.length);
      window.DATABASE_SW.push(f);
      added++;
    }
  });

  guardarEnStorage('fc_conv_db', window.DATABASE_SW);
  if (typeof actualizarResumenDB === 'function') actualizarResumenDB();
  if (typeof llenarDatalistComparar === 'function') llenarDatalistComparar();
  if (typeof renderGestorCatalogo === 'function') renderGestorCatalogo();
  if (typeof actualizarDashboard === 'function') actualizarDashboard();

  return { added, updated, invalid, total: validas.length, origen };
}

/* ==================== SELECTOR DE CARPETAS & ACCESO A ARCHIVOS ==================== */

async function recolectarJsonRecursivo(dir, acumulado = []) {
  for await (const [name, handle] of dir.entries()) {
    if (handle.kind === 'file' && /\.json$/i.test(name)) {
      try {
        acumulado.push(await handle.getFile());
      } catch (e) {
        console.warn('No se pudo leer archivo:', name, e);
      }
    } else if (handle.kind === 'directory') {
      await recolectarJsonRecursivo(handle, acumulado);
    }
  }
  return acumulado;
}

async function guardarHandle(handle) {
  try {
    const db = await new Promise((resolve, reject) => {
      const q = indexedDB.open(DIR_DB, 1);
      q.onupgradeneeded = () => q.result.createObjectStore('handles');
      q.onsuccess = () => resolve(q.result);
      q.onerror = () => reject(q.error);
    });
    await new Promise((resolve, reject) => {
      const tx = db.transaction('handles', 'readwrite');
      tx.objectStore('handles').put(handle, 'catalog-folder');
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch (e) {
    console.warn('No se pudo recordar la carpeta seleccionada:', e);
  }
}

async function recuperarHandle() {
  if (directorioCatalogo) return directorioCatalogo;
  try {
    const db = await new Promise((resolve, reject) => {
      const q = indexedDB.open(DIR_DB, 1);
      q.onupgradeneeded = () => q.result.createObjectStore('handles');
      q.onsuccess = () => resolve(q.result);
      q.onerror = () => reject(q.error);
    });
    directorioCatalogo = await new Promise((resolve, reject) => {
      const tx = db.transaction('handles', 'readonly');
      const q = tx.objectStore('handles').get('catalog-folder');
      q.onsuccess = () => resolve(q.result || null);
      q.onerror = () => reject(q.error);
    });
    db.close();
  } catch {}
  return directorioCatalogo;
}

async function leerArchivosCatalogo(files) {
  const jsons = [...files].filter(f => /\.json$/i.test(f.name));
  if (!jsons.length) throw new Error('No se encontraron archivos .json en la carpeta seleccionada.');

  let combined = [], ignored = 0;
  const statusEl = document.getElementById('estadoCatalogoCarpeta');

  for (let i = 0; i < jsons.length; i++) {
    const f = jsons[i];
    if (statusEl) statusEl.textContent = `Leyendo ${i + 1} de ${jsons.length}: ${f.name}`;
    try {
      const d = JSON.parse(await f.text());
      combined.push(...extraerArrayJson(d));
    } catch (e) {
      ignored++;
      console.warn('JSON omitido:', f.name, e.message);
    }
  }

  if (!combined.length) throw new Error('No se encontró ningún archivo JSON válido con fórmulas.');
  const r = fusionarCatalogo(combined, 'Carpeta');
  if (r.cancelled) return;
  r.invalid += ignored;
  mostrarResultadoImport(r);
  if (statusEl) statusEl.textContent = `Se leyeron ${jsons.length} JSON; archivos omitidos: ${ignored}.`;
}

async function seleccionarCarpetaCatalogo() {
  const statusEl = document.getElementById('estadoCatalogoCarpeta');
  if (!window.showDirectoryPicker) {
    if (statusEl) statusEl.textContent = 'Este navegador no soporta selección directa de carpetas. Usa "Elegir carpeta (compatible)" o "Elegir JSON".';
    return;
  }
  try {
    directorioCatalogo = await window.showDirectoryPicker({ mode: 'read' });
    await guardarHandle(directorioCatalogo);
    const btnAct = document.getElementById('btnActualizarCarpeta');
    if (btnAct) btnAct.disabled = false;
    await actualizarDesdeCarpeta();
  } catch (e) {
    if (e.name !== 'AbortError') alert('No se pudo abrir la carpeta: ' + e.message);
  }
}

async function actualizarDesdeCarpeta() {
  try {
    const h = await recuperarHandle();
    if (!h) {
      alert('Primero selecciona una carpeta de catálogo.');
      return;
    }
    let perm = await h.queryPermission({ mode: 'read' });
    if (perm !== 'granted') perm = await h.requestPermission({ mode: 'read' });
    if (perm !== 'granted') throw new Error('No se concedió permiso de lectura a la carpeta.');

    const files = await recolectarJsonRecursivo(h, []);
    await leerArchivosCatalogo(files);
    const btnAct = document.getElementById('btnActualizarCarpeta');
    if (btnAct) btnAct.disabled = false;
  } catch (e) {
    alert('No se pudo actualizar desde la carpeta: ' + e.message);
  }
}

async function importarCatalogoDesdeCarpetaFallback(ev) {
  try {
    await leerArchivosCatalogo(ev.target.files);
    const statusEl = document.getElementById('estadoCatalogoCarpeta');
    if (statusEl) statusEl.textContent = 'Carpeta leída desde el explorador.';
  } catch (e) {
    alert('No se pudo leer la carpeta: ' + e.message);
  } finally {
    ev.target.value = '';
  }
}

async function importarCatalogoDesdeArchivo(ev) {
  const f = ev.target.files?.[0];
  if (!f) return;
  try {
    const data = JSON.parse(await f.text());
    const r = fusionarCatalogo(extraerArrayJson(data), f.name);
    if (!r.cancelled) {
      mostrarResultadoImport(r);
      const statusEl = document.getElementById('estadoCatalogoCarpeta');
      if (statusEl) statusEl.textContent = `Archivo cargado: ${f.name}`;
    }
  } catch (e) {
    alert('No se pudo importar el catálogo: ' + e.message);
  } finally {
    ev.target.value = '';
  }
}

async function importarJSONLocal(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    const r = fusionarCatalogo(extraerArrayJson(data), file.name);
    if (!r.cancelled) {
      mostrarResultadoImport(r);
    }
  } catch (e) {
    alert('Error al importar JSON: ' + e.message);
  } finally {
    event.target.value = '';
  }
}

/* ==================== COPIAS DE SEGURIDAD & EXPORTACIÓN ==================== */

// La versión 2 podía quedar creada sin almacén si la primera operación era una lectura.
async function abrirDriveLocal() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("FC_Formularios_DB", 3);
    req.onupgradeneeded = () => {
      for (const nombre of ["handles","keyval"]) {
        if (!req.result.objectStoreNames.contains(nombre)) req.result.createObjectStore(nombre);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(Error("Cierra las otras pestañas de FC Formularios y vuelve a intentar."));
  });
}

const RAIZ_RESPALDOS='fc-formularios';
function subcarpetaSucursal(sid) {
  if (!/^[a-z0-9_-]+$/.test(sid || '')) throw Error('Identificador de sucursal inválido.');
  return 'suc-'+sid;
}
function rutaLocalRespaldo(dir,sid) {
  const sub=subcarpetaSucursal(sid);
  const nombre=dir.name.toLowerCase();
  if (nombre===sub) return [];
  if (/^suc-/.test(nombre)) throw Error('Elige la carpeta principal o la de esta sucursal.');
  return nombre===RAIZ_RESPALDOS ? [sub] : [RAIZ_RESPALDOS,sub];
}
async function destinoLocalRespaldo(dir,sid) {
  for (const nombre of rutaLocalRespaldo(dir,sid))
    dir=await dir.getDirectoryHandle(nombre,{create:true});
  return dir;
}

async function carpetaDrive(handle) {
  if (!esAdminActual()) throw Error("Acceso reservado a administración");
  const clave = "drive:" + FC_AUTH.user.uid + ":" + sucursalTrabajo();
  const db = await abrirDriveLocal();
  try {
    return await new Promise((resolve,reject) => {
      const tx = db.transaction("handles", handle ? "readwrite" : "readonly");
      const store = tx.objectStore("handles");
      const req = handle ? store.put(handle, clave) : store.get(clave);
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}
function obtenerHandleDrive() { return carpetaDrive(); }

async function seleccionarCarpetaGoogleDrive() {
  if (!esAdminActual()) return;
  if (!window.showDirectoryPicker) {
    alert("Tu navegador no soporta selección directa de carpetas en disco. Puedes usar '⬇️ Descargar Respaldo JSON' y guardarlo directamente en tu carpeta de Google Drive.");
    return;
  }
  try {
    const sesion=contextoSeguro();
    const directorioDriveHandle = await window.showDirectoryPicker({mode:"readwrite"});
    if (sesion!==contextoSeguro() || !esAdminActual()) return;
    if (await directorioDriveHandle.requestPermission({mode:'readwrite'})!=='granted') throw Error('Autoriza escritura en la carpeta.');
    if (sesion!==contextoSeguro() || !esAdminActual()) return;
    rutaLocalRespaldo(directorioDriveHandle,sucursalTrabajo());
    await carpetaDrive(directorioDriveHandle);
    const nombre = directorioDriveHandle.name;
    const infoEl = document.getElementById("infoCarpetaDrive");
    if (infoEl) infoEl.textContent = `📁 Carpeta vinculada: ${nombre}`;
    mostrarToast("Carpeta vinculada en este navegador");
    return directorioDriveHandle;
  } catch (err) {
    if (err.name !== "AbortError") {
      alert("No se pudo acceder a la carpeta: " + err.message);
    }
  }
}

async function respaldarEnGoogleDrive(automatico=false,desdePanel=false) {
  if (!esAdminActual()) throw Error("Sesión sin permisos");
  const sid = sucursalTrabajo(), uid = FC_AUTH.user.uid;
  try {
    const directorioDriveHandle = await obtenerHandleDrive() || (!automatico && await seleccionarCarpetaGoogleDrive());
    if (!directorioDriveHandle && automatico) throw Error("Vincula la carpeta de Drive");
    if (!directorioDriveHandle) return;
    // Verificar permisos
    const permisos = await directorioDriveHandle.queryPermission({ mode: 'readwrite' });
    if (permisos !== 'granted') {
      if (automatico) throw Error("Renueva el permiso con una copia manual");
      const req = await directorioDriveHandle.requestPermission({ mode: 'readwrite' });
      if (req !== 'granted') throw new Error("Permiso denegado para escribir en la carpeta de Google Drive.");
    }

    if (!esAdminActual() || uid !== FC_AUTH.user.uid || sid !== sucursalTrabajo() ||
        (localStorage.getItem("fc_data_sucursal") || "shagun") !== sid) throw Error("Espera a que termine de cargar tu sucursal.");
    const respaldo = await crearRespaldoLocal(sid);
    const ahora = new Date();
    const p = (n) => String(n).padStart(2, "0");
    const nombreArchivo = `RELMA_Respaldo_${sid}_${ahora.getFullYear()}-${p(ahora.getMonth()+1)}-${p(ahora.getDate())}_${p(ahora.getHours())}-${p(ahora.getMinutes())}-${p(ahora.getSeconds())}_${crypto.randomUUID()}.json`;

    const destino=await destinoLocalRespaldo(directorioDriveHandle,sid);
    if (!esAdminActual() || uid!==FC_AUTH.user.uid || sid!==sucursalTrabajo()) throw Error('Cambió la sesión.');
    const fileHandle = await destino.getFileHandle(nombreArchivo, { create: true });
    const writable = await fileHandle.createWritable();
    const contenido = JSON.stringify(respaldo);
    await writable.write(contenido);
    await writable.close();

    if (await (await fileHandle.getFile()).text() !== contenido) throw Error("La copia en disco no coincide.");
    auditar(automatico ? "Respaldo diario" : "Respaldo manual",nombreArchivo);
    if (desdePanel) return nombreArchivo;
    if (automatico) return true;
    alert("Copia local verificada. Confirma la subida en Drive para escritorio.\n" + nombreArchivo);
  } catch (err) {
    if (automatico || desdePanel) throw err;
    console.error("Error al respaldar en Drive:", err);
    alert("Error al escribir el respaldo en la carpeta: " + err.message);
  }
}

const CLAVES_RESPALDO = [
      "fc_conv_db", "fc_hist_prep", "fc_contador", "fc_tema", "fc_tab_order",
      "fc_logo_base64", "fc_size_contador", "fc_size_producto", "fc_size_color",
      "fc_formulas_propias", "fc_formulas_agregadas", "fc_equivalencias", "fc_clientes"
    ];

async function crearRespaldoLocal(sid) {
    const uid = FC_AUTH.user.uid;
    const respaldo = { sucursalId: sid };
    CLAVES_RESPALDO.forEach(clave => {
      const valor = localStorage.getItem(clave);
      if (valor !== null) respaldo[clave] = valor;
    });

    if (Object.keys(DB_EQUIVALENCIAS || {}).length) respaldo.fc_equivalencias=JSON.stringify(DB_EQUIVALENCIAS);
    // En dispositivos con poco espacio el catálogo puede estar solo en IndexedDB.
    if (!respaldo.fc_conv_db) {
      const catalogo = await idbGet("fc_conv_db");
      if (catalogo) respaldo.fc_conv_db = typeof catalogo === "string" ? catalogo : JSON.stringify(catalogo);
    }
    for (const [k,v] of Object.entries({fc_hist_prep:window.HISTORIAL_PREP,
      fc_formulas_propias:window.FORMULAS_PROPIAS, fc_clientes:window.CLIENTES})) {
      if (Array.isArray(v) && (v.length || !respaldo[k])) respaldo[k] = JSON.stringify(v);
    }
    if (!esAdminActual() || FC_AUTH.user.uid !== uid || sucursalTrabajo() !== sid ||
        (localStorage.getItem("fc_data_sucursal") || "shagun") !== sid) throw Error("Espera a que cargue la sucursal.");
    respaldo.seguridadLocal = await idbGet("diario139:"+sid);
    if (!esAdminActual() || FC_AUTH.user.uid !== uid || sucursalTrabajo() !== sid) throw Error("Cambió la sesión");
    return respaldo;
}

async function descargarRespaldo() {
  if (!esAdminActual()) return false;
  try {
  const respaldo = await crearRespaldoLocal(sucursalTrabajo());
  const blob = new Blob([JSON.stringify(respaldo)], {type:"application/json"});
  const dataStr = URL.createObjectURL(blob);
  const downloadAnchor = document.createElement('a');
  downloadAnchor.setAttribute("href", dataStr);
  downloadAnchor.setAttribute("download", `Respaldo_RELMA_${new Date().toISOString().split('T')[0]}.json`);
  document.body.appendChild(downloadAnchor);
  downloadAnchor.click();
  downloadAnchor.remove();
  setTimeout(() => URL.revokeObjectURL(dataStr), 60000);
  return true;
  } catch (err) {
    alert("No se pudo crear el respaldo: " + err.message);
    return false;
  }
}

function restaurarRespaldo(event) {
  if (!esAdminActual()) return;
  const file = event.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = async function(e) {
    try {
      const data = JSON.parse(e.target.result);

      // Compatibilidad con exportaciones de RELMA o formato estándar
      let esFormatoRelma = false;
      let countImportados = { clientes: 0, formulas: 0, historial: 0 };

      // Si viene envuelto en data.data (como en el endpoint /api/backup de RELMA) o a nivel raíz
      const relmaData = (data.sistema === "RELMA" && data.data) ? data.data : (data.data || data);

      const listaClientes = Array.isArray(relmaData.clientes) ? relmaData.clientes : [];
      const listaFormulas = Array.isArray(relmaData.formulas) ? relmaData.formulas : [];
      const listaTintas = Array.isArray(relmaData.detalle_tintas) ? relmaData.detalle_tintas : [];
      const listaHistorial = Array.isArray(relmaData.historial) ? relmaData.historial : (Array.isArray(relmaData.historial_preparacion) ? relmaData.historial_preparacion : []);

      // Mapear clientes por ID
      const mapaClientes = {};
      if (listaClientes.length > 0) {
        esFormatoRelma = true;
        const clientesNuevos = listaClientes.map(c => {
          if (c.id) mapaClientes[c.id] = c.nombre;
          return {
            id: c.id ? String(c.id) : "cli_" + Date.now() + Math.random().toString(36).substr(2, 4),
            nombre: c.nombre || "Sin Nombre",
            telefono: c.telefono || "",
            contacto: c.contacto || "",
            notas: c.notas || "",
            activo: c.activo !== 0
          };
        });
        window.CLIENTES = clientesNuevos;
        guardarEnStorage("fc_clientes", window.CLIENTES);
        countImportados.clientes = clientesNuevos.length;
      }

      // Mapear detalle_tintas por formula_id si vienen desglosadas
      const tintasPorFormula = {};
      if (listaTintas.length > 0) {
        listaTintas.forEach(dt => {
          if (!tintasPorFormula[dt.formula_id]) tintasPorFormula[dt.formula_id] = [];
          tintasPorFormula[dt.formula_id].push(`${dt.tinta} = ${dt.cantidad_texto}`);
        });
      }

      // Importar fórmulas
      if (listaFormulas.length > 0) {
        esFormatoRelma = true;
        const formulasNuevas = listaFormulas.map(f => {
          let textoFormula = "";
          if (typeof f.formula === "string" && f.formula.trim()) {
            textoFormula = f.formula;
          } else if (f.id && tintasPorFormula[f.id]) {
            textoFormula = tintasPorFormula[f.id].join("\n");
          } else if (Array.isArray(f.detalle_tintas)) {
            textoFormula = f.detalle_tintas.map(dt => `${dt.tinta} = ${dt.cantidad_texto}`).join("\n");
          }

          const clienteNom = f.cliente_nombre || (f.cliente_id && mapaClientes[f.cliente_id]) || "";

          // Desglosar colorantes para soporte completo en Litro/Galón/Cubeta y Convertidor
          const colorantes = [];
          const rawTintas = (f.id && tintasPorFormula[f.id]) ? tintasPorFormula[f.id] :
                            (Array.isArray(f.detalle_tintas) ? f.detalle_tintas.map(dt => `${dt.tinta} = ${dt.cantidad_texto}`) :
                            (typeof textoFormula === "string" ? textoFormula.split("\n") : []));

          const capMadre = Number(f.capacidad_madre) || 1;

          rawTintas.forEach(linea => {
            if (!linea || !linea.trim()) return;
            const partes = linea.includes("=") ? linea.split("=") : linea.split(":");
            if (partes.length < 2) return;
            const nomTinta = partes[0].trim();
            const cantStr = partes.slice(1).join("=").trim();
            const total128 = typeof parsearCantidad === "function" ? parsearCantidad(cantStr) : 0;
            if (total128 === null || total128 === 0) return;
            const oz = total128 / 128;
            let oz_litro = 0, oz_galon = 0, oz_cubeta = 0;
            if (capMadre === 1) {
              oz_litro = oz;
              oz_galon = oz * 4;
              oz_cubeta = oz_galon * 5;
            } else if (capMadre === 4) {
              oz_galon = oz;
              oz_litro = oz / 4;
              oz_cubeta = oz * 5;
            } else if (capMadre === 19) {
              oz_cubeta = oz;
              oz_galon = oz / 5;
              oz_litro = oz_galon / 4;
            } else {
              oz_litro = oz;
              oz_galon = oz * 4;
              oz_cubeta = oz_galon * 5;
            }
            colorantes.push({
              tinta: nomTinta,
              oz_litro,
              oz_galon,
              oz_cubeta
            });
          });

          return {
            codigo: f.codigo || `SW-${Date.now().toString().slice(-4)}`,
            nombre: f.color || f.nombre || "Color",
            marca: f.marca || "SHERWIN WILLIAMS",
            linea: f.linea || "ARQUITECTONICA",
            tipo_pintura: f.tipo_pintura || f.linea || "BASE AGUA",
            producto: f.producto || "SUPER KEM-TONE MATE",
            base_color: f.base || f.base_color || "EXTRA WHITE",
            tamano: f.capacidad_madre ? (f.capacidad_madre + " LT") : "LITRO",
            formula: textoFormula,
            colorantes: colorantes,
            cliente: clienteNom,
            esPropia: true
          };
        });
        window.FORMULAS_PROPIAS = [...formulasNuevas, ...(window.FORMULAS_PROPIAS || [])];
        guardarEnStorage("fc_formulas_propias", window.FORMULAS_PROPIAS);
        countImportados.formulas = formulasNuevas.length;
      }

      // Importar historial
      if (listaHistorial.length > 0) {
        esFormatoRelma = true;
        const histNuevos = listaHistorial.map(h => ({
          ticket: h.folio || h.ticket || "HIST",
          contador: h.folio || h.ticket || "HIST",
          tipo: "preparacion",
          fecha: h.fecha ? new Date(h.fecha).toLocaleDateString("es-MX") : new Date().toLocaleDateString("es-MX"),
          codigo: h.codigo || "",
          nombre: h.color || h.nombre || "",
          producto: h.producto || "",
          base: h.base || "",
          tamano: h.tamano || "",
          formula: h.formula || (h.formula_id && tintasPorFormula[h.formula_id] ? tintasPorFormula[h.formula_id].join(" | ") : ""),
          cliente: h.cliente || (h.cliente_id && mapaClientes[h.cliente_id]) || "",
          usuario: h.operador || h.usuario || "OPERADOR"
        }));
        window.HISTORIAL_PREP = [...histNuevos, ...(window.HISTORIAL_PREP || [])];
        guardarEnStorage("fc_hist_prep", window.HISTORIAL_PREP);
        countImportados.historial = histNuevos.length;
      }

      if (esFormatoRelma) {
        alert(`✅ Datos de RELMA importados con éxito:\n\n• ${countImportados.clientes} clientes\n• ${countImportados.formulas} fórmulas propias\n• ${countImportados.historial} registros de historial\n\nLa página se recargará para aplicar los cambios.`);
        location.reload();
        return;
      }

      // Formato nativo FC Formularios
      if (confirm("⚠️ Esto actualizará tus datos (fórmulas, clientes, historial y configuración). ¿Estás seguro?")) {
        await restaurarCopiaNativa(data);
        await cambiarDiario("Restaurar respaldo",file.name);
        // Los datos restaurados NO se suben solos a la nube: el admin usa "Subir mis datos a la nube"
        ["clientes", "propias", "historial", "agregadas", "compartidas"].forEach(k => localStorage.removeItem("fc_sync_known_" + k));
        alert("✅ Respaldo restaurado con éxito. La página se recargará.");
        location.reload();
      }
    } catch (error) {
      alert("❌ Error: El archivo seleccionado no es un respaldo válido: " + error.message);
    }
  };
  reader.readAsText(file);
}

function obtenerFormulasSelectivas() {
  const incPropias = document.getElementById("dlMarcaPropias")?.checked ?? true;
  const incSW = document.getElementById("dlMarcaSW")?.checked ?? true;
  const incBerel = document.getElementById("dlMarcaBerel")?.checked ?? true;
  const incComex = document.getElementById("dlMarcaComex")?.checked ?? true;
  const incOtras = document.getElementById("dlMarcaOtras")?.checked ?? true;
  const filtroLinea = document.getElementById("dlLineaFiltro")?.value || "TODAS";

  return (window.DATABASE_SW || []).filter(f => {
    if (!f) return false;
    const linea = f.tipo_pintura || f.linea || "BASE AGUA";
    if (filtroLinea !== "TODAS" && linea !== filtroLinea) return false;

    if (f.esPropia) return incPropias;

    const marca = String(f.marca || "SHERWIN WILLIAMS").toUpperCase();
    if (marca.includes("SHERWIN")) return incSW;
    if (marca.includes("BEREL")) return incBerel;
    if (marca.includes("COMEX")) return incComex;
    return incOtras;
  });
}

function descargarDB_JSON(selectivo = false) {
  if (!autorizarAccion("exportar")) return;
  const lista = selectivo ? obtenerFormulasSelectivas() : (window.DATABASE_SW || []);
  if (!lista || lista.length === 0) return alert("No hay fórmulas que coincidan con tu selección para descargar.");
  const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(lista, null, 2));
  const downloadAnchor = document.createElement('a');
  downloadAnchor.setAttribute("href", dataStr);
  downloadAnchor.setAttribute("download", `Catalogo_Formulas_${new Date().toISOString().split('T')[0]}.json`);
  document.body.appendChild(downloadAnchor);
  downloadAnchor.click();
  downloadAnchor.remove();
  if (typeof mostrarToast === 'function') mostrarToast(`⬇️ ${lista.length} fórmula(s) descargadas en JSON`);
}

function exportarDBaExcel(selectivo = false) {
  if (!autorizarAccion("exportar")) return;
  const lista = selectivo ? obtenerFormulasSelectivas() : (window.DATABASE_SW || []);
  if (!lista || lista.length === 0) return alert("No hay datos que coincidan con tu selección para exportar.");
  let csv = "Codigo,Nombre,Marca,Linea,Base,Producto,Cliente,Propia,RGB,Tintes\n";
  lista.forEach(f => {
    const tintesStr = (f.colorantes || []).map(c => `${c.tinta}: ${c.oz_litro}L / ${c.oz_galon}G / ${c.oz_cubeta}C`).join(" | ");
    csv += `"${f.codigo}","${f.nombre}","${f.marca || ''}","${f.tipo_pintura || f.linea || ''}","${f.base_color || ''}","${f.producto || ''}","${f.cliente || ''}","${f.esPropia ? 'SI' : 'NO'}","${f.rgb || ''}","${tintesStr}"\n`;
  });
  const blob = new Blob(["\ufeff" + csv], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `BaseDatos_FC_${new Date().toISOString().split('T')[0]}.csv`;
  link.click();
  if (typeof mostrarToast === 'function') mostrarToast(`⬇️ ${lista.length} fórmula(s) exportadas a Excel`);
}

function exportarExcel() {
  if (!autorizarAccion("exportar")) return;
  if (!window.HISTORIAL_PREP || window.HISTORIAL_PREP.length === 0) return alert("No hay datos en el historial para exportar.");
  let csv = "Ticket,Tipo,Fecha,Cliente,Codigo,Color,Marca,Producto,Base,Tamano,Cantidad,Comentarios,Formula,Usuario,EsEmerald,CodigoSnap,NombreSnap\n";

  window.HISTORIAL_PREP.forEach(h => {
    const tipo = h.tipo === "conversion" ? "CONVERSION" : (h.tipo === "ajuste" ? "AJUSTE" : "PREPARACION");
    const cant = h.tipo === "conversion" ? "" : (h.cantidad || 1);
    const formulaLimpia = (h.formula || "").replace(/"/g, "'");
    const comentariosLimpios = (h.comentarios || "").replace(/"/g, "'");
    const usuario = (h.usuario || "").replace(/"/g, "'");
    const clienteLimpio = (h.cliente || "").replace(/"/g, "'");
    const marca = h.marca || "SHERWIN WILLIAMS";
    const esEm = h.esEmerald ? "SI" : "NO";
    const codSnap = (h.codigoSnap || "").replace(/"/g, "'");
    const nomSnap = (h.nombreSnap || "").replace(/"/g, "'");

    csv += `"${h.contador}","${tipo}","${h.fecha}","${clienteLimpio}","${h.codigo}","${h.nombre}","${marca}","${h.producto}","${h.base}","${h.tamano}","${cant}","${comentariosLimpios}","${formulaLimpia}","${usuario}","${esEm}","${codSnap}","${nomSnap}"\n`;
  });

  const blob = new Blob(["\ufeff" + csv], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `Historial_FC_${new Date().toISOString().split('T')[0]}.csv`;
  link.click();
}

async function borrarDB() {
  if (!esAdminActual()) return;
  if (confirm("⚠️ ¿Estás seguro de que quieres vaciar la base de datos de fórmulas?")) {
    if (!await descargarRespaldo() || !esAdminActual()) return;
    auditar("Vaciar catálogo local",String(window.DATABASE_SW.length));
    window.DATABASE_SW = [];
    localStorage.removeItem("fc_conv_db");
    idbSet('fc_conv_db', '[]').catch(console.warn);
    if (typeof actualizarResumenDB === 'function') actualizarResumenDB();
    if (typeof actualizarDashboard === 'function') actualizarDashboard();
    if (typeof mostrarToast === 'function') mostrarToast("Base de datos vaciada");
  }
}

function borrarHistorialPrep() {
  if (!esAdminActual()) return;
  if (confirm("⚠️ ¿Estás seguro de que quieres borrar TODO el historial? Se guardará una copia en la papelera local.")) {
    const filas=window.HISTORIAL_PREP.slice();
    return enviarPapelera("historial",filas,()=>{
    const quitar=new Set(filas);
    window.HISTORIAL_PREP=window.HISTORIAL_PREP.filter(h=>!quitar.has(h));
    guardarEnStorage("fc_hist_prep",window.HISTORIAL_PREP);
    });
  }
}
