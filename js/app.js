/* ==========================================================================
   FC FORMULARIOS V4 — CONTROLADOR PRINCIPAL Y GESTIÓN DE INTERFAZ (UI)
   ========================================================================== */

// Variables de estado global
window.DATABASE_SW = leerJSONSeguro("fc_conv_db", []);
if (!Array.isArray(window.DATABASE_SW)) window.DATABASE_SW = [];

window.FORMULAS_PROPIAS = leerJSONSeguro("fc_formulas_propias", []);
if (!Array.isArray(window.FORMULAS_PROPIAS)) window.FORMULAS_PROPIAS = [];

window.FORMULAS_AGREGADAS = leerJSONSeguro("fc_formulas_agregadas", []);
if (!Array.isArray(window.FORMULAS_AGREGADAS)) window.FORMULAS_AGREGADAS = [];
// Las agregadas por el admin viven dentro de DATABASE_SW (marcadas) y también en su propia lista
window.FORMULAS_AGREGADAS.forEach(fa => {
  if (!fa) return;
  fa.agregadaAdmin = true;
  if (!window.DATABASE_SW.some(x => x && x.id && x.id === fa.id)) window.DATABASE_SW.push(fa);
});

window.FORMULAS_COMPARTIDAS = leerJSONSeguro("fc_formulas_compartidas", []);
if (!Array.isArray(window.FORMULAS_COMPARTIDAS)) window.FORMULAS_COMPARTIDAS = [];

// Unir fórmulas propias a la base de datos al inicio
window.FORMULAS_PROPIAS.forEach(fp => {
  if (!fp) return;
  if (!fp.tipo_pintura) fp.tipo_pintura = fp.linea || "BASE AGUA";
  if (!fp.base_color) fp.base_color = fp.base || "EXTRA WHITE";

  // Si no tiene arreglo de colorantes pero tiene texto de fórmula, parsearlo
  if (!Array.isArray(fp.colorantes) || fp.colorantes.length === 0) {
    if (typeof fp.formula === "string" && fp.formula.trim()) {
      fp.colorantes = [];
      const lineas = fp.formula.split("\n");
      lineas.forEach(l => {
        const p = l.includes("=") ? l.split("=") : l.split(":");
        if (p.length < 2) return;
        const nom = p[0].trim();
        const cant = p.slice(1).join("=").trim();
        const u128 = typeof parsearCantidad === "function" ? parsearCantidad(cant) : 0;
        if (u128) {
          const oz = u128 / 128;
          fp.colorantes.push({
            tinta: nom,
            oz_litro: oz,
            oz_galon: oz * 4,
            oz_cubeta: oz * 20
          });
        }
      });
    }
  }

  if (!window.DATABASE_SW.find(f => f.codigo === fp.codigo && (f.base_color || f.base) === fp.base_color && (f.tipo_pintura || f.linea) === fp.tipo_pintura)) {
    window.DATABASE_SW.push(fp);
  }
});

window.HISTORIAL_PREP = leerJSONSeguro("fc_hist_prep", []);
if (!Array.isArray(window.HISTORIAL_PREP)) window.HISTORIAL_PREP = [];

window.CONTADOR_SUCURSAL = parseInt(localStorage.getItem("fc_contador") || "0", 10);
window.busquedaActual = [];
window.busquedaEmerald = [];
window.emeraldContexto = null;
window.prepTemporal = null;
window.etiquetaTemporal = null;

let histPaginaActual = 1;
let histDatosFiltrados = [];
let debounceTimerBuscar = null;
let debounceTimerPrep = null;

/* ==================== TEMA (CLARO / OSCURO) ==================== */

if (localStorage.getItem("fc_tema") === "light") {
  document.body.classList.add("light-mode");
}

function toggleTema() {
  const selector=document.getElementById("modoColor");
  selector.value={dark:"medio",medio:"light",light:"win98",win98:"xp",xp:"dark",auto:document.body.classList.contains("light-mode")?"win98":"medio"}[selector.value]||"dark";
  guardarVista();
}

/* ==================== PESTAÑAS Y NAVEGACIÓN ==================== */

function cambiarTab(id, btn) {
  if (id === 'tab-db') id = 'tab-config';
  document.querySelectorAll(".tab-content").forEach(t => t.classList.remove("activo"));
  document.querySelectorAll(".tab-btn").forEach(b => b.classList.remove("activo"));
  const target = document.getElementById(id);
  if (target) target.classList.add("activo");
  if (btn) btn.classList.add("activo");
  document.body.classList.remove("mas-abierto");
  document.querySelectorAll("[data-ir]").forEach(b => b.classList.toggle("seleccion", b.dataset.ir === id));

  if (id === 'tab-stock') abrirStock();
  if (id === 'tab-prep') accesosPreparar();
  if (id === 'tab-hist') {
    inicializarFiltrosHistorial();
    aplicarFiltrosHistorial();
  } else if (id === 'tab-comp') {
    llenarDatalistComparar();
  } else if (id === 'tab-config') {
    actualizarAjustes();
    if (!puedeAjustar("catalogo")) return;
    actualizarResumenDB();
    renderGestorCatalogo(); if (typeof renderAgregadasCatalogo === "function") renderAgregadasCatalogo();
  } else if (id === 'tab-inicio') {
    actualizarDashboard();
  } else if (id === 'tab-clientes') {
    if (typeof renderizarListaClientes === 'function') renderizarListaClientes();
  } else if (id === 'tab-igualar') {
    if (typeof renderizarSesionMezclador === 'function') renderizarSesionMezclador();
  }
}

function irATab(id) {
  if (id === 'tab-db') id = 'tab-config';
  const b = document.querySelector(`.tab-btn[data-target="${id}"]`);
  if (b) cambiarTab(id, b);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function guardarOrdenPestañas() {

  guardarVista();
}

function cargarOrdenPestañas() {
  const ordenGuardado = localStorage.getItem('fc_tab_order');
  if (ordenGuardado) {
    try {
      const orden = JSON.parse(ordenGuardado);
      const contenedor = document.getElementById('tabsContainer');
      const botones = {};
      document.querySelectorAll('.tab-btn').forEach(b => { botones[b.dataset.target] = b; });
      orden.forEach(target => {
        if (botones[target] && contenedor) contenedor.appendChild(botones[target]);
      });
    } catch (e) {}
  }
}

/* ==================== BÚSQUEDA GENERAL DE FÓRMULAS (SW) ==================== */

function buscarSW() {
  const q = document.getElementById('inputBuscarSW')?.value.trim() || '';
  const brand = document.getElementById('filtroMarcaBusqueda')?.value || 'TODAS';
  const line = document.getElementById('filtroLineaBusqueda')?.value || 'TODAS';
  const msg = document.getElementById('msgBusqueda');
  const cont = document.getElementById('resultadoBusqueda');

  if (!q) {
    if (msg) msg.textContent = 'Escribe un código o nombre de color.';
    if (cont) cont.style.display = 'none';
    return;
  }

  const filtrosOk = f => (brand === 'TODAS' || (f.marca || 'SHERWIN WILLIAMS') === brand) && (line === 'TODAS' || f.tipo_pintura === line) && pasaFiltroProducto(f, document.getElementById('convProducto')?.value || '');
  const exacto = document.getElementById('convCodigoExacto')?.checked;
  let hits;
  if (exacto) {
    // Solo las fórmulas cuyo código es idéntico a lo escrito (con o sin "SW")
    const nq = normalizar(q);
    hits = (window.DATABASE_SW || []).filter(f => {
      const nc = normalizar(f.codigo);
      return (nc === nq || nc === 'SW' + nq) && filtrosOk(f);
    }).slice(0, 80);
  } else {
    hits = (window.DATABASE_SW || [])
      .map(f => ({ f, score: coincidenciaTexto(f, q) }))
      .filter(x => x.score > 0)
      .filter(x => filtrosOk(x.f))
      .sort((a, b) => b.score - a.score)
      .slice(0, 80)
      .map(x => x.f);
  }

  if (!hits.length) {
    if (msg) msg.textContent = exacto ? 'No existe ese código exacto. Desmarca "Código exacto" para ver coincidencias parecidas.' : 'No se encontraron coincidencias. Prueba solo con parte del código o nombre.';
    if (cont) cont.style.display = 'none';
    return;
  }

  if (msg) msg.textContent = exacto ? `${hits.length} fórmula(s) con ese código.` : `${hits.length} coincidencia(s) encontrada(s).`;
  window.busquedaActual = hits;

  if (cont) {
    cont.innerHTML = hits.map((f, i) => {
      const tono = obtenerTonoEstimado(f);
      return `
      <div class="item-resultado">
        <div class="prep-header-with-swatch">
          <span class="swatch-preview-box" style="background: #${tono.hex};" title="Tono: #${tono.hex}"></span>
          <div style="flex: 1; min-width: 0;">
            <h4>${safe(f.codigo)} — ${safe(f.nombre)} ${f.esPropia ? '<span style="background:#a855f7; color:white; padding:2px 6px; border-radius:4px; font-size:0.65rem; font-weight:bold;">PROPIA</span>' : ''} ${f.base_color === 'N/A' ? '<span class="badge-na">Sin fórmula</span>' : ''}</h4>
            <p class="small-note" style="margin-bottom:8px;">
              Marca: <b>${safe(f.marca || 'SHERWIN WILLIAMS')}</b> · Base: <b>${safe(f.base_color)}</b> · Línea: ${safe(f.tipo_pintura)} · RGB: <b>#${tono.hex}</b>
            </p>
          </div>
        </div>
        ${f.base_color !== 'N/A' ? `
          <div class="fila" style="margin-bottom:0; margin-top:8px;">
            <button class="btn secundario" onclick="cargarFormulaSW('LITRO', ${i})">🧪 Litro</button>
            <button class="btn secundario" onclick="cargarFormulaSW('GALON', ${i})">🥫 Galón</button>
            <button class="btn secundario" onclick="cargarFormulaSW('CUBETA', ${i})">🪣 Cubeta</button>
          </div>` : ''}
      </div>
    `;
    }).join('');
    cont.style.display = 'block';
  }
}

function buscarSWDebounced() {
  clearTimeout(debounceTimerBuscar);
  debounceTimerBuscar = setTimeout(buscarSW, 250);
}

/* ==================== BÚSQUEDA PARA PREPARAR ==================== */

function buscarParaPreparar() {
  window.busquedaActual = [];
  if (window.prepTemporal?.prefix !== 'em-') window.prepTemporal = null;
  const q = document.getElementById('prepBuscar')?.value.trim() || '';
  const origen = document.getElementById('prepFiltroOrigen')?.value || 'TODOS';
  const base = document.getElementById('prepFiltroBase')?.value || 'TODAS';
  const brand = document.getElementById('prepFiltroMarca')?.value || 'TODAS';
  const productoSel = document.getElementById('prepProducto')?.value.trim() || '';
  const cont = document.getElementById('prepResultados');

  const favoritas = origen === 'FAVORITAS' ? new Set(listaLocal('favoritas')) : null;
  const fuente = favoritas ? (window.DATABASE_SW || []).filter(f => favoritas.has(idFavorita(f))) : (window.DATABASE_SW || []);
  let hits = [];

  if (!q && favoritas) {
    hits = fuente.filter(f => (base === 'TODAS' || (f.tipo_pintura || f.linea || 'BASE AGUA') === base)
      && (brand === 'TODAS' || (f.marca || 'SHERWIN WILLIAMS') === brand)
      && pasaFiltroProducto(f, productoSel)).slice(0,100);
  } else if (!q && origen === 'PROPIAS') {
    hits = fuente
      .filter(f => f.esPropia &&
        (base === 'TODAS' || (f.tipo_pintura || f.linea || 'BASE AGUA') === base) &&
        (brand === 'TODAS' || (f.marca || 'SHERWIN WILLIAMS') === brand))
      .slice(0, 100);
  } else if (!q) {
    if (cont) cont.innerHTML = '<p class="small-note">Escribe un código o nombre para buscar, o selecciona <b>"⭐ Solo Fórmulas Propias"</b> para ver tus creaciones.</p>';
    return;
  } else if (document.getElementById('prepCodigoExacto')?.checked) {
    // Código exacto: solo la fórmula cuyo código es idéntico a lo escrito
    const nq = normalizar(q);
    hits = fuente.filter(f => {
      const nc = normalizar(f.codigo);
      if (nc !== nq && nc !== 'SW' + nq) return false;
      if (origen === 'PROPIAS' && !f.esPropia) return false;
      if (origen === 'CATALOGO' && f.esPropia) return false;
      const tipoPintura = f.tipo_pintura || f.linea || 'BASE AGUA';
      if (base !== 'TODAS' && tipoPintura !== base) return false;
      const marcaFormula = f.marca || 'SHERWIN WILLIAMS';
      if (brand !== 'TODAS' && marcaFormula !== brand) return false;
      return pasaFiltroProducto(f, productoSel);
    }).slice(0, 100);
    if (!hits.length) {
      if (cont) cont.innerHTML = '<p>No existe ese código exacto con los filtros actuales. Abre ⚙️ Filtros y desmarca "Código exacto" para buscar coincidencias parecidas.</p>' + (typeof htmlAgregarFaltante === 'function' ? htmlAgregarFaltante(q) : '');
      return;
    }
  } else {
    hits = fuente
      .map(f => ({ f, score: coincidenciaTexto(f, q) }))
      .filter(x => x.score > 0)
      .filter(x => {
        if (origen === 'PROPIAS' && !x.f.esPropia) return false;
        if (origen === 'CATALOGO' && x.f.esPropia) return false;
        const tipoPintura = x.f.tipo_pintura || x.f.linea || 'BASE AGUA';
        if (base !== 'TODAS' && tipoPintura !== base) return false;
        const marcaFormula = x.f.marca || 'SHERWIN WILLIAMS';
        if (brand !== 'TODAS' && marcaFormula !== brand) return false;
        return pasaFiltroProducto(x.f, productoSel);
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 100)
      .map(x => x.f);
  }

  if (!hits.length) {
    if (cont) cont.innerHTML = '<p>No se encontraron resultados. Revisa los filtros o intenta con menos caracteres.</p>' + (typeof htmlAgregarFaltante === 'function' ? htmlAgregarFaltante(q) : '');
    return;
  }

  window.busquedaActual = hits;
  if (cont) {
    cont.innerHTML = hits.map((f, i) => generarHTMLPreparar(f, i)).join('');
    bindEventosPreparar(hits);
  }
}


/* ==================== PRODUCTO (campo único con lista, también se puede escribir) ====================
   Si el producto es de una línea conocida (Base Agua o Base Solvente), SOLO a las fórmulas de
   Sherwin-Williams se les aplica ese filtro. Comex, Berel y fórmulas propias nunca se filtran por producto. */
const PRODUCTOS_POR_LINEA = {
  "BASE AGUA": ["SUPER KEM-TONE MATE", "SUPER KEM-TONE SATIN", "KEM-TONE MATE", "KEM-TONE SATIN", "EVOLUCION MATE", "EVOLUCION SATIN", "PROCRAFT", "CENTINELA", "VINIL-ACRILICA"],
  "BASE SOLVENTE": ["METALEX", "METALEX BASE METALICA", "P.A.B", "A-12", "PROMAX POLIURETANO", "PROMAX EPOXICO"]
};

function lineaDeProducto(prod) {
  const n = normalizar(prod);
  if (!n) return "TODAS";
  for (const linea of ["BASE AGUA", "BASE SOLVENTE"]) if (PRODUCTOS_POR_LINEA[linea].some(p => normalizar(p) === n)) return linea;
  return "TODAS";
}

/** ¿La fórmula pasa el filtro de producto? Solo restringe a las de Sherwin-Williams de fábrica. */
function pasaFiltroProducto(f, producto) {
  const linea = lineaDeProducto(producto);
  if (linea === "TODAS") return true;
  if (f.esPropia) return true;
  if ((f.marca || "SHERWIN WILLIAMS") !== "SHERWIN WILLIAMS") return true;
  return (f.tipo_pintura || f.linea || "BASE AGUA") === linea;
}


/* ==================== LISTA DESPLEGABLE DE PRODUCTOS (también se puede escribir) ==================== */
function _gruposProductos() {
  const conocidos = new Set([...PRODUCTOS_POR_LINEA["BASE AGUA"], ...PRODUCTOS_POR_LINEA["BASE SOLVENTE"]]);
  const otros = (typeof LISTA_PRODUCTOS !== "undefined" ? LISTA_PRODUCTOS : []).filter(p => !conocidos.has(p));
  return [
    ["💧 Base Agua", PRODUCTOS_POR_LINEA["BASE AGUA"]],
    ["🛢️ Base Solvente", PRODUCTOS_POR_LINEA["BASE SOLVENTE"]],
    ["Otros", otros]
  ];
}

function _pintarListaProductos(id, todos) {
  const lista = document.getElementById(id + "-lista");
  const input = document.getElementById(id);
  if (!lista || !input) return false;
  const q = todos ? "" : normalizar(input.value);
  let html = input.value.trim() ? '<button type="button" class="prod-item prod-item-limpiar" data-v="">✖ Sin producto</button>' : "";
  let hay = false;
  _gruposProductos().forEach(([titulo, items]) => {
    const vis = items.filter(p => !q || normalizar(p).includes(q));
    if (!vis.length) return;
    hay = true;
    html += `<div class="prod-grupo">${titulo}</div>` + vis.map(p => `<button type="button" class="prod-item" data-v="${safe(p)}">${safe(p)}</button>`).join("");
  });
  lista.innerHTML = html;
  return hay;
}

function mostrarListaProductos(id) {
  const input = document.getElementById(id);
  if (!input || input.value.trim()) return;      // al tocar el campo vacío se despliega la lista
  const lista = document.getElementById(id + "-lista");
  if (_pintarListaProductos(id, true) && lista) lista.hidden = false;
}

function alternarListaProductos(id) {
  const lista = document.getElementById(id + "-lista");
  if (!lista) return;
  if (!lista.hidden) { lista.hidden = true; return; }
  if (_pintarListaProductos(id, true)) lista.hidden = false;
}

function limpiarProductoTrasPreparar() {
  if (window.etiquetaTemporal?.tipo === "preparacion" && !window.etiquetaTemporal.esReimpresion) window.prepTemporal = null;
  ["prepProducto", "convProducto"].forEach(id => { const e = document.getElementById(id); if (e) e.value = ""; });
  document.querySelectorAll(".prod-combo-lista").forEach(l => { l.hidden = true; });
}

function iniciarListasProductos() {
  ["prepProducto", "convProducto"].forEach(id => {
    const input = document.getElementById(id);
    const lista = document.getElementById(id + "-lista");
    if (!input || !lista) return;
    input.addEventListener("input", () => {
      const hay = _pintarListaProductos(id, false);
      lista.hidden = !hay;
      if (id === "prepProducto") buscarParaPrepararDebounced(); else buscarSWDebounced();
    });
    // "click" (y no pointerdown): así se puede deslizar la lista hacia abajo sin elegir sin querer
    lista.addEventListener("click", ev => {
      const b = ev.target.closest(".prod-item");
      if (!b) return;
      ev.preventDefault();
      input.value = b.dataset.v || "";
      lista.hidden = true;
      input.blur();
      if (id === "prepProducto") buscarParaPreparar(); else buscarSW();
    });
  });
  document.addEventListener("pointerdown", ev => {
    if (ev.target.closest(".prod-combo")) return;
    document.querySelectorAll(".prod-combo-lista").forEach(l => { l.hidden = true; });
  });
}

/* ==================== FILTROS PLEGABLES DE PREPARAR ==================== */
function togglePrepFiltros(forzar) {
  const panel = document.getElementById('prepFiltrosPanel');
  const btn = document.getElementById('prepFiltrosToggle');
  if (!panel) return;
  const abrir = typeof forzar === 'boolean' ? forzar : panel.hidden;
  panel.hidden = !abrir;
  if (btn) btn.setAttribute('aria-expanded', abrir ? 'true' : 'false');
}

function actualizarResumenPrepFiltros() {
  const el = document.getElementById('prepFiltrosResumen');
  if (!el) return;
  const txt = id => { const s = document.getElementById(id); return s && s.selectedIndex >= 0 ? s.options[s.selectedIndex].text : ''; };
  const partes = [];
  if ((document.getElementById('prepFiltroOrigen')?.value || 'TODOS') !== 'TODOS') partes.push(txt('prepFiltroOrigen').replace(/^[^A-Za-zÁÉÍÓÚ]+/, '').replace(/ \(Clientes\)/, ''));
  if ((document.getElementById('prepFiltroMarca')?.value || 'TODAS') !== 'TODAS') partes.push(txt('prepFiltroMarca'));
  if ((document.getElementById('prepFiltroBase')?.value || 'TODAS') !== 'TODAS') partes.push(txt('prepFiltroBase'));
  el.textContent = partes.length ? '⚙️ Filtros: ' + partes.join(' · ') : '';
  el.hidden = !partes.length;
  const punto = document.getElementById('prepFiltrosPunto');
  if (punto) punto.hidden = !partes.length;
}

function limpiarPrepFiltros() {
  const set = (id, v) => { const e = document.getElementById(id); if (e) e.value = v; };
  set('prepFiltroOrigen', 'TODOS'); set('prepFiltroMarca', 'TODAS'); set('prepFiltroBase', 'TODAS');;
  actualizarResumenPrepFiltros();
  buscarParaPreparar();
}

function buscarParaPrepararDebounced() {
  clearTimeout(debounceTimerPrep);
  debounceTimerPrep = setTimeout(buscarParaPreparar, 250);
}

function generarHTMLPreparar(f, i) {
  const isNA = f.base_color === "N/A";
  const badgePropia = f.esPropia ? '<span style="background:#a855f7; color:white; padding:2px 6px; border-radius:4px; font-size:0.65rem; font-weight:bold; margin-left:6px; text-transform:uppercase;">PROPIA</span>' : '';
  const tono = obtenerTonoEstimado(f);

  // Fórmulas propias: mostrar de qué cliente son y sugerir producto y tamaño con los que se guardaron
  const sug = (f.esPropia && !isNA && typeof tamanoParaPreparar === 'function') ? tamanoParaPreparar(f) : null;
  const sugTxt = sug ? ({ LITRO: '1 LT', GALON: 'Galón (4 LT)', CUBETA: 'Cubeta (19 LT)' }[sug.unidad] || (sug.cap + ' LT')) : '';
  const prodSug = (f.esPropia && f.producto && f.producto !== 'PINTURA PREPARADA') ? f.producto : '';
  const estiloSug = u => (sug && sug.unidad === u) ? ' style="outline:2px solid var(--primario); outline-offset:1px;" title="Tamaño sugerido"' : '';
  const infoPropia = f.esPropia ? `
          <div class="prep-sugerido" style="margin-top:6px; display:flex; flex-wrap:wrap; gap:6px; font-size:0.82rem;">
            ${f.cliente ? `<span style="background:rgba(168,85,247,.18); border:1px solid rgba(168,85,247,.5); padding:2px 8px; border-radius:6px;">👤 Cliente: <b>${safe(f.cliente)}</b></span>` : '<span style="opacity:.7; padding:2px 8px;">👤 Sin cliente</span>'}
            ${prodSug ? `<span style="background:rgba(56,189,248,.15); border:1px solid rgba(56,189,248,.45); padding:2px 8px; border-radius:6px;">📦 Producto: <b>${safe(prodSug)}</b></span>` : ''}
            ${sugTxt ? `<span style="background:rgba(34,197,94,.15); border:1px solid rgba(34,197,94,.45); padding:2px 8px; border-radius:6px;">📏 Tamaño: <b>${safe(sugTxt)}</b></span>` : ''}
          </div>` : '';

  return `
    <div class="prep-item">
      <div class="prep-header-with-swatch">
        <span class="swatch-preview-box" style="background: #${tono.hex};" title="Tono: #${tono.hex}"></span>
        <div style="flex: 1; min-width: 0;">
          <div class="prep-titulo">
            ${safe(f.codigo)} — ${safe(f.nombre)} ${badgePropia} ${isNA ? '<span class="badge-na">N/A - Sin Fórmula</span>' : ''}
          </div>
          <div class="prep-sub">
            <span class="badge-base">BASE: ${safe(f.base_color)}</span>
            <span>| Línea: ${safe(f.tipo_pintura)}</span>
            <span>| Marca: <b>${safe(f.marca || 'N/A')}</b></span>
            <span>| RGB: <b>${tono.esReal ? "" : "≈ "}#${tono.hex}</b></span>
            <span>| Pág: <b>${safe(typeof textoPaginaFormula === 'function' ? textoPaginaFormula(f) : (f.pagina || 'N/A'))}</b></span>
          </div>${infoPropia}
        </div>
      </div>
      
      ${!isNA ? `
      <div class="prep-opciones">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:8px;">
          <label style="display:flex; align-items:center; gap:6px; cursor:pointer;">
            <input type="checkbox" id="chk-exacto-${i}" onchange="recalcularActual(${i}, '')"> Mostrar fracciones exactas (1/256, 1/512)
          </label>
          <label style="display:flex; align-items:center; gap:6px; font-size:0.85rem;">
            ⚙️ Máquina:
            <select id="sel-maquina-${i}" onchange="recalcularActual(${i}, '')" style="padding:4px 8px; font-size:0.82rem; border-radius:6px; background:var(--bg-card); color:var(--txt);">
              <option value="64" ${divisionTinta(f) === 32 ? '' : 'selected'}>1/64</option>
              <option value="32" ${divisionTinta(f) === 32 ? 'selected' : ''}>1/32</option>
            </select>
          </label>
        </div>
        <div class="prep-botones">
          ${!f.compartidaDe && (f.agregadaAdmin ? esAdminActual() : f.esPropia && puedeAjustar("editar")) ?
            `<button class="btn secundario" onclick="editarDesdePreparar(${i})">✏️ Editar fórmula</button>` : ""}
          ${f.cambios?.length ? `<button class="btn secundario" onclick="verCambiosFormula(window.DATABASE_SW.indexOf(window.busquedaActual[${i}]))">Ver cambios</button>` : ""}
          <button class="btn secundario" data-favorita="${i}" onclick="alternarFavorita(${i},this)">${textoFavorita(f)}</button>
          ${sug ? `<button class="btn exito" onclick="aplicarSugerenciaPreparar(${i})" title="Carga solos el tamaño, producto, cliente y máquina con los que se guardó">⚡ Preparar (${safe(sugTxt)})</button>` : ''}
          <button class="btn secundario"${estiloSug('LITRO')} onclick="verFormulaPreparar(${i}, 'LITRO', 1, '')">🧪 Litro</button>
          <button class="btn secundario"${estiloSug('GALON')} onclick="verFormulaPreparar(${i}, 'GALON', 4, '')">🥫 Galón</button>
          <button class="btn secundario"${estiloSug('CUBETA')} onclick="verFormulaPreparar(${i}, 'CUBETA', 19, '')">🪣 Cubeta</button>
          <button class="btn secundario"${estiloSug('CUSTOM')} onclick="verFormulaCustom(${i}, '')">➕ Otro...</button>
        </div>
      </div>` : ''}

      <div class="prep-detalle" id="detalle-${i}">
        <div class="prep-detalle-header">
          <h4 style="margin: 0; color: var(--primario);">🎨 Fórmula a preparar</h4>
          <span class="small-note">Revisa el tono estimado y la dosificación de tintas</span>
        </div>
        <div class="prep-formula-txt" id="formula-txt-${i}"></div>
        
        <div class="fila">
          <input type="hidden" id="prod-${i}" value="${safe(document.getElementById('prepProducto')?.value || '')}">
          <label style="flex: 1.2;">👥 Cliente:
            <input type="text" id="cliente-${i}" list="listaClientesDatalist" placeholder="Selecciona o escribe cliente...">
          </label>
          <label style="flex: 1;">Comentarios:
            <input type="text" id="com-${i}" placeholder="Opcional">
          </label>
          
          <label style="flex: 0.8;">👤 Operador:
            <input type="text" id="operador-${i}" class="campo-operador" readonly tabindex="-1" value="${typeof textoOperadorVisible === "function" ? textoOperadorVisible() : ""}" title="Se registra con tu usuario" style="font-weight: bold; text-transform: uppercase;">
          </label>
        </div>
        
        <div style="display: flex; gap: 18px; flex-wrap: wrap; margin-bottom: 12px; font-size: 0.88rem;">
          <label style="display: flex; align-items: center; gap: 8px; cursor: pointer;">
            <input type="checkbox" id="chk-formula-${i}" checked> 📋 Incluir fórmula en etiqueta DYMO
          </label>
          <label style="display: flex; align-items: center; gap: 8px; cursor: pointer;">
            <input type="checkbox" id="chk-cliente-${i}" checked> 👤 Imprimir nombre de cliente en etiqueta
          </label>
        </div>
        <button class="btn exito" onclick="prepararEImprimir(${i}, '')">🏷️ Ver Etiqueta y Fórmula</button>
      </div>
    </div>
  `;
}

function bindEventosPreparar(res) {
  // Los campos de Producto y Operador ahora usan autocompletado nativo con datalist
}

function recalcularActual(index, prefix = "") {
  if (window.prepTemporal && window.prepTemporal.index === index && (window.prepTemporal.prefix || "") === prefix) {
    verFormulaPreparar(index, window.prepTemporal.unidad, window.prepTemporal.cap, prefix);
  }
}

function verFormulaPreparar(index, unidad, cap, prefix = "") {
  const fuenteDatos = prefix === "em-" ? window.busquedaEmerald : window.busquedaActual;
  const f = fuenteDatos[index];
  if (!f) return;

  const cols = Array.isArray(f.colorantes) ? f.colorantes : [];
  if (unidad === 'LITRO' && cols.length > 0 && cols.every(c => c.oz_litro === 0)) {
    alert("⚠️ Esta fórmula no tiene cantidades registradas para 1 LT.\n\nPor favor, usa la pestaña 'Convertidor' seleccionando Galón como origen y Litro como destino.");
    return;
  }

  window.prepTemporal = { index, unidad, cap, prefix };
  const maquina = parseInt(document.getElementById(`sel-maquina-${prefix}${index}`)?.value || divisionTinta(f), 10);
  const exacto = document.getElementById(`chk-exacto-${prefix}${index}`)?.checked || false;

  let textoTamano = "GALÓN (4 LT)";
  if (unidad === 'LITRO') textoTamano = "1 LT";
  else if (unidad === 'CUBETA') textoTamano = "CUBETA (19 LT)";
  else if (unidad === 'CUSTOM') textoTamano = cap + " LT";

  const tono = obtenerTonoEstimado(f);
  const estilo = calcularEstilosTono(tono.hex);

  let htmlTexto = `
    <div class="formula-tone-banner" style="background: #${estilo.hex}; color: ${estilo.textColor}; border: 2px solid ${estilo.cardBorder}; box-shadow: ${estilo.shadow};">
      <div class="tone-header-meta">
        <div class="tone-swatch-badge" style="background: ${estilo.badgeBg}; border: 1px solid ${estilo.badgeBorder}; color: ${estilo.textColor};">
          <span class="tone-circle-swatch" style="background: #${estilo.hex}; border: 2px solid ${estilo.textColor};"></span>
          <span class="tone-name"><strong>${safe(f.codigo)}</strong> — ${safe(f.nombre)}</span>
        </div>
        <div class="tone-hex-chip" style="background: ${estilo.badgeBg}; border: 1px solid ${estilo.badgeBorder}; color: ${estilo.textColor};">
          <span>🎨 ${tono.esReal ? 'Tono cargado: #' + tono.hex : 'Tono estimado (' + tono.etiqueta + ')'}</span>
        </div>
      </div>

      <div class="formula-header" style="background: transparent; border: none; margin-bottom: 0; box-shadow: none;">
        <div class="header-item" style="border-color: ${estilo.dividerColor};">
          <div class="header-label" style="color: ${estilo.labelColor};">Línea</div>
          <div class="header-value" style="color: ${estilo.textColor};">${safe(String(f.tipo_pintura || f.linea || 'BASE AGUA').replace('BASE ', ''))}</div>
        </div>
        <div class="header-item" style="border-color: ${estilo.dividerColor};">
          <div class="header-label" style="color: ${estilo.labelColor};">Tamaño</div>
          <div class="header-value" style="color: ${estilo.highlight}; font-size: 1.35rem; font-weight: 900; letter-spacing: -0.02em;">${safe(textoTamano)}</div>
        </div>
        <div class="header-item">
          <div class="header-label" style="color: ${estilo.labelColor};">Base</div>
          <div class="header-value" style="color: ${estilo.textColor};">${safe(f.base_color || f.base || 'EXTRA WHITE')}</div>
        </div>
      </div>
    </div>
  `;

  cols.forEach(c => {
    let oz = 0;
    if (unidad === 'LITRO') oz = c.oz_litro;
    else if (unidad === 'CUBETA') oz = ozCubeta(f, c);
    else if (unidad === 'CUSTOM') oz = (c.oz_galon / 4) * cap;
    else oz = c.oz_galon;

    const total128 = oz * 128;
    if (total128 > 0.1) {
      const cantidadFormateada = exacto ? formatearOZExacto(total128) : formatearOZConMaquina(total128, maquina, false);
      const tStyle = obtenerEstiloTinta(c.tinta);

      htmlTexto += `
        <div class="formula-item" style="background: ${tStyle.bg}; color: ${tStyle.text}; border: 1px solid ${tStyle.border}; border-left: 6px solid ${tStyle.barra || tStyle.dot};">
          <div class="formula-tinta-wrap">
            <span class="tint-color-dot" style="background: ${tStyle.dot};${tStyle.aro ? ' border-color: ' + tStyle.aro + ';' : ''}"></span>
            <span class="formula-tinta" style="color: ${tStyle.text};">${safe(c.tinta)}</span>
          </div>
          <span class="formula-cantidad" style="color: ${tStyle.text};">${safe(cantidadFormateada)}</span>
        </div>
      `;
    }
  });

  const txtBox = document.getElementById(`formula-txt-${prefix}${index}`);
  const detalleBox = document.getElementById(`detalle-${prefix}${index}`);
  if (txtBox) txtBox.innerHTML = htmlTexto;
  if (detalleBox) detalleBox.classList.add("activo");
}

function verFormulaCustom(index, prefix = "") {
  const tam = prompt("Escribe la cantidad en Litros (Ej. 2.5):", "2.5");
  if (!tam || isNaN(Number(tam)) || Number(tam) <= 0) return;
  verFormulaPreparar(index, 'CUSTOM', Number(tam), prefix);
}

async function prepararEImprimir(index, prefix = "") {
  if (!window.prepTemporal || window.prepTemporal.index !== index || (window.prepTemporal.prefix || "") !== prefix) {
    return alert("Selecciona un tamaño de presentación primero.");
  }

  const fuenteDatos = prefix === "em-" ? window.busquedaEmerald : window.busquedaActual;
  const f = fuenteDatos[index];
  if (!f) return;

  // En Preparar el producto se elige arriba del buscador; en Emerald sigue en su tarjeta
  const productoArriba = prefix ? "" : (document.getElementById("prepProducto")?.value.trim().toUpperCase() || "");
  const producto = productoArriba || document.getElementById(`prod-${prefix}${index}`)?.value.trim().toUpperCase();
  if (!producto) {
    const campo = document.getElementById("prepProducto");
    if (!prefix && campo) { window.scrollTo({ top: 0, behavior: "smooth" }); setTimeout(() => campo.focus(), 400); }
    return alert("Selecciona o escribe un producto (campo 🎨 Producto, arriba del buscador).");
  }

  // Quién prepara: usuario conectado, o "¿Quién eres?" + PIN en la PC TIENDA
  const operador = typeof obtenerOperador === "function" ? await obtenerOperador() : null;
  if (!operador) return;

  const comentarios = document.getElementById(`com-${prefix}${index}`)?.value.trim() || "";
  let cliente = document.getElementById(`cliente-${prefix}${index}`)?.value.trim() || "";
  const incluirFormula = document.getElementById(`chk-formula-${prefix}${index}`)?.checked ?? true;
  const imprimirCliente = document.getElementById(`chk-cliente-${prefix}${index}`)?.checked ?? true;
  const exacto = document.getElementById(`chk-exacto-${prefix}${index}`)?.checked || false;
  const maquina = parseInt(document.getElementById(`sel-maquina-${prefix}${index}`)?.value || divisionTinta(f), 10);

  // Si el cliente no existe en el directorio, registrarlo automáticamente (y ligarlo por número único)
  const cliObj = registrarClienteSiNuevo(cliente, "Registrado al preparar fórmula");
  if (cliObj) cliente = cliObj.nombre;

  let textoFormula = "";
  (f.colorantes || []).forEach(c => {
    let oz = 0;
    if (window.prepTemporal.unidad === 'LITRO') oz = c.oz_litro;
    else if (window.prepTemporal.unidad === 'CUBETA') oz = ozCubeta(f, c);
    else if (window.prepTemporal.unidad === 'CUSTOM') oz = (c.oz_galon / 4) * window.prepTemporal.cap;
    else oz = c.oz_galon;

    const total128 = oz * 128;
    if (total128 > 0.1) {
      textoFormula += c.tinta + " = " + (exacto ? formatearOZExacto(total128) : formatearOZConMaquina(total128, maquina, false)) + " | ";
    }
  });
  if (!textoFormula && f.formula) textoFormula = f.formula;
  textoFormula = textoFormula.replace(/ \| $/, '');

  const contStr = await siguienteFolio();
  const ahora = new Date();
  const esEmerald = prefix === "em-" && window.emeraldContexto !== null;

  window.etiquetaTemporal = {
    contador: contStr,
    fecha: ahora.toLocaleDateString('es-ES', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }) + " " + ahora.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }),
    codigo: esEmerald ? window.emeraldContexto.codigoEmerald : f.codigo,
    nombre: esEmerald ? window.emeraldContexto.nombreEmerald : f.nombre,
    producto: producto,
    base: f.base_color,
    tamano: window.prepTemporal.cap + " LT",
    cliente: cliente,
    clienteId: cliObj ? cliObj.id : "",
    imprimirCliente: imprimirCliente,
    comentarios: comentarios,
    formula: textoFormula,
    imprimirFormula: incluirFormula,
    tipo: "preparacion",
    marca: f.marca || "SHERWIN WILLIAMS",
    formulaId: f.id || "", tipo_pintura: f.tipo_pintura || f.linea || "", maquina,
    esEmerald: esEmerald,
    codigoSnap: esEmerald ? f.codigo : null,
    nombreSnap: esEmerald ? f.nombre : null,
    timestamp: ahora.getTime(),
    usuario: operador
  };

  const elProd = document.getElementById("lblProducto");
  const elFecha = document.getElementById("lblFecha");
  const elCodigo = document.getElementById("lblCodigoColor");
  const elCom = document.getElementById("lblComentarios");
  const elCont = document.getElementById("lblContador");
  const elFormula = document.getElementById("lblFormula");

  if (elProd) elProd.textContent = producto;
  if (elFecha) elFecha.textContent = window.etiquetaTemporal.fecha;
  if (elCont) elCont.textContent = contStr;

  const obsPartes = [];
  if (imprimirCliente && cliente) obsPartes.push(`CLIENTE: ${cliente}`);
  if (comentarios) obsPartes.push(comentarios);
  const textoObsFinal = obsPartes.join(" | ");

  if (esEmerald) {
    if (elCodigo) elCodigo.textContent = window.emeraldContexto.codigoEmerald + " (EMERALD) → " + f.codigo + " " + f.nombre.toUpperCase();
    if (elCom) elCom.textContent = "EMERALD: " + window.emeraldContexto.nombreEmerald + (textoObsFinal ? " | " + textoObsFinal : "");
  } else {
    if (elCodigo) elCodigo.textContent = f.codigo + " " + f.nombre.toUpperCase();
    if (elCom) elCom.textContent = textoObsFinal ? textoObsFinal : "";
  }

  if (elFormula) {
    if (incluirFormula && textoFormula) {
      elFormula.textContent = textoFormula;
      elFormula.style.display = "block";
    } else {
      elFormula.style.display = "none";
    }
  }

  etqAbrirVista();
}

/* ==================== CONVERTIDOR ==================== */

let conversionVigente = "";
function firmaConversion() {
  return JSON.stringify(["capOrigen","capDestino","capOrigenCustom","capDestinoCustom","entradaConv","maquinaConv","convExacto","convMostrarML"].map(id => {
    const campo = document.getElementById(id);
    return campo.type === "checkbox" ? campo.checked : campo.value;
  }));
}
function invalidarConversion() {
  conversionVigente = "";
  document.getElementById("panelDatosEtiquetaConv").style.display = "none";
  document.getElementById("salidaConv").textContent = "";
  let mostrar = false;
  for (const id of ["capOrigen","capDestino"]) {
    const otro = document.getElementById(id).value === "custom";
    document.getElementById(id+"Custom").parentElement.hidden = !otro;
    mostrar ||= otro;
  }
  document.getElementById("customCapFila").classList.toggle("oculto", !mostrar);
}
for (const id of ["capOrigen","capDestino","capOrigenCustom","capDestinoCustom","entradaConv","maquinaConv","convExacto","convMostrarML"]) {
  document.getElementById(id).addEventListener("input", invalidarConversion);
}
function ejecutarConversion() {
  invalidarConversion();
  const capOrigenEl = document.getElementById("capOrigen");
  const capDestinoEl = document.getElementById("capDestino");
  const capOrigen = capOrigenEl.value === "custom" ? Number(document.getElementById("capOrigenCustom").value) : Number(capOrigenEl.value);
  const capDestino = capDestinoEl.value === "custom" ? Number(document.getElementById("capDestinoCustom").value) : Number(capDestinoEl.value);
  const maquina = Number(document.getElementById("maquinaConv").value);
  const esExacto = document.getElementById("convExacto").checked;
  const mostrarML = document.getElementById("convMostrarML").checked;
  const texto = (document.getElementById("entradaConv").value || "").trim();

  if (![capOrigen,capDestino].every(n => Number.isFinite(n) && n > 0)) return alert("Indica capacidades positivas en litros.");
  const destino = document.getElementById("convTamano");
  destino.replaceChildren(new Option(capDestino + " LT", String(capDestino)));
  destino.disabled = true;

  const salidaConv = document.getElementById("salidaConv");
  if (!texto) {
    if (salidaConv) salidaConv.textContent = "(escribe algo primero)";
    return;
  }

  const out = [];
  texto.split("\n").filter(l => l.trim()).forEach(linea => {
    const partes = linea.split(/[|=]/);
    if (partes.length < 2 || !partes[0].trim()) { out.push("ERROR: " + linea); return; }
    const tinta = partes[0].trim();
    const cant = partes.slice(1).join("=").trim();
    const total128 = parsearCantidad(cant);
    if (!Number.isFinite(total128) || total128 <= 0) {
      out.push(tinta + " = ERROR");
      return;
    }

    const conv = (total128 / capOrigen) * capDestino;
    let textoFinal = tinta + " = " + formatearOZConMaquina(conv, maquina, esExacto);
    if (mostrarML) textoFinal += "   (" + formatearML(conv) + ")";
    out.push(textoFinal);
  });

  if (salidaConv) salidaConv.textContent = out.join("\n") || "(vacío)";

  const panelDatos = document.getElementById("panelDatosEtiquetaConv");
  if (panelDatos && out.length > 0 && !out.some(l => l.includes("ERROR"))) {
    conversionVigente = firmaConversion();
    panelDatos.style.display = "block";
  }
}

function cargarFormulaSW(unidad, index) {
  const formula = window.busquedaActual[index];
  if (!formula) return;
  const maquinaFormula = 64;
  const maquinaInput = document.getElementById("maquinaConv");
  if (maquinaInput) maquinaInput.value = maquinaFormula;

  const lineas = [];
  (formula.colorantes || []).forEach(c => {
    let oz = 0;
    if (unidad === 'LITRO') oz = c.oz_litro;
    else if (unidad === 'CUBETA') oz = ozCubeta(formula, c);
    else oz = c.oz_galon;

    const total128 = oz * 128;
    if (Math.round(total128 * 4) > 0) {
      lineas.push(c.tinta + " = " + formatearOZConMaquina(total128, maquinaFormula, document.getElementById("convExacto")?.checked));
    }
  });

  const entradaConv = document.getElementById("entradaConv");
  if (entradaConv) entradaConv.value = lineas.join("\n");

  const capSelect = document.getElementById("capOrigen");
  if (capSelect) {
    if (unidad === 'LITRO') capSelect.value = "1";
    if (unidad === 'GALON') capSelect.value = "4";
    if (unidad === 'CUBETA') capSelect.value = "19";
  }

  cambiarTab('tab-conv', document.querySelector('[data-target="tab-conv"]'));

  const inCodigo = document.getElementById("convCodigo");
  if (inCodigo) {
    inCodigo.value = formula.codigo;
    document.getElementById("convNombre").value = formula.nombre;
    document.getElementById("convMarca").value = formula.marca || "SHERWIN WILLIAMS";
    document.getElementById("convBase").value = formula.tipo_pintura === "BASE SOLVENTE" ? "BASE SOLVENTE" : "BASE AGUA";
  }
  ejecutarConversion();
}

async function generarEtiquetaDirectoDesdeConversor() {
  const codigo = document.getElementById("convCodigo").value.trim().toUpperCase() || "SIN-CODIGO";
  const nombre = document.getElementById("convNombre").value.trim().toUpperCase() || "SIN-NOMBRE";
  const marca = document.getElementById("convMarca").value;
  const base = document.getElementById("convBase").value;
  const productoSel = document.getElementById("convProducto")?.value.trim().toUpperCase() || "";
  if (conversionVigente !== firmaConversion()) return alert("Vuelve a convertir antes de continuar.");
  const tamano = parseFloat(document.getElementById("convTamano").value);
  const comentarios = document.getElementById("convComentarios").value.trim();
  const textoFormula = document.getElementById("salidaConv").textContent.trim();

  if (!textoFormula || textoFormula === "(Escribe las tintas arriba)" || textoFormula === "(vacío)" || textoFormula.includes("ERROR")) {
    return alert("⚠️ Primero ejecuta una conversión válida con el botón 🔄 Convertir.");
  }

  const producto = productoSel;
  if (!producto) return alert("Selecciona o escribe un producto.");

  // Quién prepara: usuario conectado, o "¿Quién eres?" + PIN en la PC TIENDA
  const operador = typeof obtenerOperador === "function" ? await obtenerOperador() : null;
  if (!operador) return;

  const tamanoTexto = tamano === 1 ? "1 LT" : tamano === 4 ? "GALÓN (4 LT)" : tamano === 19 ? "CUBETA (19 LT)" : tamano + " LT";

  const contStr = await siguienteFolio();
  const ahora = new Date();
  const formulaLinea = textoFormula.split("\n").filter(l => l.trim()).join(" | ");

  window.etiquetaTemporal = {
    contador: contStr,
    fecha: ahora.toLocaleDateString('es-ES', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }) + " " + ahora.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }),
    codigo: codigo,
    nombre: nombre,
    marca: marca,
    producto: producto,
    base: base,
    tamano: tamanoTexto,
    comentarios: comentarios,
    formula: formulaLinea,
    imprimirFormula: true,
    tipo: "conversion",
    timestamp: ahora.getTime(),
    usuario: operador
  };

  const elProd = document.getElementById("lblProducto");
  const elFecha = document.getElementById("lblFecha");
  const elCodigo = document.getElementById("lblCodigoColor");
  const elCont = document.getElementById("lblContador");
  const elCom = document.getElementById("lblComentarios");
  const elFormula = document.getElementById("lblFormula");

  if (elProd) elProd.textContent = window.etiquetaTemporal.producto;
  if (elFecha) elFecha.textContent = window.etiquetaTemporal.fecha;
  if (elCodigo) elCodigo.textContent = window.etiquetaTemporal.codigo + " " + window.etiquetaTemporal.nombre.toUpperCase();
  if (elCont) elCont.textContent = contStr;
  if (elCom) elCom.textContent = window.etiquetaTemporal.comentarios ? "Obs: " + window.etiquetaTemporal.comentarios : "";

  if (elFormula) {
    elFormula.textContent = window.etiquetaTemporal.formula;
    elFormula.style.display = "block";
  }

  etqAbrirVista();
}

function guardarEnHistorialConv() {
  const codigo = document.getElementById("convCodigo").value.trim().toUpperCase() || "SIN-CODIGO";
  const nombre = document.getElementById("convNombre").value.trim().toUpperCase() || "SIN-NOMBRE";
  const marca = document.getElementById("convMarca").value;
  const base = document.getElementById("convBase").value;
  const producto = document.getElementById("convProducto")?.value.trim().toUpperCase() || "SIN PRODUCTO";
  if (conversionVigente !== firmaConversion()) return alert("Vuelve a convertir antes de continuar.");
  const tamano = parseFloat(document.getElementById("convTamano").value);
  const comentarios = document.getElementById("convComentarios").value.trim();
  const textoFormula = document.getElementById("salidaConv").textContent.trim();

  if (!textoFormula || textoFormula === "(Escribe las tintas arriba)" || textoFormula === "(vacío)") {
    return alert("⚠️ Primero ejecuta una conversión válida.");
  }
  if (textoFormula.includes("ERROR")) {
    return alert("⚠️ La fórmula contiene errores. Corrige las cantidades.");
  }

  const tamanoTexto = tamano === 1 ? "1 LT" : tamano === 4 ? "GALÓN (4 LT)" : tamano === 19 ? "CUBETA (19 LT)" : tamano + " LT";
  const ahora = new Date();
  const fechaTexto = ahora.toLocaleDateString('es-ES', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })
    + " " + ahora.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });

  const registro = {
    contador: "CONV-" + String(ahora.getTime()).slice(-6),
    fecha: fechaTexto,
    codigo: codigo,
    nombre: nombre,
    marca: marca,
    producto: producto,
    base: base,
    tamano: tamanoTexto,
    comentarios: comentarios,
    formula: textoFormula.split("\n").filter(l => l.trim()).join(" | "),
    cantidad: 0,
    tipo: "conversion",
    timestamp: ahora.getTime()
  };

  insertarTicketUnico(registro);
  guardarEnStorage("fc_hist_prep", window.HISTORIAL_PREP);

  inicializarFiltrosHistorial();
  aplicarFiltrosHistorial();
  actualizarDashboard();
  mostrarToast("✅ Conversión guardada en el historial");
}

/* ==================== COMPARADOR ==================== */

function llenarDatalistComparar() {
  const dl = document.getElementById("listaFormulas");
  if (!dl) return;
  dl.innerHTML = "";

  const opcionesAgregadas = new Set();
  (window.DATABASE_SW || []).forEach(f => {
    if (!f || !f.codigo) return;
    const tipo = f.tipo_pintura || f.linea || 'BASE AGUA';
    const tipoLimpio = String(tipo).replace('BASE ', '');
    const baseColor = f.base_color || f.base || 'EXTRA WHITE';
    const keyUnica = `${f.codigo}-${baseColor}-${tipo}-${f.marca}`;

    if (!opcionesAgregadas.has(keyUnica)) {
      opcionesAgregadas.add(keyUnica);
      const opt = document.createElement("option");
      opt.value = `${f.codigo} - ${baseColor} - ${tipoLimpio} - ${f.marca || "SHERWIN WILLIAMS"}`;
      opt.label = f.nombre || f.codigo;
      dl.appendChild(opt);
    }
  });
}

function buscarFormulaPorTexto(query, filtroBase = 'TODAS', filtroMarca = 'TODAS') {
  const parts = String(query).split(/\s+-\s+/).map(x => x.trim()).filter(Boolean);
  const q = parts[0] || String(query);
  const qBase = parts[1] || '';
  if (parts.length >= 3) {
    const exactas = window.DATABASE_SW.filter(f =>
      normalizar(f.codigo) === normalizar(q) &&
      normalizar(f.base_color || f.base || 'EXTRA WHITE') === normalizar(qBase) &&
      normalizar(String(f.tipo_pintura || f.linea || 'BASE AGUA').replace('BASE ', '')) === normalizar(parts[2]) &&
      (!parts[3] || normalizar(f.marca || 'SHERWIN WILLIAMS') === normalizar(parts[3])) &&
      (filtroBase === 'TODAS' || f.tipo_pintura === filtroBase) &&
      (filtroMarca === 'TODAS' || (f.marca || 'SHERWIN WILLIAMS') === filtroMarca));
    return exactas.length === 1 ? exactas[0] : null;
  }

  return (window.DATABASE_SW || [])
    .map(f => ({ f, score: coincidenciaTexto(f, q) }))
    .filter(x => x.score > 0)
    .filter(x => (!qBase || normalizar(x.f.base_color).includes(normalizar(qBase))) &&
      (filtroBase === 'TODAS' || x.f.tipo_pintura === filtroBase) &&
      (filtroMarca === 'TODAS' || (x.f.marca || 'SHERWIN WILLIAMS') === filtroMarca)
    )
    .sort((a, b) => b.score - a.score)[0]?.f || null;
}


/* ==================== BUSCAR FÓRMULAS PARECIDAS (Comparar) ==================== */
window._compMapa = new Map();

/** Si el campo se llenó desde "Parecidas", devuelve esa fórmula exacta (sin adivinar por texto) */
function _formulaDeCampoComparar(inp) {
  if (inp.dataset.fk && inp.dataset.fv === inp.value.trim().toUpperCase()) return window._compMapa.get(inp.dataset.fk) || null;
  return null;
}

function _textoCampoFormula(f) {
  const linea = String(f.tipo_pintura || f.linea || 'BASE AGUA').replace('BASE ', '');
  return `${f.codigo} - ${f.base_color || f.base || 'EXTRA WHITE'} - ${linea}`.toUpperCase();
}

function _ponerFormulaEnCampo(inp, f, clave) {
  window._compMapa.set(clave, f);
  inp.value = _textoCampoFormula(f);
  inp.dataset.fk = clave;
  inp.dataset.fv = inp.value.trim().toUpperCase();
}

// Receta como { tinta: oz por galón }
function _recetaPorGalon(f) {
  const r = {};
  (f.colorantes || []).forEach(c => {
    const oz = Number(c.oz_galon) || (Number(c.oz_litro) * 4) || (Number(c.oz_cubeta) / 5) || 0;
    if (!(oz > 0)) return;
    const k = normalizar(String(c.tinta || '').split('(')[0]);
    r[k] = (r[k] || 0) + oz;
  });
  return r;
}

// Parecido de recetas (0 a 1): qué parte de las tintas coincide (Bray-Curtis)
function _parecidoRecetas(a, b) {
  let minSum = 0, total = 0;
  new Set([...Object.keys(a), ...Object.keys(b)]).forEach(k => {
    const x = a[k] || 0, y = b[k] || 0;
    minSum += Math.min(x, y); total += x + y;
  });
  return total > 0 ? (2 * minSum) / total : 0;
}

function buscarParecidas() {
  const cont = document.getElementById('parecidasResultado');
  const inp = document.querySelector('#inputsComparacion .comp-codigo');
  if (!cont || !inp) return;
  const q = inp.value.trim().toUpperCase();
  if (!q) return alert('Escribe o elige arriba la fórmula de referencia (Fórmula 1) para buscar parecidas.');
  const filtroBase = document.getElementById('compFiltroBase').value;
  const filtroMarca = document.getElementById('compFiltroMarca').value;
  const ref = _formulaDeCampoComparar(inp) || buscarFormulaPorTexto(q, filtroBase, filtroMarca);
  if (!ref) { cont.innerHTML = '<p style="color:var(--alerta);">No encontré esa fórmula. Verifica el código o nombre.</p>'; return; }
  if (!(ref.colorantes || []).length) { cont.innerHTML = '<p style="color:var(--alerta);">Esa fórmula no tiene tintas, no se puede buscar parecidas.</p>'; return; }

  const labRef = rgbLab(obtenerTonoEstimado(ref).hex);
  const recRef = _recetaPorGalon(ref);
  const resultados = [];
  (window.DATABASE_SW || []).forEach(f => {
    if (!f || f === ref || !(f.colorantes || []).length) return;
    const lab = rgbLab(obtenerTonoEstimado(f).hex);
    if (!lab || !labRef) return;
    const dE = Math.sqrt((labRef.L - lab.L) ** 2 + (labRef.a - lab.a) ** 2 + (labRef.b - lab.b) ** 2);
    const pColor = Math.max(0, 1 - dE / 30);
    const pTintas = _parecidoRecetas(recRef, _recetaPorGalon(f));
    resultados.push({ f, dE, pColor, pTintas, total: 0.6 * pColor + 0.4 * pTintas });
  });
  resultados.sort((a, b) => b.total - a.total);
  const top = resultados.slice(0, 10);
  window._parecidas = { ref, top };

  const tonoRef = obtenerTonoEstimado(ref);
  let html = `<h4 style="color:var(--primario); margin: 18px 0 8px;">🔍 Las 10 más parecidas a <b>${safe(ref.codigo)} — ${safe(ref.nombre || '')}</b></h4>
    <p class="small-note" style="margin-top:0;">Se buscó en las ${(window.DATABASE_SW || []).length.toLocaleString()} fórmulas (todas las marcas y bases). El % combina el color (60%) y las tintas que lleva (40%).</p>`;
  html += top.map((r, i) => {
    const tono = obtenerTonoEstimado(r.f);
    const pct = Math.round(r.total * 100);
    const linea = String(r.f.tipo_pintura || '').replace('BASE ', '');
    return `<div class="parecida-card">
      <div class="parecida-color" style="background:#${safe(tono.hex)};" title="${safe(tono.etiqueta)}"></div>
      <div class="parecida-info">
        <div class="parecida-titulo"><b>${safe(r.f.codigo)}</b> — ${safe(r.f.nombre || '')}</div>
        <div class="parecida-sub">${safe(r.f.marca || 'SHERWIN WILLIAMS')} · ${safe(linea)} · ${safe(r.f.base_color || '')}</div>
        <div class="parecida-chips"><span>🎨 Color ${Math.round(r.pColor * 100)}%</span><span>🧪 Tintas ${Math.round(r.pTintas * 100)}%</span></div>
      </div>
      <div class="parecida-pct">${pct}%</div>
      <button type="button" class="btn secundario btn-sm" onclick="compararConParecida(${i})">⚖️ Comparar</button>
    </div>`;
  }).join('');
  cont.innerHTML = html;
  cont.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function compararConParecida(i) {
  const d = window._parecidas;
  if (!d || !d.top[i]) return;
  const inputs = document.querySelectorAll('#inputsComparacion .comp-codigo');
  if (inputs.length < 2) return;
  _ponerFormulaEnCampo(inputs[0], d.ref, 'ref');
  _ponerFormulaEnCampo(inputs[1], d.top[i].f, 'par' + i);
  hacerComparacion();
  const res = document.getElementById('comparativaResultado');
  if (res) res.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function agregarCampoComparacion() {
  const actuales = document.querySelectorAll("#inputsComparacion .input-comp").length;
  if (actuales >= 6) return alert("Máximo 6 fórmulas para comparar.");

  const cont = document.getElementById("inputsComparacion");
  const div = document.createElement("div");
  div.className = "fila input-comp";
  div.id = "comp-row-new-" + Date.now();
  div.innerHTML = `
    <label style="flex: 1;">Fórmula adicional:
      <div style="display: flex; gap: 10px;">
        <input type="text" class="comp-codigo" list="listaFormulas" placeholder="Código o Nombre" style="flex: 1;">
        <button class="btn peligro" style="padding: 10px;" onclick="quitarCampoComparacion('${div.id}')" title="Quitar">✕</button>
      </div>
    </label>
  `;
  cont.appendChild(div);
}

function quitarCampoComparacion(id) {
  const row = document.getElementById(id);
  if (row) row.remove();
}

// Solo para comparar. No quitar códigos desconocidos ni unir familias de tintas.
const nombresComparacion = new Map();
for (const [nombre, codigo] of [
  ["Ocre","Y3"], ["Café","N1"], ["Negro","B1"], ["Amarillo","Y1"],
  ["Rojo Nuevo","R4"], ["Verde Nuevo","G2"], ["Blanco","W1"],
  ["Azul","L1"], ["Rojo Óxido","R2"], ["Magenta","R3"]
]) {
  const etiqueta = nombre + " (" + codigo + ")";
  const base = nombre.toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"");
  for (const alias of [base, codigo, base+" "+codigo, base+" ("+codigo+")"]) {
    nombresComparacion.set(alias, etiqueta);
  }
}

function dosisComparacion(f, tamano) {
  const dosis = new Map();
  for (const c of f.colorantes || []) {
    const texto = String(c.tinta || "").normalize("NFD").replace(/[\u0300-\u036f]/g,"")
      .trim().toUpperCase().replace(/\s+/g," ").replace(/\s*\(\s*/g," (").replace(/\s*\)/g,")");
    const tinta = nombresComparacion.get(texto) || texto;
    const oz = tamano === 1 ? c.oz_litro : tamano === 19 ? ozCubeta(f,c) : c.oz_galon;
    dosis.set(tinta, (dosis.get(tinta) || 0) + Number(oz || 0) * 128);
  }
  return dosis;
}

function hacerComparacion() {
  llenarDatalistComparar();
  const inputs = document.querySelectorAll(".comp-codigo");
  const filtroBase = document.getElementById("compFiltroBase").value;
  const filtroMarca = document.getElementById("compFiltroMarca").value;
  const tamano = parseFloat(document.getElementById("compTamano").value);
  const textoTamano = tamano === 1 ? "1 LT" : tamano === 4 ? "Galón (4 LT)" : "Cubeta (19 LT)";

  const llenos = Array.from(inputs).filter(i => i.value.trim());
  if (llenos.length < 2) return alert("Escribe al menos 2 fórmulas para comparar.");

  const formulas = [];
  llenos.forEach(inp => {
    const f = _formulaDeCampoComparar(inp) || buscarFormulaPorTexto(inp.value.trim().toUpperCase(), filtroBase, filtroMarca);
    if (f) formulas.push(f);
  });

  const cont = document.getElementById("comparativaResultado");
  const contDif = document.getElementById("diferenciasResultado");
  if (cont) cont.innerHTML = "";
  if (contDif) contDif.innerHTML = "";

  if (formulas.length !== llenos.length) {
    if (cont) cont.innerHTML = `<p style="color:var(--alerta); grid-column: 1/-1;">No se encontraron suficientes fórmulas. Verifica los códigos o nombres.</p>`;
    return;
  }

  let alertasGlobales = "";
  const tipoRef = formulas[0].tipo_pintura;
  const baseRef = formulas[0].base_color;

  formulas.forEach(f => {
    if (f.tipo_pintura !== tipoRef) {
      alertasGlobales += `<div style="color:var(--alerta); font-weight:bold; margin-bottom:5px;">⚠️ ¡CUIDADO! Estás comparando ${tipoRef} con ${f.tipo_pintura} (${f.codigo}). No se pueden mezclar.</div>`;
    }
    if (f.base_color !== baseRef) {
      alertasGlobales += `<div style="color:var(--advertencia); font-weight:bold; margin-bottom:5px;">⚠️ La base es diferente: ${baseRef} vs ${f.base_color} (${f.codigo}).</div>`;
    }
  });

  const dosis = formulas.map(f => dosisComparacion(f, tamano));
  formulas.forEach((f, i) => {
    let tintasHTML = "";
    for (const [tinta, total128] of dosis[i]) {
      if (Math.round(total128 * 4) > 0) {
        tintasHTML += `
          <div class="tinta-row">
            <span style="color: var(--primario); font-weight: bold;">${safe(tinta)}</span>
            <span style="font-family: monospace;">${formatearOZConMaquina(total128, 64, false)}</span>
          </div>`;
      }
    }

    if (cont) {
      cont.innerHTML += `
        <div class="comparativa-col">
          <h4>${safe(f.codigo)} - ${safe(f.nombre)}</h4>
          <p style="font-size: 0.8rem; color: var(--txt-suave); margin-bottom: 10px;">
            Marca: <b>${safe(f.marca || 'N/A')}</b> | Base: <b>${safe(f.base_color)}</b> | ${safe(f.tipo_pintura)}
          </p>
          ${tintasHTML || "<p>Sin tintas (N/A)</p>"}
        </div>
      `;
    }
  });

  const fRef = formulas[0];
  const maquinaRef = 64;

  let difHTML = alertasGlobales;
  difHTML += `<h4 style="color:var(--primario); margin-top: 15px;">Análisis en <b>${safe(textoTamano)}</b> (Tomando <b>${safe(fRef.codigo)} - ${safe(fRef.base_color)}</b> como referencia)</h4>`;
  difHTML += `<div style="overflow-x: auto;"><table class="historial-tabla"><thead><tr><th>Tinta</th><th>${safe(fRef.codigo)} (Ref)</th>`;

  formulas.slice(1).forEach(f => difHTML += `<th>${safe(f.codigo)}</th>`);
  difHTML += `<th>Diferencias vs Ref</th></tr></thead><tbody>`;

  const todasTintas = new Set(dosis.flatMap(m => [...m.keys()]));
  todasTintas.forEach(tinta => {
    difHTML += `<tr><td><b>${safe(tinta)}</b></td>`;
    const valRef = dosis[0].get(tinta) || 0;
    difHTML += `<td style="${valRef < 0.1 ? 'color:var(--alerta)' : ''}">${valRef < 0.1 ? 'N/A' : formatearOZConMaquina(valRef, maquinaRef, false)}</td>`;

    const diferenciasTexto = [];
    formulas.slice(1).forEach((f, i) => {
      const maquinaF = 64;
      const val = dosis[i + 1].get(tinta) || 0;

      let celdaEstilo = "color:var(--txt);";
      let badge = "";
      if (valRef > 0.1 && val < 0.1) {
        celdaEstilo = "color:var(--alerta); font-weight:bold;";
        badge = " <br><span class='badge-na' style='font-size:0.65rem;'>FALTA</span>";
      } else if (valRef < 0.1 && val > 0.1) {
        celdaEstilo = "color:var(--exito); font-weight:bold;";
        badge = " <br><span class='badge-base' style='font-size:0.65rem;'>SOBRA</span>";
      } else if (val < 0.1) {
        celdaEstilo = "color:var(--txt-suave); opacity: 0.5;";
      }

      difHTML += `<td style="${celdaEstilo}">${val < 0.1 ? 'N/A' : formatearOZConMaquina(val, maquinaF, false)}${badge}</td>`;

      if (Math.abs(val - valRef) > 0.01) {
        const dif = val - valRef;
        const signo = dif > 0 ? "+" : "-";
        const absDif = Math.abs(dif);
        if (absDif > 0.1) {
          const strDif = formatearOZConMaquina(absDif, maquinaF, false);
          diferenciasTexto.push(`<span style="color:${dif > 0 ? 'var(--exito)' : 'var(--alerta)'}; font-weight:bold;">${safe(f.codigo)}: ${signo}${strDif.includes(" + ") ? "(" + strDif + ")" : strDif}</span>`);
        }
      }
    });

    difHTML += `<td>${diferenciasTexto.length === 0 ? '<span style="color:var(--exito);">Igual</span>' : diferenciasTexto.join("<br>")}</td>`;
    difHTML += `</tr>`;
  });

  difHTML += `</tbody></table></div>`;
  if (contDif) contDif.innerHTML = difHTML;
}

/* ==================== BÚSQUEDA PERCEPTUAL POR RGB (CIELAB) ==================== */

function buscarPorRGB() {
  const hex = document.getElementById('inputRGBColor')?.value || '';
  const brand = document.getElementById('rgbFiltroMarca')?.value || 'TODAS';
  const cont = document.getElementById('resultadosRGB');
  if (!cont) return;

  const target = rgbLab(hex);
  if (!target) {
    cont.textContent = 'Color hexadecimal no válido.';
    return;
  }

  const rows = [];
  (window.DATABASE_SW || []).forEach(f => {
    if (brand !== 'TODAS' && (f.marca || 'SHERWIN WILLIAMS') !== brand) return;
    const tono = obtenerTonoEstimado(f);
    if (!tono || !tono.hex || tono.etiqueta === 'Sin tono' || !/^[0-9a-f]{6}$/i.test(tono.hex)) return;
    // Sin tintas ni RGB confiable solo hay un color genérico de base: no sirve para buscar
    if (!tono.esReal && !/^≈/.test(tono.etiqueta)) return;
    const lab = rgbLab(tono.hex);
    if (!lab) return;
    const d = deltaE00(target,lab);
    rows.push({ f, d, hex: tono.hex, est: !tono.esReal });
  });

  rows.sort((a, b) => a.d - b.d);
  if (!rows.length) {
    cont.innerHTML = '<p>No hay colores con RGB válido en el catálogo.</p>';
    return;
  }

  const paginaRGB = f => {
    // Las demás marcas solo usan la página registrada en su propia fórmula.
    const sw = (f.marca || 'SHERWIN WILLIAMS').trim().toUpperCase() === 'SHERWIN WILLIAMS';
    const {pagina} = infoPaginaFormula(sw ? f : {pagina:f.pagina});
    return pagina === 'N/A' ? '' : `<small class="pagina-rgb">Pág. <b>${safe(pagina)}</b></small>`;
  };
  const tarjeta = x => {
    const hexv = String(x.hex).replace('#', '');
    return `
          <div class="rgb-card" style="background:#${safe(hexv)}; color:${getContrastColor(hexv)}">
            <b>${safe(x.f.nombre)}</b>
            <strong>${safe(x.f.codigo)}</strong>
            ${paginaRGB(x.f)}
            <small>${safe(x.f.marca || '')} · ${safe(String(x.f.tipo_pintura || '').replace('BASE ', ''))}</small>
            <span>${x.est ? '≈ estimado · ' : ''}ΔE00 ${x.d.toFixed(1)} · ${x.d < 2 ? 'Muy cercano' : (x.d < 5 ? 'Cercano' : (x.d < 10 ? 'Diferencia visible' : 'Diferente'))}</span>
          </div>`;
  };
  // Sin repetir el mismo código+base (agua y solvente traen el mismo color)
  const unicos = lista => {
    const vistos = new Set();
    return lista.filter(x => { const k = (x.f.marca || '') + '|' + x.f.codigo; if (vistos.has(k)) return false; vistos.add(k); return true; });
  };
  const nota = '<p class="small-note">Ordenados por diferencia de color (ΔE00): menor = más parecido. Los de Comex y Berel son colores estimados con sus tintas.</p>';
  if (brand === 'TODAS') {
    // Cada marca por separado para que los de Sherwin (color oficial) no queden enterrados
    const grupos = [['SHERWIN WILLIAMS', 'Sherwin-Williams', 15], ['COMEX', 'Comex', 9], ['BEREL', 'Berel', 9]];
    cont.innerHTML = nota + grupos.map(([m, nombre, n]) => {
      const lista = unicos(rows.filter(x => (x.f.marca || 'SHERWIN WILLIAMS') === m)).slice(0, n);
      return lista.length ? `<h4 class="rgb-grupo-titulo">${nombre}</h4><div class="rgb-results">${lista.map(tarjeta).join('')}</div>` : '';
    }).join('');
  } else {
    cont.innerHTML = nota + `<div class="rgb-results">${unicos(rows).slice(0, 30).map(tarjeta).join('')}</div>`;
  }
  const mejores = unicos(rows).slice(0,5);
  cont.innerHTML = `<h4>Colores más cercanos · ${safe(hex.toUpperCase())}</h4>
    <p class="small-note">Izquierda, muestra tomada. Derecha, catálogo. Cuanto menor sea ΔE00, más cercanos son los tonos. Los estimados se calculan a partir de las tintas.</p>
    <div class="rgb-results">${mejores.map(x=>`<article class="comparacionRGB">
      <div style="background:linear-gradient(90deg,${hex} 50%,#${x.hex} 50%)"></div>
      <b>${safe(x.f.codigo)} · ${safe(x.f.nombre)}</b>
      ${paginaRGB(x.f)}
      <small>${safe(x.f.marca || "SHERWIN WILLIAMS")} · #${x.hex}</small>
      <small>${x.est ? "Estimado" : x.f.rgb_manual ? "RGB manual" : "RGB de catálogo"} · ΔE00 ${x.d.toFixed(1)}</small>
      <button class="btn secundario btn-sm">Este es el color correcto</button>
    </article>`).join("")}</div>
    <p class="small-note" role="status">La confirmación se guarda solo en este dispositivo. No modifica las fórmulas.</p>
    <details><summary>Más coincidencias por marca</summary>${cont.innerHTML}</details>`;
  const clave = "fc_rgb_revision_" + FC_AUTH.user?.uid + "_" + sucursalDestino();
  const estado = cont.querySelector('[role=status]');
  cont.querySelectorAll(".comparacionRGB button").forEach((btn,i) => {
    btn.onclick = () => {
      try {
        const datos = JSON.parse(localStorage.getItem(clave) || "[]");
        const x = mejores[i];
        datos.push({fecha:Date.now(),hex,codigo:x.f.codigo,marca:x.f.marca,referencia:x.hex,delta:x.d,puesto:i+1});
        const ultimos = datos.slice(-100);
        localStorage.setItem(clave,JSON.stringify(ultimos));
        estado.textContent = "Guardado · " + x.f.codigo + ". En " + ultimos.filter(d=>d.puesto===1).length +
          " de " + ultimos.length + " confirmaciones de este dispositivo elegiste la primera opción.";
        cont.querySelectorAll(".comparacionRGB button").forEach(b=>b.disabled=true);
      } catch { estado.textContent = "No se pudo guardar en este dispositivo."; }
    };
  });

}

function mostrarSucursalHistorial() {
  const sid = sucursalTrabajo();
  const otra = esAdminActual() && sid !== sucursalActual();
  document.getElementById("histSucursal").textContent =
    "Sucursal activa · " + nombreSucursal(sid) + (otra ? " (distinta a la de tu cuenta)" : "");
  document.getElementById("histCambiarSucursal").hidden = !esAdminActual();
}

function inicializarFiltrosHistorial() {
  mostrarSucursalHistorial();
  const selProd = document.getElementById("histFiltroProducto");
  if (!selProd) return;
  const productosUnicos = new Set();
  (window.HISTORIAL_PREP || []).forEach(h => { if (h.producto) productosUnicos.add(h.producto); });

  selProd.innerHTML = `<option value="TODOS">Todos</option>`;
  Array.from(productosUnicos).sort().forEach(p => {
    selProd.innerHTML += `<option value="${safe(p)}">${safe(p)}</option>`;
  });
}

function aplicarFiltrosHistorial() {
  const q = document.getElementById("histBuscar")?.value.toUpperCase().trim() || "";
  const tipo = document.getElementById("histFiltroTipo")?.value || "TODOS";
  const fechaIni = document.getElementById("histFechaInicio")?.value || "";
  const fechaFin = document.getElementById("histFechaFin")?.value || "";
  const prod = document.getElementById("histFiltroProducto")?.value || "TODOS";
  const marca = document.getElementById("histFiltroMarca")?.value || "TODAS";
  const base = document.getElementById("histFiltroBase")?.value || "TODAS";
  const tam = document.getElementById("histFiltroTamano")?.value || "TODOS";
  const clienteFiltro = document.getElementById("histClienteFiltro")?.value || "TODOS";

  histDatosFiltrados = (window.HISTORIAL_PREP || []).filter(h => {
    let matchTexto = true;
    if (q) {
      matchTexto = (h.contador || "").toUpperCase().includes(q) ||
        (h.codigo || "").toUpperCase().includes(q) ||
        (h.nombre || "").toUpperCase().includes(q) ||
        (h.cliente || "").toUpperCase().includes(q) ||
        (h.codigoSnap || "").toUpperCase().includes(q) ||
        (h.nombreSnap || "").toUpperCase().includes(q) ||
        (h.producto || "").toUpperCase().includes(q) ||
        (h.usuario || "").toUpperCase().includes(q);
    }

    let matchTipo = (tipo === "TODOS") ||
      (h.tipo && h.tipo.toUpperCase() === tipo.toUpperCase()) ||
      (tipo === "PREPARACION" && !h.tipo);

    let matchCliente = (clienteFiltro === "TODOS") || (h.cliente === clienteFiltro);

    let matchFecha = true;
    if (h.timestamp) {
      const d = new Date(h.timestamp);
      d.setHours(0, 0, 0, 0);
      if (fechaIni) {
        const fIni = new Date(fechaIni + 'T00:00:00');
        if (d < fIni) matchFecha = false;
      }
      if (fechaFin) {
        const fFin = new Date(fechaFin + 'T23:59:59');
        if (d > fFin) matchFecha = false;
      }
    }

    let matchProd = (prod === "TODOS") || (h.producto === prod);
    let matchMarca = (marca === "TODAS") || (h.marca === marca) || (!h.marca && marca === "SHERWIN WILLIAMS");

    let matchBase = true;
    if (base !== "TODAS") {
      const b = base.toUpperCase();
      const hBase = (h.base || "").toUpperCase();
      const hLinea = (h.linea || h.tipo_pintura || "").toUpperCase();
      matchBase = hLinea.includes(b) || hBase.includes(b);
    }

    let matchTam = (tam === "TODOS") || (h.tamano && parseFloat(String(h.tamano).replace(',', '.').match(/\d+(?:\.\d+)?/)?.[0]) === parseFloat(tam));
    return matchTexto && matchTipo && matchFecha && matchProd && matchMarca && matchBase && matchTam && matchCliente;
  });

  histPaginaActual = 1;
  renderHistorialPaginado();
}

function toggleHistFiltros() {
  const p = document.getElementById("histFiltrosExtra");
  const b = document.getElementById("btnHistFiltros");
  if (!p) return;
  const abierto = p.classList.toggle("abierto");
  if (b) b.classList.toggle("activo", abierto);
}

function limpiarFiltrosHistorial() {
  const ids = ["histBuscar", "histFechaInicio", "histFechaFin"];
  ids.forEach(id => { const el = document.getElementById(id); if (el) el.value = ""; });
  const selCli = document.getElementById("histClienteFiltro");
  if (selCli) selCli.value = "TODOS";
  const selIds = ["histFiltroTipo", "histFiltroProducto", "histFiltroMarca", "histFiltroBase", "histFiltroTamano"];
  selIds.forEach(id => { const el = document.getElementById(id); if (el) el.value = "TODOS"; });
  aplicarFiltrosHistorial();
}

function cambiarPaginaHistorial(dir) {
  const porPagina = parseInt(document.getElementById("histRowsPorPagina")?.value || "20", 10);
  const totalPaginas = Math.ceil(histDatosFiltrados.length / porPagina) || 1;
  const nuevaPag = histPaginaActual + dir;
  if (nuevaPag >= 1 && nuevaPag <= totalPaginas) {
    histPaginaActual = nuevaPag;
    renderHistorialPaginado();
  }
}

// Consultar todo el historial local aunque el filtro o la página oculten los ajustes.
function agruparAjustes(historial) {
  const porId = new Map(), porFolio = new Map(), grupos = new Map();
  for (const h of historial) {
    if (h.tipo === "ajuste") continue;
    if (h.id) porId.set(h.id, h);
    const folio = String(h.contador ?? "").trim();
    if (!folio) continue;
    if (!porFolio.has(folio)) porFolio.set(folio, []);
    porFolio.get(folio).push(h);
  }
  for (const a of historial) {
    if (a.tipo !== "ajuste") continue;
    let origen = porId.get(a.origenId);
    if (!a.origenId) {
      const folio = a.origenFolio || /^Origen:\s*([^|]+)/i.exec(a.comentarios || "")?.[1].trim();
      const candidatos = (porFolio.get(folio) || []).filter(h =>
        ["codigo","nombre","tamano","base"].every(k => !a[k] || !h[k] || a[k] === h[k]) &&
        (!a.formula_original || !h.formula || a.formula_original === h.formula));
      if (candidatos.length === 1) origen = candidatos[0];
    }
    if (!origen) continue;
    if (!grupos.has(origen)) grupos.set(origen, []);
    grupos.get(origen).push(a);
  }
  return grupos;
}

function seguimientoTintes(ajustes) {
  if (!ajustes.length) return "";
  ajustes.sort((a,b) => (a.timestamp || 0) - (b.timestamp || 0));
  return `<section class="seguimiento-tintes">
    <strong>Seguimiento de ajustes (${ajustes.length})</strong>
    ${ajustes.map((a,i) => {
      const fecha = Number(a.timestamp) ? new Date(Number(a.timestamp)).toLocaleString("es-MX",
        {dateStyle:"medium",timeStyle:"short"}) : a.fecha || "Sin fecha";
      const motivo = a.motivo ?? a.comentarios?.match(/\|\s*Motivo:\s*([\s\S]*)/i)?.[1];
      const operador = a.operadorAjuste || "Operador sin confirmar (registro anterior)";
      return `<article>
        <b>Ajuste ${i+1} · ${safe(a.contador)}</b>
        <div>${safe(fecha)} · ${safe(operador)}</div>
        <pre>${safe(a.formula || "Sin detalle de tintas").replaceAll(" | ", "\n")}</pre>
        <div><b>Motivo</b> · ${safe(motivo || "Sin motivo registrado")}</div>
      </article>`;
    }).join("")}
  </section>`;
}

function renderHistorialPaginado() {
  const tbody = document.getElementById("tbodyHistorial");
  if (!tbody) return;

  const porPagina = parseInt(document.getElementById("histRowsPorPagina")?.value || "20", 10);
  const totalPaginas = Math.ceil(histDatosFiltrados.length / porPagina) || 1;

  if (histPaginaActual > totalPaginas) histPaginaActual = totalPaginas;
  const inicio = (histPaginaActual - 1) * porPagina;
  const fin = inicio + porPagina;
  const datosPagina = histDatosFiltrados.slice(inicio, fin);

  const lblPag = document.getElementById("lblPaginaHistorial");
  if (lblPag) lblPag.textContent = `Página ${histPaginaActual} de ${totalPaginas} (${histDatosFiltrados.length} total)`;
  const btnPrev = document.getElementById("btnPrevHist");
  if (btnPrev) btnPrev.disabled = (histPaginaActual === 1);
  const btnNext = document.getElementById("btnNextHist");
  if (btnNext) btnNext.disabled = (histPaginaActual === totalPaginas);

  if (datosPagina.length === 0) {
    tbody.innerHTML = `<tr><td colspan="10" style="text-align:center; padding: 20px;">No hay registros que coincidan con los filtros.</td></tr>`;
    return;
  }

  const grupos = agruparAjustes(window.HISTORIAL_PREP);
  tbody.innerHTML = datosPagina.map(h => {
    const esConv = h.tipo === "conversion";
    const esAjuste = h.tipo === "ajuste";
    const badgeTipo = esConv ? '<span class="badge-tipo-conv">CONV</span>' : (esAjuste ? '<span class="badge-base">AJUSTE</span>' : '<span class="badge-tipo-prep">PREP</span>');
    const cantMostrar = esConv || esAjuste ? "" : ` (x${h.cantidad || 1})`;

    const strContador = h.contador || "S/N";
    const strCodigo = h.codigo || "S/C";
    const strNombre = h.nombre || "";
    const strMarca = h.marca || "SHERWIN WILLIAMS";
    const strProducto = h.producto || "S/P";
    const strTamano = h.tamano || "-";
    const strFormula = h.formula || "";
    const esEmerald = h.esEmerald === true;
    const badgeEmerald = esEmerald ? '<span style="background:#8b5cf6; color:white; padding:2px 6px; border-radius:4px; font-size:0.65rem; font-weight:bold; margin-left:6px;">🌿 EMERALD</span>' : '';

    const ajustes = grupos.get(h) || [];
    const tieneAjuste = ajustes.length > 0;
    const badgeModificado = tieneAjuste ? '<span class="badge-modificado">⚠️ MODIFICADO</span>' : '';
    const idFila = `detalle-${Math.random().toString(36).substr(2, 9)}`;
    const idxOriginal = window.HISTORIAL_PREP.indexOf(h);

    return `
      <tr class="hist-fila" style="cursor: pointer;" onclick="toggleDetalleHistorial('${idFila}')">
        <td class="h-icono" style="text-align: center; color: var(--primario); font-weight: bold;" id="icono-${idFila}">➕</td>
        <td class="h-ticket"><b>${safe(strContador)}</b>${badgeModificado}</td>
        <td class="h-usuario" style="font-weight: bold; color: var(--exito);" data-et="👤">${safe(h.usuario || "N/A")}</td>
        <td class="h-cliente" style="color: var(--primario); font-weight: 500;" data-et="👥">${safe(h.cliente || "—")}</td>
        <td class="h-marca" style="font-size:0.8rem; color:var(--txt-suave);">${safe(strMarca)}</td>
        <td class="h-tipo" style="text-align:center;">${badgeTipo}</td>
        <td class="h-fecha" data-et="📅">${safe(h.fecha || "-")}</td>
        <td class="h-color">${safe(strCodigo)} - ${safe(strNombre)}${badgeEmerald}${esEmerald ? `<br><small style="color:var(--txt-suave);">→ ${safe(h.codigoSnap || "")} ${safe(h.nombreSnap || "")}</small>` : ''}</td>
        <td class="h-producto" data-et="🎨">${safe(strProducto)}${cantMostrar}</td>
        <td class="h-tamano" data-et="📦">${safe(strTamano)}</td>
      </tr>
      <tr id="${idFila}" class="hist-detalle" style="display: none; background: rgba(0,0,0,0.15);">
        <td colspan="10" style="padding: 15px; border-left: 4px solid var(--primario);">
          <div style="display: flex; gap: 20px; flex-wrap: wrap;">
            <div style="flex: 1; min-width: 250px;">
              ${esAjuste && h.formula_original ? `
                <p style="margin: 0 0 5px 0; font-size: 0.85rem; color: var(--txt-suave);">Fórmula original:</p>
                <div style="font-family: monospace; font-size: 0.9rem; background: #111; padding: 10px; border-radius: 5px; color: #94a3b8; margin-bottom: 10px; border: 1px solid #333;">
                  ${safe(h.formula_original).split(" | ").join("<br>")}
                </div>
              ` : ''}
              <p style="margin: 0 0 5px 0; font-size: 0.85rem; color: ${esAjuste ? 'var(--exito)' : 'var(--txt-suave)'};">${esAjuste ? 'Ajuste a aplicar:' : tieneAjuste ? 'Fórmula original:' : 'Fórmula:'}</p>
              <div style="font-family: monospace; font-size: 0.9rem; background: #000; padding: 10px; border-radius: 5px; color: #4ade80; font-weight: ${esAjuste ? 'bold' : 'normal'};">
                ${strFormula ? safe(strFormula).split(" | ").join("<br>") : "No se incluyó fórmula."}
              </div>
            </div>
            <div style="flex: 1; min-width: 200px;">
              ${h.cliente ? `<p style="font-size: 0.9rem; margin: 0 0 5px 0; color: var(--primario);"><b>👥 Cliente:</b> ${safe(h.cliente)}</p>` : ''}
              <p style="font-size: 0.9rem; margin: 0 0 5px 0;"><b>Base Color:</b> ${safe(h.base || "-")}</p>
              ${h.esEmerald ? `<p style="font-size: 0.9rem; margin: 0 0 5px 0; color:#8b5cf6;"><b>🌿 Emerald:</b> ${safe(h.codigo)} (${safe(h.nombre)}) → ${safe(h.codigoSnap || "")} ${safe(h.nombreSnap || "")}</p>` : ''}
              <p style="font-size: 0.9rem; margin: 0;"><b>Comentarios:</b> ${safe(h.comentarios || "Ninguno")}</p>
              <div style="margin-top: 10px; display: flex; gap: 5px; flex-wrap: wrap;">
                 ${(!h.tipo || ["preparacion","igualacion"].includes(h.tipo)) && h.formula && _tabPermitida("tab-prep") ? `<button class="btn secundario" onclick="event.stopPropagation(); repetirTicket(${idxOriginal},this)">Repetir original</button>` : ""}
              <button class="btn secundario" style="padding: 5px 10px; font-size: 0.8rem;" onclick="event.stopPropagation(); reimprimirDesdeHistorial(${idxOriginal})">🖨️ Reimprimir</button>
                <button class="btn peligro" style="padding: 5px 10px; font-size: 0.8rem;" onclick="event.stopPropagation(); eliminarRegistroHistorial(${idxOriginal})">🗑️ Eliminar</button>
                ${!esAjuste && !esConv && _tabPermitida('tab-igualar') && _tabPermitida('tab-prep') ? `<button class="btn secundario" onclick="event.stopPropagation(); rescatarTicket(${idxOriginal})">Rescatar pintura</button>` : ''}
                ${!esAjuste ? `<button class="btn exito" style="padding: 5px 10px; font-size: 0.8rem;" onclick="event.stopPropagation(); abrirModalAjuste(${idxOriginal})">➕ Ajuste de Tinte</button>` : ''}
              </div>
            </div>
          </div>
          ${seguimientoTintes(ajustes)}${resumenAcumulado(h, ajustes)}
        </td>
      </tr>
    `;
  }).join('');
}

function toggleDetalleHistorial(idFila) {
  const fila = document.getElementById(idFila);
  const icono = document.getElementById("icono-" + idFila);
  if (!fila) return;
  if (fila.style.display === "none") {
    fila.style.display = "table-row";
    if (icono) icono.textContent = "➖";
  } else {
    fila.style.display = "none";
    if (icono) icono.textContent = "➕";
  }
}

function eliminarRegistroHistorial(i) {
  const h = window.HISTORIAL_PREP[i];
  if (!h) return;
  if (!confirm(`¿Eliminar el ticket ${h.contador || 'sin número'} del historial? Se conserva el consumo ya preparado.`)) return;

  return enviarPapelera("historial",[h],()=>{
  window.HISTORIAL_PREP.splice(window.HISTORIAL_PREP.indexOf(h), 1);
  guardarEnStorage("fc_hist_prep", window.HISTORIAL_PREP);
  inicializarFiltrosHistorial();
  aplicarFiltrosHistorial();
  actualizarDashboard();
  });
}

/* ==================== RESUMEN Y DASHBOARD ==================== */

function actualizarResumenDB() {
  if (typeof _pintarEstadoCatalogo === "function") _pintarEstadoCatalogo();
  const cont = document.getElementById("resumenDB");
  if (!cont) return;

  if (!window.DATABASE_SW || window.DATABASE_SW.length === 0) {
    cont.innerHTML = `
      <div style="text-align:center; padding: 30px; background: rgba(128,128,128,0.05); border-radius: 10px; border: 1px dashed var(--borde);">
        <h3 style="color: var(--txt-suave); margin-bottom: 5px;">No hay fórmulas cargadas</h3>
        <p style="font-size: 0.9rem; color: var(--txt-suave);">Si ya hay catálogo en la nube, descárgalo aquí. Si eres el administrador, también puedes importar un archivo en Configuración → Datos.</p>
        <button class="btn exito" style="margin-top:10px;" onclick="descargarCatalogoAhora()">⬇️ Descargar catálogo de la nube</button>
      </div>`;
    return;
  }

  const conteo = {};
  window.DATABASE_SW.forEach(f => {
    const marca = f.marca || "SHERWIN WILLIAMS";
    const linea = f.tipo_pintura || "SIN LINEA";
    const key = `${marca} - ${linea.replace('BASE ', '')}`;
    conteo[key] = (conteo[key] || 0) + 1;
  });

  let html = `
    <div class="db-total-banner">
      <div>Total Global de Fórmulas</div>
      <span>${window.DATABASE_SW.length.toLocaleString()}</span>
    </div>
    <div class="db-grid-cards">
  `;

  for (let key in conteo) {
    let colorBorde = "var(--primario)";
    if (key.includes("COMEX")) colorBorde = "#ef4444";
    if (key.includes("BEREL")) colorBorde = "#f59e0b";
    if (key.includes("SOLVENTE")) colorBorde = "#8b5cf6";

    html += `
      <div class="db-card" style="border-left-color: ${colorBorde};">
        <div class="db-card-title" style="color: ${colorBorde};">${safe(key)}</div>
        <div class="db-card-count">${conteo[key].toLocaleString()} <small>colores</small></div>
      </div>
    `;
  }

  html += `</div>`;
  cont.innerHTML = html;
}

function actualizarDashboard() {
  if(typeof alertaStockInicio==="function") alertaStockInicio();
  const total = window.DATABASE_SW?.length || 0;
  const hist = window.HISTORIAL_PREP || [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const hToday = hist.filter(h => h.timestamp && new Date(h.timestamp).toDateString() === today.toDateString() && (!h.tipo || h.tipo === 'preparacion')).length;
  pintarInicioMovil(hToday);
  const marcas = new Set((window.DATABASE_SW || []).map(f => f.marca || 'SHERWIN WILLIAMS'));

  const elTot = document.getElementById('dashTotalFormulas');
  const elHist = document.getElementById('dashTotalHistorial');
  const elHoy = document.getElementById('dashHoy');
  const elMarcas = document.getElementById('dashMarcas');

  if (elTot) elTot.textContent = total.toLocaleString();
  if (elHist) elHist.textContent = hist.length.toLocaleString();
  if (elHoy) elHoy.textContent = hToday.toLocaleString();
  if (elMarcas) elMarcas.textContent = marcas.size.toLocaleString();

  const ds = document.getElementById('dashboardEstado');
  if (ds) {
    ds.innerHTML = `
      <div class="system-row"><span>Catálogo local</span><b class="${total ? 'system-ok' : 'system-warn'}">${total ? 'Cargado (' + total.toLocaleString() + ')' : 'Sin cargar'}</b></div>
      <div class="system-row"><span>Historial de tickets</span><b class="system-ok">${hist.length.toLocaleString()} registros</b></div>
      <div class="system-row"><span>Dispositivo actual</span><b>${esMovil() ? 'Móvil · Consulta y vista previa' : 'PC · DYMO se verifica al imprimir'}</b></div>
      <div class="system-row"><span>Conexión de red</span><b class="${navigator.onLine ? 'system-ok' : 'system-warn'}">${navigator.onLine ? 'En línea' : 'Sin conexión (Modo Offline PWA)'}</b></div>
    `;
  }
}

function estado(msg, tipo = 'ok') {
  const el = document.getElementById('estadoConexion');
  if (el) {
    el.textContent = '● ' + msg;
    el.className = 'status-chip ' + (tipo === 'warn' ? 'system-warn' : '');
  }
}

function mostrarToast(mensaje) {
  const toast = document.getElementById('toastExito');
  if (toast) {
    toast.textContent = mensaje;
    toast.style.display = 'block';
    setTimeout(() => { toast.style.display = 'none'; }, 3500);
  }
}

/* ==================== PWA: INSTALACIÓN Y OFFLINE ==================== */

let deferredInstallPrompt = null;
window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  deferredInstallPrompt = e;
  const b = document.getElementById('btnInstalarApp');
  if (b) b.hidden = false;
});

window.addEventListener('appinstalled', () => {
  deferredInstallPrompt = null;
  const b = document.getElementById('btnInstalarApp');
  if (b) b.hidden = true;
  estado('Aplicación instalada');
});

window.instalarAplicacion = async function() {
  if (deferredInstallPrompt) {
    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    const b = document.getElementById('btnInstalarApp');
    if (b) b.hidden = true;
    return;
  }
  mostrarAyudaInstalacion();
};

function mostrarAyudaInstalacion() {
  let box = document.getElementById('ayudaInstalacion');
  if (!box) {
    box = document.createElement('div');
    box.id = 'ayudaInstalacion';
    box.className = 'modal-editor';
    box.innerHTML = `
      <div class="modal-editor-card" style="max-width:520px;">
        <h3>📲 Instalar FC Formularios</h3>
        <p style="margin:10px 0;"><b>Android:</b> Abre esta página en Chrome y selecciona ⋮ → Instalar aplicación o Añadir a pantalla principal.</p>
        <p style="margin:10px 0;"><b>iPhone / iPad:</b> Abre la página en Safari → botón Compartir → Añadir a pantalla de inicio.</p>
        <p style="margin:10px 0;"><b>Windows / PC:</b> Abre la página en Chrome o Edge y usa el icono de instalación en la barra de direcciones.</p>
        <p class="small-note">La aplicación debe estar publicada en una dirección HTTPS (ej. GitHub Pages).</p>
        <div class="modal-editor-actions">
          <button class="btn" onclick="document.getElementById('ayudaInstalacion').classList.remove('visible')">Entendido</button>
        </div>
      </div>`;
    document.body.appendChild(box);
  }
  box.classList.add('visible');
}

if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  navigator.serviceWorker.register('./sw.js')
    .then(() => estado('Lista para instalar'))
    .catch(e => { console.warn(e); estado('Modo web', 'warn'); });
}

window.addEventListener('online', () => { estado('En línea'); actualizarDashboard(); });
window.addEventListener('offline', () => { estado('Sin conexión', 'warn'); actualizarDashboard(); });

/* ==================== ATAJOS DE TECLADO ==================== */

window.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    cerrarModalEtiqueta();
    cerrarEditorFormula();
    cerrarModalPropia();
    cerrarModalAjuste();
    document.getElementById('ayudaInstalacion')?.classList.remove('visible');
  } else if (e.key === 'F2') {
    e.preventDefault();
    const activeTab = document.querySelector('.tab-content.activo');
    if (activeTab?.id === 'tab-prep') {
      document.getElementById('prepBuscar')?.focus();
    } else {
      irATab('tab-prep');
      setTimeout(() => document.getElementById('prepBuscar')?.focus(), 150);
    }
  }
});

/* ==================== INICIALIZACIÓN GLOBAL ==================== */

document.addEventListener("DOMContentLoaded", () => {
  actualizarVistaMovil();
  cargarOrdenPestañas();

  // Configurar listeners de tabs con Drag & Drop
  let draggedTab = null;
  document.querySelectorAll('.tab-btn').forEach(tab => {
    tab.addEventListener('dragstart', e => {
      draggedTab = tab;
      e.dataTransfer.effectAllowed = 'move';
      setTimeout(() => { tab.style.opacity = '0.5'; }, 0);
    });
    tab.addEventListener('dragend', () => {
      tab.style.opacity = '1';
      guardarOrdenPestañas();
    });
    tab.addEventListener('dragover', e => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
    });
    tab.addEventListener('drop', e => {
      e.preventDefault();
      if (draggedTab !== tab) {
        const parent = tab.parentNode;
        const tabs = Array.from(parent.children);
        const draggedIndex = tabs.indexOf(draggedTab);
        const targetIndex = tabs.indexOf(tab);
        if (draggedIndex < targetIndex) parent.insertBefore(draggedTab, tab.nextSibling);
        else parent.insertBefore(draggedTab, tab);
      }
    });
  });

  // Llenar datalists globales (Productos, Operadores, Bases, Tintas)
  try {
    const dlProd = document.getElementById("listaProductosDatalist");
    if (dlProd && typeof LISTA_PRODUCTOS !== "undefined") {
      dlProd.innerHTML = LISTA_PRODUCTOS.map(p => `<option value="${safe(p)}">`).join("");
    }
    // La lista de operadores ahora se llena con los usuarios aprobados (auth-service.js)
    const dlBases = document.getElementById("listaBasesDatalist");
    if (dlBases) {
      const BASES_STD = ["EXTRA WHITE", "DEEP", "ULTRADEEP", "REAL RED", "VIVID YELLOW", "CLEAR", "NEUTRAL", "BLANCO CUBETA"];
      dlBases.innerHTML = BASES_STD.map(b => `<option value="${safe(b)}">`).join("");
    }
  } catch (e) { console.warn("Datalists:", e); }

  // Cargar valores de configuración iniciales
  if (localStorage.getItem("fc_size_contador") && document.getElementById("sizeContador")) {
    document.getElementById("sizeContador").value = localStorage.getItem("fc_size_contador");
  }
  if (localStorage.getItem("fc_size_producto") && document.getElementById("sizeProducto")) {
    document.getElementById("sizeProducto").value = localStorage.getItem("fc_size_producto");
  }
  if (localStorage.getItem("fc_size_color") && document.getElementById("sizeColor")) {
    document.getElementById("sizeColor").value = localStorage.getItem("fc_size_color");
  }

  // Intentar sincronizar datos locales desde IndexedDB si faltan
  window._respaldoListo = recuperarRespaldoLocal();

  // Render inicial de vistas con protección de errores aislada
  try { actualizarDashboard(); } catch (e) { console.warn("Dashboard:", e); }
  try { actualizarResumenDB(); } catch (e) { console.warn("ResumenDB:", e); }
  try { llenarDatalistComparar(); } catch (e) { console.warn("Comparar:", e); }
  try { inicializarFiltrosHistorial(); aplicarFiltrosHistorial(); } catch (e) { console.warn("Historial:", e); }

  // Inicializar módulos de Clientes e Igualador
  try {
    if (typeof inicializarClientes === "function") inicializarClientes();
  } catch (e) { console.error("Error inicializarClientes:", e); }
  try {
    if (typeof inicializarMezclador === "function") inicializarMezclador();
  } catch (e) { console.error("Error inicializarMezclador:", e); }

  // Llenar datalist global de tintas para captura rápida
  try {
    const dlTintas = document.getElementById("listaTintasDatalist");
    if (dlTintas && typeof TINTAS_VALIDAS !== "undefined") {
      dlTintas.innerHTML = TINTAS_VALIDAS.map(t => `<option value="${safe(t)}">`).join("");
    }
  } catch (e) {}
  // Escuchar inputs con debounce para fluidez en teclados móviles
  document.getElementById('prepBuscar')?.addEventListener('input', buscarParaPrepararDebounced);
  try { const chk = document.getElementById('prepCodigoExacto'); if (chk && localStorage.getItem('fc_prep_exacto') === '1') chk.checked = true; } catch (e) {}
  iniciarListasProductos();
  actualizarResumenPrepFiltros();
  const cerrarTecladoAlBuscar = (id, fn) => document.getElementById(id)?.addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); ev.target.blur(); fn(); } });
  cerrarTecladoAlBuscar('prepBuscar', buscarParaPreparar);
  cerrarTecladoAlBuscar('consultaGeneral', buscarGeneral);
  cerrarTecladoAlBuscar('inputBuscarSW', buscarSW);
  try { const chkC = document.getElementById('convCodigoExacto'); if (chkC && localStorage.getItem('fc_conv_exacto') === '0') chkC.checked = false; } catch (e) {}
  document.getElementById('inputBuscarSW')?.addEventListener('input', buscarSWDebounced);
});

function nuevaPreparacionMovil() {
  if (!_tabPermitida("tab-prep")) return;
  if (window.prepTemporal?.prefix === "" && !confirm("¿Reemplazar la preparación abierta?")) return;
  document.getElementById("prepProducto").value = "";
  document.getElementById("prepBuscar").value = "";
  buscarParaPreparar();
  irATab("tab-prep");
}

function pintarInicioMovil(hoy) {
  const el = id => document.getElementById(id);
  if (!el("inicioMovil") || typeof _tabPermitida !== "function" || !FC_AUTH.perfil) return;
  el("tiendaMovil").textContent = nombreSucursal(sucursalDestino()) + "　/　" + FC_AUTH.perfil.nombre;
  el("hoyMovil").textContent = hoy;
  el("nuevaMovil").hidden = !_tabPermitida("tab-prep");
  const lista = el("trabajosMovil");
  lista.replaceChildren();
  function agregar(tab, nombre, info, hex, detalle, retomar) {
    if (!_tabPermitida(tab)) return;
    const fila = document.createElement("div");
    fila.innerHTML = '<i></i><div><b></b><small></small></div><button>Retomar →</button>';
    fila.querySelector("i").style.background = hex ? "#" + hex : "var(--borde)";
    fila.querySelector("b").textContent = nombre;
    fila.querySelector("small").textContent = info;
    fila.querySelector("button").onclick = () => {
      if (!_tabPermitida(tab)) return;
      irATab(tab);
      if (retomar) retomar();
      if (detalle) requestAnimationFrame(() => el(detalle)?.scrollIntoView({block:"center"}));
    };
    lista.append(fila);
  }
  const prep = window.prepTemporal;
  if (prep) {
    const id = prep.prefix + prep.index;
    const f = (prep.prefix ? window.busquedaEmerald : window.busquedaActual)?.[prep.index];
    if (f && el("detalle-" + id)) {
      agregar(prep.prefix ? "tab-emerald" : "tab-prep", f.nombre || f.codigo,
        [el("cliente-" + id)?.value, prep.cap + " L"].filter(Boolean).join(" · "),
        obtenerTonoEstimado(f).hex, "detalle-" + id);
    }
  }
  const tam = leerTamanoIgualacion();
  const colorantes = Object.entries(SESION_IGUALAR.tintas).filter(([,n]) => n > 0)
    .map(([tinta,n]) => ({tinta, oz_galon: n / 128 * 4 / (tam?.litros || 1)}));
  if (colorantes.length) {
    agregar("tab-igualar", el("mezcladorNombreColor").value || "Igualación",
      [el("mezcladorCliente").value, tam?.texto].filter(Boolean).join(" · "),
      tam && obtenerTonoEstimado({colorantes, base_color:el("mezcladorBase").value}).hex);
  }
  listaLocal("pausas").forEach(({campos,fecha},i) => {
    agregar("tab-igualar", campos.mezcladorNombreColor || "Igualación", fecha, null, null, () => pausarMezcla(i));
  });
  el("pausaMovil").textContent = lista.childElementCount;
  if (!lista.childElementCount) lista.innerHTML = "<p>Sin preparaciones en pausa.</p>";
  pintarEnviosMovil();
}
