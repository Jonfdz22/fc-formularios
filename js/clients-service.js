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
          const cliKey = typeof normalizar === "function" ? normalizar(f.cliente) : String(f.cliente).trim().toLowerCase();
          if (cliKey) clientesConFormula.add(cliKey);
        }
      });
    };
    revisarFuente(window.DATABASE_SW);
    revisarFuente(window.FORMULAS_PROPIAS);
  }

  return (window.CLIENTES || []).filter(c => {
    if (soloActivos && c.activo === false) return false;
    if (!q) return true;
    const matchNom = String(c.nombre || "").toLowerCase().includes(q);
    const matchTel = String(c.telefono || "").replace(/\D/g, "").includes(q);
    const matchNotas = String(c.notas || "").toLowerCase().includes(q);
    const cliKey = typeof normalizar === "function" ? normalizar(c.nombre) : String(c.nombre || "").trim().toLowerCase();
    const matchFormula = clientesConFormula ? clientesConFormula.has(cliKey) : false;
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

/**
 * Renderiza la lista de tarjetas de clientes en la pestaña tab-clientes
 */
function renderizarListaClientes() {
  const contenedor = document.getElementById("gridClientes");
  if (!contenedor) return;

  const termino = (document.getElementById("buscarClienteInput")?.value || "").trim();
  const soloActivos = document.getElementById("chkSoloClientesActivos")?.checked ?? true;
  const lista = buscarClientes(termino, soloActivos);

  const totalEl = document.getElementById("totalClientesRegistrados");
  if (totalEl) totalEl.textContent = window.CLIENTES.length;

  if (lista.length === 0) {
    contenedor.innerHTML = `
      <div class="tarjeta-vacia" style="grid-column: 1 / -1; text-align: center; padding: 40px 20px; background: var(--bg-card); border: 1px dashed var(--borde); border-radius: 12px;">
        <span style="font-size: 2.5rem; display: block; margin-bottom: 10px;">👥</span>
        <h4 style="margin: 0 0 8px 0; color: var(--txt);">No se encontraron clientes</h4>
        <p style="margin: 0 0 15px 0; font-size: 0.9rem; color: var(--txt-suave);">
          ${termino ? 'No hay coincidencias con la búsqueda.' : 'Aún no tienes clientes registrados.'}
        </p>
        <button class="btn" onclick="abrirModalNuevoCliente()">+ Registrar Primer Cliente</button>
      </div>
    `;
    return;
  }

  // Contabilizar fórmulas por cliente
  const formulasPorCliente = {};
  (window.HISTORIAL_PREP || []).forEach(h => {
    if (h.cliente) {
      formulasPorCliente[h.cliente] = (formulasPorCliente[h.cliente] || 0) + 1;
    }
  });
  (window.FORMULAS_PROPIAS || []).forEach(fp => {
    if (fp.cliente) {
      formulasPorCliente[fp.cliente] = (formulasPorCliente[fp.cliente] || 0) + 1;
    }
  });

  contenedor.innerHTML = lista.map(c => {
    const cantFormulas = formulasPorCliente[c.nombre] || 0;
    const telLimpio = String(c.telefono || "").replace(/\D/g, "");
    const waLink = telLimpio ? `https://wa.me/52${telLimpio}` : null;

    return `
      <div class="tarjeta-cliente ${!c.activo ? 'cliente-inactivo' : ''}">
        <div class="cliente-header">
          <div class="cliente-avatar">${c.nombre.charAt(0).toUpperCase()}</div>
          <div class="cliente-info">
            <h4 class="cliente-nombre">${safe(c.nombre)}</h4>
            ${c.contacto ? `<small class="cliente-contacto">👤 ${safe(c.contacto)}</small>` : ''}
          </div>
          <span class="badge ${c.activo ? 'badge-activo' : 'badge-inactivo'}">
            ${c.activo ? 'Activo' : 'Inactivo'}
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
          <div class="cliente-stats" onclick="verFormulasCliente('${safe(c.nombre)}')" style="cursor: pointer;" title="Ver fórmulas del cliente">
            <b>${cantFormulas}</b> ${cantFormulas === 1 ? 'fórmula / preparación' : 'fórmulas / preparaciones'}
          </div>
          <div class="cliente-acciones">
            <button class="btn-sm secundario" onclick="verFormulasCliente('${safe(c.nombre)}')" title="Ver fórmulas de este cliente">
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
  const c = obtenerClientePorId(id);
  if (!c) return;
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
  document.getElementById("modalCliente").style.display = "none";
}

/**
 * Guarda los datos del cliente desde el modal
 */
function guardarModalCliente() {
  const id = document.getElementById("clienteId").value.trim();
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

  // Validar nombre duplicado (salvo que sea el mismo ID)
  const existe = (window.CLIENTES || []).find(c => 
    c.nombre.toLowerCase() === nombre.toLowerCase() && String(c.id) !== String(id)
  );
  if (existe) {
    alert("Ya existe un cliente con este nombre. Utiliza un nombre distinto o añade un distintivo.");
    return;
  }

  if (id) {
    // Editar
    const idx = window.CLIENTES.findIndex(c => String(c.id) === String(id));
    if (idx !== -1) {
      window.CLIENTES[idx] = {
        ...window.CLIENTES[idx],
        nombre, telefono, contacto, email, direccion, notas, activo,
        fechaActualizacion: new Date().toISOString()
      };
      mostrarToast("✅ Cliente actualizado");
    }
  } else {
    // Nuevo
    const nuevo = {
      id: "cli_" + Date.now(),
      nombre, telefono, contacto, email, direccion, notas, activo,
      fechaCreacion: new Date().toISOString()
    };
    window.CLIENTES.unshift(nuevo);
    mostrarToast("✅ Cliente registrado");
  }

  persistirClientes();
  cerrarModalCliente();
  renderizarListaClientes();
}

/**
 * Elimina un cliente con confirmación
 */
function eliminarCliente(id) {
  const c = obtenerClientePorId(id);
  if (!c) return;
  if (!confirm(`¿Estás seguro de eliminar al cliente "${c.nombre}"?`)) return;

  window.CLIENTES = window.CLIENTES.filter(cli => String(cli.id) !== String(id));
  persistirClientes();
  renderizarListaClientes();
  mostrarToast("🗑️ Cliente eliminado");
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
function verFormulasCliente(nombreCliente) {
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
    btnNueva.textContent = `➕ Nueva Fórmula para ${nombreCliente}`;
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

  // Buscar en FORMULAS_PROPIAS y DATABASE_SW
  const formulasCliente = [];
  const codigosVistos = new Set();
  const db = window.DATABASE_SW || [];

  (window.FORMULAS_PROPIAS || []).forEach(f => {
    if (f.cliente && normalizar(f.cliente) === nCli) {
      const dbIndex = db.findIndex(item => item === f || (item.codigo === f.codigo && normalizar(item.nombre) === normalizar(f.nombre)));
      formulasCliente.push({ ...f, origen: 'Fórmula Propia', _dbIndex: dbIndex });
      codigosVistos.add(f.codigo);
    }
  });

  db.forEach((f, idx) => {
    if (f.cliente && normalizar(f.cliente) === nCli && !codigosVistos.has(f.codigo)) {
      formulasCliente.push({ ...f, origen: 'Fórmula Registrada', _dbIndex: idx });
      codigosVistos.add(f.codigo);
    }
  });

  // También buscar preparaciones del historial para rescatar colores que no estén en propias
  (window.HISTORIAL_PREP || []).forEach(h => {
    if (h.cliente && normalizar(h.cliente) === nCli) {
      const key = `${h.codigo}-${h.nombre}`;
      if (!codigosVistos.has(key) && !codigosVistos.has(h.codigo)) {
        codigosVistos.add(key);
        formulasCliente.push({
          codigo: h.codigo || "S/C",
          nombre: h.nombre || "Color preparado",
          producto: h.producto || "SUPER KEM-TONE",
          base_color: h.base || "EXTRA WHITE",
          tipo_pintura: h.linea || "ARQUITECTONICA",
          formula: h.formula || "",
          cliente: h.cliente,
          fecha: h.fecha,
          esPropia: true,
          origen: 'Historial de preparación',
          _dbIndex: -1
        });
      }
    }
  });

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
  const regsClienteHist = (window.HISTORIAL_PREP || []).filter(h => h && h.cliente && normalizar(h.cliente) === nCli && h.fecha);
  let fechaUltimaIgualacion = "Sin igualaciones";
  if (regsClienteHist.length > 0) {
    const ordenada = [...regsClienteHist].sort((a, b) => new Date(b.fecha) - new Date(a.fecha));
    const dUlt = new Date(ordenada[0].fecha);
    fechaUltimaIgualacion = isNaN(dUlt.getTime()) ? String(ordenada[0].fecha) : dUlt.toLocaleDateString("es-MX");
  }

  if (conteoEl) {
    conteoEl.textContent = `${formulasCliente.length} fórmula(s) encontrada(s)`;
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
            ${f._dbIndex !== -1 ? `<button class="btn secundario btn-sm" onclick="editarFormulaCatalogo(${f._dbIndex})" style="padding: 7px 12px;">
              ✏️ Editar
            </button>` : ''}
            <button class="btn exito btn-sm" onclick="prepararFormulaDirecta('${safe(f.codigo)}', '${safe(nombreCliente)}', '${safe(f.producto || '')}', '${safe(f.base_color || f.base || 'EXTRA WHITE')}')" style="padding: 7px 14px; font-weight: bold;">
              🧪 Preparar esta Fórmula
            </button>
          </div>
        </div>
      `;
    }).join("");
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
    conteoEl.textContent = `${visibles} fórmula(s) encontrada(s)`;
  }
}

function cerrarModalFormulasCliente() {
  const modal = document.getElementById("modalFormulasCliente");
  if (modal) modal.style.display = "none";
}

function prepararFormulaDirecta(codigo, clienteNombre, producto, base) {
  cerrarModalFormulasCliente();
  irATab("tab-prep");
  const inBuscar = document.getElementById("prepBuscar");
  if (inBuscar) {
    inBuscar.value = codigo;
    if (typeof buscarParaPreparar === "function") {
      buscarParaPreparar();
    }
  }

  // Pre-llenar cliente y producto tras renderizar
  setTimeout(() => {
    const primerCli = document.getElementById("cliente-0");
    if (primerCli && clienteNombre) {
      primerCli.value = clienteNombre;
    }
    const primerProd = document.getElementById("prod-0");
    if (primerProd && producto) {
      primerProd.value = producto;
    }
  }, 250);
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
