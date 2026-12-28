/* ==================== DATOS: IMPORTAR, EXPORTAR Y RESPALDO ====================
 * Menú único en Configuración. Al importar:
 *   ➕ Agregar  = suma lo nuevo, NO duplica y NO borra nada (por defecto)
 *   ♻️ Reemplazar = sustituye lo que ya tienes (descarga antes un respaldo automático)
 */

const _MESES_ES = { enero: 0, febrero: 1, marzo: 2, abril: 3, mayo: 4, junio: 5, julio: 6, agosto: 7, septiembre: 8, setiembre: 8, octubre: 9, noviembre: 10, diciembre: 11 };

function _dNorm(s) {
  const t = String(s == null ? "" : s).trim().replace(/\s+/g, " ");
  return typeof normalizar === "function" ? normalizar(t) : t.toLowerCase();
}

function _dEsc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

/** Convierte "martes, 8 de diciembre de 2026 17:26" en milisegundos (si no trae hora, 12:00) */
function _fechaEsAMs(txt) {
  const m = String(txt || "").toLowerCase().match(/(\d{1,2})\s+de\s+([a-záéíóú]+)\s+de\s+(\d{4})(?:\D+(\d{1,2}):(\d{2}))?/);
  if (m && _MESES_ES[m[2]] !== undefined) {
    return new Date(+m[3], _MESES_ES[m[2]], +m[1], m[4] ? +m[4] : 12, m[5] ? +m[5] : 0).getTime();
  }
  const d = new Date(txt);
  return isNaN(d.getTime()) ? Date.now() : d.getTime();
}

/** Lector de CSV (comillas, comas dentro de comillas, saltos de línea, BOM) */
function _parsearCSV(texto) {
  const filas = [];
  let fila = [], campo = "", enComillas = false;
  const t = String(texto || "").replace(/^﻿/, "");
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (enComillas) {
      if (c === '"') { if (t[i + 1] === '"') { campo += '"'; i++; } else enComillas = false; }
      else campo += c;
    } else if (c === '"') enComillas = true;
    else if (c === ",") { fila.push(campo); campo = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && t[i + 1] === "\n") i++;
      fila.push(campo); campo = "";
      if (fila.some(x => x !== "")) filas.push(fila);
      fila = [];
    } else campo += c;
  }
  fila.push(campo);
  if (fila.some(x => x !== "")) filas.push(fila);
  if (!filas.length) return [];
  const enc = filas[0].map(h => String(h).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s/g, ""));
  return filas.slice(1).map(f => { const o = {}; enc.forEach((h, i) => { o[h] = (f[i] || "").trim(); }); return o; });
}

function _descargarTexto(nombre, texto, mime) {
  const blob = new Blob([texto], { type: mime || "application/json;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function _hoyISO() { return new Date().toISOString().split("T")[0]; }

function _refrescarTodo() {
  ["actualizarResumenDB", "renderGestorCatalogo", "actualizarDashboard", "llenarDatalistComparar",
    "inicializarFiltrosHistorial", "aplicarFiltrosHistorial", "llenarSelectoresClientes", "renderizarListaClientes"].forEach(fn => {
    try { if (typeof window[fn] === "function") window[fn](); else if (typeof globalThis[fn] === "function") globalThis[fn](); } catch (e) { console.warn(fn, e); }
  });
}

/** Después de cambiar clientes, vuelve a ligar fórmulas e historial por número único */
function _religarClientes() {
  const ids = new Set((window.CLIENTES || []).map(c => String(c.id)));
  const porNombre = {};
  (window.CLIENTES || []).forEach(c => { porNombre[_dNorm(c.nombre)] = c.id; });
  const tocar = r => {
    if (!r || !r.cliente) return false;
    const id = porNombre[_dNorm(r.cliente)];
    if (id && String(r.clienteId) !== String(id)) { r.clienteId = id; return true; }
    if (!id && r.clienteId && !ids.has(String(r.clienteId))) { delete r.clienteId; return true; }
    return false;
  };
  let a = 0, b = 0, c = 0;
  (window.FORMULAS_PROPIAS || []).forEach(r => { if (tocar(r)) a++; });
  (window.DATABASE_SW || []).forEach(r => { if (r && r.esPropia && tocar(r)) c++; });
  (window.HISTORIAL_PREP || []).forEach(r => { if (tocar(r)) b++; });
  if (a) guardarEnStorage("fc_formulas_propias", window.FORMULAS_PROPIAS);
  if (a || c) guardarEnStorage("fc_conv_db", window.DATABASE_SW);
  if (b) guardarEnStorage("fc_hist_prep", window.HISTORIAL_PREP);
}

/* ==================== INTERFAZ ==================== */

function datosAbrir(modo) {
  if (!esAdminActual()) return;
  ["importar", "exportar", "respaldo"].forEach(m => {
    const b = document.getElementById("datosBtn-" + m);
    if (b) b.classList.toggle("activo", m === modo);
  });
  const area = document.getElementById("datosArea");
  if (!area) return;
  window._datosPend = null;
  const item = (icono, titulo, desc, fn) => `<button class="datos-item" onclick="${fn}"><span class="datos-icono">${icono}</span><span><b>${titulo}</b><small>${desc}</small></span></button>`;
  if (modo === "importar") {
    area.innerHTML = `<p class="small-note">¿Qué quieres importar?</p><div class="datos-lista">
      ${item("📚", "Fórmulas", "Catálogo (.json) y fórmulas propias (.json o .xlsx)", "datosImportarTipo('formulas')")}
      ${item("🕘", "Historial", "Preparaciones y ajustes (.csv o .json)", "datosImportarTipo('historial')")}
      ${item("👥", "Clientes", "Directorio de clientes (.csv o .json)", "datosImportarTipo('clientes')")}
      ${item("🔄", "Equivalencias Emerald", "Cruce de colores (.json)", "datosImportarTipo('equivalencias')")}
      ${item("📦", "Respaldo total", "Todo junto, de esta app (.json)", "datosImportarTipo('respaldo')")}
    </div>`;
  } else if (modo === "exportar") {
    area.innerHTML = `<p class="small-note">¿Qué quieres exportar?</p><div class="datos-lista">
      ${item("📚", "Fórmulas", "Elige propias, Sherwin-Williams, Berel, Comex u otras", "datosExportarTipo('formulas')")}
      ${item("🕘", "Historial", "Excel (.csv) o .json", "datosExportarTipo('historial')")}
      ${item("👥", "Clientes", "Excel (.csv) o .json", "datosExportarTipo('clientes')")}
      ${item("🔄", "Equivalencias Emerald", ".json", "datosExportarTipo('equivalencias')")}
    </div>`;
  } else {
    area.innerHTML = `<p class="small-note">Copia de todo lo tuyo: clientes, fórmulas propias, historial y equivalencias.</p>
      <div class="fila" style="margin-bottom:14px;">
        <button class="btn exito" onclick="descargarRespaldo()">⬇️ Descargar respaldo total (.json)</button>
        <button class="btn secundario" onclick="datosAbrir('importar'); datosImportarTipo('respaldo')">⬆️ Restaurar un respaldo</button>
      </div>
      <h4 class="config-sub">☁️ Respaldo en Google Drive para escritorio</h4>
      <p class="small-note" style="margin-top:0;">En Chrome o Edge, vincula una carpeta privada dentro de Drive para escritorio. La copia se verifica en disco. Confirma la subida en Drive. Si tu navegador no admite carpetas, descarga el JSON arriba.</p>
      <div id="infoCarpetaDrive" style="font-size:0.88rem; font-weight:bold; margin-bottom:10px;">📁 Sin carpeta de Drive vinculada aún</div>
      <div class="fila">
        <button class="btn" type="button" onclick="seleccionarCarpetaGoogleDrive()">📁 Vincular carpeta</button>
        <button class="btn exito" type="button" onclick="respaldarEnGoogleDrive()">☁️ Guardar respaldo en Drive ahora</button>
      </div>`;
    try { if (typeof obtenerHandleDrive === "function") obtenerHandleDrive().then(h => { const el = document.getElementById("infoCarpetaDrive"); if (el && h) el.textContent = "📁 Carpeta vinculada: " + h.name; }); } catch (e) {}
  }
}

const _DATOS_TIPOS = {
  formulas: { titulo: "Fórmulas", accept: ".xlsx,.json,application/json", ayuda: "Archivo .json con fórmulas (el mismo que sale de Exportar fórmulas)." },
  historial: { titulo: "Historial", accept: ".csv,.json,text/csv,application/json", ayuda: "Archivo .csv (el que sale de Exportar historial) o .json." },
  clientes: { titulo: "Clientes", accept: ".csv,.json,text/csv,application/json", ayuda: "Archivo .csv (columnas Nombre, Telefono…) o .json." },
  equivalencias: { titulo: "Equivalencias Emerald", accept: ".json,application/json", ayuda: "Archivo .json de equivalencias." },
  respaldo: { titulo: "Respaldo total", accept: ".json,application/json", ayuda: "Archivo Respaldo_RELMA_….json descargado de esta app." }
};

function datosImportarTipo(tipo) {
  if (!esAdminActual()) return;
  const t = _DATOS_TIPOS[tipo];
  const area = document.getElementById("datosArea");
  if (!t || !area) return;
  window._datosPend = null;
  area.innerHTML = `
    <button class="btn secundario btn-sm" onclick="datosAbrir('importar')">← Volver</button>
    <h4 class="config-sub" style="margin-top:12px; border-top:0; padding-top:0;">⬆️ Importar ${t.titulo}</h4>
    <p class="small-note" style="margin-top:0;">${t.ayuda}</p>
    ${tipo==='formulas' ? '<button class="btn secundario" onclick="plantillaPropias()">Descargar plantilla de Excel</button><p class="small-note">Excel solo agrega fórmulas propias. Usa dosis para 4 L.</p>' : ''}
    <div class="datos-modos">
      <label><input type="radio" name="datosModo" value="agregar" checked> ➕ <b>Agregar</b> — suma lo nuevo, no duplica y no borra nada</label>
      <label><input type="radio" name="datosModo" value="reemplazar"> ♻️ <b>Reemplazar todo</b> — sustituye lo que ya tienes (antes baja un respaldo automático)</label>
    </div>
    <label class="btn file-button">📂 Elegir archivo…
      <input type="file" accept="${t.accept}" style="display:none;" onchange="datosLeerArchivo('${tipo}', event)">
    </label>
    <div id="datosResumen" class="import-result" hidden></div>`;
}

function _modoDatos() {
  return document.querySelector('input[name="datosModo"]:checked')?.value || "agregar";
}

function _mostrarResumen(html, confirmable) {
  const el = document.getElementById("datosResumen");
  if (!el) return;
  el.hidden = false;
  el.innerHTML = html + (confirmable ? `<div class="fila" style="margin-top:12px;"><button class="btn exito" onclick="datosConfirmar()">✅ Confirmar importación</button><button class="btn secundario" onclick="datosAbrir('importar')">Cancelar</button></div>` : "");
}

async function datosLeerArchivo(tipo, ev) {
  if (!esAdminActual()) return;
  const file = ev.target.files && ev.target.files[0];
  if (!file) return;
  try {
    const sesion=contextoSeguro();
    const excel=tipo==='formulas' && /\.xlsx$/i.test(file.name);
    window._datosPend=null;
    const analisis=excel ? await leerPropiasExcel(file) : _ANALIZADORES[tipo](await file.text(),file.name);
    if(!esAdminActual() || sesion!==contextoSeguro() || !ev.target.isConnected) return;
    if(excel) document.querySelector('input[name="datosModo"][value="agregar"]').checked=true;
    window._datosPend = { tipo, analisis, nombre: file.name, excel, sesion };
    const hayAlgo = analisis.nuevos > 0 || analisis.permitirVacio || _modoDatos() === "reemplazar";
    _mostrarResumen(_resumenHTML(analisis, file.name) + (hayAlgo ? "" : `<div class="small-note" style="margin-top:8px;"><b>No hay nada nuevo que agregar:</b> todo lo del archivo ya lo tienes.</div>`), hayAlgo);
  } catch (e) {
    window._datosPend = null;
    _mostrarResumen(`<b>❌ No se pudo leer el archivo.</b><br>${_dEsc(e.message || e)}`, false);
  }
  ev.target.value = "";
}

function _resumenHTML(a, nombre) {
  const filas = (a.lineas || []).map(l => `<li>${l}</li>`).join("");
  const ej = (a.ejemplos || []).slice(0, 4).map(x => `<li>${_dEsc(x)}</li>`).join("");
  return `<b>📄 ${_dEsc(nombre)}</b>
    <ul style="margin:8px 0 8px 18px; padding:0;">${filas}</ul>
    ${a.avisos ? `<div class="small-note">${a.avisos}</div>` : ""}
    ${ej ? `<div class="small-note" style="margin-top:6px;">Ejemplos de lo nuevo:</div><ul style="margin:4px 0 0 18px; padding:0; font-size:0.85rem;">${ej}</ul>` : ""}`;
}

async function datosConfirmar() {
  if (!esAdminActual()) return;
  const p = window._datosPend;
  if (!p) return;
  if (p.sesion && p.sesion!==contextoSeguro()) return;
  const modo = _modoDatos();
  if (p.excel && modo!=='agregar') return alert('Excel solo admite Agregar.');
  if (modo === "reemplazar") {
    if (!confirm(`♻️ REEMPLAZAR TODO\n\nVas a sustituir tus ${_DATOS_TIPOS[p.tipo].titulo.toLowerCase()} actuales por los del archivo.\n\nAntes se descargará un respaldo automático de todo, por si te arrepientes.\n\n¿Continuar?`)) return;
    if (!await descargarRespaldo() || !esAdminActual() || window._datosPend !== p) return;
    if (!confirm("Comprueba que se descargó el respaldo. ¿Confirmas el reemplazo?")) return;
  }
  try {
    const msg = await p.analisis.aplicar(modo);
    auditar("Importar "+p.tipo,modo);
    window._datosPend = null;
    _religarClientes();
    _refrescarTodo();
    _mostrarResumen(`<b>✅ Listo.</b><br>${msg}<br><span class="small-note">Para que los demás celulares lo reciban, entra al bloque “Nube” y presiona “Subir mis datos a la nube”${p.tipo === "formulas" || p.tipo === "equivalencias" || p.tipo === "respaldo" ? " (y “Subir catálogo” si cambiaste el catálogo de fábrica o las equivalencias)" : ""}.</span>`, false);
    if (typeof mostrarToast === "function") mostrarToast("✅ Importación terminada");
  } catch (e) {
    _mostrarResumen(`<b>❌ Error al importar:</b> ${_dEsc(e.message || e)}`, false);
  }
}

/* ==================== ANALIZADORES (qué trae el archivo y cómo se aplica) ==================== */

function _claveHist(h) {
  return [_dNorm(h.contador || h.ticket), _dNorm(h.tipo || "preparacion"), _dNorm(h.codigo), _dNorm(h.tamano),
    _dNorm(String(h.formula || "").replace(/[\s|]+/g, ""))].join("¦");
}

function _historialDesdeCSV(texto) {
  return _parsearCSV(texto).filter(r => r.ticket || r.codigo).map(r => {
    const tipoTxt = (r.tipo || "PREPARACION").toUpperCase();
    const tipo = tipoTxt.startsWith("AJUSTE") ? "ajuste" : (tipoTxt.startsWith("CONV") ? "conversion" : "preparacion");
    const h = {
      contador: r.ticket || "",
      tipo,
      fecha: r.fecha || "",
      timestamp: _fechaEsAMs(r.fecha),
      codigo: r.codigo || "",
      nombre: r.color || r.nombre || "",
      marca: r.marca || "SHERWIN WILLIAMS",
      producto: r.producto || "",
      base: r.base || "",
      tamano: r.tamano || "",
      cantidad: tipo === "conversion" ? 0 : (parseInt(r.cantidad, 10) || 1),
      comentarios: r.comentarios || "",
      formula: r.formula || "",
      usuario: r.usuario || "",
      cliente: r.cliente || ""
    };
    if (String(r.esemerald || "").toUpperCase() === "SI") { h.esEmerald = true; h.codigoSnap = r.codigosnap || ""; h.nombreSnap = r.nombresnap || ""; }
    return h;
  });
}

function _analizarHistorial(texto, nombre) {
  let lista;
  if (/\.json$/i.test(nombre)) {
    const d = JSON.parse(texto);
    lista = Array.isArray(d) ? d : (typeof d.fc_hist_prep === "string" ? JSON.parse(d.fc_hist_prep) : (d.historial || d.data?.historial || []));
    if (!Array.isArray(lista)) throw new Error("El .json no trae una lista de historial.");
    lista = lista.map(h => ({ ...h, contador: h.contador || h.ticket || h.folio || "", timestamp: h.timestamp || _fechaEsAMs(h.fecha) }));
  } else {
    lista = _historialDesdeCSV(texto);
  }
  if (!lista.length) throw new Error("No encontré registros de historial en el archivo.");
  const existentes = new Set((window.HISTORIAL_PREP || []).map(_claveHist));
  const vistos = new Set();
  const nuevos = [], repetidosArchivo = [], unicos = [];
  let repetidosYa = 0;
  lista.forEach(h => {
    const k = _claveHist(h);
    if (vistos.has(k)) { repetidosArchivo.push(h); return; }
    vistos.add(k);
    unicos.push(h);
    if (existentes.has(k)) { repetidosYa++; return; }
    nuevos.push(h);
  });
  const sinCliente = lista.length && !lista.some(h => h.cliente);
  return {
    total: lista.length, nuevos: nuevos.length,
    lineas: [
      `Registros en el archivo: <b>${lista.length}</b>`,
      `Nuevos que se agregarían: <b>${nuevos.length}</b>`,
      `Ya los tienes (se omiten): <b>${repetidosYa}</b>`,
      `Repetidos dentro del archivo (se omiten): <b>${repetidosArchivo.length}</b>`
    ],
    avisos: sinCliente ? "Este archivo no trae columna de Cliente: esos registros quedarán sin cliente." : "",
    ejemplos: nuevos.slice(0, 4).map(h => `${h.contador} · ${h.codigo} ${h.nombre} · ${h.tamano} · ${h.usuario}`),
    aplicar(modo) {
      const base = modo === "reemplazar" ? [] : (window.HISTORIAL_PREP || []);
      const todo = [...(modo === "reemplazar" ? unicos : nuevos), ...base].sort((a, b) => (Number(b.timestamp) || 0) - (Number(a.timestamp) || 0));
      window.HISTORIAL_PREP = todo;
      guardarEnStorage("fc_hist_prep", window.HISTORIAL_PREP);
      return modo === "reemplazar"
        ? `Historial reemplazado: ahora tienes <b>${todo.length}</b> registros.`
        : `Se agregaron <b>${nuevos.length}</b> registros nuevos. Ahora tienes <b>${todo.length}</b> y no se tocó nada de lo que ya tenías.`;
    }
  };
}

function _clavePropia(f) {
  return [claveFormula(f), _dNorm(f.cliente), _dNorm(f.formula || (f.colorantes || []).map(c => c.tinta + c.oz_galon).join(","))].join("¦");
}

function _clonarFormula(raw) {
  return { ...raw, marca: raw.marca || "SHERWIN WILLIAMS", colorantes: (raw.colorantes || []).map(c => ({ ...c })) };
}

function _sacarListaFormulas(texto) {
  const d = JSON.parse(texto);
  if (Array.isArray(d)) return d;
  if (typeof d.fc_conv_db === "string") return JSON.parse(d.fc_conv_db);
  if (Array.isArray(d.fc_conv_db)) return d.fc_conv_db;
  if (Array.isArray(d.formulas)) return d.formulas;
  throw new Error("El archivo no trae una lista de fórmulas.");
}

function _analizarFormulasLista(lista) {
  const validas = lista.filter(validarFormula);
  const invalidas = lista.length - validas.length;
  const propiasExist = (window.FORMULAS_PROPIAS || []);
  const catExist = (window.DATABASE_SW || []).filter(f => f && !f.esPropia);
  const kCat = new Set(catExist.map(claveFormula));
  const kPro = new Set(propiasExist.map(_clavePropia));
  const nuevasCat = [], nuevasPro = [];
  let repetidas = 0;
  const vCat = new Set(), vPro = new Set();
  validas.forEach(raw => {
    if (raw.esPropia) {
      const k = _clavePropia(raw);
      if (kPro.has(k) || vPro.has(k)) { repetidas++; return; }
      vPro.add(k); nuevasPro.push(raw);
    } else {
      const k = claveFormula(raw);
      if (kCat.has(k) || vCat.has(k)) { repetidas++; return; }
      vCat.add(k); nuevasCat.push(raw);
    }
  });
  const porMarca = {};
  nuevasCat.forEach(f => { const m = f.marca || "SHERWIN WILLIAMS"; porMarca[m] = (porMarca[m] || 0) + 1; });
  return {
    total: validas.length, nuevos: nuevasCat.length + nuevasPro.length,
    lineas: [
      `Fórmulas válidas en el archivo: <b>${validas.length.toLocaleString()}</b>${invalidas ? ` (omitidas por formato: ${invalidas})` : ""}`,
      `Nuevas de catálogo: <b>${nuevasCat.length.toLocaleString()}</b>${Object.keys(porMarca).length ? " — " + Object.entries(porMarca).map(([m, n]) => `${_dEsc(m)}: ${n}`).join(", ") : ""}`,
      `Nuevas fórmulas propias: <b>${nuevasPro.length}</b>`,
      `Ya las tienes (se omiten): <b>${repetidas.toLocaleString()}</b>`
    ],
    ejemplos: [...nuevasPro, ...nuevasCat].slice(0, 4).map(f => `${f.codigo} — ${f.nombre}${f.cliente ? " (" + f.cliente + ")" : ""}`),
    aplicar(modo) {
      const todasValidas = validas.map(_clonarFormula);
      if (modo === "reemplazar") {
        const vistosR = new Set();
        for (let i = todasValidas.length - 1; i >= 0; i--) {
          const f = todasValidas[i];
          const k = (f.esPropia ? "P" : "C") + (f.esPropia ? _clavePropia(f) : claveFormula(f));
          if (vistosR.has(k)) todasValidas.splice(i, 1); else vistosR.add(k);
        }
        const filePro = todasValidas.filter(f => f.esPropia);
        const fileCat = todasValidas.filter(f => !f.esPropia);
        const proFinal = filePro.length ? filePro : propiasExist;
        const catFinal = fileCat.length ? fileCat : catExist;
        window.FORMULAS_PROPIAS = proFinal;
        window.DATABASE_SW = [...proFinal, ...catFinal];
      } else {
        const proNuevas = nuevasPro.map(_clonarFormula);
        const catNuevas = nuevasCat.map(_clonarFormula);
        proNuevas.forEach(f => { f.esPropia = true; });
        window.FORMULAS_PROPIAS = [...proNuevas, ...propiasExist];
        window.DATABASE_SW = [...proNuevas, ...(window.DATABASE_SW || []), ...catNuevas];
      }
      guardarEnStorage("fc_formulas_propias", window.FORMULAS_PROPIAS);
      guardarEnStorage("fc_conv_db", window.DATABASE_SW);
      return modo === "reemplazar"
        ? `Fórmulas reemplazadas. Ahora tienes <b>${window.DATABASE_SW.length.toLocaleString()}</b> en total.`
        : `Se agregaron <b>${(nuevasCat.length + nuevasPro.length).toLocaleString()}</b> fórmulas nuevas (${nuevasPro.length} propias). Ahora tienes <b>${window.DATABASE_SW.length.toLocaleString()}</b> en total y no se tocó nada de lo anterior.`;
    }
  };
}

function _analizarFormulas(texto) {
  return _analizarFormulasLista(_sacarListaFormulas(texto));
}

function _clientesDeArchivo(texto, nombre) {
  let lista;
  if (/\.json$/i.test(nombre)) {
    const d = JSON.parse(texto);
    lista = Array.isArray(d) ? d : (typeof d.fc_clientes === "string" ? JSON.parse(d.fc_clientes) : (d.clientes || d.data?.clientes || []));
    if (!Array.isArray(lista)) throw new Error("El .json no trae una lista de clientes.");
  } else {
    lista = _parsearCSV(texto).map(r => ({
      nombre: r.nombre || r.cliente || "", telefono: r.telefono || r.tel || "", contacto: r.contacto || "",
      email: r.email || r.correo || "", direccion: r.direccion || "", notas: r.notas || "",
      activo: !/^(0|no|false|inactivo)$/i.test(r.activo || "1")
    }));
  }
  return lista.filter(c => c && String(c.nombre || "").trim());
}

function _analizarClientes(texto, nombre) {
  const lista = _clientesDeArchivo(texto, nombre);
  if (!lista.length) throw new Error("No encontré clientes en el archivo.");
  const ya = window.CLIENTES || [];
  const nombres = new Set(ya.map(c => _dNorm(c.nombre)));
  const tels = new Set(ya.map(c => String(c.telefono || "").replace(/\D/g, "").slice(-10)).filter(t => t.length >= 7));
  const nuevos = []; let repetidos = 0;
  lista.forEach(c => {
    const n = _dNorm(c.nombre);
    const tel = String(c.telefono || "").replace(/\D/g, "").slice(-10);
    if (nombres.has(n) || (tel.length >= 7 && tels.has(tel))) { repetidos++; return; }
    nombres.add(n); if (tel.length >= 7) tels.add(tel);
    nuevos.push(c);
  });
  const construir = c => ({
    id: c.id ? String(c.id) : nuevoIdCliente(),
    nombre: String(c.nombre).trim().replace(/\s+/g, " "),
    telefono: c.telefono || "", contacto: c.contacto || "", email: c.email || "", direccion: c.direccion || "",
    notas: c.notas || "", activo: c.activo !== false && c.activo !== 0, fechaCreacion: c.fechaCreacion || new Date().toISOString()
  });
  return {
    total: lista.length, nuevos: nuevos.length,
    lineas: [
      `Clientes en el archivo: <b>${lista.length}</b>`,
      `Nuevos que se agregarían: <b>${nuevos.length}</b>`,
      `Ya los tienes — mismo nombre o teléfono (se omiten): <b>${repetidos}</b>`
    ],
    ejemplos: nuevos.slice(0, 4).map(c => c.nombre + (c.telefono ? " · " + c.telefono : "")),
    aplicar(modo) {
      if (modo === "reemplazar") {
        const vistos = new Set();
        window.CLIENTES = lista.filter(c => { const n = _dNorm(c.nombre); if (vistos.has(n)) return false; vistos.add(n); return true; }).map(construir);
      } else {
        window.CLIENTES = [...nuevos.map(construir), ...ya];
      }
      persistirClientes();
      return modo === "reemplazar"
        ? `Clientes reemplazados: ahora tienes <b>${window.CLIENTES.length}</b>.`
        : `Se agregaron <b>${nuevos.length}</b> clientes nuevos. Ahora tienes <b>${window.CLIENTES.length}</b>.`;
    }
  };
}

function _analizarEquivalencias(texto) {
  let d = JSON.parse(texto);
  if (d && typeof d.fc_equivalencias === "string") d = JSON.parse(d.fc_equivalencias);
  if (!d || typeof d !== "object" || Array.isArray(d)) throw new Error("El archivo no trae equivalencias válidas.");
  const llaves = Object.keys(d);
  const ya = DB_EQUIVALENCIAS || {};
  const nuevas = llaves.filter(k => !(k in ya));
  return {
    total: llaves.length, nuevos: nuevas.length,
    lineas: [
      `Equivalencias en el archivo: <b>${llaves.length.toLocaleString()}</b>`,
      `Nuevas que se agregarían: <b>${nuevas.length.toLocaleString()}</b>`,
      `Ya las tienes (se omiten): <b>${(llaves.length - nuevas.length).toLocaleString()}</b>`
    ],
    ejemplos: nuevas.slice(0, 4),
    aplicar(modo) {
      if (modo === "reemplazar") DB_EQUIVALENCIAS = d;
      else { const m = { ...ya }; nuevas.forEach(k => { m[k] = d[k]; }); DB_EQUIVALENCIAS = m; }
      guardarEnStorage("fc_equivalencias", DB_EQUIVALENCIAS);
      return `Equivalencias listas: ahora tienes <b>${Object.keys(DB_EQUIVALENCIAS).length.toLocaleString()}</b>.`;
    }
  };
}

function _analizarRespaldo(texto, nombre) {
  const d = JSON.parse(texto);
  if (d.sucursalId && d.sucursalId !== sucursalTrabajo()) throw Error("Selecciona la sucursal de origen antes de restaurar esta copia.");
  const esRelma = Array.isArray(d.clientes) || Array.isArray(d.formulas) || Array.isArray(d.historial) || (d.data && (d.data.clientes || d.data.formulas));
  const leer = k => { const v = d[k]; if (v == null) return null; try { return typeof v === "string" ? JSON.parse(v) : v; } catch (e) { return null; } };
  if (esRelma) {
    return {
      total: 1, nuevos: 1, permitirVacio: true,
      lineas: ["Este archivo es del sistema <b>RELMA</b> (clientes, fórmulas e historial juntos)."],
      avisos: "Con “Reemplazar todo” se importa con el método de siempre (los clientes se sustituyen y las fórmulas/historial se suman). Con “Agregar” no se puede: mándame el archivo y lo preparo.",
      aplicar(modo) {
        if (modo !== "reemplazar") throw new Error("Para archivos RELMA usa “Reemplazar todo” o pídeme que lo adapte.");
        restaurarRespaldo({ target: { files: [new File([texto], nombre)], value: "" } });
        return "Importando… la página se recargará sola.";
      }
    };
  }
  const partes = [];
  const cli = leer("fc_clientes");
  const pro = leer("fc_formulas_propias");
  const db = leer("fc_conv_db");
  const hist = leer("fc_hist_prep");
  const eq = leer("fc_equivalencias");
  const aCli = Array.isArray(cli) ? _analizarClientes(JSON.stringify(cli), "x.json") : null;
  const aFor = Array.isArray(db) ? _analizarFormulasLista(db) : (Array.isArray(pro) ? _analizarFormulasLista(pro.map(f => ({ ...f, esPropia: true }))) : null);
  const aHis = Array.isArray(hist) ? _analizarHistorial(JSON.stringify(hist), "x.json") : null;
  const aEq = eq && typeof eq === "object" && !Array.isArray(eq) ? _analizarEquivalencias(JSON.stringify(eq)) : null;
  [["👥 Clientes", aCli], ["📚 Fórmulas", aFor], ["🕘 Historial", aHis], ["🔄 Equivalencias", aEq]].forEach(([t, a]) => {
    if (a) partes.push(`<b>${t}:</b> ${a.nuevos.toLocaleString()} nuevos de ${a.total.toLocaleString()} (el resto ya lo tienes)`);
  });
  if (!partes.length) throw new Error("No reconozco este archivo como un respaldo de la app.");
  return {
    total: 1, nuevos: 1, permitirVacio: true,
    lineas: partes,
    async aplicar(modo) {
      if (modo === "reemplazar") {
        await restaurarCopiaNativa(d);
        ["clientes", "propias", "historial"].forEach(k => localStorage.removeItem("fc_sync_known_" + k));
        setTimeout(() => location.reload(), 600);
        return "Respaldo restaurado. La página se recargará sola.";
      }
      const r = [];
      if (aCli) r.push(aCli.aplicar("agregar"));
      if (aFor) r.push(aFor.aplicar("agregar"));
      if (aHis) r.push(aHis.aplicar("agregar"));
      if (aEq) r.push(aEq.aplicar("agregar"));
      return r.join("<br>");
    }
  };
}

const _ANALIZADORES = {
  formulas: _analizarFormulas,
  historial: _analizarHistorial,
  clientes: _analizarClientes,
  equivalencias: _analizarEquivalencias,
  respaldo: _analizarRespaldo
};

/* ==================== EXPORTAR ==================== */

function datosExportarTipo(tipo) {
  if (!esAdminActual()) return;
  const area = document.getElementById("datosArea");
  if (!area) return;
  const volver = `<button class="btn secundario btn-sm" onclick="datosAbrir('exportar')">← Volver</button>`;
  if (tipo === "formulas") {
    area.innerHTML = `${volver}
      <h4 class="config-sub" style="margin-top:12px; border-top:0; padding-top:0;">⬇️ Exportar fórmulas</h4>
      <p class="small-note" style="margin-top:0;">Marca lo que quieres incluir:</p>
      <div class="config-marcas">
        <label style="display:flex; align-items:center; gap:6px; cursor:pointer;"><input type="checkbox" id="dlMarcaPropias" checked> ⭐ Propias</label>
        <label style="display:flex; align-items:center; gap:6px; cursor:pointer;"><input type="checkbox" id="dlMarcaSW" checked> Sherwin-Williams</label>
        <label style="display:flex; align-items:center; gap:6px; cursor:pointer;"><input type="checkbox" id="dlMarcaBerel" checked> Berel</label>
        <label style="display:flex; align-items:center; gap:6px; cursor:pointer;"><input type="checkbox" id="dlMarcaComex" checked> Comex</label>
        <label style="display:flex; align-items:center; gap:6px; cursor:pointer;"><input type="checkbox" id="dlMarcaOtras" checked> Otras</label>
      </div>
      <div class="fila" style="margin-bottom:12px;"><label style="max-width:260px;">Línea:
        <select id="dlLineaFiltro"><option value="TODAS">Todas las líneas</option><option value="BASE AGUA">Base Agua</option><option value="BASE SOLVENTE">Base Solvente</option></select></label></div>
      <div class="fila">
        <button class="btn exito" onclick="exportarDBaExcel(true)">⬇️ Excel (.csv)</button>
        <button class="btn secundario" onclick="descargarDB_JSON(true)">⬇️ Archivo .json</button>
      </div>`;
  } else {
    const defs = {
      historial: ["🕘 Historial", "datosExportarHistorial('csv')", "datosExportarHistorial('json')"],
      clientes: ["👥 Clientes", "datosExportarClientes('csv')", "datosExportarClientes('json')"],
      equivalencias: ["🔄 Equivalencias Emerald", "", "datosExportarEquivalencias()"]
    }[tipo];
    area.innerHTML = `${volver}
      <h4 class="config-sub" style="margin-top:12px; border-top:0; padding-top:0;">⬇️ Exportar ${defs[0]}</h4>
      <div class="fila">
        ${defs[1] ? `<button class="btn exito" onclick="${defs[1]}">⬇️ Excel (.csv)</button>` : ""}
        <button class="btn ${defs[1] ? "secundario" : "exito"}" onclick="${defs[2]}">⬇️ Archivo .json</button>
      </div>`;
  }
}

function datosExportarHistorial(formato) {
  if (!esAdminActual()) return;
  if (!(window.HISTORIAL_PREP || []).length) return alert("No hay historial para exportar.");
  if (formato === "csv") return exportarExcel();
  _descargarTexto(`Historial_FC_${_hoyISO()}.json`, JSON.stringify(window.HISTORIAL_PREP, null, 2));
}

function datosExportarClientes(formato) {
  if (!esAdminActual()) return;
  const l = window.CLIENTES || [];
  if (!l.length) return alert("No hay clientes para exportar.");
  if (formato === "json") return _descargarTexto(`Clientes_FC_${_hoyISO()}.json`, JSON.stringify(l, null, 2));
  const q = v => '"' + String(v == null ? "" : v).replace(/"/g, "'") + '"';
  let csv = "Nombre,Telefono,Contacto,Email,Direccion,Notas,Activo\n";
  l.forEach(c => { csv += [c.nombre, c.telefono, c.contacto, c.email, c.direccion, c.notas, c.activo === false ? "0" : "1"].map(q).join(",") + "\n"; });
  _descargarTexto(`Clientes_FC_${_hoyISO()}.csv`, "﻿" + csv, "text/csv;charset=utf-8;");
}

function datosExportarEquivalencias() {
  if (!esAdminActual()) return;
  if (!Object.keys(DB_EQUIVALENCIAS || {}).length) return alert("No hay equivalencias para exportar.");
  _descargarTexto(`Equivalencias_Emerald_${_hoyISO()}.json`, JSON.stringify(DB_EQUIVALENCIAS, null, 2));
}

const columnasPropias=['Código','Nombre','Marca','Línea','Producto','Base','Cliente','Tintas por galón (4 L)'];
async function plantillaPropias() {
  if (!esAdminActual()) return;
  try {
    await _estLibExcel();
    const libro=new ExcelJS.Workbook();
    const hoja=libro.addWorksheet('Fórmulas propias');
    hoja.addRow(columnasPropias).font={bold:true};
    hoja.columns.forEach((c,i)=>{c.width=i===7?48:24;c.numFmt='@';});
    hoja.views=[{state:'frozen',ySplit:1}];
    const instrucciones=libro.addWorksheet('Instrucciones');
    instrucciones.getColumn(1).width=115;
    for(const texto of ['Una fórmula por fila en la primera hoja. Solo Cliente es opcional.',
      'Línea · BASE AGUA o BASE SOLVENTE. Usa dosis por galón de 4 L.',
      'Tintas · separa las cantidades con punto y coma o salto de línea. Ejemplo de formato',
      'Café (N1) = 2/64; Ocre (Y3) = 14/64; Rojo Nuevo (R4) = 2/64',
      'Usa texto, sin fórmulas de Excel. Revisa cada dosis antes de importar.']) instrucciones.addRow([texto]);
    const enlace=document.createElement('a');
    enlace.href=URL.createObjectURL(new Blob([await libro.xlsx.writeBuffer()]));
    enlace.download='Plantilla-formulas-propias.xlsx';
    enlace.click();
    setTimeout(()=>URL.revokeObjectURL(enlace.href),30000);
  } catch(e) { alert(e.message); }
}

async function leerPropiasExcel(file) {
  if (file.size>5000000) throw Error('Divide el libro en archivos menores de 5 MB.');
  await _estLibExcel();
  const libro=new ExcelJS.Workbook();
  await libro.xlsx.load(await file.arrayBuffer());
  const hoja=libro.worksheets[0];
  if (!hoja || hoja.rowCount>5001 || hoja.columnCount!==8 ||
      columnasPropias.some((c,i)=>hoja.getRow(1).getCell(i+1).text.trim()!==c))
    throw Error('Usa la plantilla de fórmulas propias con hasta 5000 filas de datos.');
  const lista=[];
  hoja.eachRow((fila,i)=>{
    if(i===1) return;
    const error=()=>{throw Error('Revisa la fila '+i+'. Completa los datos y usa dosis por galón con sus unidades.');};
    const [codigo,nombre,marca,linea,producto,base,cliente,texto]=columnasPropias.map((_,j)=>{
      const celda=fila.getCell(j+1);
      if (celda.value!=null && !['string','number'].includes(typeof celda.value)) error();
      const valor=celda.text.trim().toUpperCase();
      if (/[<>]/.test(valor)) error();
      return valor;
    });
    if (!codigo || !nombre || !marca || !producto || !base || !['BASE AGUA','BASE SOLVENTE'].includes(linea)) error();
    const colorantes=[], lineas=[];
    for (const parte of texto.split(/[;\n]/).map(t=>t.trim()).filter(Boolean)) {
      const m=parte.match(/^([^=:]+?)\s*[=:]\s*(.+)$/);
      if(!m || m[2].split('+').some(p=>!/(?:\/(?:32|64|128|256|512)|HOZ|OZ|ML)\s*$/.test(p))) error();
      const n=parsearCantidadA128(m[2]);
      if(!Number.isFinite(n) || n<=0 || colorantes.some(c=>c.tinta===m[1])) error();
      const oz=n/128;
      colorantes.push({tinta:m[1],oz_litro:oz/4,oz_galon:oz,oz_cubeta:oz*5});
      lineas.push(m[1]+' = '+m[2]);
    }
    if (!colorantes.length) error();
    lista.push({codigo,nombre,marca,linea,tipo_pintura:linea,producto,base_color:base,cliente,
      esPropia:true,formula:lineas.join('\n'),colorantes,tamano:'GALÓN (4 LT)',capacidad_madre:'GALÓN (4 LT)',
      maquina:64,fechaCreacion:new Date().toISOString(),rgb:calcularRGBDesdeTintas(colorantes,base,linea)});
  });
  if(!lista.length) throw Error('No hay fórmulas para importar.');
  return _analizarFormulasLista(lista);
}
