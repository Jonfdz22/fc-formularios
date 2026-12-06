/* ==========================================================================
   FC FORMULARIOS V4 — GESTIÓN DE CATÁLOGO, FÓRMULAS PROPIAS Y AJUSTES
   ========================================================================== */

let editIndex = null;
let ajusteIndiceActual = null;
let DB_EQUIVALENCIAS = leerJSONSeguro("fc_equivalencias", {});

/* ==================== EDITOR DE FÓRMULAS EN MODAL ==================== */

function crearModalEditor() {
  let m = document.getElementById('modalEditorFormula');
  if (m) return m;

  m = document.createElement('div');
  m.id = 'modalEditorFormula';
  m.className = 'modal-editor';
  m.innerHTML = `
    <div class="modal-editor-card">
      <h3 id="editorFormulaTitulo">Editar fórmula</h3>
      <div class="modal-editor-grid">
        <label>Código
          <input id="edCodigo" type="text" placeholder="Ej. SW6001">
        </label>
        <label>Nombre
          <input id="edNombre" type="text" placeholder="Ej. GRAYISH">
        </label>
        <label>Marca
          <input id="edMarca" type="text" placeholder="Ej. SHERWIN WILLIAMS">
        </label>
        <label>Línea
          <select id="edLinea">
            <option>BASE AGUA</option>
            <option>BASE SOLVENTE</option>
            <option>INDUSTRIAL</option>
          </select>
        </label>
        <label>Base de color
          <input id="edBase" type="text" placeholder="Ej. EXTRA WHITE">
        </label>
        <label>RGB (sin #, vacío = automático)
          <input id="edRGB" type="text" maxlength="6" placeholder="Auto">
        </label>
        <label>Página / Referencia
          <input id="edPagina" type="text" placeholder="Ej. 101-C1">
        </label>
        <label>Cliente (opcional)
          <input id="edCliente" type="text" list="listaClientesDatalist" placeholder="Ej. TALLER JUAN">
        </label>
      </div>
      <label style="display:block; margin-top:12px;">Fórmula (Base Galón 4L — una tinta por línea):
        <textarea id="edFormulaTexto" spellcheck="false" rows="5" placeholder="Ejemplo:&#10;NEGRO = 10/32 + 1 HOZ&#10;AMARILLO = 50 ML"></textarea>
      </label>
      <p class="small-note" style="margin-top:6px;">Escribe cada tinta como <b>TINTA = CANTIDAD</b> (ej. 10/32, 1 HOZ, 50 ML).</p>
      <div class="modal-editor-actions">
        <button class="btn secundario" onclick="cerrarEditorFormula()">Cancelar</button>
        <button class="btn exito" onclick="guardarEditorFormula()">Guardar fórmula</button>
      </div>
    </div>`;
  document.body.appendChild(m);
  return m;
}

function renderGestorCatalogo() {
  const cont = document.getElementById('gestorCatalogoResultados');
  if (!cont) return;

  const q = normalizar(document.getElementById('gestorBuscarFormula')?.value || '');
  const filtradas = (window.DATABASE_SW || [])
    .map((f, i) => ({ f, i }))
    .filter(x => !q || [x.f.codigo, x.f.nombre, x.f.marca, x.f.base_color, x.f.tipo_pintura, x.f.cliente].some(v => normalizar(v).includes(q)));

  if (!filtradas.length) {
    cont.innerHTML = '<p class="small-note">No hay fórmulas coincidentes con el filtro de búsqueda.</p>';
    return;
  }

  // Agrupar por categoría: Fórmulas Propias primero, luego cada Marca
  const grupos = new Map();
  const ordenPrioridad = ['⭐ Fórmulas Propias (Mis Creaciones / Clientes)', 'SHERWIN WILLIAMS', 'BEREL', 'COMEX'];

  filtradas.forEach(item => {
    const key = item.f.esPropia
      ? '⭐ Fórmulas Propias (Mis Creaciones / Clientes)'
      : (String(item.f.marca || 'SHERWIN WILLIAMS').toUpperCase().trim() || 'OTRAS MARCAS');
    if (!grupos.has(key)) grupos.set(key, []);
    grupos.get(key).push(item);
  });

  const clavesOrdenadas = Array.from(grupos.keys()).sort((a, b) => {
    const ia = ordenPrioridad.indexOf(a);
    const ib = ordenPrioridad.indexOf(b);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return a.localeCompare(b);
  });

  const abrirPorDefecto = Boolean(q);

  cont.innerHTML = clavesOrdenadas.map(grupo => {
    const items = grupos.get(grupo);
    const esPropiaGrupo = grupo.startsWith('⭐');
    const limite = 100;
    const visibles = items.slice(0, limite);
    const openAttr = (abrirPorDefecto || (esPropiaGrupo && items.length <= 30)) ? 'open' : '';

    const rowsHtml = visibles.map(({ f, i }) => {
      const cliBadge = f.cliente ? `<span style="background:rgba(56,189,248,0.18); color:var(--primario); padding:2px 6px; border-radius:4px; font-size:0.7rem;">👤 ${safe(f.cliente)}</span>` : '';
      const maqBadge = f.maquina ? ` · Máq ${f.maquina}` : '';
      return `
        <div class="manage-row">
          <div class="manage-row-main">
            <div class="manage-row-title">${safe(f.codigo)} — ${safe(f.nombre)} ${f.esPropia ? '<span style="background:#a855f7; color:white; padding:2px 6px; border-radius:4px; font-size:0.65rem; font-weight:bold;">PROPIA</span>' : ''} ${cliBadge}</div>
            <div class="manage-row-meta">${safe(f.marca || 'SHERWIN WILLIAMS')} · ${safe(f.tipo_pintura || f.linea || 'BASE AGUA')} · Base ${safe(f.base_color || f.base || 'EXTRA WHITE')}${maqBadge} · ${(f.colorantes || []).length} tintas</div>
          </div>
          <div class="manage-row-actions">
            <button class="btn secundario" onclick="editarFormulaCatalogo(${i})">✏️ Editar</button>
            <button class="btn peligro" onclick="eliminarFormulaCatalogo(${i})">🗑️</button>
          </div>
        </div>
      `;
    }).join('');

    const notaLimite = items.length > limite
      ? `<p class="small-note" style="margin-top:8px;">Mostrando ${limite} de ${items.length} fórmulas en esta marca. Usa el buscador arriba para encontrar una específica.</p>`
      : '';

    return `
      <details class="config-group brand-accordion" ${openAttr} style="margin-bottom: 10px;">
        <summary style="display:flex; justify-content:space-between; align-items:center;">
          <span>${esPropiaGrupo ? '' : '🏷️ '}${safe(grupo)}</span>
          <span class="badge" style="background: var(--primario); color: #0f172a; font-weight: bold;">${items.length.toLocaleString()} fórmula(s)</span>
        </summary>
        <div class="config-content" style="padding-top: 10px;">
          ${rowsHtml}
          ${notaLimite}
        </div>
      </details>
    `;
  }).join('');
}

function editarFormulaCatalogo(i) {
  editIndex = i;
  const f = i === null
    ? { codigo: '', nombre: '', marca: 'SHERWIN WILLIAMS', tipo_pintura: 'BASE AGUA', base_color: 'EXTRA WHITE', rgb: '', pagina: '', cliente: '', colorantes: [] }
    : window.DATABASE_SW[i];
  if (!f) return;

  crearModalEditor();
  document.getElementById('editorFormulaTitulo').textContent = i === null ? 'Agregar fórmula nueva' : 'Editar fórmula';
  document.getElementById('edCodigo').value = f.codigo || '';
  document.getElementById('edNombre').value = f.nombre || '';
  document.getElementById('edMarca').value = f.marca || 'SHERWIN WILLIAMS';
  document.getElementById('edLinea').value = f.tipo_pintura || 'BASE AGUA';
  document.getElementById('edBase').value = f.base_color || '';
  document.getElementById('edRGB').value = (f.rgb || '').replace('#', '');
  document.getElementById('edPagina').value = f.pagina || '';
  document.getElementById('edCliente').value = f.cliente || '';

  const maq = Number(f.maquina) || 64;
  const lineasColorantes = (f.colorantes || []).map(c => {
    let ozGalon = Number(c.oz_galon) || 0;
    if (!ozGalon && Number(c.oz_litro) > 0) ozGalon = Number(c.oz_litro) * 4;
    else if (!ozGalon && Number(c.oz_cubeta) > 0) ozGalon = Number(c.oz_cubeta) / 5;
    const total128 = ozGalon * 128;
    const cantTxt = typeof formatearOZConMaquina === 'function'
      ? formatearOZConMaquina(total128, maq, false)
      : ozGalon.toFixed(4) + ' OZ';
    return `${c.tinta || ''} = ${cantTxt}`;
  });
  document.getElementById('edFormulaTexto').value = lineasColorantes.length
    ? lineasColorantes.join('\n')
    : (f.formula || '');

  document.getElementById('modalEditorFormula')?.classList.add('visible');
}

function cerrarEditorFormula() {
  document.getElementById('modalEditorFormula')?.classList.remove('visible');
  editIndex = null;
}

function guardarEditorFormula() {
  try {
    const code = document.getElementById('edCodigo').value.trim().toUpperCase();
    const name = document.getElementById('edNombre').value.trim().toUpperCase();
    const brand = document.getElementById('edMarca').value.trim().toUpperCase();
    const base = document.getElementById('edBase').value.trim().toUpperCase();
    const line = document.getElementById('edLinea').value;
    const rgb = document.getElementById('edRGB').value.trim().replace('#', '').toUpperCase();
    const textoFormula = document.getElementById('edFormulaTexto').value.trim();

    if (!code || !name || !brand || !base) throw new Error('Completa los campos: código, nombre, marca y base de color.');
    if (rgb && !/^[0-9A-F]{6}$/.test(rgb)) throw new Error('El RGB debe contener exactamente 6 caracteres hexadecimales.');

    const colorantes = [];
    const lineasLimpias = [];
    if (textoFormula) {
      const lineas = textoFormula.split('\n').map(l => l.trim()).filter(Boolean);
      for (const linea of lineas) {
        const sep = linea.includes('=') ? '=' : (linea.includes(':') ? ':' : null);
        if (!sep) {
          throw new Error(`Línea inválida: "${linea}". Usa el formato "TINTA = CANTIDAD" (ej. NEGRO = 10/32 + 1 HOZ).`);
        }
        const partes = linea.split(sep);
        const tinta = partes[0].trim().toUpperCase();
        const cantStr = partes.slice(1).join(sep).trim();
        if (!tinta || !cantStr) {
          throw new Error(`Falta tinta o cantidad en la línea: "${linea}".`);
        }
        const total128 = typeof parsearCantidad === 'function' ? parsearCantidad(cantStr) : null;
        if (total128 === null || !Number.isFinite(total128) || total128 < 0) {
          throw new Error(`Cantidad inválida para "${tinta}": "${cantStr}". Revisa que esté bien escrita (ej. 10/32, 1 HOZ, 50 ML).`);
        }
        const oz_galon = total128 / 128;
        const oz_litro = oz_galon / 4;
        const oz_cubeta = oz_galon * 5;
        colorantes.push({ tinta, oz_litro, oz_galon, oz_cubeta });
        lineasLimpias.push(`${tinta} = ${cantStr}`);
      }
    }

    const cliente = document.getElementById('edCliente').value.trim();
    const rgbFinal = rgb || calcularRGBDesdeTintas(colorantes, base);

    const prev = editIndex === null ? null : window.DATABASE_SW[editIndex];
    const f = {
      ...(prev || {}),
      codigo: code,
      nombre: name,
      marca: brand,
      tipo_pintura: line,
      base_color: base,
      rgb: rgbFinal,
      cliente: cliente,
      pagina: document.getElementById('edPagina').value.trim() || 'N/A',
      formula: lineasLimpias.join('\n'),
      colorantes
    };

    const dup = window.DATABASE_SW.findIndex((x, idx) => idx !== editIndex && claveFormula(x) === claveFormula(f));
    if (dup >= 0) throw new Error('Ya existe una fórmula idéntica con esa marca, código, base y línea.');

    if (editIndex === null) window.DATABASE_SW.push(f);
    else window.DATABASE_SW[editIndex] = f;

    guardarEnStorage('fc_conv_db', window.DATABASE_SW);
    registrarClienteSiNuevo(cliente, "Registrado al editar fórmula");

    if (f.esPropia && Array.isArray(window.FORMULAS_PROPIAS)) {
      const idxPropia = window.FORMULAS_PROPIAS.findIndex(fp =>
        fp === prev || (prev && fp.codigo === prev.codigo && normalizar(fp.nombre) === normalizar(prev.nombre))
      );
      if (idxPropia >= 0) {
        window.FORMULAS_PROPIAS[idxPropia] = f;
        guardarEnStorage('fc_formulas_propias', window.FORMULAS_PROPIAS);
      }
    }
    if (typeof actualizarResumenDB === 'function') actualizarResumenDB();
    if (typeof llenarDatalistComparar === 'function') llenarDatalistComparar();
    renderGestorCatalogo();
    if (typeof actualizarDashboard === 'function') actualizarDashboard();
    if (typeof renderizarListaClientes === 'function') renderizarListaClientes();
    cerrarEditorFormula();
    if (typeof mostrarToast === 'function') mostrarToast('Fórmula guardada correctamente');
  } catch (e) {
    alert('No se pudo guardar la fórmula: ' + e.message);
  }
}

function eliminarFormulaCatalogo(i) {
  const f = window.DATABASE_SW[i];
  if (!f) return;
  if (!confirm(`¿Eliminar ${f.codigo} — ${f.nombre} de ${f.marca || 'Sherwin Williams'}? Esta acción no se puede deshacer.`)) return;

  window.DATABASE_SW.splice(i, 1);
  guardarEnStorage('fc_conv_db', window.DATABASE_SW);
  if (typeof actualizarResumenDB === 'function') actualizarResumenDB();
  if (typeof llenarDatalistComparar === 'function') llenarDatalistComparar();
  renderGestorCatalogo();
  if (typeof actualizarDashboard === 'function') actualizarDashboard();
  if (typeof mostrarToast === 'function') mostrarToast('Fórmula eliminada');
}

/* ==================== FÓRMULAS PROPIAS DE TIENDA ==================== */

function abrirNuevaFormulaPropia(clientePreseleccionado = "") {
  const elCod = document.getElementById("fpCodigo");
  const elNom = document.getElementById("fpNombre");
  const elMar = document.getElementById("fpMarca");
  const elLin = document.getElementById("fpLinea");
  const elBase = document.getElementById("fpBase");
  const elTam = document.getElementById("fpTamano");
  const elMaq = document.getElementById("fpMaquina");
  const elCli = document.getElementById("fpCliente");
  const elProd = document.getElementById("fpProducto");
  const elNotas = document.getElementById("fpNotas");
  const elPegado = document.getElementById("fpPegadoRapido");
  const elRGB = document.getElementById("fpRGB");

  if (elCod) elCod.value = "";
  if (elNom) elNom.value = "";
  if (elMar) elMar.value = "SHERWIN WILLIAMS";
  if (elLin) elLin.value = "BASE AGUA";
  if (elBase) elBase.value = "EXTRA WHITE";
  if (elTam) elTam.value = "4";
  const elTamCustom = document.getElementById("fpTamanoCustom");
  if (elTamCustom) {
    elTamCustom.value = "";
    elTamCustom.style.display = "none";
  }
  if (elMaq) elMaq.value = "64";
  if (elCli) elCli.value = clientePreseleccionado || "";
  if (elProd) {
    elProd.value = "";
  }
  if (elNotas) elNotas.value = "";
  if (elPegado) elPegado.value = "";
  if (elRGB) elRGB.value = "";

  const listEl = document.getElementById("fpTintesList");
  if (listEl) {
    listEl.innerHTML = "";
    agregarFilaTintePropia();
  }
  const modal = document.getElementById("modalNuevaFormula");
  if (modal) modal.style.display = "flex";
  if (elNom) elNom.focus();
}

function cerrarModalPropia() {
  const m = document.getElementById("modalNuevaFormula");
  if (m) m.style.display = "none";
}

function agregarFilaTintePropia(nombreDefault = "", cantDefault = "") {
  const dl = document.getElementById("listaTintasDatalist");
  if (dl) {
    const requeridas = ["BLANCO", "BLEN A COLOR", "MAXITONER", "ACCURATE"];
    const existentes = new Set(Array.from(dl.options).map(o => o.value.toUpperCase()));
    requeridas.forEach(t => {
      if (!existentes.has(t)) {
        const opt = document.createElement("option");
        opt.value = t;
        dl.appendChild(opt);
      }
    });
  }

  const cont = document.getElementById("fpTintesList");
  if (!cont) return;
  const div = document.createElement("div");
  div.className = "fila-tinta-add";
  div.innerHTML = `
    <input type="text" class="fp-tinta-nombre" list="listaTintasDatalist" value="${safe(nombreDefault)}" placeholder="Tinta (ej. Negro B1)" style="flex:1.2; text-transform:uppercase;">
    <input type="text" class="fp-tinta-cant" value="${safe(cantDefault)}" placeholder="Cant (ej. 1/64, 2 oz, 50 ML, 1 LT)" style="flex:1;">
    <button class="btn peligro" type="button" onclick="this.parentNode.remove()" title="Quitar">✕</button>
  `;
  cont.appendChild(div);
}

function cargarTintesDesdePegadoRapido() {
  const texto = document.getElementById("fpPegadoRapido")?.value.trim();
  if (!texto) return alert("Pega primero las líneas de tintas (Ej. Negro = 1/64).");
  const lineas = texto.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const cont = document.getElementById("fpTintesList");
  if (!cont) return;

  const nuevas = [];
  lineas.forEach(l => {
    const sep = l.includes("=") ? "=" : (l.includes(":") ? ":" : null);
    if (!sep) return;
    const partes = l.split(sep);
    if (partes.length >= 2) {
      nuevas.push({
        tinta: partes[0].trim().toUpperCase(),
        cant: partes.slice(1).join(sep).trim()
      });
    }
  });

  if (nuevas.length === 0) {
    return alert("No se detectaron líneas con formato 'Tinta = Cantidad' (o 'Tinta: Cantidad').");
  }

  cont.innerHTML = "";
  nuevas.forEach(n => agregarFilaTintePropia(n.tinta, n.cant));
  if (typeof mostrarToast === "function") mostrarToast(`📥 ${nuevas.length} tinta(s) cargadas`);
}

/* ==================== RGB ESTIMADO DESDE TINTAS ==================== */

/**
 * Estima el RGB (hex sin #) de una fórmula mezclando la base + tintas.
 * Usa promedio geométrico en espacio lineal (aproxima mezcla sustractiva).
 * FACTOR_FUERZA_TINTA: cuánto "pesa" 1 oz de tinta frente a 1 oz de base.
 */
const FACTOR_FUERZA_TINTA = 30;

function _hexALineal(hex) {
  const c = String(hex || "#888888").replace("#", "");
  return [0, 2, 4].map(i => {
    const v = (parseInt(c.substring(i, i + 2), 16) || 0) / 255;
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
}

function _linealAHex(rgb) {
  return rgb.map(v => {
    const s = v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
    return Math.min(255, Math.max(0, Math.round(s * 255))).toString(16).padStart(2, "0");
  }).join("").toUpperCase();
}

function _factorBase(baseColor) {
  const b = String(baseColor || "").toUpperCase();
  if (/ULTRA|ACCENT|NEUTRAL|CLEAR|TRANSP|DEEP TONE/.test(b)) return 0.25;
  if (/DEEP|MEDIUM|MEDIA|INTERMEDIA/.test(b)) return 0.6;
  return 1; // EXTRA WHITE, PASTEL, BLANCO, etc.
}

function _hexDeTinta(nombreTinta) {
  const paleta = typeof COLORES_TINTAS !== "undefined" ? COLORES_TINTAS : {};
  const norm = s => (typeof normalizar === "function" ? normalizar(s) : String(s)).toUpperCase().trim();
  const t = norm(nombreTinta);
  // Claves más largas primero: "ROJO OXIDO" antes que "ROJO"
  const claves = Object.keys(paleta).sort((a, b) => b.length - a.length);
  const exacta = claves.find(k => norm(k) === t);
  if (exacta) return paleta[exacta];
  const parcial = claves.find(k => t.includes(norm(k)));
  return parcial ? paleta[parcial] : "#888888";
}

function calcularRGBDesdeTintas(colorantes, baseColor = "EXTRA WHITE") {
  if (!Array.isArray(colorantes) || colorantes.length === 0) return "";

  const logs = [0, 0, 0];
  let total = 0;
  const sumar = (lin, peso) => {
    if (!(peso > 0)) return;
    lin.forEach((v, i) => { logs[i] += Math.log(Math.max(v, 0.004)) * peso; });
    total += peso;
  };

  // Base: 128 oz por galón (todas las tintas vienen normalizadas a galón)
  sumar([1, 1, 1], 128 * _factorBase(baseColor));

  let hayTintas = false;
  colorantes.forEach(c => {
    if (!c || !c.tinta) return;
    const ozGal = Number(c.oz_galon) || (Number(c.oz_litro) * 4) || (Number(c.oz_cubeta) / 5) || 0;
    if (ozGal <= 0) return;
    hayTintas = true;
    sumar(_hexALineal(_hexDeTinta(c.tinta)), ozGal * FACTOR_FUERZA_TINTA);
  });

  if (!hayTintas || total <= 0) return "";
  return _linealAHex(logs.map(l => Math.exp(l / total)));
}

/* ==================== REGISTRO AUTOMÁTICO DE CLIENTES ==================== */

function registrarClienteSiNuevo(nombre, nota = "Registrado al guardar fórmula") {
  const cliente = String(nombre || "").trim();
  if (!cliente || !Array.isArray(window.CLIENTES)) return;
  const existe = window.CLIENTES.some(c => String(c.nombre || "").toLowerCase() === cliente.toLowerCase());
  if (existe) return;
  window.CLIENTES.push({
    id: "cli_" + Date.now(),
    nombre: cliente,
    telefono: "",
    contacto: "",
    notas: nota,
    activo: true,
    fechaCreacion: new Date().toISOString()
  });
  if (typeof persistirClientes === "function") persistirClientes();
}

function guardarFormulaPropia() {
  let codigo = document.getElementById("fpCodigo").value.trim().toUpperCase();
  const nombre = document.getElementById("fpNombre").value.trim().toUpperCase();
  const marca = (document.getElementById("fpMarca").value.trim() || "SHERWIN WILLIAMS").toUpperCase();
  const linea = document.getElementById("fpLinea").value || "BASE AGUA";
  const base = (document.getElementById("fpBase").value.trim() || "EXTRA WHITE").toUpperCase();
  const tamanoSel = document.getElementById("fpTamano").value;
  let tamanoBase = 4;
  let tamanoEtiqueta = "Galón";
  if (tamanoSel === "__CUSTOM__") {
    const customVal = (document.getElementById("fpTamanoCustom")?.value || "").trim().toUpperCase();
    if (!customVal) return alert("Por favor especifica el tamaño personalizado (ej. 2.5 LT).");
    tamanoEtiqueta = customVal;
    const matchNum = customVal.match(/(\d+(?:\.\d+)?)/);
    if (customVal.includes("CUBETA")) tamanoBase = 19;
    else if (customVal.includes("GALON") || customVal.includes("GALÓN")) tamanoBase = 4;
    else if (matchNum) tamanoBase = parseFloat(matchNum[1]) || 4;
  } else {
    tamanoBase = Number(tamanoSel) || 4;
    tamanoEtiqueta = tamanoBase === 1 ? "1 LT" : (tamanoBase === 19 ? "Cubeta" : "Galón");
  }
  const maquina = parseInt(document.getElementById("fpMaquina")?.value || "64", 10);
  const cliente = document.getElementById("fpCliente")?.value.trim() || "";
  let producto = document.getElementById("fpProducto")?.value || "";
  if (producto === "__CUSTOM__") {
    producto = prompt("Escribe el nombre del producto:", "PINTURA ESPECIAL")?.trim().toUpperCase() || "";
  }
  const notas = document.getElementById("fpNotas")?.value.trim() || "";

  if (!nombre) return alert("El nombre del color es obligatorio.");
  if (!codigo) codigo = `FP-${Date.now().toString().slice(-4)}`;

  // Si el usuario pegó texto rápido y no presionó el botón de cargar, intentamos cargarlo automáticamente
  const textoPegado = document.getElementById("fpPegadoRapido")?.value.trim();
  const filasActuales = Array.from(document.querySelectorAll(".fila-tinta-add"));
  const todasVacias = filasActuales.every(f => !f.querySelector(".fp-tinta-nombre")?.value.trim());
  if (textoPegado && todasVacias) {
    cargarTintesDesdePegadoRapido();
  }

  const filasTintes = document.querySelectorAll(".fila-tinta-add");
  if (filasTintes.length === 0) return alert("Debes agregar al menos una tinta.");

  const colorantes = [];
  const lineasFormula = [];
  let errorEnTinta = false;

  filasTintes.forEach(fila => {
    const nombreTinta = fila.querySelector(".fp-tinta-nombre").value.trim().toUpperCase();
    const cantTinta = fila.querySelector(".fp-tinta-cant").value.trim();
    if (!nombreTinta || !cantTinta) return;

    const total128 = parsearCantidad(cantTinta);
    if (total128 === null) {
      errorEnTinta = true;
      return;
    }

    lineasFormula.push(`${nombreTinta} = ${cantTinta}`);

    let oz = total128 / 128;
    let oz_litro = 0, oz_galon = 0, oz_cubeta = 0;

    if (tamanoBase === 19) {
      oz_cubeta = oz;
      oz_galon = oz / 5;
      oz_litro = oz_galon / 4;
    } else if (tamanoBase === 4) {
      oz_galon = oz;
      oz_litro = oz / 4;
      oz_cubeta = oz * 5;
    } else {
      oz_litro = oz / tamanoBase;
      oz_galon = oz_litro * 4;
      oz_cubeta = oz_galon * 5;
    }

    colorantes.push({
      tinta: nombreTinta,
      oz_litro: oz_litro,
      oz_galon: oz_galon,
      oz_cubeta: oz_cubeta
    });
  });

  if (errorEnTinta) return alert("Hubo un error en las cantidades. Revisa que estén bien escritas (ej. 1/64, 2 oz, 50 ML, 1 LT).");
  if (colorantes.length === 0) return alert("Debes llenar al menos una tinta completa.");

  // Si detecta MAXITONER o ACCURATE, forzar máquina a 32avos
  const usa32avos = colorantes.some(c => /MAXITONER|ACCURATE/i.test(c.tinta || ""));
  const maquinaFinal = usa32avos ? 32 : maquina;
  const rgbManual = (document.getElementById("fpRGB")?.value || "").trim().replace("#", "").toUpperCase();
  if (rgbManual && !/^[0-9A-F]{6}$/.test(rgbManual)) {
    return alert("El RGB debe tener exactamente 6 caracteres (0-9 y A-F), o déjalo vacío para calcularlo automáticamente.");
  }
  const rgbFinal = rgbManual || calcularRGBDesdeTintas(colorantes, base);

  // Auto-registrar cliente si es nuevo
  registrarClienteSiNuevo(cliente, "Registrado al guardar fórmula propia");

  const nuevaFormula = {
    codigo: codigo,
    nombre: nombre,
    marca: marca,
    linea: linea,
    tipo_pintura: linea,
    producto: producto || "PINTURA PREPARADA",
    base_color: base,
    tamano: tamanoEtiqueta,
    capacidad_madre: tamanoEtiqueta,
    maquina: maquinaFinal,
    cliente: cliente,
    notas: notas,
    formula: lineasFormula.join("\n"),
    rgb: rgbFinal,
    pagina: "",
    colorantes: colorantes,
    esPropia: true,
    fechaCreacion: new Date().toISOString()
  };

  window.FORMULAS_PROPIAS.unshift(nuevaFormula);
  guardarEnStorage("fc_formulas_propias", window.FORMULAS_PROPIAS);

  window.DATABASE_SW.unshift(nuevaFormula);
  guardarEnStorage("fc_conv_db", window.DATABASE_SW);

  cerrarModalPropia();
  if (typeof mostrarToast === 'function') mostrarToast("✅ Fórmula propia guardada con éxito");
  if (typeof renderGestorCatalogo === 'function') renderGestorCatalogo();
  if (typeof actualizarResumenDB === 'function') actualizarResumenDB();
  if (typeof llenarDatalistComparar === 'function') llenarDatalistComparar();
  if (typeof actualizarDashboard === 'function') actualizarDashboard();
  if (typeof renderizarListaClientes === 'function') renderizarListaClientes();
}

/* ==================== AJUSTES DE TINTE SOBRE TICKETS ==================== */

function abrirModalAjuste(index) {
  ajusteIndiceActual = index;
  const txtTintes = document.getElementById("ajusteTintes");
  const txtComentario = document.getElementById("ajusteComentario");

  if (txtTintes) txtTintes.value = "";
  if (txtComentario) txtComentario.value = "";

  const modal = document.getElementById("modalAjuste");
  if (modal) modal.style.display = "flex";
  if (txtTintes) txtTintes.focus();
}

function cerrarModalAjuste() {
  const modal = document.getElementById("modalAjuste");
  if (modal) modal.style.display = "none";
  ajusteIndiceActual = null;
}

function confirmarAjuste() {
  if (ajusteIndiceActual === null) return;
  const tintesTexto = document.getElementById("ajusteTintes").value.trim().toUpperCase();
  const motivo = document.getElementById("ajusteComentario").value.trim();

  if (!tintesTexto) {
    return alert("⚠️ Por favor, escribe al menos un tinte y su cantidad.");
  }

  const h = window.HISTORIAL_PREP[ajusteIndiceActual];
  const ahora = new Date();
  const formulaLimpia = tintesTexto.split("\n").filter(l => l.trim()).join(" | ");
  const obsFinal = motivo ? `Origen: ${h.contador} | Motivo: ${motivo}` : `Origen: ${h.contador}`;

  window.etiquetaTemporal = {
    contador: "AJUSTE-" + String(ahora.getTime()).slice(-6),
    fecha: ahora.toLocaleDateString('es-ES', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }),
    codigo: h.codigo,
    nombre: h.nombre,
    producto: "AJUSTE DE TINTE",
    base: h.base,
    tamano: h.tamano,
    comentarios: obsFinal,
    formula: formulaLimpia,
    formula_original: h.formula,
    imprimirFormula: true,
    tipo: "ajuste",
    usuario: h.usuario || "N/A",
    timestamp: ahora.getTime()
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
  if (elCont) elCont.textContent = window.etiquetaTemporal.contador;
  if (elCom) elCom.textContent = window.etiquetaTemporal.comentarios;

  if (elFormula) {
    elFormula.textContent = window.etiquetaTemporal.formula;
    elFormula.style.display = "block";
  }

  cerrarModalAjuste();
  const modalEt = document.getElementById("modalEtiqueta");
  if (modalEt) modalEt.style.display = "flex";
}

function guardarAjusteEnHistorial(registroAjuste) {
  window.HISTORIAL_PREP.unshift(registroAjuste);
  guardarEnStorage("fc_hist_prep", window.HISTORIAL_PREP);
  if (typeof aplicarFiltrosHistorial === 'function') aplicarFiltrosHistorial();
  if (typeof actualizarDashboard === 'function') actualizarDashboard();
}

/* ==================== EQUIVALENCIAS EMERALD / COLORSNAP ==================== */

function importarEquivalenciasJSON(event) {
  const file = event.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = function(e) {
    try {
      const nuevasEq = JSON.parse(e.target.result);
      DB_EQUIVALENCIAS = { ...DB_EQUIVALENCIAS, ...nuevasEq };
      guardarEnStorage("fc_equivalencias", DB_EQUIVALENCIAS);

      const total = Object.keys(DB_EQUIVALENCIAS).length;
      alert(`✅ ¡Éxito!\nSe cargaron ${Object.keys(nuevasEq).length} equivalencias nuevas.\nEn total tienes ${total} colores cruzados en memoria.`);
    } catch (err) {
      alert("❌ Error al leer el archivo de equivalencias:\n" + err.message);
    }
  };
  reader.readAsText(file);
}

function buscarEmerald() {
  let q = document.getElementById("emeraldBuscar").value.trim().toUpperCase();
  const cont = document.getElementById("emeraldResultados");
  if (!q || !cont) return;

  if (/^\d{4}$/.test(q)) q = "SW" + q;
  const eqData = DB_EQUIVALENCIAS[q];

  if (!eqData) {
    cont.innerHTML = `
      <div style="background: rgba(239, 68, 68, 0.1); border: 1px solid var(--alerta); padding: 15px; border-radius: 8px; color: var(--alerta);">
        ❌ El código <b>${safe(q)}</b> no se encontró en la base de datos Emerald. Verifica que esté bien escrito.
      </div>`;
    return;
  }

  const snapCode = eqData.codigo_snap;
  const cleanSnap = snapCode.toString().replace("SW", "").trim();
  const resEq = (window.DATABASE_SW || []).filter(f => f.codigo && f.codigo.toString().replace("SW", "").trim() === cleanSnap);

  if (resEq.length === 0) {
    cont.innerHTML = `
      <div style="background: rgba(239, 68, 68, 0.1); border: 1px solid var(--alerta); padding: 15px; border-radius: 8px; color: var(--alerta);">
        ⚠️ El código <b>${safe(q)}</b> (${safe(eqData.nombre_emerald)}) equivale a <b>${safe(snapCode)}</b>.<br><br>
        Sin embargo, el código <b>${safe(snapCode)}</b> no existe en tu catálogo local cargado.
      </div>`;
    return;
  }

  window.busquedaEmerald = resEq;
  window.emeraldContexto = {
    codigoEmerald: q,
    nombreEmerald: eqData.nombre_emerald,
    codigoSnap: snapCode,
    nombreSnap: eqData.nombre_snap
  };

  let html = `
    <div style="background: #8b5cf6; color: white; padding: 14px; border-radius: 10px; margin-bottom: 15px; font-weight: bold;">
      🔄 EQUIVALENCIA ENCONTRADA<br>
      <span style="font-size: 0.9rem; font-weight: normal;">
        El código Emerald <b>${safe(eqData.nombre_emerald)} (${safe(q)})</b> se prepara con la fórmula de <b>${safe(eqData.nombre_snap)} (${safe(snapCode)})</b>.
      </span>
    </div>`;

  resEq.forEach((f, i) => {
    const isNA = f.base_color === "N/A";
    const tono = obtenerTonoEstimado(f);
    html += `
      <div class="prep-item" style="border: 1px solid #8b5cf6; padding: 15px; border-radius: 12px; margin-bottom: 15px; background: var(--fondo);">
        <div class="prep-header-with-swatch">
          <span class="swatch-preview-box" style="background: #${tono.hex};" title="Tono: #${tono.hex}"></span>
          <div style="flex: 1; min-width: 0;">
            <div class="prep-titulo">${safe(f.codigo)} — ${safe(f.nombre)} ${isNA ? '<span class="badge-na">N/A - Sin Fórmula</span>' : ''}</div>
            <div class="prep-sub">
              <span class="badge-base">BASE: ${safe(f.base_color)}</span>
              <span>| Línea: ${safe(f.tipo_pintura)}</span>
              <span>| Marca: <b>${safe(f.marca || 'N/A')}</b></span>
              <span>| RGB: <b>#${tono.hex}</b></span>
            </div>
          </div>
        </div>
        ${!isNA ? `
        <div class="prep-opciones">
          <label>
            <input type="checkbox" id="chk-exacto-em-${i}" onchange="recalcularActual(${i}, 'em-')"> Mostrar fracciones exactas (1/256, 1/512)
          </label>
          <div class="prep-botones">
            <button class="btn secundario" onclick="verFormulaPreparar(${i}, 'LITRO', 1, 'em-')">🧪 Litro</button>
            <button class="btn secundario" onclick="verFormulaPreparar(${i}, 'GALON', 4, 'em-')">🥫 Galón</button>
            <button class="btn secundario" onclick="verFormulaPreparar(${i}, 'CUBETA', 19, 'em-')">🪣 Cubeta</button>
            <button class="btn secundario" onclick="verFormulaCustom(${i}, 'em-')">➕ Otro...</button>
          </div>
        </div>` : ''}
        <div class="prep-detalle" id="detalle-em-${i}">
          <div class="prep-detalle-header">
            <h4 style="margin: 0; color: var(--primario);">🎨 Fórmula a preparar</h4>
            <span class="small-note">Revisa el tono estimado y la dosificación de tintas</span>
          </div>
          <div class="prep-formula-txt" id="formula-txt-em-${i}"></div>
          <div class="fila">
            <label>Producto:
              <input type="text" id="prod-em-${i}" list="listaProductosDatalist" placeholder="Selecciona o escribe producto..." style="text-transform: uppercase;">
            </label>
            <label>Comentarios:
              <input type="text" id="com-em-${i}" placeholder="Opcional">
            </label>
            <label style="flex: 0.8;">👤 Operador:
              <input type="text" id="operador-em-${i}" class="campo-operador" readonly tabindex="-1" value="${typeof textoOperadorVisible === "function" ? textoOperadorVisible() : ""}" title="Se registra con tu usuario" style="font-weight: bold; text-transform: uppercase;">
            </label>
          </div>
          <label style="flex-direction: row; align-items: center; gap: 10px; cursor: pointer; margin-bottom: 10px;">
            <input type="checkbox" id="chk-formula-em-${i}"> Incluir fórmula en la etiqueta
          </label>
          <button class="btn exito" onclick="prepararEImprimir(${i}, 'em-')">🖨️ Generar Etiqueta</button>
        </div>
      </div>
    `;
  });

  cont.innerHTML = html;
}
