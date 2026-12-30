/* ==========================================================================
   FC FORMULARIOS V4 — SERVICIO DE GESTIÓN DE CLIENTES
   Almacenamiento persistente en IndexedDB y LocalStorage
   ========================================================================== */

window.CLIENTES = [];

/**
 * Inicializa la lista de clientes desde LocalStorage e IndexedDB
 */
async function inicializarClientes() {
  try {
    let raw = localStorage.getItem("fc_clientes");
    if (!raw && typeof idbGet === "function") {
      raw = await idbGet("fc_clientes");
    }
    if (raw) {
      window.CLIENTES = typeof raw === "string" ? JSON.parse(raw) : raw;
    }
    if (!Array.isArray(window.CLIENTES)) {
      window.CLIENTES = [];
    }
  } catch (e) {
    console.error("Error al cargar clientes:", e);
    window.CLIENTES = [];
  }
  window.__clientesListo = true;
  llenarSelectoresClientes();
  if (typeof renderizarListaClientes === "function") {
    renderizarListaClientes();
  }
}

/**
 * Guarda la lista de clientes en almacenamiento persistente
 */
function persistirClientes() {
  if (typeof guardarEnStorage === "function") {
    guardarEnStorage("fc_clientes", window.CLIENTES);
  } else {
    localStorage.setItem("fc_clientes", JSON.stringify(window.CLIENTES));
  }
  llenarSelectoresClientes();
}

/**
 * Obtiene un cliente por su ID
 */
function obtenerClientePorId(id) {
  return (window.CLIENTES || []).find(c => String(c.id) === String(id)) || null;
}

/* ---------- Identificación de clientes (número único + nombre) ---------- */

function _normCli(s) {
  const t = String(s || "").trim().replace(/\s+/g, " ");
  return typeof normalizar === "function" ? normalizar(t) : t.toLowerCase();
}

function nuevoIdCliente() {
  return "cli_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

/** Devuelve el id del cliente que se llama así (o "" si no existe) */
function clienteIdPorNombre(nombre) {
  const n = _normCli(nombre);
  if (!n) return "";
  const c = (window.CLIENTES || []).find(x => _normCli(x.nombre) === n);
  return c ? c.id : "";
}

/** ¿Este registro (fórmula, historial…) es de este cliente? Primero por número único, si no tiene, por nombre */
function registroEsDeCliente(r, c) {
  if (!r || !c) return false;
  if (r.clienteId) return String(r.clienteId) === String(c.id);
  return !!r.cliente && _normCli(r.cliente) === _normCli(c.nombre);
}

function _distanciaTexto(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

/** Clientes que se parecen a este nombre/teléfono (para no duplicar) */
function buscarClientesParecidos(nombre, telefono, excluirId) {
  const n = _normCli(nombre);
  const tel = String(telefono || "").replace(/\D/g, "").slice(-10);
  const res = [];
  (window.CLIENTES || []).forEach(c => {
    if (excluirId && String(c.id) === String(excluirId)) return;
    const cn = _normCli(c.nombre);
    let motivo = "";
    if (n && cn === n) motivo = "mismo nombre";
    else if (tel.length >= 7 && String(c.telefono || "").replace(/\D/g, "").slice(-10) === tel) motivo = "mismo teléfono";
    else if (n.length >= 4 && cn.length >= 4 && (cn.includes(n) || n.includes(cn))) motivo = "nombre parecido";
    else if (n.length >= 5 && _distanciaTexto(n, cn) <= (n.length >= 9 ? 2 : 1)) motivo = "nombre muy parecido";
    if (motivo) res.push({ c, motivo });
  });
  return res;
}

/** Cuando se cambia el nombre de un cliente, actualiza todas sus fórmulas e historial */
function propagarNombreCliente(c, nombreAnterior) {
  const viejo = _normCli(nombreAnterior);
  const toca = r => r && r.cliente && (r.clienteId ? String(r.clienteId) === String(c.id) : _normCli(r.cliente) === viejo);
  let nFormulas = 0, nHist = 0;
  const aplicar = r => { r.cliente = c.nombre; r.clienteId = c.id; };
  (window.FORMULAS_PROPIAS || []).forEach(r => { if (toca(r)) { aplicar(r); nFormulas++; } });
  let cambioDB = false;
  (window.DATABASE_SW || []).forEach(r => { if (toca(r)) { aplicar(r); cambioDB = true; } });
  (window.HISTORIAL_PREP || []).forEach(r => { if (toca(r)) { aplicar(r); nHist++; } });
  if (nFormulas) guardarEnStorage("fc_formulas_propias", window.FORMULAS_PROPIAS);
  if (cambioDB) guardarEnStorage("fc_conv_db", window.DATABASE_SW);
  if (nHist) guardarEnStorage("fc_hist_prep", window.HISTORIAL_PREP);
  return { nFormulas, nHist };
}

/**
 * Busca clientes por nombre, teléfono, notas o fórmulas asociadas
 */
function buscarClientes(termino, soloActivos = true) {
  const q = String(termino || "").trim().toLowerCase();
  const qNorm = typeof normalizar === "function" ? normalizar(q) : q;

  let clientesConFormula = null;
  if (q) {
    clientesConFormula = new Set();
    const revisarFuente = (lista) => {
      (lista || []).forEach(f => {
        if (!f || !f.cliente) return;
        const nom = String(f.nombre || "").toLowerCase();
        const cod = String(f.codigo || "").toLowerCase();
        const nomNorm = typeof normalizar === "function" ? normalizar(f.nombre) : nom;
        const codNorm = typeof normalizar === "function" ? normalizar(f.codigo) : cod;
        if (nom.includes(q) || cod.includes(q) || (qNorm && (nomNorm.includes(qNorm) || codNorm.includes(qNorm)))) {
          if (f.clienteId) clientesConFormula.add("id:" + f.clienteId);
          else { const cliKey = _normCli(f.cliente); if (cliKey) clientesConFormula.add("n:" + cliKey); }
        }
      });
    };
    revisarFuente(window.DATABASE_SW);
    revisarFuente(window.FORMULAS_PROPIAS);
  }

  return (window.CLIENTES || []).filter(c => {
    if (soloActivos && c.activo === false) return false;
    if (!q) return true;
    const matchNom = String(c.nombre || "").toLowerCase().includes(q) || (qNorm && _normCli(c.nombre).includes(qNorm));
    const matchTel = String(c.telefono || "").replace(/\D/g, "").includes(q);
    const matchNotas = String(c.notas || "").toLowerCase().includes(q);
    const matchFormula = clientesConFormula
      ? (clientesConFormula.has("id:" + c.id) || clientesConFormula.has("n:" + _normCli(c.nombre)))
      : false;
    return matchNom || matchTel || matchNotas || matchFormula;
  });
}

/**
 * Llena todos los datalists y selects de clientes en la interfaz
 */
function llenarSelectoresClientes() {
  const datalistPrep = document.getElementById("listaClientesDatalist");
  if (datalistPrep) {
    datalistPrep.innerHTML = "";
    (window.CLIENTES || []).filter(c => c.activo !== false).forEach(c => {
      const opt = document.createElement("option");
      opt.value = c.nombre;
      opt.setAttribute("data-id", c.id);
      if (c.telefono) opt.label = `📞 ${c.telefono}`;
      datalistPrep.appendChild(opt);
    });
  }

  const selectMezclador = document.getElementById("mezcladorCliente");
  if (selectMezclador) {
    const valActual = selectMezclador.value;
    selectMezclador.innerHTML = '<option value="">-- Sin Cliente (Opcional) --</option>';
    (window.CLIENTES || []).filter(c => c.activo !== false).forEach(c => {
      const opt = document.createElement("option");
      opt.value = c.nombre;
      opt.textContent = `${c.nombre}${c.telefono ? " (" + c.telefono + ")" : ""}`;
      selectMezclador.appendChild(opt);
    });
    selectMezclador.value = valActual;
  }

  const selFiltroHist = document.getElementById("histClienteFiltro");
  if (selFiltroHist) {
    const valActual = selFiltroHist.value;
    selFiltroHist.innerHTML = '<option value="TODOS">Todos los clientes</option>';
    (window.CLIENTES || []).forEach(c => {
      const opt = document.createElement("option");
      opt.value = c.nombre;
      opt.textContent = c.nombre;
      selFiltroHist.appendChild(opt);
    });
    selFiltroHist.value = valActual;
  }
}

function textoConteoFicha(n) {
  return n===1 ? "1 fórmula encontrada" : n+" fórmulas encontradas";
}

// La tarjeta y el detalle aplican las mismas reglas. Cada colección se recorre una vez.
function indiceFichasClientes(clientes,soloNombre=false) {
  const ids=new Map(), nombres=new Map();
  const fichas=clientes.map(c=>{
    const ficha={propias:[],catalogo:[],historial:[],ocultos:new Set(c.ticketsOcultos||[])};
    if(c.id) ids.set(String(c.id),ficha);
    const k=_normCli(c.nombre);
    if(!nombres.has(k)) nombres.set(k,[]);
    nombres.get(k).push(ficha);
    return ficha;
  });
  function asignar(registro,tipo,idx){
    if(!registro?.cliente && !registro?.clienteId) return;
    const porId=registro.clienteId && ids.get(String(registro.clienteId));
    const destinos=registro.clienteId && !soloNombre ? (porId?[porId]:[]) : nombres.get(_normCli(registro.cliente))||[];
    for(const ficha of destinos) ficha[tipo].push({registro,idx});
  }
  (window.FORMULAS_PROPIAS||[]).forEach((f,i)=>asignar(f,'propias',i));
  (window.DATABASE_SW||[]).forEach((f,i)=>asignar(f,'catalogo',i));
  (window.HISTORIAL_PREP||[]).forEach((h,i)=>asignar(h,'historial',i));
  return fichas.map(({propias,catalogo,historial,ocultos})=>{
    const formulasCliente=[],codigosVistos=new Set(),preparaciones=new Set();
    for(const {registro:f} of propias){
      const entrada=catalogo.find(({registro:item})=>item===f || (item.esPropia &&
        (f.id ? item.id===f.id : item.codigo===f.codigo && normalizar(item.nombre)===normalizar(f.nombre))));
      formulasCliente.push({...f,origen:'Fórmula Propia',_dbIndex:entrada?.idx??-1});
      codigosVistos.add(f.codigo);
    }
    for(const {registro:f,idx} of catalogo){
      if(codigosVistos.has(f.codigo)) continue;
      formulasCliente.push({...f,origen:'Fórmula Registrada',_dbIndex:idx});
      codigosVistos.add(f.codigo);
    }
    for(const {registro:h} of historial){
      if(ocultos.has(idTicketFicha(h))||codigosVistos.has(h.codigo)) continue;
      const key=claveFicha(h);
      if(preparaciones.has(key)) continue;
      preparaciones.add(key);
      formulasCliente.push({
        id: h.formulaId, tamano: h.tamano, maquina: h.maquina, marca: h.marca,
        codigo: h.codigo || "S/C",
        nombre: h.nombre || "Color preparado",
        producto: h.producto || "SUPER KEM-TONE",
        base_color: h.base || "EXTRA WHITE",
        tipo_pintura: h.tipo_pintura || h.linea || "",
        formula: h.formula || "",
        cliente: h.cliente,
        fecha: h.fecha,
        esPropia: true,
        origen: 'Historial de preparación', _claveFicha:key,
        _dbIndex: -1
      });
    }
    return formulasCliente;
  });
}

function renderizarListaClientes() {
  const contenedor = document.getElementById("gridClientes");
  if (!contenedor) return;

  const termino = (document.getElementById("buscarClienteInput")?.value || "").trim();
  const soloActivos = document.getElementById("chkSoloClientesActivos")?.checked ?? true;
  const coincidencias = buscarClientes(termino, false);
  const lista = soloActivos ? coincidencias.filter(c => c.activo !== false) : coincidencias;
  const ocultos = coincidencias.length - lista.length;
  document.getElementById("clientesVisibles").textContent = "Mostrando " + lista.length;
  document.getElementById("clientesOcultos").hidden = !ocultos;
  const ver = document.getElementById("verClientesInactivos");
  ver.textContent = ocultos === 1 ? "Mostrar también 1 cliente inactivo" : "Mostrar también " + ocultos + " clientes inactivos";
  ver.onclick = () => {
    document.getElementById("chkSoloClientesActivos").checked = false;
    renderizarListaClientes();
  };

  const totalEl = document.getElementById("totalClientesRegistrados");
  if (totalEl) totalEl.textContent = window.CLIENTES.length;

  if (lista.length === 0) {
    contenedor.innerHTML = `
      <div class="tarjeta-vacia" style="grid-column: 1 / -1; text-align: center; padding: 40px 20px; background: var(--bg-card); border: 1px dashed var(--borde); border-radius: 12px;">
        <span style="font-size: 2.5rem; display: block; margin-bottom: 10px;">👥</span>
        <h4 style="margin: 0 0 8px 0; color: var(--txt);">${ocultos ? 'Solo hay clientes inactivos' : 'No se encontraron clientes'}</h4>
        <p style="margin: 0 0 15px 0; font-size: 0.9rem; color: var(--txt-suave);">
          ${ocultos ? 'Usa el botón de arriba para verlos.' : termino ? 'No hay coincidencias con la búsqueda.' : 'Aún no tienes clientes registrados.'}
        </p>

      </div>
    `;
    return;
  }

  const fichas = indiceFichasClientes(lista);
  contenedor.innerHTML = lista.map((c,i) => {
    const cantFormulas = fichas[i].length;
    const telLimpio = String(c.telefono || "").replace(/\D/g, "");
    const waLink = telLimpio ? `https://wa.me/52${telLimpio}` : null;

    return `
      <div class="tarjeta-cliente ${c.activo === false ? 'cliente-inactivo' : ''}">
        <div class="cliente-header">
          <div class="cliente-avatar">${c.nombre.charAt(0).toUpperCase()}</div>
          <div class="cliente-info">
            <h4 class="cliente-nombre">${safe(c.nombre)}</h4>
            ${c.contacto ? `<small class="cliente-contacto">👤 ${safe(c.contacto)}</small>` : ''}
          </div>
          <span class="badge ${c.activo !== false ? 'badge-activo' : 'badge-inactivo'}">
            ${c.activo !== false ? 'Activo' : 'Inactivo'}
          </span>
        </div>

        <div class="cliente-cuerpo">
          ${c.telefono ? `
            <div class="cliente-dato">
              <span>📞</span>
              <a href="tel:${safe(telLimpio)}">${safe(c.telefono)}</a>
              ${waLink ? `<a href="${waLink}" target="_blank" rel="noopener" class="btn-wa" title="Enviar WhatsApp">💬 WhatsApp</a>` : ''}
            </div>
          ` : ''}
          ${c.notas ? `<p class="cliente-notas">📝 ${safe(c.notas)}</p>` : ''}
        </div>

        <div class="cliente-footer">
          <div class="cliente-stats" onclick="verFormulasCliente('${safe(c.id)}')" style="cursor: pointer;" title="Ver fórmulas del cliente">
            <b>${cantFormulas}</b> ${cantFormulas === 1 ? 'fórmula' : 'fórmulas'}
          </div>
          <div class="cliente-acciones">
            <button class="btn-sm secundario" onclick="verFormulasCliente('${safe(c.id)}')" title="Ver fórmulas de este cliente">
              🎨 Fórmulas (${cantFormulas})
            </button>
            <button class="btn-sm" onclick="editarCliente('${safe(c.id)}')" title="Editar cliente">
              ✏️
            </button>
            <button class="btn-sm peligro" onclick="eliminarCliente('${safe(c.id)}')" title="Eliminar cliente">
              🗑️
            </button>
          </div>
        </div>
      </div>
    `;
  }).join("");
}

/**
 * Abre modal para nuevo cliente
 */
function abrirModalNuevoCliente() {
  document.getElementById("duplicadoCliente").hidden = true;
  document.getElementById("modalClienteTitulo").textContent = "➕ Nuevo Cliente";
  document.getElementById("clienteId").value = "";
  document.getElementById("clienteNombre").value = "";
  document.getElementById("clienteTelefono").value = "";
  document.getElementById("clienteContacto").value = "";
  const elEmail = document.getElementById("clienteEmail");
  if (elEmail) elEmail.value = "";
  const elDir = document.getElementById("clienteDireccion");
  if (elDir) elDir.value = "";
  document.getElementById("clienteNotas").value = "";
  document.getElementById("clienteActivo").checked = true;
  document.getElementById("modalCliente").style.display = "flex";
  document.getElementById("clienteNombre").focus();
}

/**
 * Abre modal para editar cliente existente
 */
function editarCliente(id) {
  if (!autorizarAccion("editar")) return;
  const c = obtenerClientePorId(id);
  if (!c) return;
  document.getElementById("duplicadoCliente").hidden = true;
  document.getElementById("modalClienteTitulo").textContent = "✏️ Editar Cliente";
  document.getElementById("clienteId").value = c.id;
  document.getElementById("clienteNombre").value = c.nombre || "";
  document.getElementById("clienteTelefono").value = c.telefono || "";
  document.getElementById("clienteContacto").value = c.contacto || "";
  const elEmail = document.getElementById("clienteEmail");
  if (elEmail) elEmail.value = c.email || "";
  const elDir = document.getElementById("clienteDireccion");
  if (elDir) elDir.value = c.direccion || "";
  document.getElementById("clienteNotas").value = c.notas || "";
  document.getElementById("clienteActivo").checked = c.activo !== false;
  document.getElementById("modalCliente").style.display = "flex";
}

/**
 * Cierra modal de cliente
 */
function cerrarModalCliente() {
  window._clienteDestinoSelect = null;
  document.getElementById("modalCliente").style.display = "none";
}

/**
 * Guarda los datos del cliente desde el modal
 */
function guardarModalCliente() {
  const id = document.getElementById("clienteId").value.trim();
  if (id && !autorizarAccion("editar")) return;
  const nombre = document.getElementById("clienteNombre").value.trim();
  const telefono = document.getElementById("clienteTelefono").value.trim();
  const contacto = document.getElementById("clienteContacto").value.trim();
  const email = (document.getElementById("clienteEmail")?.value || "").trim();
  const direccion = (document.getElementById("clienteDireccion")?.value || "").trim();
  const notas = document.getElementById("clienteNotas").value.trim();
  const activo = document.getElementById("clienteActivo").checked;

  if (!nombre) {
    alert("Por favor ingresa el nombre del cliente.");
    document.getElementById("clienteNombre").focus();
    return;
  }

  // Evitar clientes repetidos (mismo nombre, mismo teléfono o muy parecidos)
  const parecidos = buscarClientesParecidos(nombre, telefono, id);
  const identico = parecidos.find(x => x.motivo === "mismo nombre");
  if (identico) {
    const c = identico.c;
    const aviso = document.getElementById("duplicadoCliente");
    const sesion = contextoSeguro();
    const inactivo = c.activo === false;
    const editable = puedeAjustar("editar");
    aviso.querySelector("button").hidden = !editable;
    const mensajes = [`Ya existe «${c.nombre}»${c.telefono ? " (" + c.telefono + ")" : ""}.`,
      inactivo ? "Está inactivo." : "Está activo."];
    if (!editable) mensajes.push("Solicita la edición a un administrador.");
    else {
      if (inactivo) mensajes.push("Para reactivarlo, abre su registro, marca Cliente Activo y guarda.");
      mensajes.push("Al abrirlo se descartarán los cambios sin guardar.");
    }
    aviso.querySelector("p").textContent = mensajes.join(" ");
    aviso.querySelector("button").onclick = () => {
      if (sesion !== contextoSeguro() || !obtenerClientePorId(c.id)) return cerrarModalCliente();
      editarCliente(c.id);
    };
    aviso.hidden = false;
    document.getElementById("clienteNombre").oninput = () => { aviso.hidden = true; };
    aviso.scrollIntoView({block:"nearest"});
    return;
  }
  if (parecidos.length) {
    const lista = parecidos.slice(0, 4).map(x => `• ${x.c.nombre}${x.c.telefono ? " (" + x.c.telefono + ")" : ""} — ${x.motivo}`).join("\n");
    if (!confirm(`Se parece a un cliente que ya tienes:\n\n${lista}\n\n¿Es otra persona distinta y quieres guardarlo de todos modos?\n\nAceptar = guardar\nCancelar = regresar y revisar`)) return;
  }

  if (id) {
    // Editar
    const idx = window.CLIENTES.findIndex(c => String(c.id) === String(id));
    if (idx !== -1) {
      const nombreAnterior = window.CLIENTES[idx].nombre;
      window.CLIENTES[idx] = {
        ...window.CLIENTES[idx],
        nombre, telefono, contacto, email, direccion, notas, activo,
        fechaActualizacion: new Date().toISOString()
      };
      let extra = "";
      if (_normCli(nombreAnterior) !== _normCli(nombre) || nombreAnterior !== nombre) {
        const r = propagarNombreCliente(window.CLIENTES[idx], nombreAnterior);
        if (r.nFormulas || r.nHist) extra = ` (nombre actualizado en ${r.nFormulas} fórmula(s) y ${r.nHist} registro(s) del historial)`;
      }
      auditar("Editar cliente",nombreAnterior+" → "+nombre);
      mostrarToast("✅ Cliente actualizado" + extra);
    }
  } else {
    // Nuevo
    const nuevo = {
      id: nuevoIdCliente(),
      nombre, telefono, contacto, email, direccion, notas, activo,
      fechaCreacion: new Date().toISOString()
    };
    window.CLIENTES.unshift(nuevo);
    auditar("Alta de cliente",nuevo.nombre);
    mostrarToast("✅ Cliente registrado");
  }

  persistirClientes();
  if (document.getElementById("tab-clientes").classList.contains("activo")) {
    const buscar = document.getElementById("buscarClienteInput");
    if (buscar.value.trim()) buscar.value = nombre;
    if (!activo) document.getElementById("chkSoloClientesActivos").checked = false;
  }
  // Si el cliente se creó desde otra pestaña (ej. Igualar Color), dejarlo ya elegido allí
  const destinoSel = window._clienteDestinoSelect;
  cerrarModalCliente();
  if (destinoSel) {
    const selDestino = document.getElementById(destinoSel);
    if (selDestino) { selDestino.value = nombre; selDestino.dispatchEvent(new Event("change")); }
  }
  renderizarListaClientes();
}

/**
 * Elimina un cliente con confirmación
 */
function eliminarCliente(id) {
  const c = obtenerClientePorId(id);
  if (!c) return;
  const nUsos = (window.FORMULAS_PROPIAS || []).filter(r => registroEsDeCliente(r, c)).length
    + (window.HISTORIAL_PREP || []).filter(r => registroEsDeCliente(r, c)).length;
  const aviso = nUsos
    ? `\n\nOJO: tiene ${nUsos} fórmula(s)/preparación(es). Se quedarán guardadas con su nombre, pero ya no tendrán ficha de cliente.\nSi solo ya no compra, mejor márcalo como "Inactivo" (✏️ Editar).`
    : "";
  if (!confirm(`¿Estás seguro de eliminar al cliente "${c.nombre}"?${aviso}`)) return;

  return enviarPapelera("clientes",[c],()=>{
  window.CLIENTES = window.CLIENTES.filter(cli => cli !== c);
  persistirClientes();
  renderizarListaClientes();
  });
}

/**
 * Muestra el historial y fórmulas de un cliente específico
 */
function verHistorialCliente(nombreCliente) {
  irATab("tab-hist");
  const filtro = document.getElementById("histClienteFiltro");
  if (filtro) {
    filtro.value = nombreCliente;
    if (typeof aplicarFiltrosHistorial === "function") {
      aplicarFiltrosHistorial();
    }
  }
}

/**
 * Abre el modal con las fórmulas exclusivas de un cliente
 */
function verFormulasCliente(ref) {
  const cliObj = obtenerClientePorId(ref) || (window.CLIENTES || []).find(x => _normCli(x.nombre) === _normCli(ref)) || null;
  const nombreCliente = cliObj ? cliObj.nombre : String(ref || "");
  const esDeCli = r => !!r && !!r.cliente && (cliObj ? registroEsDeCliente(r, cliObj) : normalizar(r.cliente) === normalizar(nombreCliente));
  const modal = document.getElementById("modalFormulasCliente");
  const titulo = document.getElementById("modalFormulasClienteTitulo");
  const listaEl = document.getElementById("modalFormulasClienteLista");
  const conteoEl = document.getElementById("modalFormulasClienteConteo");
  const btnHist = document.getElementById("btnVerHistorialDeCliente");

  if (!modal || !listaEl) return;

  const nCli = normalizar(nombreCliente);
  titulo.innerHTML = `🎨 Fórmulas de: <span style="color:var(--txt); font-weight:bold;">${safe(nombreCliente)}</span>`;

  const headerEl = titulo.parentElement;
  if (headerEl) {
    let btnNueva = document.getElementById("btnNuevaFormulaParaCliente");
    if (!btnNueva) {
      btnNueva = document.createElement("button");
      btnNueva.id = "btnNuevaFormulaParaCliente";
      btnNueva.className = "btn exito btn-sm";
      const btnCerrar = headerEl.querySelector("button[onclick*='cerrarModalFormulasCliente']");
      if (btnCerrar) {
        const accionesWrap = document.createElement("div");
        accionesWrap.style.cssText = "display: flex; align-items: center; gap: 8px; flex-wrap: wrap;";
        headerEl.insertBefore(accionesWrap, btnCerrar);
        accionesWrap.appendChild(btnNueva);
        accionesWrap.appendChild(btnCerrar);
      } else {
        headerEl.appendChild(btnNueva);
      }
    }
    btnNueva.textContent = matchMedia("(max-width:768px)").matches ? "➕ Nueva fórmula" : `➕ Nueva Fórmula para ${nombreCliente}`;
    btnNueva.onclick = () => {
      cerrarModalFormulasCliente();
      if (typeof abrirNuevaFormulaPropia === "function") {
        abrirNuevaFormulaPropia(nombreCliente);
      }
    };
  }

  if (btnHist) {
    btnHist.onclick = () => {
      cerrarModalFormulasCliente();
      verHistorialCliente(nombreCliente);
    };
  }

  const formulasCliente = indiceFichasClientes([cliObj || {nombre:nombreCliente}],!cliObj)[0];

  window._formulasClienteActuales = formulasCliente;

  // Asegurar buscador en la parte superior del modal
  let inputBuscar = document.getElementById("buscarFormulaCliente");
  if (!inputBuscar && listaEl.parentElement) {
    inputBuscar = document.createElement("input");
    inputBuscar.type = "text";
    inputBuscar.id = "buscarFormulaCliente";
    inputBuscar.placeholder = "🔍 Buscar fórmula por código o nombre...";
    inputBuscar.style.cssText = "width: 100%; margin-bottom: 12px; padding: 9px 12px; border-radius: 8px; border: 1px solid var(--borde, #334155); background: var(--bg, #0f172a); color: var(--txt);";
    inputBuscar.setAttribute("oninput", "filtrarFormulasCliente()");
    listaEl.parentElement.insertBefore(inputBuscar, listaEl);
  }
  if (inputBuscar) inputBuscar.value = "";

  // Última igualación/preparación registrada en HISTORIAL_PREP para este cliente
  const regsClienteHist = (window.HISTORIAL_PREP || []).filter(h => esDeCli(h) && h.fecha);
  let fechaUltimaIgualacion = "Sin igualaciones";
  if (regsClienteHist.length > 0) {
    const ordenada = [...regsClienteHist].sort((a, b) => new Date(b.fecha) - new Date(a.fecha));
    const dUlt = new Date(ordenada[0].fecha);
    fechaUltimaIgualacion = isNaN(dUlt.getTime()) ? String(ordenada[0].fecha) : dUlt.toLocaleDateString("es-MX");
  }

  if (conteoEl) {
    conteoEl.textContent = textoConteoFicha(formulasCliente.length);
  }

  if (formulasCliente.length === 0) {
    listaEl.innerHTML = `
      <div style="text-align: center; padding: 35px 20px; color: var(--txt-suave); background: var(--bg, #0f172a); border-radius: 10px; border: 1px dashed var(--borde, #334155);">
        <span style="font-size: 2.5rem; display: block; margin-bottom: 10px;">🎨</span>
        <h4 style="margin: 0 0 8px 0; color: var(--txt);">Este cliente aún no tiene fórmulas guardadas</h4>
        <p style="margin: 0 0 16px 0; font-size: 0.9rem;">Puedes crearle una fórmula nueva o igualarle un color en el taller.</p>
        <div style="display: flex; gap: 10px; justify-content: center; flex-wrap: wrap;">
          <button class="btn btn-sm" onclick="cerrarModalFormulasCliente(); irATab('tab-prep');">🎨 Preparar Color</button>
          <button class="btn btn-sm secundario" onclick="cerrarModalFormulasCliente(); irATab('tab-igualar');">🧴 Igualar Muestra</button>
        </div>
      </div>
    `;
  } else {
    listaEl.innerHTML = formulasCliente.map((f, idxModal) => {
      const tono = typeof obtenerTonoEstimado === "function" ? obtenerTonoEstimado(f) : { hex: '1e293b' };
      const formulaTxt = f.formula ? f.formula.replace(/\n/g, " · ") : "Sin desglose de fórmula";
      const tamanoOrig = f.tamano || f.capacidad_madre || "Galón (Estándar)";
      const rawFecha = f.fechaCreacion || f.fecha || "";
      let fechaCreacionTxt = "Sin fecha";
      if (rawFecha) {
        const dCre = new Date(rawFecha);
        fechaCreacionTxt = isNaN(dCre.getTime()) ? String(rawFecha) : dCre.toLocaleDateString("es-MX");
      }
      const notasFormula = (f.notas || f.comentarios || "").trim();

      return `
        <div class="tarjeta-formula-cliente" data-codigo="${safe(String(f.codigo || "").toLowerCase())}" data-nombre="${safe(String(f.nombre || "").toLowerCase())}" style="background: var(--bg, #0f172a); border: 1px solid var(--borde, #334155); border-radius: 10px; padding: 14px; display: flex; flex-direction: column; gap: 8px;">
          <div style="display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap;">
            <div style="display: flex; align-items: center; gap: 10px;">
              <span style="width: 32px; height: 32px; border-radius: 50%; background: #${tono.hex}; border: 2px solid white; display: inline-block; flex-shrink: 0; box-shadow: 0 2px 6px rgba(0,0,0,0.3);"></span>
              <div>
                <b style="font-size: 1.05rem; color: var(--txt);">${safe(f.codigo)} — ${safe(f.nombre)}</b>
                <div style="font-size: 0.8rem; color: var(--txt-suave);">
                  Producto: <b>${safe(f.producto || 'Pintura')}</b> | Base: <b>${safe(f.base_color || f.base || 'EXTRA WHITE')}</b>
                </div>
              </div>
            </div>
            <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
              <span class="badge" style="background: rgba(245, 158, 11, 0.18); color: #fbbf24; border: 1px solid rgba(245, 158, 11, 0.45); font-size: 0.75rem; font-weight: bold;">
                📏 Tamaño: ${safe(tamanoOrig)}
              </span>
              <span class="badge" style="background: rgba(56, 189, 248, 0.15); color: var(--primario, #38bdf8); font-size: 0.75rem;">
                ${safe(f.origen || 'Propia')}
              </span>
            </div>
          </div>

          <div style="display: flex; gap: 14px; flex-wrap: wrap; font-size: 0.78rem; color: var(--txt-suave, #94a3b8);">
            <span>📅 <b>Creación:</b> ${safe(fechaCreacionTxt)}</span>
            <span>🧪 <b>Última igualación:</b> ${safe(fechaUltimaIgualacion)}</span>
          </div>

          ${notasFormula ? `<div style="font-size: 0.8rem; color: var(--txt-suave); background: rgba(148, 163, 184, 0.08); padding: 6px 10px; border-radius: 6px; border-left: 3px solid var(--primario, #38bdf8);">📝 <b>Notas:</b> ${safe(notasFormula)}</div>` : ''}

          <div style="font-size: 0.85rem; background: var(--bg-card, #1e293b); padding: 8px 12px; border-radius: 6px; border: 1px solid var(--borde, #334155); color: var(--txt); font-family: monospace;">
            <b>Fórmula:</b> ${safe(formulaTxt)}
          </div>

          <div style="display: flex; justify-content: flex-end; gap: 8px; margin-top: 4px; flex-wrap: wrap;">
            <button class="btn secundario btn-sm" onclick="copiarFormulaParaMezclador(${f._dbIndex}, ${idxModal})" style="padding: 7px 12px;">
              📋 Copiar
            </button>
            ${f._dbIndex !== -1 ? `<button class="btn secundario btn-sm" onclick="usarFormulaComoBase(${f._dbIndex}, ${cliObj ? "'" + safe(cliObj.id) + "'" : "''"})" style="padding: 7px 12px;" title="Hace una copia nueva para modificarla sin tocar la original">
              🧬 Usar como base
            </button>
            <button class="btn secundario btn-sm" onclick="editarFormulaCatalogo(${f._dbIndex})" style="padding: 7px 12px;">
              ✏️ Editar
            </button>` : ''}
            ${(f.cambios && f.cambios.length) && f._dbIndex !== -1 ? `<button class="btn secundario btn-sm" onclick="verCambiosFormula(${f._dbIndex})" style="padding: 7px 12px;">🕘 Cambios (${f.cambios.length})</button>` : ''}
            ${cliObj&&f._claveFicha&&permisoFicha('editar')?'<button class="btn peligro btn-sm" data-baja="'+idxModal+'">Quitar de ficha</button>':''}
            ${cliObj&&f.origen==='Fórmula Propia'&&f._dbIndex>=0&&!f.compartidaDe&&permisoFicha('eliminar')?'<button class="btn peligro btn-sm" data-baja="'+idxModal+'">Eliminar</button>':''}
            <button class="btn exito btn-sm" onclick="prepararFormulaDirecta(${idxModal})" style="padding: 7px 14px; font-weight: bold;">
              🧪 Preparar esta Fórmula
            </button>
          </div>
        </div>
      `;
    }).join("");
  }

  listaEl.querySelectorAll('[data-baja]').forEach(b=>{
    b.onclick=()=>solicitarBajaFicha(cliObj,formulasCliente[Number(b.dataset.baja)],formulasCliente);
  });
  if(cliObj?.ticketsOcultos?.length&&permisoFicha('editar')){
    const ocultas=new Map(),ids=new Set(cliObj.ticketsOcultos);
    for(const h of window.HISTORIAL_PREP||[]){
      if(esDeCli(h)&&ids.has(idTicketFicha(h))) ocultas.set(claveFicha(h),h);
    }
    const grupo=document.createElement('details');
    grupo.className='recuperar-ficha';
    const titulo=document.createElement('summary');
    titulo.textContent='Fórmulas quitadas de esta ficha · '+ocultas.size+' disponibles en el historial local';
    grupo.append(titulo);
    for(const [key,h] of ocultas){
      const boton=document.createElement('button');
      boton.className='btn secundario btn-sm';
      boton.textContent='Recuperar · '+[h.codigo,h.nombre,h.producto,h.tamano].filter(Boolean).join(' · ');
      boton.onclick=()=>solicitarBajaFicha(cliObj,{...h,_claveFicha:key},formulasCliente,true);
      grupo.append(boton);
    }
    listaEl.append(grupo);
  }
  modal.style.display = "flex";
}

function filtrarFormulasCliente() {
  const q = (document.getElementById("buscarFormulaCliente")?.value || "").trim().toLowerCase();
  const tarjetas = document.querySelectorAll("#modalFormulasClienteLista .tarjeta-formula-cliente");
  let visibles = 0;
  tarjetas.forEach(t => {
    const cod = t.getAttribute("data-codigo") || "";
    const nom = t.getAttribute("data-nombre") || "";
    const coincide = !q || cod.includes(q) || nom.includes(q);
    t.style.display = coincide ? "flex" : "none";
    if (coincide) visibles++;
  });
  const conteoEl = document.getElementById("modalFormulasClienteConteo");
  if (conteoEl) {
    conteoEl.textContent = textoConteoFicha(visibles);
  }
}

function cerrarModalFormulasCliente() {
  const modal = document.getElementById("modalFormulasCliente");
  if (modal) modal.style.display = "none";
}

/** Deduce el tamaño con el que se guardó una fórmula (para cargarlo solo en Preparar) */
function tamanoParaPreparar(f) {
  const t = String((f && (f.tamano || f.capacidad_madre)) || "").toUpperCase().trim();
  if (!f || !f.esPropia || !t) return { unidad: "GALON", cap: 4 };
  if (/CUBETA/.test(t)) return { unidad: "CUBETA", cap: 19 };
  if (/GAL[OÓ]N/.test(t)) return { unidad: "GALON", cap: 4 };
  if (/^(1 ?LT|1 ?L|LITRO|1 LITRO)$/.test(t)) return { unidad: "LITRO", cap: 1 };
  const m = t.match(/(\d+(?:[.,]\d+)?)/);
  const n = m ? parseFloat(m[1].replace(",", ".")) : 0;
  if (n > 0) {
    if (n === 1) return { unidad: "LITRO", cap: 1 };
    if (n === 4) return { unidad: "GALON", cap: 4 };
    if (n === 19) return { unidad: "CUBETA", cap: 19 };
    return { unidad: "CUSTOM", cap: n };
  }
  return { unidad: "GALON", cap: 4 };
}

function prepararFormulaDirecta(idxModal) {
  const fSel = (window._formulasClienteActuales || [])[idxModal] || {};
  const codigo = fSel.codigo || "";
  const clienteNombre = fSel.cliente || "";
  cerrarModalFormulasCliente();
  irATab("tab-prep");

  // Quitar filtros para que la fórmula siempre aparezca
  const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
  setVal("prepFiltroOrigen", "TODOS");
  setVal("prepFiltroBase", "TODAS");
  setVal("prepFiltroMarca", "TODAS");
  if (typeof actualizarResumenPrepFiltros === "function") actualizarResumenPrepFiltros();
  setVal("prepProducto", "");
  setVal("prepBuscar", codigo);
  if (typeof buscarParaPreparar === "function") buscarParaPreparar();

  const hits = window.busquedaActual || [];
  const opciones = hits.filter(x => fSel.id ? x.id === fSel.id :
    normalizar(x.codigo) === normalizar(codigo) && normalizar(x.nombre) === normalizar(fSel.nombre) &&
    (!fSel.marca || x.marca === fSel.marca) && (!fSel.tipo_pintura || x.tipo_pintura === fSel.tipo_pintura) &&
    (!fSel.base_color || x.base_color === fSel.base_color));
  if (opciones.length !== 1 || (fSel._dbIndex === -1 && !fSel.tamano)) {
    return alert("No se pudo identificar la presentación original. Selecciona manualmente la fórmula, línea y tamaño.");
  }
  const idx = hits.indexOf(opciones[0]);
  aplicarSugerenciaPreparar(idx, fSel);
  const det = document.getElementById("detalle-" + idx);
  if (det && det.scrollIntoView) setTimeout(() => det.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
}

/** Carga sola la fórmula en Preparar con el tamaño, máquina, producto y cliente con los que se guardó
 *  (todo se puede cambiar después con los botones y campos de siempre) */
function aplicarSugerenciaPreparar(idx, datos) {
  const hits = window.busquedaActual || [];
  const f = hits[idx];
  if (!f) return;
  const d = datos || f;
  const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
  const maq = Number(d.maquina || f.maquina);
  const selMaq = document.getElementById("sel-maquina-" + idx);
  if (selMaq && maq) selMaq.value = String(maq === 32 ? 32 : 64);
  const t = tamanoParaPreparar(d.esPropia === undefined ? f : d);
  if (typeof verFormulaPreparar === "function") verFormulaPreparar(idx, t.unidad, t.cap, "");
  const prod = String(d.producto || f.producto || "").trim();
  if (prod && prod !== "PINTURA PREPARADA") { setVal("prod-" + idx, prod); setVal("prepProducto", prod); }
  const cli = String(d.cliente || f.cliente || "").trim();
  if (cli) setVal("cliente-" + idx, cli);
  const det = document.getElementById("detalle-" + idx);
  if (det && det.scrollIntoView && !datos) setTimeout(() => det.scrollIntoView({ behavior: "smooth", block: "nearest" }), 50);
}

/**
 * Copia una fórmula del modal de cliente para usarla en Preparar o Igualar
 */
function copiarFormulaParaMezclador(index, fallbackIdx) {
  let f = (typeof index === "number" && index >= 0 && Array.isArray(window.DATABASE_SW))
    ? window.DATABASE_SW[index]
    : null;
  if (!f && typeof fallbackIdx === "number" && Array.isArray(window._formulasClienteActuales)) {
    f = window._formulasClienteActuales[fallbackIdx] || null;
  }
  if (!f) return;

  window.formulaCopiadaTemporal = {
    ...f,
    colorantes: Array.isArray(f.colorantes) ? f.colorantes.map(c => ({ ...c })) : []
  };

  if (typeof mostrarToast === "function") {
    mostrarToast("Fórmula copiada. Ve a Preparar o Igualar para usarla");
  }
}

// Solo una autorización por acción, sin sustituir al operador ni guardar el PIN.
async function comprobarAdminFicha(codigo){
  const bloqueo=_leerBloqueo();
  if(bloqueo.hasta>Date.now()) throw Error('Espera a que termine el bloqueo de PIN.');
  const huella=await _huellaPIN(codigo);
  const leer=(coleccion,id)=>fcDb.collection(coleccion).doc(id).get({source:'server'});
  const indice=await leer('pinIndex',huella);
  const uid=indice.exists&&indice.data().uid;
  if(uid){
    const usuario=await leer('usuarios',uid);
    const perfil=usuario.exists&&usuario.data();
    if(perfil?.estado==='activo'&&perfil.esAdmin===true&&!perfil.esPC){
      const pin=await leer('pines',uid);
      if(pin.exists&&pin.data().indice===huella){
        _guardarBloqueo({fallos:0,hasta:0});
        return perfil.nombre||uid;
      }
    }
  }
  bloqueo.fallos=(bloqueo.fallos||0)+1;
  if(bloqueo.fallos>=MAX_INTENTOS_PIN){
    bloqueo.hasta=Date.now()+MINUTOS_BLOQUEO_PIN*60000;bloqueo.fallos=0;
  }
  _guardarBloqueo(bloqueo);
  throw Error(bloqueo.hasta>Date.now()?'Demasiados intentos. Espera '+MINUTOS_BLOQUEO_PIN+' minutos.':'Se requiere el PIN vigente de un administrador activo.');
}
function permisoFicha(accion){
  return (esAdminActual()||FC_AUTH.perfil?.esPC===true)&&puedeAjustar(accion);
}
function solicitarBajaFicha(cli,f,lista,recuperar=false){
  const historial=!!f._claveFicha;
  const permiso=historial?'editar':'eliminar';
  if(!permisoFicha(permiso)||!cli) return;
  const sesion=contextoSeguro(),modal=document.createElement('dialog');
  const vigente=()=>modal.open&&sesion===contextoSeguro()&&permisoFicha(permiso)&&
    obtenerClientePorId(cli.id)===cli&&window._formulasClienteActuales===lista&&
    document.getElementById('modalFormulasCliente').style.display==='flex';
  modal.className='autorizar-ficha';
  modal.innerHTML=`<form><h3>Autorización de administrador</h3><p></p>
    <label>PIN de administrador · Inicial y cuatro números
      <input type="password" autocomplete="off" maxlength="5" required autocapitalize="characters">
    </label><p role="status"></p><footer><button type="button" class="btn secundario">Cancelar</button>
    <button class="btn peligro" type="submit">${recuperar?'Recuperar':historial?'Quitar de la ficha':'Eliminar fórmula'}</button></footer></form>`;
  const input=modal.querySelector('input'),btn=modal.querySelector('[type=submit]'),estado=modal.querySelector('[role=status]');
  modal.querySelector('p').textContent=cli.nombre+' · '+f.codigo+' — '+f.nombre+'. '+(recuperar?'Se volverá a mostrar en la ficha sin registrar otra preparación.':historial?
    'Se quitará de esta ficha. Los tickets y el consumo se conservan.':'La fórmula propia se enviará a la papelera. El historial se conserva.');
  modal.querySelector('button').onclick=()=>modal.close();
  modal.onclose=()=>modal.remove();
  modal.querySelector('form').onsubmit=async e=>{
    e.preventDefault();
    if(btn.disabled||!vigente()) return modal.close();
    const codigo=_normalizarCodigoPIN(input.value);input.value='';
    if(!/^[A-Z][0-9]{4}$/.test(codigo)) return estado.textContent='Escribe la inicial seguida de cuatro números.';
    btn.disabled=true;estado.textContent='Verificando autorización…';
    try{
      const admin=await comprobarAdminFicha(codigo);
      if(!vigente()) return modal.close();
      const detalle=cli.nombre+' · '+f.codigo+' · Autorizó '+admin;
      if(historial){
        const tickets=(window.HISTORIAL_PREP||[]).filter(h=>registroEsDeCliente(h,cli)&&claveFicha(h)===f._claveFicha);
        if(!tickets.length) throw Error('La ficha cambió. Vuelve a abrirla.');
        const ids=new Set(tickets.map(idTicketFicha));
        cli.ticketsOcultos=recuperar?(cli.ticketsOcultos||[]).filter(id=>!ids.has(id)):
          [...new Set([...(cli.ticketsOcultos||[]),...ids])];
        cli.fechaActualizacion=new Date().toISOString();
        persistirClientes();
        renderizarListaClientes();
        auditar(recuperar?'Recuperar en ficha':'Quitar de ficha',detalle);
        modal.close();
        verFormulasCliente(cli.id);
        return;
      }
      const actual=window.DATABASE_SW[f._dbIndex];
      if(!actual?.esPropia||actual.compartidaDe||!registroEsDeCliente(actual,cli)||actual.id!==f.id||
         actual.codigo!==f.codigo||actual.nombre!==f.nombre||actual.formula!==f.formula)
        throw Error('La fórmula cambió. Vuelve a abrir la ficha.');
      modal.close();
      await eliminarFormulaCatalogo(f._dbIndex);
      if(sesion===contextoSeguro()&&!(window.DATABASE_SW||[]).includes(actual)){
        auditar('Eliminar fórmula de cliente',detalle);
        verFormulasCliente(cli.id);
      }
    }catch(e){estado.textContent=e.code?'No se pudo verificar el PIN en Firebase. Revisa la conexión y los permisos.':e.message;input.focus();}
    finally{btn.disabled=false;}
  };
  document.body.append(modal);modal.showModal();input.focus();
}
function claveFicha(h){
  return JSON.stringify([h.codigo,h.nombre,h.base,h.tamano,h.tipo_pintura,h.producto,h.formula]);
}
function idTicketFicha(h){return h.id||_claveHist(h);}
