/* ==========================================================================
   FC FORMULARIOS V4 — GESTIÓN DE CATÁLOGO, FÓRMULAS PROPIAS Y AJUSTES
   ========================================================================== */

let editIndex = null;
let ajusteOrigenActual = null;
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
            <option>INDUSTRIAL</option><option>INDUSTRIAL ACCURATE</option>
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
      const compBadge = f.compartidaDe ? `<span style="background:#0ea5e9; color:white; padding:2px 6px; border-radius:4px; font-size:0.65rem; font-weight:bold;">🔗 COMPARTIDA · ${safe(typeof nombreSucursal === 'function' ? nombreSucursal(f.compartidaDe) : f.compartidaDe)}</span>` : (f.esPropia && f.compartida ? '<span style="background:#0ea5e9; color:white; padding:2px 6px; border-radius:4px; font-size:0.65rem; font-weight:bold;">🔗 COMPARTIDA</span>' : '');
      const accionesHtml = f.compartidaDe
        ? (typeof esAdminActual === 'function' && esAdminActual() ? `<button class="btn peligro" onclick="quitarCompartidaAdmin('${safe(f.id)}')">🗑️ Quitar</button>` : '')
        : `${f.esPropia ? `<button class="btn secundario" onclick="alternarCompartirPropia(${i})">${f.compartida ? '🔗 Dejar de compartir' : '🔗 Compartir'}</button>` : ''}<button class="btn secundario" onclick="editarFormulaCatalogo(${i})">✏️ Editar</button><button class="btn peligro" onclick="eliminarFormulaCatalogo(${i})">🗑️</button>`;
      return `
        <div class="manage-row">
          <div class="manage-row-main">
            <div class="manage-row-title">${safe(f.codigo)} — ${safe(f.nombre)} ${compBadge} ${f.esPropia ? '<span style="background:#a855f7; color:white; padding:2px 6px; border-radius:4px; font-size:0.65rem; font-weight:bold;">PROPIA</span>' : ''} ${cliBadge}</div>
            <div class="manage-row-meta">${safe(f.marca || 'SHERWIN WILLIAMS')} · ${safe(f.tipo_pintura || f.linea || 'BASE AGUA')} · Base ${safe(f.base_color || f.base || 'EXTRA WHITE')}${maqBadge} · ${(f.colorantes || []).length} tintas</div>
          </div>
          <div class="manage-row-actions">
            ${accionesHtml}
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
  if (i !== null) {
    const fx = window.DATABASE_SW[i];
    if (fx && fx.compartidaDe) { alert("🔗 Esta fórmula la compartió otra sucursal. Solo esa sucursal puede modificarla.\n\nSi necesitas una variante, usa \"🧬 Usar como base\"."); return; }
    if (fx?.agregadaAdmin) return editarAgregada(fx.id);
    if (fx && fx.esPropia) { abrirEditarFormulaPropia(fx); return; }
    if (fx && !fx.esPropia) {
      if (!esAdminParaFabrica()) {
        alert("🔒 Esta es una fórmula de fábrica y solo el administrador puede modificarla.\n\nSi necesitas una variante, usa el botón \"🧬 Usar como base\": hace una copia tuya y la original no se toca.");
        return;
      }
      if (!confirm("🔒 Vas a modificar una fórmula de FÁBRICA.\n\nEsto cambia la fórmula para todos. Si solo necesitas una variante, mejor cancela y usa \"🧬 Usar como base\".\n\n¿Continuar?")) return;
    }
  }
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
  if (editIndex !== null && !autorizarAccion("editar")) return;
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

    const clienteTxt = document.getElementById('edCliente').value.trim();
    const cliObj = registrarClienteSiNuevo(clienteTxt, "Registrado al editar fórmula");
    const cliente = cliObj ? cliObj.nombre : clienteTxt;
    const rgbFinal = rgb || calcularRGBDesdeTintas(colorantes, base, line);

    const prev = editIndex === null ? null : window.DATABASE_SW[editIndex];
    const f = {
      ...(prev || {}),
      clienteId: cliObj ? cliObj.id : '',
      codigo: code,
      nombre: name,
      marca: brand,
      tipo_pintura: line,
      base_color: base,
      rgb: rgbFinal,
      rgb_manual: !!rgb,
      cliente: cliente,
      pagina: document.getElementById('edPagina').value.trim() || 'N/A',
      formula: lineasLimpias.join('\n'),
      colorantes
    };

    const dup = window.DATABASE_SW.findIndex((x, idx) => idx !== editIndex && claveFormula(x) === claveFormula(f));
    if (dup >= 0) throw new Error('Ya existe una fórmula idéntica con esa marca, código, base y línea.');

    if (prev) {
      const det = _diffFormula(prev, f);
      if (det.length) {
        const motivo = (prompt('Motivo del cambio (obligatorio):', '') || '').trim();
        if (motivo.length < 3) throw new Error('Para guardar el cambio escribe el motivo (obligatorio).');
        f.cambios = guardarVersion(prev,motivo,det);
        f.fechaModificacion = new Date().toISOString();
      }
    }

    if (editIndex === null) window.DATABASE_SW.push(f);
    else { window.DATABASE_SW[editIndex] = f; auditar("Editar catálogo",descripcionRegistro(f)); }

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
  if (f.compartidaDe) return alert('🔗 Esta fórmula la compartió otra sucursal. Solo el administrador puede quitarla.');
  if (!f.esPropia && !esAdminParaFabrica()) return alert('🔒 Las fórmulas de fábrica solo las puede eliminar el administrador.');
  if (f.agregadaAdmin) return eliminarFormulaAgregada(f.id);
  if (f.compartida && !autorizarAccion("editar")) return;
  if (!confirm(`¿Eliminar ${f.codigo} — ${f.nombre} de ${f.marca || 'Sherwin Williams'}? Podrás recuperarla en la papelera local.`)) return;

  const original = f.esPropia ? window.FORMULAS_PROPIAS.find(x=>x===f || (f.id && x.id===f.id)) : f;
  if (!original) return alert("No se encontró el original. Actualiza el catálogo.");
  return enviarPapelera(f.esPropia?"propias":"fabrica",[original],()=>{
  window.DATABASE_SW = window.DATABASE_SW.filter(x=>x!==f);
  if (f.esPropia) {
    window.FORMULAS_PROPIAS = window.FORMULAS_PROPIAS.filter(x=>x!==original);
    guardarEnStorage("fc_formulas_propias",window.FORMULAS_PROPIAS);
  }
  if (f.esPropia && f.compartida) { _quitarCopiaCompartida(f.id); }
  guardarEnStorage('fc_conv_db', window.DATABASE_SW);
  if (typeof actualizarResumenDB === 'function') actualizarResumenDB();
  if (typeof llenarDatalistComparar === 'function') llenarDatalistComparar();
  renderGestorCatalogo();
  if (typeof actualizarDashboard === 'function') actualizarDashboard();
  });
}

/* ==================== FÓRMULAS PROPIAS DE TIENDA ==================== */

function abrirNuevaFormulaPropia(clientePreseleccionado = "") {
  window._fpEdit = null;
  _prepararModoModalPropia("nuevo", {});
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
  if (elMaq) elMaq.value = divisionTinta({});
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

/* ==================== COMPARTIR FÓRMULAS PROPIAS ENTRE SUCURSALES ==================== */

function _copiaParaCompartir(f) {
  const c = JSON.parse(JSON.stringify(f));
  c.id = "cp_" + f.id;
  c.idOrigen = f.id;
  c.esPropia = false;
  delete c.compartida; delete c.cliente; delete c.clienteId;      // el cliente es privado de la sucursal
  c.compartidaDe = (typeof sucursalTrabajo === "function") ? sucursalTrabajo() : "";
  c.compartidaPor = (typeof FC_AUTH !== "undefined" && FC_AUTH.perfil && FC_AUTH.perfil.nombre) || "";
  return c;
}

function _quitarCopiaCompartida(idOrigen) {
  const antes = (window.FORMULAS_COMPARTIDAS || []).length;
  for (const c of window.FORMULAS_COMPARTIDAS || []) {
    if (c.idOrigen===idOrigen) marcarBajaCompartida(c.id);
  }
  window.FORMULAS_COMPARTIDAS = (window.FORMULAS_COMPARTIDAS || []).filter(x => !(x && x.idOrigen === idOrigen));
  if (window.FORMULAS_COMPARTIDAS.length !== antes) guardarEnStorage("fc_formulas_compartidas", window.FORMULAS_COMPARTIDAS);
  if (typeof reconciliarCompartidas === "function") reconciliarCompartidas();
}

function alternarCompartirPropia(i) {
  if (!autorizarAccion("editar")) return;
  const f = (window.DATABASE_SW || [])[i];
  if (!f || !f.esPropia) return;
  if (f.compartida) {
    if (!confirm(`¿Dejar de compartir ${f.codigo} — ${f.nombre}?\n\nLas otras sucursales ya no la verán. La tuya se queda.`)) return;
    _quitarCopiaCompartida(f.id);
    f.compartida = false;
  } else {
    if (!confirm(`¿Compartir ${f.codigo} — ${f.nombre} con TODAS las sucursales?\n\nLa verán y podrán usarla (no se comparte el nombre del cliente). Solo tu sucursal podrá modificarla.`)) return;
    if (!Array.isArray(window.FORMULAS_COMPARTIDAS)) window.FORMULAS_COMPARTIDAS = [];
    const copia = _copiaParaCompartir(f);
    window.FORMULAS_COMPARTIDAS = window.FORMULAS_COMPARTIDAS.filter(x => !(x && x.idOrigen === f.id));
    window.FORMULAS_COMPARTIDAS.unshift(copia);
    guardarEnStorage("fc_formulas_compartidas", window.FORMULAS_COMPARTIDAS);
    f.compartida = true;
  }
  guardarEnStorage("fc_formulas_propias", window.FORMULAS_PROPIAS);
  guardarEnStorage("fc_conv_db", window.DATABASE_SW);
  renderGestorCatalogo();
  if (typeof mostrarToast === "function") mostrarToast(f.compartida ? "🔗 Fórmula compartida con todas las sucursales" : "Dejó de compartirse");
}

// Si una propia compartida se edita, la copia compartida se actualiza sola
function refrescarCompartidasDePropias() {
  let cambio = false;
  (window.FORMULAS_PROPIAS || []).forEach(f => {
    if (!f || !f.compartida) return;
    const nueva = _copiaParaCompartir(f);
    const i = (window.FORMULAS_COMPARTIDAS || []).findIndex(x => x && x.idOrigen === f.id);
    if (i < 0) { window.FORMULAS_COMPARTIDAS.unshift(nueva); cambio = true; }
    else if (JSON.stringify(window.FORMULAS_COMPARTIDAS[i]) !== JSON.stringify(nueva)) { window.FORMULAS_COMPARTIDAS[i] = nueva; cambio = true; }
  });
  if (cambio) guardarEnStorage("fc_formulas_compartidas", window.FORMULAS_COMPARTIDAS);
}

function quitarCompartidaAdmin(id) {
  if (!(typeof esAdminActual === "function" && esAdminActual())) return;
  const f = (window.FORMULAS_COMPARTIDAS || []).find(x => x && x.id === id);
  if (!f) return;
  if (!confirm(`¿Quitar ${f.codigo} — ${f.nombre} (de ${f.compartidaDe}) de las fórmulas compartidas para TODAS las sucursales?`)) return;
  marcarBajaCompartida(id);
  window.FORMULAS_COMPARTIDAS = window.FORMULAS_COMPARTIDAS.filter(x => x.id !== id);
  guardarEnStorage("fc_formulas_compartidas", window.FORMULAS_COMPARTIDAS);
  reconciliarCompartidas();
  renderGestorCatalogo();
  if (typeof actualizarResumenDB === "function") actualizarResumenDB();
}

/* ==================== FÓRMULAS FALTANTES AGREGADAS AL CATÁLOGO (solo admin) ==================== */

function abrirAgregarFormulaCatalogo(sugerido = "") {
  if (typeof esAdminActual === "function" && !esAdminActual()) return alert("Solo el administrador puede agregar fórmulas al catálogo.");
  abrirNuevaFormulaPropia("");
  _prepararModoModalPropia("catalogo", {});
  const sug = String(sugerido || "").trim().toUpperCase();
  if (sug) {
    const esCodigo = !/\s/.test(sug) && sug.length <= 14;
    const el = document.getElementById(esCodigo ? "fpCodigo" : "fpNombre");
    if (el) el.value = sug;
  }
  const marcaFiltro = document.getElementById("prepFiltroMarca")?.value || document.getElementById("filtroMarcaBusqueda")?.value || "";
  const m = document.getElementById("fpMarca");
  if (m && marcaFiltro && marcaFiltro !== "TODAS") m.value = marcaFiltro;
  if (m) m.focus();
}

function htmlAgregarFaltante(q) {
  if (typeof esAdminActual === "function" && !esAdminActual()) return "";
  const txt = String(q || "").replace(/[<>"'&]/g, "");
  return `<p><button class="btn secundario" type="button" onclick="abrirAgregarFormulaCatalogo('${txt}')">➕ Agregar${txt ? ' “' + txt + '”' : ''} al catálogo</button></p>`;
}

function renderAgregadasCatalogo() {
  const cont = document.getElementById("agregadasLista");
  if (!cont) return;
  const lista = window.FORMULAS_AGREGADAS || [];
  if (!lista.length) { cont.innerHTML = '<p class="small-note">Todavía no has agregado fórmulas faltantes.</p>'; return; }
  cont.innerHTML = lista.map(f => `
    <div class="fila" style="align-items:center; border-bottom:1px solid var(--borde); padding:6px 0; gap:8px;">
      <div style="flex:1;"><b>${safe(f.marca || "")}</b> · ${safe(f.codigo)} — ${safe(f.nombre)}<br><small style="color:var(--txt-suave);">${safe(f.tipo_pintura || "")} · ${safe(f.base_color || "")} · agregada por ${safe(f.agregadoPor || "admin")}</small></div>
      <button class="btn secundario btn-sm" type="button" onclick="verFormulaAgregada('${safe(f.id)}')">Ver</button>
      ${esAdminActual() ? `<button class="btn secundario btn-sm" type="button" data-id="${safe(f.id)}" onclick="editarAgregada(this.dataset.id)">Editar</button>` : ""}
      <button class="btn peligro btn-sm" type="button" onclick="eliminarFormulaAgregada('${safe(f.id)}')">🗑️</button>
    </div>`).join("");
}

function verFormulaAgregada(id) {
  const f = (window.FORMULAS_AGREGADAS || []).find(x => x && x.id === id);
  if (!f) return;
  const tintas = (f.colorantes || []).map(c => `${c.tinta} = ${(c.oz_galon || 0).toFixed(3)} oz/gal`).join("\n");
  alert(`${f.marca} ${f.codigo} — ${f.nombre}\n${f.tipo_pintura} · base ${f.base_color}\n\n${tintas}`);
}

function eliminarFormulaAgregada(id) {
  if (typeof esAdminActual === "function" && !esAdminActual()) return alert("Solo el administrador puede hacer esto.");
  const f = (window.FORMULAS_AGREGADAS || []).find(x => x && x.id === id);
  if (!f) return;
  if (!confirm(`¿Quitar ${f.marca} ${f.codigo} — ${f.nombre} del catálogo de todos los celulares?`)) return;
  return enviarPapelera("agregadas",[f],()=>{
  window.FORMULAS_AGREGADAS = window.FORMULAS_AGREGADAS.filter(x => x.id !== id);
  window.DATABASE_SW = (window.DATABASE_SW || []).filter(x => !(x && x.id === id));
  guardarEnStorage("fc_formulas_agregadas", window.FORMULAS_AGREGADAS);
  guardarEnStorage("fc_conv_db", window.DATABASE_SW);
  renderAgregadasCatalogo();
  if (typeof renderGestorCatalogo === "function") renderGestorCatalogo();
  if (typeof actualizarResumenDB === "function") actualizarResumenDB();
  });
}

function cerrarModalPropia() {
  window._fpEdit = null;
  const m = document.getElementById("modalNuevaFormula");
  if (m) m.style.display = "none";
}

function agregarFilaTintePropia(nombreDefault = "", cantDefault = "") {
  const dl = document.getElementById("listaTintasDatalist");
  if (dl) {
    const requeridas = ["BLANCO", "BLEN A COLOR", "MAXITONER", "ACCURATE"];
    if(sucursalTrabajo()==='shagun') requeridas.push(...maxitoner147.map(([k,n])=>n+' ('+k+')'));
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

function calcularRGBDesdeTintas(colorantes, baseColor = "EXTRA WHITE", tipoPintura = "") {
  // Usa el modelo calibrado con fórmulas reales de Sherwin-Williams (js/rgb-model.js)
  if (typeof estimarRGBModelo === "function") return estimarRGBModelo(colorantes, baseColor, tipoPintura);
  return "";
}

/* ==================== REGISTRO AUTOMÁTICO DE CLIENTES ==================== */

function registrarClienteSiNuevo(nombre, nota = "Registrado al guardar fórmula") {
  const cliente = String(nombre || "").trim().replace(/\s+/g, " ");
  if (!cliente || !Array.isArray(window.CLIENTES)) return null;
  const idExiste = typeof clienteIdPorNombre === "function" ? clienteIdPorNombre(cliente) : "";
  if (idExiste) return window.CLIENTES.find(c => c.id === idExiste) || null;
  const nuevo = {
    id: typeof nuevoIdCliente === "function" ? nuevoIdCliente() : "cli_" + Date.now(),
    nombre: cliente,
    telefono: "",
    contacto: "",
    notas: nota,
    activo: true,
    fechaCreacion: new Date().toISOString()
  };
  window.CLIENTES.push(nuevo);
  if (typeof persistirClientes === "function") persistirClientes();
  return nuevo;
}

/* ==================== EDITAR FÓRMULAS: MOTIVO E HISTORIAL DE CAMBIOS ==================== */

const _CAMPOS_CAMBIO = [
  ["codigo", "Código"], ["nombre", "Nombre"], ["marca", "Marca"], ["tipo_pintura", "Línea"],
  ["base_color", "Base"], ["tamano", "Tamaño"], ["producto", "Producto"], ["maquina", "Máquina"],
  ["cliente", "Cliente"], ["notas", "Notas"], ["formula", "Fórmula"], ["rgb", "RGB"], ["pagina", "Página"]
];

function _textoCampoCambio(v) {
  return String(v == null ? "" : v).split("\n").map(x => x.trim()).filter(Boolean).join(" · ");
}

/** Lista de lo que cambió entre dos versiones de una fórmula */
function _diffFormula(antes, despues) {
  const det = [];
  _CAMPOS_CAMBIO.forEach(([k, etiqueta]) => {
    const a = _textoCampoCambio(antes[k]);
    const d = _textoCampoCambio(despues[k]);
    if (despues[k] === undefined && k !== "cliente" && k !== "notas") return;
    if (a !== d) det.push({ c: etiqueta, a, d });
  });
  return det;
}

function _quienCambia() {
  if (typeof _nombreAdmin === "function" && _nombreAdmin()) return _nombreAdmin();
  return localStorage.getItem("fc_operador_actual") || "";
}

function guardarVersion(f,motivo,det){
  const campos='codigo nombre producto marca tipo tipo_pintura linea base base_color tamano capacidad_madre maquina notas formula rgb colorantes esPropia agregadaAdmin'.split(' ');
  const anterior=JSON.parse(JSON.stringify(Object.fromEntries(campos.map(k=>[k,f[k]]))));
  const cambios=[...(f.cambios||[]),{..._nuevaEntradaCambio(motivo,det),anterior}].slice(-30);
  return cambios.map((c,i)=>{
    if(i>=cambios.length-5) return c;
    const {anterior,...detalle}=c;
    return detalle;
  });
}

function _nuevaEntradaCambio(motivo, det) {
  return { fecha: new Date().toISOString(), por: _quienCambia(), motivo: motivo, det: det };
}

function esAdminParaFabrica() {
  return typeof esAdminActual === "function" && esAdminActual();
}

function verCambiosFormula(i) {
  const f = (window.DATABASE_SW || [])[i];
  if (!f) return;
  let m = document.getElementById("modalCambiosFormula");
  if (!m) {
    m = document.createElement("div");
    m.id = "modalCambiosFormula";
    m.className = "modal-editor";
    document.body.appendChild(m);
  }
  const cambios = (f.cambios || []).slice().reverse();
  const items = cambios.length ? cambios.map((c,j) => {
    const fecha = new Date(c.fecha);
    const fTxt = isNaN(fecha.getTime()) ? "" : fecha.toLocaleDateString("es-MX") + " " + fecha.toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" });
    const det = (c.det || []).map(d => `<li><b>${safe(d.c)}:</b> <span style="color:#f87171; text-decoration:line-through;">${safe(d.a || "(vacío)")}</span> → <span style="color:#4ade80;">${safe(d.d || "(vacío)")}</span></li>`).join("");
    return `<div style="border:1px solid var(--borde); border-radius:8px; padding:10px; margin-bottom:10px;">
      <div style="font-size:0.8rem; color:var(--txt-suave);">📅 ${safe(fTxt)} · 👤 ${safe(c.por || "—")}</div>
      <div style="margin:4px 0;"><b>Motivo:</b> ${safe(c.motivo || "—")}</div>
      ${c.anterior&&puedeAjustar("editar")?'<button class="btn" data-version="'+j+'">Recuperar como copia</button>':''}
      ${det ? `<ul style="margin:4px 0 0 18px; padding:0; font-size:0.85rem;">${det}</ul>` : ""}
    </div>`;
  }).join("") : '<p class="small-note">Esta fórmula no se ha modificado.</p>';
  m.innerHTML = `<div class="modal-editor-card" style="max-width:640px;">
    <h3>🕘 Cambios de ${safe(f.codigo)} — ${safe(f.nombre)}</h3>
    <div style="max-height:60vh; overflow-y:auto;">${items}</div>
    <div class="modal-editor-actions"><button class="btn" onclick="document.getElementById('modalCambiosFormula').classList.remove('visible')">Cerrar</button></div>
  </div>`;
  const sesion=contextoSeguro();
  m.querySelectorAll('[data-version]').forEach(b=>b.onclick=()=>{
    if(sesion!==contextoSeguro()||!puedeAjustar('editar')) return;
    const anterior=cambios[b.dataset.version].anterior;
    m.classList.remove("visible");
    _llenarModalPropia(anterior,"base");
    _prepararModoModalPropia("base",anterior);
  });
  m.classList.add("visible");
}

/** Llena la ventana de captura con los datos de una fórmula (para editarla o usarla como base) */
function _llenarModalPropia(f, modo) {
  abrirNuevaFormulaPropia("");
  const set = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
  set("fpCodigo", modo === "base" ? "" : (f.codigo || ""));
  set("fpNombre", f.nombre || "");
  set("fpMarca", f.marca || "SHERWIN WILLIAMS");
  set("fpLinea", f.tipo_pintura || f.linea || "BASE AGUA");
  set("fpBase", f.base_color || f.base || "EXTRA WHITE");
  set("fpMaquina", String(f.maquina || divisionTinta(f)));
  set("fpCliente", modo === "base" ? "" : (f.cliente || ""));
  set("fpProducto", f.producto && f.producto !== "PINTURA PREPARADA" ? f.producto : (f.producto || ""));
  set("fpNotas", f.notas || "");
  set("fpRGB", String(f.rgb || "").replace("#", ""));

  // Tamaño
  let tamBase = 4;
  const selTam = document.getElementById("fpTamano");
  const tamTxt = String(f.tamano || f.capacidad_madre || "").toUpperCase();
  if ((!f.esPropia && !f.agregadaAdmin) || !tamTxt || /GAL[OÓ]N/.test(tamTxt)) { tamBase = 4; set("fpTamano", "4"); }
  else if (tamTxt === "1 LT") { tamBase = 1; set("fpTamano", "1"); }
  else if (/CUBETA/.test(tamTxt)) { tamBase = 19; set("fpTamano", "19"); }
  else {
    set("fpTamano", "__CUSTOM__");
    set("fpTamanoCustom", tamTxt);
    const cu = document.getElementById("fpTamanoCustom");
    if (cu) cu.style.display = "block";
    const mt = tamTxt.match(/(\d+(?:\.\d+)?)/);
    tamBase = mt ? (parseFloat(mt[1]) || 4) : 4;
  }
  if (selTam && !selTam.value) selTam.value = "4";

  // Tintas
  const cont = document.getElementById("fpTintesList");
  if (cont) cont.innerHTML = "";
  let lineas = [];
  if (f.tipo === "igualacion" && f.colorantes?.length && f.formula?.includes("(~")) {
    // El texto del ticket redondea la dosis. Recuperar el valor del mezclador.
    lineas = f.colorantes.map(c => {
      const oz = Number(c.oz_litro) * tamBase;
      const dosis = Number.isInteger(oz * 512) ? formatearOZExacto(oz * 128) : oz.toFixed(12) + " OZ";
      return [c.tinta, dosis];
    });
  } else if ((f.esPropia || f.agregadaAdmin) && f.formula) {
    lineas = String(f.formula).split("\n").map(l => l.trim()).filter(Boolean).map(l => {
      const sep = l.includes("=") ? "=" : ":";
      const partes = l.split(sep);
      return [partes[0].trim(), partes.slice(1).join(sep).trim()];
    });
  } else {
    const maq = Number(f.maquina) || 64;
    lineas = (f.colorantes || []).map(c => {
      let ozGalon = Number(c.oz_galon) || 0;
      if (!ozGalon && Number(c.oz_litro) > 0) ozGalon = Number(c.oz_litro) * 4;
      else if (!ozGalon && Number(c.oz_cubeta) > 0) ozGalon = Number(c.oz_cubeta) / 5;
      const cantTxt = typeof formatearOZConMaquina === "function" ? formatearOZConMaquina(ozGalon * 128, maq, false) : ozGalon.toFixed(4) + " OZ";
      return [c.tinta || "", cantTxt];
    });
  }
  if (!lineas.length) agregarFilaTintePropia();
  lineas.forEach(([t, c]) => agregarFilaTintePropia(t, c));
}

function _prepararModoModalPropia(modo, f) {
  window._fpEdit = modo === "editar" ? { id: f.id, modo: "editar" } : (modo === "catalogo" ? { modo: "catalogo" } : modo === "base" ? { modo: "base", desde: `${f.codigo} — ${f.nombre}` } : null);
  const tit = document.getElementById("fpTitulo");
  const sub = document.getElementById("fpSubtitulo");
  const wrap = document.getElementById("fpMotivoWrap");
  const btn = document.getElementById("fpBtnGuardar");
  const esCat = modo === "catalogo";
  ["fpFilaClienteProd"].forEach(id => { const e = document.getElementById(id); if (e) e.style.display = esCat ? "none" : ""; });
  if (esCat) {
    if (tit) tit.textContent = "➕ Agregar fórmula faltante al catálogo";
    if (sub) sub.textContent = "Para una fórmula de fábrica que no se cargó (ej. Comex 764). Queda como fórmula de catálogo para los dispositivos de esta sucursal, con la marca que elijas. Captura las tintas tal como vienen en el libro.";
    if (wrap) wrap.style.display = "none";
    const mot0 = document.getElementById("fpMotivo"); if (mot0) mot0.value = "";
    if (btn) btn.textContent = "💾 Guardar en el catálogo";
    return;
  }
  if (tit) tit.textContent = modo === "editar" ? "✏️ Editar Fórmula Propia" : (modo === "base" ? "🧬 Nueva fórmula a partir de otra" : "➕ Agregar Fórmula Propia");
  if (sub) sub.textContent = modo === "editar"
    ? "Cambia lo que necesites. Al guardar se anota quién, cuándo y por qué se cambió."
    : (modo === "base" ? `Copia de ${f.codigo} — ${f.nombre}. La original no se modifica: cambia el nombre/código y las tintas que necesites.`
      : "Escribe los datos básicos y luego agrega las tintas una por una.");
  if (wrap) wrap.style.display = modo === "editar" ? "block" : "none";
  const mot = document.getElementById("fpMotivo");
  if (mot) mot.value = "";
  if (btn) btn.textContent = modo === "editar" ? "💾 Guardar Cambios" : "💾 Guardar Fórmula";
}

function editarAgregada(id) {
  if (!esAdminActual()) return alert("Solo un administrador puede modificar el catálogo general.");
  const f = (window.FORMULAS_AGREGADAS || []).find(x => id && x.id === id);
  if (!f || f.compartidaDe) return alert("Revisa las fórmulas agregadas en Configuración antes de editar.");
  abrirEditarFormulaPropia(f, true);
}

function editarDesdePreparar(i) {
  const f = window.busquedaActual[i];
  if (!f || f.compartidaDe || !_tabPermitida("tab-prep")) return;
  if (f.agregadaAdmin) return editarAgregada(f.id);
  if (f.esPropia) abrirEditarFormulaPropia(f);
}

function abrirEditarFormulaPropia(f, agregada = false) {
  if (f.compartidaDe || (agregada ? !esAdminActual() : !f.esPropia)) return;
  if (!autorizarAccion("editar")) return;
  if (!agregada) {
    const propia = (window.FORMULAS_PROPIAS || []).find(x => f.id && x.id === f.id);
    if (!propia) return alert("No se encontró la fórmula en esta sucursal. Revisa la sincronización.");
    f = propia;
  }
  _llenarModalPropia(f, "editar");
  _prepararModoModalPropia("editar", f);
  Object.assign(window._fpEdit, {agregada, contexto:contextoSeguro(), version:JSON.stringify(f)});
  if (agregada) {
    document.getElementById("fpTitulo").textContent = "Editar fórmula del catálogo";
    document.getElementById("fpSubtitulo").textContent = "El cambio afecta al catálogo de esta sucursal. Indica el motivo.";
    document.getElementById("fpFilaClienteProd").style.display = "none";
  }
}

/** Hace una copia de cualquier fórmula (también las de fábrica) para modificarla sin tocar la original */
function usarFormulaComoBase(i, clienteId) {
  const f = (window.DATABASE_SW || [])[i];
  if (!f) return;
  _llenarModalPropia(f, "base");
  _prepararModoModalPropia("base", f);
  if (clienteId && typeof obtenerClientePorId === "function") {
    const c = obtenerClientePorId(clienteId);
    const el = document.getElementById("fpCliente");
    if (c && el) el.value = c.nombre;
  }
  if (typeof cerrarModalFormulasCliente === "function") cerrarModalFormulasCliente();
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

  const agregada = window._fpEdit?.agregada === true;
  const modoCat = agregada || window._fpEdit?.modo === "catalogo";
  if (modoCat && typeof esAdminActual === "function" && !esAdminActual()) return alert("Solo el administrador puede agregar fórmulas al catálogo.");
  const modoEditar = !!(window._fpEdit && window._fpEdit.modo === "editar");
  const motivoCambio = (document.getElementById("fpMotivo")?.value || "").trim();
  if (modoEditar && !autorizarAccion("editar")) return;
  const fuente = agregada ? window.FORMULAS_AGREGADAS : window.FORMULAS_PROPIAS;
  const original = modoEditar && window._fpEdit.id ? (fuente || []).find(x => x && String(x.id) === String(window._fpEdit.id)) : null;
  if (modoEditar && (!original || original.compartidaDe || contextoSeguro() !== window._fpEdit.contexto ||
      JSON.stringify(original) !== window._fpEdit.version)) {
    return alert("La fórmula o la sesión cambió. Vuelve a abrir la fórmula antes de guardar.");
  }
  if (modoEditar && motivoCambio.length < 3) {
    document.getElementById("fpMotivo")?.focus();
    return alert("Escribe el motivo del cambio (obligatorio). Ej.: \"Cliente pidió más oscuro\".");
  }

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
    if (!nombreTinta && !cantTinta) return;
    if (!nombreTinta || !cantTinta) { errorEnTinta = true; return; }

    const total128 = parsearCantidad(cantTinta);
    if (total128 === null) {
      errorEnTinta = true;
      return;
    }

    lineasFormula.push(`${nombreTinta} = ${cantTinta}`);

    let oz = total128 / 128;
    let oz_litro = 0, oz_galon = 0, oz_cubeta = 0;

    if (original?.tipo === "igualacion") {
      oz_litro = oz / tamanoBase;
      oz_galon = oz_litro * 4;
      oz_cubeta = oz_litro * 19;
    } else if (tamanoBase === 19) {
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

  const maquinaFinal = maquina;
  const rgbManual = (document.getElementById("fpRGB")?.value || "").trim().replace("#", "").toUpperCase();
  if (rgbManual && !/^[0-9A-F]{6}$/.test(rgbManual)) {
    return alert("El RGB debe tener exactamente 6 caracteres (0-9 y A-F), o déjalo vacío para calcularlo automáticamente.");
  }
  const rgbFinal = rgbManual || calcularRGBDesdeTintas(colorantes, base, linea);

  // Auto-registrar cliente si es nuevo
  const cliObj = modoCat ? null : registrarClienteSiNuevo(cliente, "Registrado al guardar fórmula propia");
  const clienteFinal = cliObj ? cliObj.nombre : cliente;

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
    cliente: clienteFinal,
    clienteId: cliObj ? cliObj.id : "",
    notas: notas,
    formula: lineasFormula.join("\n"),
    rgb: rgbFinal,
    rgb_manual: !!rgbManual,
    pagina: "",
    colorantes: colorantes,
    esPropia: !modoCat,
    fechaCreacion: new Date().toISOString()
  };
  if (modoCat) { nuevaFormula.agregadaAdmin = true; nuevaFormula.agregadoPor = (typeof FC_AUTH !== "undefined" && FC_AUTH.perfil && FC_AUTH.perfil.nombre) || "admin"; nuevaFormula.cliente = ""; nuevaFormula.clienteId = ""; nuevaFormula.producto = ""; }

  if (original) {
    nuevaFormula.pagina = original.pagina || "";
    if (agregada) {
      nuevaFormula.agregadoPor = original.agregadoPor || "admin";
      if (claveFormula(original) !== claveFormula(nuevaFormula) && window.DATABASE_SW.some(x =>
          !x.esPropia && x.id !== original.id && claveFormula(x) === claveFormula(nuevaFormula))) {
        return alert("Ya existe esa combinación de código, marca, base y línea.");
      }
    }
    const det = _diffFormula(original, nuevaFormula);
    if (!det.length) {
      cerrarModalPropia();
      if (typeof mostrarToast === 'function') mostrarToast("No cambiaste nada, no se guardó");
      return;
    }
    const cambios = guardarVersion(original,motivoCambio,det);
    delete nuevaFormula.fechaCreacion;
    auditar("Editar fórmula",descripcionRegistro(original)+" · "+motivoCambio);
    Object.assign(original, nuevaFormula, { cambios: cambios, fechaModificacion: new Date().toISOString() });
    const enDB = (window.DATABASE_SW || []).find(x => x && x.id && String(x.id) === String(original.id));
    if (enDB && enDB !== original) Object.assign(enDB, original);
    if (!enDB) window.DATABASE_SW.push(original);
    guardarEnStorage(agregada ? "fc_formulas_agregadas" : "fc_formulas_propias", fuente);
    if (document.getElementById("tab-prep").classList.contains("activo")) buscarParaPreparar();
    guardarEnStorage("fc_conv_db", window.DATABASE_SW);
  } else if (modoCat) {
    const dup = (window.DATABASE_SW || []).find(x => x && !x.esPropia && normalizar(x.codigo) === normalizar(nuevaFormula.codigo) && String(x.marca || "SHERWIN WILLIAMS").toUpperCase() === marca && (x.tipo_pintura || x.linea || "BASE AGUA") === linea && normalizar(x.base_color || "") === normalizar(base));
    if (dup && !confirm(`Ya existe ${dup.marca || "SHERWIN WILLIAMS"} ${dup.codigo} — ${dup.nombre} en ese catálogo (${linea}, base ${base}).\n\n¿Agregar otra de todos modos?`)) return;
    nuevaFormula.id = "ag_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    if (!Array.isArray(window.FORMULAS_AGREGADAS)) window.FORMULAS_AGREGADAS = [];
    window.FORMULAS_AGREGADAS.unshift(nuevaFormula);
    window.DATABASE_SW.push(nuevaFormula);
    guardarEnStorage("fc_formulas_agregadas", window.FORMULAS_AGREGADAS);
    guardarEnStorage("fc_conv_db", window.DATABASE_SW);
  } else {
    if (formulaRepetida(nuevaFormula)) return;
    nuevaFormula.id = "fp_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    if (window._fpEdit && window._fpEdit.modo === "base") nuevaFormula.creadaDesde = window._fpEdit.desde;
    window.FORMULAS_PROPIAS.unshift(nuevaFormula);
    guardarEnStorage("fc_formulas_propias", window.FORMULAS_PROPIAS);

    window.DATABASE_SW.unshift(nuevaFormula);
    guardarEnStorage("fc_conv_db", window.DATABASE_SW);
  }

  window._fpEdit = null;
  cerrarModalPropia();
  if(!original) auditar("Alta de fórmula",descripcionRegistro(nuevaFormula));
  if (typeof mostrarToast === 'function') mostrarToast(original ? "✅ Cambios guardados" : (modoCat ? "✅ Fórmula agregada al catálogo" : "✅ Fórmula propia guardada con éxito"));
  if (typeof renderGestorCatalogo === 'function') renderGestorCatalogo();
  if (typeof actualizarResumenDB === 'function') actualizarResumenDB();
  if (typeof llenarDatalistComparar === 'function') llenarDatalistComparar();
  if (typeof actualizarDashboard === 'function') actualizarDashboard();
  if (typeof renderizarListaClientes === 'function') renderizarListaClientes();
  if (typeof renderAgregadasCatalogo === 'function') renderAgregadasCatalogo();
  try { refrescarCompartidasDePropias(); } catch (e) {}
}

/* ==================== AJUSTES DE TINTE SOBRE TICKETS ==================== */

function abrirModalAjuste(index) {
  ajusteOrigenActual = window.HISTORIAL_PREP[index];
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
  ajusteOrigenActual = null;
}

async function confirmarAjuste() {
  if (ajusteOrigenActual === null) return;
  const tintesTexto = document.getElementById("ajusteTintes").value.trim().toUpperCase();
  const motivo = document.getElementById("ajusteComentario").value.trim();

  if (!tintesTexto) {
    return alert("⚠️ Por favor, escribe al menos un tinte y su cantidad.");
  }

  const h = ajusteOrigenActual;
  const operador = await obtenerOperador();
  if (!operador || h !== ajusteOrigenActual) return;
  if (!window.HISTORIAL_PREP.includes(h)) {
    cerrarModalAjuste();
    return alert("El historial cambió. Abre de nuevo el ticket para verificarlo.");
  }
  const ahora = new Date();
  const formulaLimpia = tintesTexto.split("\n").filter(l => l.trim()).join(" | ");
  const obsFinal = motivo ? `Origen: ${h.contador} | Motivo: ${motivo}` : `Origen: ${h.contador}`;

  window.etiquetaTemporal = {
    contador: "AJUSTE-" + String(ahora.getTime()).slice(-6),
    fecha: ahora.toLocaleDateString('es-ES', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }),
    codigo: h.codigo,
    nombre: h.nombre,
    producto: "AJUSTE DE TINTE",
    tipo_pintura: h.tipo_pintura || h.linea || "",
    base: h.base,
    tamano: h.tamano,
    comentarios: obsFinal,
    formula: formulaLimpia,
    formula_original: h.formula,
    imprimirFormula: true,
    tipo: "ajuste",
    origenId: h.id || "",
    origenFolio: String(h.contador ?? "").trim(),
    motivo,
    marca: h.marca || "",
    operadorAjuste: operador,
    usuario: operador,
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
  etqAbrirVista();
}

function guardarAjusteEnHistorial(registroAjuste) {
  insertarTicketUnico(registroAjuste);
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

function codigoEmerald(valor) {
  const c = String(valor ?? '').trim().toUpperCase().replace(/^SW[\s-]*/, '');
  return /^\d{4}$/.test(c) ? 'SW'+c : '';
}

function limpiarEmerald() {
  window.busquedaEmerald = [];
  window.emeraldContexto = null;
  if (window.prepTemporal?.prefix==='em-') window.prepTemporal=null;
  document.getElementById('emeraldResultados').replaceChildren();
}

let consultaEmerald = 0;
function agregarFaltantesEmerald(local, origen) {
  const presentes = new Set(Object.entries(local || {}).filter(([,v])=>destinoEmerald(v)).map(([k])=>codigoEmerald(k)));
  const resultado = {...local};
  let cantidad=0;
  for (const [k,v] of Object.entries(origen || {})) {
    const codigo=codigoEmerald(k);
    if (!codigo || presentes.has(codigo) || !destinoEmerald(v)) continue;
    resultado[k]=v;
    cantidad++;
  }
  return {resultado,cantidad};
}

async function compartirEmerald(boton) {
  if (!esAdminActual() || !_tabPermitida('tab-emerald')) return;
  const estado=document.getElementById('estadoEmerald');
  const codigo=codigoEmerald(document.getElementById('emeraldBuscar').value);
  const entradas=Object.entries(DB_EQUIVALENCIAS||{}).filter(([k,v])=>codigo && codigoEmerald(k)===codigo && destinoEmerald(v));
  if (entradas.length!==1) {estado.textContent='Busca primero un código con una única equivalencia local.';return;}
  const valor=entradas[0][1];
  if (!confirm('¿Compartir '+codigo+' → '+destinoEmerald(valor)+' con todas las sucursales si falta en la nube?')) return;
  boton.disabled=true;
  try {
    const ref=fcDb.collection('catalogo').doc('equivalencias');
    const creado=await fcDb.runTransaction(async tx=>{
      const snap=await tx.get(ref);
      const datos=snap.exists ? JSON.parse(snap.data().d) : {};
      if (!datos || typeof datos!=='object' || Array.isArray(datos)) throw Error('Formato remoto inválido.');
      const actuales=Object.keys(datos).filter(k=>codigoEmerald(k)===codigo);
      if (actuales.some(k=>destinoEmerald(datos[k])!==destinoEmerald(valor))) throw Error('Hay otro destino en la nube. No se modificó.');
      if (actuales.length) return false;
      tx.set(ref,{d:JSON.stringify({...datos,[codigo]:valor})},{merge:true});
      return true;
    });
    estado.textContent=creado ? 'Equivalencia compartida. Pulsa Recuperar equivalencias en el otro equipo.' : 'La equivalencia ya está en la nube.';
  } catch(e) {estado.textContent='No se pudo compartir. '+e.message;}
  finally {boton.disabled=false;}
}

async function recuperarEmerald(boton) {
  if (!_tabPermitida('tab-emerald')) return;
  const estado=document.getElementById('estadoEmerald');
  boton.disabled=true;
  try {
    if (!fcDb || !navigator.onLine) throw Error('Sin conexión. Conservamos los datos locales.');
    const doc=await fcDb.collection('catalogo').doc('equivalencias').get({source:'server'});
    const datos=doc.exists && JSON.parse(doc.data().d);
    if (!datos || !Object.keys(datos).some(k=>codigoEmerald(k) && destinoEmerald(datos[k])))
      throw Error('Falta el archivo de equivalencias en la nube. El administrador puede importarlo desde Configuración.');
    if (!_tabPermitida('tab-emerald')) return;
    const {resultado,cantidad}=agregarFaltantesEmerald(DB_EQUIVALENCIAS,datos);
    if (cantidad) {
      DB_EQUIVALENCIAS=resultado;
      guardarEnStorage('fc_equivalencias',DB_EQUIVALENCIAS);
    }
    estado.textContent='Recuperadas · '+cantidad+' · En el equipo · '+Object.keys(resultado).length;
    if (document.getElementById('emeraldBuscar').value.trim()) buscarEmerald(false);
  } catch(e) {
    if (!_tabPermitida('tab-emerald')) return;
    if (document.getElementById('emeraldBuscar').value.trim()) buscarEmerald(false);
    estado.textContent='No se pudo recuperar Emerald. '+e.message;
  }
  finally {boton.disabled=false;}
}

function destinoEmerald(eq) {
  return codigoEmerald(typeof eq==='object' ? eq?.codigo_snap ?? eq?.codigoSnap : eq);
}

function buscarEmerald(consultar=true) {
  limpiarEmerald();
  document.getElementById('compartirEq').hidden=!esAdminActual();
  const q=codigoEmerald(document.getElementById('emeraldBuscar').value);
  const cont=document.getElementById('emeraldResultados');
  if (!q) {cont.textContent='Escribe un código de cuatro números, por ejemplo SW9697.';return;}
  const entradas=Object.entries(DB_EQUIVALENCIAS || {});
  const datos=entradas.filter(([k])=>codigoEmerald(k)===q).map(([,v])=>v).filter(destinoEmerald);
  if (!datos.length) {
    const boton=document.getElementById('recuperarEq');
    if (consultar && navigator.onLine && fcDb && !boton.disabled && Date.now()-consultaEmerald>60000) {
      consultaEmerald=Date.now();
      cont.textContent='Revisando equivalencias en la nube…';
      return recuperarEmerald(boton);
    }
    cont.textContent=entradas.length ? 'Sin equivalencia válida para '+q+'. Intenta recuperar las equivalencias.' :
      'No hay equivalencias Emerald en este dispositivo. Pulsa Recuperar equivalencias.';
    return;
  }
  if (new Set(datos.map(destinoEmerald)).size>1) {
    cont.textContent='Hay equivalencias distintas para este código. Revisa el archivo antes de preparar.';
    return;
  }
  const eq=datos[0], snapCode=destinoEmerald(eq);
  const resEq=(window.DATABASE_SW || []).filter(f=>f && codigoEmerald(f.codigo)===snapCode &&
    normalizar(f.marca || 'SHERWIN WILLIAMS')==='SHERWINWILLIAMS');
  const eqData={nombre_emerald:eq.nombre_emerald || eq.nombreEmerald || q,
    nombre_snap:eq.nombre_snap || eq.nombreSnap || resEq[0]?.nombre || snapCode};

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
