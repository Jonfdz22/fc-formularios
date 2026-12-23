/* ==========================================================================
   FC FORMULARIOS V4 — SERVICIO DE IGUALACIÓN DE COLOR (TALLER)
   Ajuste interactivo en tiempo real con acumulación matemática exacta
   ========================================================================== */

let SESION_IGUALAR = {
  cliente: "",
  producto: "SUPER KEM-TONE MATE",
  base: "EXTRA WHITE",
  tamano: "LITRO",
  nombreColor: "",
  codigoColor: "",
  tintas: {}, // { "Negro": { onzas: 0, f64: 1, f128: 0, total128: 2 } }
  pasos: []   // [{ tinta: "Negro", cantidadTexto: "1/64", hora: "15:40" }]
};

/**
 * Controla la visualización de campos personalizados (otro producto, base, tamaño, tinta)
 */
function toggleCustomMezclador(tipo, enfocar = true) {
  const sel = document.getElementById("mezclador" + tipo);
  let inp = null;
  if (tipo === "Producto") inp = document.getElementById("mezcladorProdCustom");
  else if (tipo === "Base") inp = document.getElementById("mezcladorBaseCustom");
  else if (tipo === "Tamano") inp = document.getElementById("mezcladorTamanoCustom");
  else if (tipo === "Tinta") inp = document.getElementById("mezcladorTintaCustom");

  if (sel && inp) {
    const esCustom = sel.value === "__CUSTOM__";
    inp.style.display = esCustom ? "block" : "none";
    if (esCustom && enfocar) inp.focus();
  }
}

/**
 * Lee el tamaño elegido y lo traduce a litros + texto estándar (ej. 1 LT, GALÓN (4 LT), 13.9 LT)
 */
function leerTamanoIgualacion() {
  const t = document.getElementById("mezcladorTamano")?.value || "LITRO";
  if (t === "1/4 LITRO") return { litros: 0.25, texto: "0.25 LT" };
  if (t === "LITRO") return { litros: 1, texto: "1 LT" };
  if (t === "GALON") return { litros: 4, texto: "GALÓN (4 LT)" };
  if (t === "CUBETA") return { litros: 19, texto: "CUBETA (19 LT)" };
  const raw = (document.getElementById("mezcladorTamanoCustom")?.value || "").trim().toUpperCase();
  const m = raw.match(/(\d+(?:[.,]\d+)?)/);
  const n = m ? parseFloat(m[1].replace(",", ".")) : 0;
  if (!(n > 0)) return null;
  return { litros: n, texto: n + " LT" };
}

const _CAMPOS_IGUALAR = ["marcaRescate","lineaRescate","tonoMeta","tonoReal","mezcladorCliente", "mezcladorProducto", "mezcladorBase", "mezcladorTamano", "mezcladorTamanoCustom", "mezcladorNotas", "mezcladorNombreColor", "mezcladorCodigoColor"];

/** Guarda la igualación en curso para no perderla si se recarga la página o se cierra la app */
let claveMezcla = null;
let almacenMezcla = null;
let colaMezclas = Promise.resolve();

function operacionMezcla(operacion) {
  const turno = colaMezclas.then(operacion);
  colaMezclas = turno.catch(() => {});
  return turno;
}

// Un solo commit para la mezcla activa y las pausas, incluso sin internet.
function guardarTrabajoIDB(almacen, cambios) {
  const datos = structuredClone(cambios);
  return operacionMezcla(async () => {
    const db = await abrirIDB();
    try {
      await new Promise((resolve,reject) => {
        const tx = db.transaction(IDB_STORE,'readwrite');
        tx.oncomplete = resolve;
        tx.onabort = () => reject(tx.error || Error('Guardado cancelado'));
        const tabla = tx.objectStore(IDB_STORE);
        for (const [campo,valor] of Object.entries(datos)) tabla.put(valor, almacen.clave+':'+campo);
      });
      Object.assign(almacen,datos);
    } finally { db.close(); }
  });
}

async function cambiarSesionMezcla() {
  const p = FC_AUTH.perfil;
  const clave = p?.estado === "activo" ? "fc_igualar_sesion:" + JSON.stringify([sucursalDestino(), FC_AUTH.user.uid]) : null;
  if (clave === claveMezcla && almacenMezcla) return almacenMezcla.listo;
  claveMezcla = clave;
  limpiarBusquedaGeneral();
  window.prepTemporal = null;
  const almacen = almacenMezcla = {clave, pausas:[], bloqueado:true};
  campoProd('tab-igualar').inert = true;
  cargarMezclaActiva();
  if (!clave) { programarTrabajo(); return; }
  almacen.listo = operacionMezcla(async () => {
    const db = await abrirIDB();
    try {
      await new Promise((resolve,reject) => {
        const tx = db.transaction(IDB_STORE,'readwrite');
        tx.onabort = () => reject(tx.error || Error('Error de lectura'));
        tx.oncomplete = resolve;
        const tabla = tx.objectStore(IDB_STORE);
        for (const campo of ['activa','pausas','confirmado']) {
          const k = clave+':'+campo;
          const leer = tabla.get(k);
          leer.onsuccess = () => {
            let valor = leer.result;
            if (valor === undefined) {
              valor = JSON.parse(localStorage.getItem(campo==='activa' ? clave : k) || (campo==='pausas'?'[]':'{}'));
              tabla.put(valor,k);
            }
            almacen[campo] = valor;
          };
        }
      });
      // Solo retirar copias antiguas después de confirmar la migración completa.
      for (const k of [clave,clave+':pausas',clave+':confirmado']) localStorage.removeItem(k);
    } finally { db.close(); }
  }).then(() => {
    if (almacen !== almacenMezcla) return;
    almacen.bloqueado = false;
    campoProd('tab-igualar').inert = false;
    campoProd('avisoMezcla').textContent = '';
    cargarMezclaActiva();
    programarTrabajo();
    if (campoProd('tab-inicio').classList.contains('activo')) actualizarDashboard();
  }).catch(() => {
    if (almacen === almacenMezcla) campoProd('avisoMezcla').textContent =
      'No se pudo abrir el almacenamiento de mezclas. Cierra otras pestañas y vuelve a abrir la app sin borrar sus datos.';
  });
  return almacen.listo;
}
function cargarMezclaActiva() {
  campoProd('buscarRescate').value = '';
  campoProd('origenRescate').value = '';
  campoProd('textoRescate').value = '';
  SESION_IGUALAR = {tintas:{}, pasos:[]};
  for (const id of [..._CAMPOS_IGUALAR,"mezcladorTinta","mezcladorCantidad"]) {
    const el = document.getElementById(id);
    if (el) el.value = id === "mezcladorTamano" ? "LITRO" : el.defaultValue || "";
  }
  toggleCustomMezclador("Tamano", false);
  if (claveMezcla) restaurarSesionIgualar();
  renderizarSesionMezclador();
}

function capturaMezcla() {
  const campos = {};
  for (const id of _CAMPOS_IGUALAR) if (campoProd(id)) campos[id] = campoProd(id).value;
  return {...SESION_IGUALAR, campos};
}

function guardarSesionIgualar() {
  actualizarProduccion();
  const almacen = almacenMezcla;
  if (!claveMezcla || almacen?.bloqueado) return;
  guardarTrabajoIDB(almacen,{activa:capturaMezcla()}).catch(() => {
    if (almacen===almacenMezcla) campoProd('avisoMezcla').textContent =
      'Mezcla sin guardar. No cierres esta pantalla. Revisa el almacenamiento del dispositivo.';
  });
}

function restaurarSesionIgualar() {
  try {
    const d = almacenMezcla?.activa;
    if (!d) return;
    if (d.tintas) SESION_IGUALAR.tintas = d.tintas;
    if (Array.isArray(d.pasos)) SESION_IGUALAR.pasos = d.pasos;
    if (typeof llenarSelectoresClientes === "function") llenarSelectoresClientes();
    Object.entries(d.campos || {}).forEach(([id, v]) => { const el = document.getElementById(id); if (_CAMPOS_IGUALAR.includes(id) && el && v !== "") el.value = v; });
    toggleCustomMezclador("Tamano", false);
  } catch (e) { console.warn("No se pudo restaurar la igualación en curso", e); }
}

/** Abre la ventana de Nuevo Cliente (la misma de la pestaña Clientes) y deja al cliente nuevo ya elegido */
function nuevoClienteDesdeIgualar() {
  window._clienteDestinoSelect = "mezcladorCliente";
  if (typeof abrirModalNuevoCliente === "function") abrirModalNuevoCliente();
}

/**
 * Inicializa el módulo del mezclador
 */
function inicializarMezclador() {
  restaurarSesionIgualar();
  renderizarSesionMezclador();
  _CAMPOS_IGUALAR.forEach(id => {
    const el = document.getElementById(id);
    if (el && !el.dataset.igualarGuardar) {
      el.dataset.igualarGuardar = "1";
      el.addEventListener("change", guardarSesionIgualar);
      el.addEventListener("input", guardarSesionIgualar);
    }
  });
}

/**
 * Agrega un ajuste de tinta a la sesión actual
 */
function agregarAjusteMezclador() {
  const tinta = document.getElementById("mezcladorTinta")?.value.trim().toUpperCase() || "";

  const cantTexto = (document.getElementById("mezcladorCantidad")?.value || "").trim();

  if (!tinta) {
    alert("Por favor selecciona o escribe el nombre de la tinta o base.");
    return;
  }
  if (!cantTexto) {
    alert("Por favor ingresa una cantidad a agregar (ej: 1/64, 1/128, 50 ML, 300 ML, 10 LT o 1 HOZ).");
    document.getElementById("mezcladorCantidad")?.focus();
    return;
  }

  // Parsear cantidad a unidades de 1/128 para suma exacta
  const u128 = parsearCantidadA128(cantTexto);
  if (u128 === null || isNaN(u128) || u128 <= 0) {
    alert("Formato no válido. Puedes usar:\n• Fracciones: 1/64, 1/128, 2/64, 1 HOZ\n• Medidas métricas: 50 ML, 300 ML, 1 LT, 10 LT");
    return;
  }

  if (!SESION_IGUALAR.tintas[tinta]) {
    SESION_IGUALAR.tintas[tinta] = 0;
  }
  SESION_IGUALAR.tintas[tinta] += u128;

  const ahora = new Date();
  const horaStr = ahora.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  SESION_IGUALAR.pasos.push({
    tinta,
    cantidadTexto: cantTexto,
    u128,
    hora: horaStr
  });

  document.getElementById("mezcladorCantidad").value = "";
  renderizarSesionMezclador();
  mostrarToast(`➕ Agregado: ${cantTexto} de ${tinta}`);
}

/**
 * Convierte un texto de fracción/onza o métrico (mL, LT) a unidades de 1/128 para cálculo exacto
 */
function parsearCantidadA128(texto) {
  if (!texto) return 0;
  const str = String(texto).toLowerCase().replace(/,/g, ".").trim();
  const partes = str.split("+").map(p => p.trim()).filter(p => p !== "");
  let total128 = 0;

  for (const p of partes) {
    // Medidas en mL / cc
    let m = p.match(/^(\d+(?:\.\d+)?)\s*(ml|mililitros?|cc)$/i);
    if (m) {
      // 964 ml = 32 oz -> 1 oz = 30.125 ml -> 1 ml = (32 / 964) * 128 = 4.24896 unidades de 1/128
      total128 += (parseFloat(m[1]) / (964 / 32)) * 128;
      continue;
    }
    // Medidas en Litros (LT / L)
    m = p.match(/^(\d+(?:\.\d+)?)\s*(lt|l|litros?)$/i);
    if (m) {
      total128 += ((parseFloat(m[1]) * 1000) / (964 / 32)) * 128;
      continue;
    }
    // 1 HOZ / onzas
    m = p.match(/^(\d+(?:\.\d+)?)\s*(hoz|h|onzas?|oz)$/i);
    if (m) {
      total128 += parseFloat(m[1]) * 128;
      continue;
    }
    // Fracción: 1/64, 1/128, 1/32, etc.
    m = p.match(/^(\d+(?:\.\d+)?)\s*\/\s*(\d+)$/);
    if (m) {
      const num = parseFloat(m[1]);
      const den = parseFloat(m[2]);
      if (den === 0) return null;
      total128 += (num / den) * 128;
      continue;
    }
    // Número entero o decimal directo
    m = p.match(/^(\d+(?:\.\d+)?)$/);
    if (m) {
      total128 += parseFloat(m[1]) * 128;
      continue;
    }
    return null;
  }
  return total128;
}

/**
 * Formatea unidades de 1/128 a texto tradicional de taller con equivalente métrico
 */
function formatear128ATexto(total128) {
  if (!total128 || total128 <= 0) return "0";
  const onzas = Math.floor(total128 / 128);
  const residuo128 = Math.round(total128 - onzas * 128);

  const f64 = Math.floor(residuo128 / 2);
  const f128 = residuo128 % 2;

  const partes = [];
  if (onzas > 0) partes.push(`${onzas} HOZ`);
  if (f64 > 0) partes.push(`${f64}/64`);
  if (f128 > 0) partes.push(`${f128}/128`);

  const fracTexto = partes.length > 0 ? partes.join(" + ") : "0";

  // Equivalente métrico en mL o LT
  const ml = (total128 / 128) * (964 / 32);
  let metTexto = "";
  if (ml >= 1000) {
    metTexto = (ml / 1000).toFixed(2) + " LT";
  } else {
    metTexto = (ml < 10 ? ml.toFixed(1) : Math.round(ml)) + " mL";
  }

  return `${fracTexto}  (~${metTexto})`;
}

/**
 * Deshace el último ajuste de tinta agregado
 */
function deshacerUltimoAjusteMezclador() {
  if (SESION_IGUALAR.pasos.length === 0) return;
  const ultimo = SESION_IGUALAR.pasos.pop();
  if (ultimo && SESION_IGUALAR.tintas[ultimo.tinta]) {
    SESION_IGUALAR.tintas[ultimo.tinta] -= ultimo.u128;
    if (SESION_IGUALAR.tintas[ultimo.tinta] <= 0) {
      delete SESION_IGUALAR.tintas[ultimo.tinta];
    }
  }
  renderizarSesionMezclador();
  mostrarToast(`↩️ Deshecho: ${ultimo.cantidadTexto} de ${ultimo.tinta}`);
}

/**
 * Reinicia la sesión actual de igualación
 */
function reiniciarSesionMezclador() {
  if (SESION_IGUALAR.pasos.length > 0) {
    if (!confirm("¿Deseas reiniciar la sesión y borrar las tintas acumuladas?")) return;
  }
  SESION_IGUALAR.tintas = {};
  SESION_IGUALAR.pasos = [];
  document.getElementById("mezcladorNombreColor").value = "";
  document.getElementById("mezcladorCodigoColor").value = "";
  const notasEl = document.getElementById("mezcladorNotas");
  if (notasEl) notasEl.value = "";
  renderizarSesionMezclador();
  mostrarToast("🔄 Sesión reiniciada");
}

/**
 * Renderiza la interfaz de la sesión actual
 */
function renderizarSesionMezclador() {
  campoProd('estadoCargaRescate').textContent = '';
  campoProd('opcionesRescate').replaceChildren();
  const tablaTintas = document.getElementById("mezcladorTablaTintas");
  const listaPasos = document.getElementById("mezcladorListaPasos");
  const badgeTotal = document.getElementById("mezcladorBadgeTotal");
  if (!tablaTintas) return;
  guardarSesionIgualar();

  const tintasActivas = Object.keys(SESION_IGUALAR.tintas).filter(t => SESION_IGUALAR.tintas[t] > 0);
  
  if (badgeTotal) {
    badgeTotal.textContent = `${tintasActivas.length} tintas en mezcla`;
  }

  if (tintasActivas.length === 0) {
    tablaTintas.innerHTML = `
      <div style="text-align: center; padding: 30px 15px; color: var(--txt-suave);">
        <span style="font-size: 2rem; display: block; margin-bottom: 8px;">🧴</span>
        Aún no has agregado ninguna tinta a esta pieza.<br>
        Selecciona una tinta y cantidad arriba para comenzar la igualación.
      </div>
    `;
  } else {
    tablaTintas.innerHTML = tintasActivas.map(tinta => {
      const u128 = SESION_IGUALAR.tintas[tinta];
      const textoFormato = formatear128ATexto(u128);
      const estilo = typeof obtenerEstiloTinta === "function" ? obtenerEstiloTinta(tinta) : { bg: "#334155", text: "#ffffff" };

      return `
        <div class="mezclador-tinta-card">
          <div class="tinta-circulo" style="background: ${estilo.bg}; color: ${estilo.text || estilo.color || '#ffffff'};">
            ${tinta.charAt(0)}
          </div>
          <div class="tinta-nombre-bloque">
            <b>${safe(tinta)}</b>
            <small style="color: var(--txt-suave);">${Math.round(u128)} u(1/128)</small>
          </div>
          <div class="tinta-cantidad-bloque">
            ${safe(textoFormato)}
          </div>
        </div>
      `;
    }).join("");
  }

  if (listaPasos) {
    if (SESION_IGUALAR.pasos.length === 0) {
      listaPasos.innerHTML = '<li style="color: var(--txt-suave); font-style: italic;">Sin ajustes registrados</li>';
    } else {
      listaPasos.innerHTML = SESION_IGUALAR.pasos.map((p, idx) => `
        <li>
          <span style="color: var(--primario); font-weight: bold;">#${idx + 1}</span>
          <span style="color: var(--txt-suave); font-size: 0.8rem;">[${p.hora}]</span>
          <b>${safe(p.tinta)}:</b> +${safe(p.cantidadTexto)}
        </li>
      `).reverse().join("");
    }
  }
}

/**
 * Guarda la igualación como una fórmula propia de cliente
 */
function guardarIgualacionComoFormula() {
  const tintasActivas = Object.keys(SESION_IGUALAR.tintas).filter(t => SESION_IGUALAR.tintas[t] > 0);
  if (tintasActivas.length === 0) {
    alert("Debes agregar al menos una tinta antes de guardar la fórmula.");
    return;
  }

  const cliente = document.getElementById("mezcladorCliente")?.value.trim() || "";
  const producto = document.getElementById("mezcladorProducto")?.value.trim().toUpperCase() || "SUPER KEM-TONE MATE";
  const base = document.getElementById("mezcladorBase")?.value.trim().toUpperCase() || "EXTRA WHITE";

  const tam = leerTamanoIgualacion();
  if (!tam) {
    alert("Escribe el tamaño en litros (Ej. 10 LT o 2.5 LT).");
    document.getElementById("mezcladorTamanoCustom")?.focus();
    return;
  }
  const tamano = tam.texto;

  const notas = document.getElementById("mezcladorNotas")?.value.trim() || "";
  let nombreColor = document.getElementById("mezcladorNombreColor")?.value.trim() || "";
  let codigoColor = document.getElementById("mezcladorCodigoColor")?.value.trim() || "";

  if (!nombreColor) {
    nombreColor = prompt("Nombre o descripción del color:", cliente ? `Igualado ${cliente}` : "Color Igualado");
    if (!nombreColor) return;
  }
  if (!codigoColor) {
    codigoColor = `IG-${Date.now().toString().slice(-4)}`;
  }

  // Generar cadena de fórmula y arreglo de colorantes para dosificación
  const formulaTexto = tintasActivas.map(t => `${t} = ${formatear128ATexto(SESION_IGUALAR.tintas[t])}`).join("\n");
  const colorantes = tintasActivas.map(t => {
    const u128 = SESION_IGUALAR.tintas[t] || 0;
    const oz = u128 / 128;                 // onzas que llevó el tamaño que igualaste
    const ozLitro = oz / tam.litros;       // se guarda siempre por litro, para escalar a cualquier tamaño
    return {
      tinta: t,
      oz_litro: ozLitro,
      oz_galon: ozLitro * 4,
      oz_cubeta: ozLitro * 19
    };
  });

  const cliObjIg = (typeof registrarClienteSiNuevo === "function" && cliente) ? registrarClienteSiNuevo(cliente, "Registrado al guardar igualación") : null;
  const nuevaFormula = {
    id: "fp_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    codigo: codigoColor,
    nombre: nombreColor,
    marca: datosRescate().marca || "SHERWIN WILLIAMS",
    linea: lineaMezcla(),
    tipo_pintura: lineaMezcla(),
    producto: producto,
    base_color: base,
    tamano: tamano,
    formula: formulaTexto,
    colorantes: colorantes,
    cliente: cliente,
    clienteId: cliObjIg ? cliObjIg.id : (typeof clienteIdPorNombre === "function" ? clienteIdPorNombre(cliente) : ""),
    notas: notas,
    tipo: "igualacion",
    esPropia: true,
    fechaCreacion: new Date().toISOString()
  };

  if (!Array.isArray(window.FORMULAS_PROPIAS)) window.FORMULAS_PROPIAS = [];
  if (formulaRepetida(nuevaFormula)) return;
  window.FORMULAS_PROPIAS.unshift(nuevaFormula);
  guardarEnStorage("fc_formulas_propias", window.FORMULAS_PROPIAS);

  if (!Array.isArray(window.DATABASE_SW)) window.DATABASE_SW = [];
  window.DATABASE_SW.unshift(nuevaFormula);
  guardarEnStorage("fc_conv_db", window.DATABASE_SW);

  if (typeof renderGestorCatalogo === "function") renderGestorCatalogo();
  if (typeof actualizarDashboard === "function") actualizarDashboard();

  mostrarToast(`✅ Fórmula "${nombreColor}" guardada con éxito`);

  if (confirm("¿Deseas imprimir el ticket DYMO de esta igualación ahora?")) {
    imprimirTicketIgualacion();
  }
}

/**
 * Carga la fórmula igualada en el modal de la DYMO para impresión
 */
async function imprimirTicketIgualacion() {
  const tintasActivas = Object.keys(SESION_IGUALAR.tintas).filter(t => SESION_IGUALAR.tintas[t] > 0);
  if (tintasActivas.length === 0) {
    alert("Debes agregar al menos una tinta antes de imprimir el ticket.");
    return;
  }

  const cliente = document.getElementById("mezcladorCliente")?.value.trim() || "";
  const producto = document.getElementById("mezcladorProducto")?.value.trim().toUpperCase() || "SUPER KEM-TONE MATE";
  const base = document.getElementById("mezcladorBase")?.value.trim().toUpperCase() || "EXTRA WHITE";

  const tam = leerTamanoIgualacion();
  if (!tam) {
    alert("Escribe el tamaño en litros (Ej. 10 LT o 2.5 LT).");
    document.getElementById("mezcladorTamanoCustom")?.focus();
    return;
  }
  const tamano = tam.texto;

  // Igual que en Preparar: se identifica quién imprime (pide PIN)
  const operador = typeof obtenerOperador === "function" ? await obtenerOperador() : null;
  if (!operador) return;

  const notas = document.getElementById("mezcladorNotas")?.value.trim() || "";
  const nombreColor = document.getElementById("mezcladorNombreColor")?.value.trim() || "COLOR IGUALADO";
  const codigoColor = document.getElementById("mezcladorCodigoColor")?.value.trim() || "IGUALACION";
  const formulaTexto = tintasActivas.map(t => `${t} = ${formatear128ATexto(SESION_IGUALAR.tintas[t])}`).join("\n");

  // Incrementar folio sucursal
  const folio = await siguienteFolio();

  const partesObs = [];
  if (cliente) partesObs.push(`CLIENTE: ${cliente}`);
  if (notas) partesObs.push(notas);
  const obsFinal = partesObs.length > 0 ? partesObs.join(" | ") : "IGUALACION DE TALLER";

  const ahora = new Date();
  const fechaStr = ahora.toLocaleDateString('es-ES', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }) + " " + ahora.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });

  window.etiquetaTemporal = {
    contador: folio,
    fecha: fechaStr,
    codigo: codigoColor,
    nombre: nombreColor,
    producto: `${producto} [${tamano}]`,
    base: base,
    tamano: tamano,
    comentarios: obsFinal,
    formula: formulaTexto,
    cliente: cliente,
    clienteId: (typeof clienteIdPorNombre === "function" ? clienteIdPorNombre(cliente) : ""),
    tipo: "igualacion",
    tipo_pintura: lineaMezcla(),
    marca: datosRescate().marca || "SHERWIN WILLIAMS",
    cantidad: 1,
    imprimirFormula: true,
    imprimirCliente: true,
    timestamp: ahora.getTime(),
    usuario: operador
  };

  const elProd = document.getElementById("lblProducto");
  const elFecha = document.getElementById("lblFecha");
  const elCodigo = document.getElementById("lblCodigoColor");
  const elCom = document.getElementById("lblComentarios");
  const elCont = document.getElementById("lblContador");
  const elFormula = document.getElementById("lblFormula");

  if (elProd) elProd.textContent = window.etiquetaTemporal.producto;
  if (elFecha) elFecha.textContent = window.etiquetaTemporal.fecha;
  if (elCont) elCont.textContent = window.etiquetaTemporal.contador;
  if (elCodigo) elCodigo.textContent = `${codigoColor} ${nombreColor.toUpperCase()}`;
  if (elCom) elCom.textContent = obsFinal;

  if (elFormula) {
    elFormula.textContent = formulaTexto;
    elFormula.style.display = "block";
  }

  etqAbrirVista();

  // El historial se registra solo cuando de verdad se imprime (igual que en Preparar)
  if (typeof actualizarVistaMovil === "function") actualizarVistaMovil();
}

/**
 * Abre el modal de etiqueta con los datos dados
 */
function abrirModalEtiquetaDirecta(etiqueta) {
  const lblProd = document.getElementById("lblProducto");
  const lblColor = document.getElementById("lblCodigoColor");
  const lblFormula = document.getElementById("lblFormula");
  const lblContador = document.getElementById("lblContador");
  const lblComentarios = document.getElementById("lblComentarios");
  const lblFecha = document.getElementById("lblFecha");

  if (lblProd) lblProd.textContent = etiqueta.producto;
  if (lblColor) lblColor.textContent = etiqueta.codigoColor;
  if (lblFormula) lblFormula.textContent = etiqueta.formula;
  if (lblContador) lblContador.textContent = etiqueta.contador;
  if (lblComentarios) lblComentarios.textContent = etiqueta.comentarios || "";
  if (lblFecha) lblFecha.textContent = new Date().toLocaleString("es-MX");

  window.etiquetaActual = etiqueta;

  const modal = document.getElementById("modalEtiqueta");
  if (modal) {
    modal.style.display = "flex";
    if (typeof actualizarVistaMovil === "function") {
      actualizarVistaMovil();
    }
  }
}


function lineaMezcla() {
  const {linea} = datosRescate();
  return linea === "TODAS" ? "BASE AGUA" : linea;
}
