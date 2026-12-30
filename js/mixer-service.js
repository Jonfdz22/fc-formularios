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
  const almacen = almacenMezcla = {clave, favoritas:[], pausas:[], bloqueado:true};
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
        for (const campo of ['activa','pausas','favoritas','confirmado']) {
          const k = clave+':'+campo;
          const leer = tabla.get(k);
          leer.onsuccess = () => {
            let valor = leer.result;
            if (valor === undefined) {
              valor = JSON.parse(localStorage.getItem(campo==='activa' ? clave : k) || (['pausas','favoritas'].includes(campo)?'[]':'{}'));
              tabla.put(valor,k);
            }
            almacen[campo] = valor;
          };
        }
      });
      // Solo retirar copias antiguas después de confirmar la migración completa.
      for (const k of [clave,clave+':pausas',clave+':favoritas',clave+':confirmado']) localStorage.removeItem(k);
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
  limpiarBusquedaOrigen();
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
    if (d.origen) {
      SESION_IGUALAR.origen=d.origen;
      seleccionarOrigen('marcaRescate',d.campos.marcaRescate);
      seleccionarOrigen('lineaRescate',d.campos.lineaRescate);
    }
    if (d.tintas) SESION_IGUALAR.tintas = d.tintas;
    if (Array.isArray(d.pasos)) SESION_IGUALAR.pasos = d.pasos;
    // Las mezclas pausadas en 1.46 guardaban decimales en el registro de ajustes.
    if(d.origen) for(const paso of SESION_IGUALAR.pasos){
      if(paso.previa && typeof paso.cantidadTexto==='string')
        paso.cantidadTexto=paso.cantidadTexto.replace(/(\d+\.\d+)\/128\b/g,(_,n)=>textoDosisOrigen(Number(n)));
    }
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
      if(['mezcladorBase','mezcladorProducto','lineaRescate','marcaRescate'].includes(id))
        el.addEventListener('change',()=>{if(SESION_IGUALAR.origen) pintarReferenciaOrigen();});
      if(id.startsWith('mezcladorTamano')) el.addEventListener('change',cambiarTamanoOrigen);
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

  if (SESION_IGUALAR.origen) {
    if(!validarOrigenMezcla()) return;
    const nombre=[...dosisComparacion({colorantes:[{tinta,oz_galon:1}]},4).keys()][0];
    cambiarDosisOrigen(nombre,(SESION_IGUALAR.tintas[nombre]||0)+u128);
    document.getElementById("mezcladorCantidad").value="";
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

  const fracTexto = divisionTinta({tipo_pintura:lineaMezcla()})===32 ? formatearOZConMaquina(total128,32,false) : (partes.length > 0 ? partes.join(" + ") : "0");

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
  if (SESION_IGUALAR.origen) {
    if (SESION_IGUALAR.origen.dosificado) return alert('Ya dosificado. Solo puedes añadir tinta.');
    const paso=SESION_IGUALAR.pasos.pop();
    if(paso.previa) SESION_IGUALAR.tintas=paso.previa;
    renderizarSesionMezclador();
    return;
  }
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
  if (SESION_IGUALAR.origen || SESION_IGUALAR.pasos.length > 0) {
    if (!confirm("¿Deseas reiniciar la sesión y borrar las tintas acumuladas?")) return;
  }
  delete SESION_IGUALAR.origen;
  limpiarBusquedaOrigen();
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

  pintarReferenciaOrigen();
  if(SESION_IGUALAR.origen) pintarDosisOrigen(tablaTintas);
  else if (tintasActivas.length === 0) {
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
          <span style="color: var(--txt-suave); font-size: 0.8rem;">[${safe(p.hora)}]</span>
          <b>${safe(p.tinta)}:</b> ${p.previa?"":"+"}${safe(p.cantidadTexto)}
        </li>
      `).reverse().join("");
    }
  }
}

/**
 * Guarda la igualación como una fórmula propia de cliente
 */
function guardarIgualacionComoFormula() {
  if(!validarOrigenMezcla()) return;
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
  if (SESION_IGUALAR.origen && codigoColor && normalizar(codigoColor)===normalizar(SESION_IGUALAR.origen.f.codigo)) return alert('Usa un código nuevo o deja el campo vacío.');
  if (!codigoColor) {
    codigoColor = `IG-${Date.now().toString().slice(-4)}`;
  }

  // Generar cadena de fórmula y arreglo de colorantes para dosificación
  const formulaTexto = tintasActivas.map(t => `${t} = ${(SESION_IGUALAR.origen?textoDosisOrigen:formatear128ATexto)(SESION_IGUALAR.tintas[t])}`).join("\n");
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
    ...(SESION_IGUALAR.origen ? {maquina:SESION_IGUALAR.origen.f.maquina||64} : {}),
    cliente: cliente,
    clienteId: cliObjIg ? cliObjIg.id : (typeof clienteIdPorNombre === "function" ? clienteIdPorNombre(cliente) : ""),
    notas: SESION_IGUALAR.origen ? [notas,'Origen · '+referenciaMezcla()].filter(Boolean).join(' | ') : notas,
    ...(SESION_IGUALAR.origen ? {origenIgualacion:referenciaMezcla(),pasosIgualacion:SESION_IGUALAR.pasos.map(({tinta,hora,cantidadTexto})=>({tinta,hora,cantidadTexto}))} : {}),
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
  if(!validarOrigenMezcla()) return;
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
  const formulaTexto = tintasActivas.map(t => `${t} = ${(SESION_IGUALAR.origen?textoDosisOrigen:formatear128ATexto)(SESION_IGUALAR.tintas[t])}`).join("\n");

  // Incrementar folio sucursal
  const folio = await siguienteFolio();

  const partesObs = [];
  if (cliente) partesObs.push(`CLIENTE: ${cliente}`);
  if (notas) partesObs.push(notas);
  if(SESION_IGUALAR.origen) partesObs.push("Origen · "+referenciaMezcla());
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

// El mezclador trabaja sobre una copia independiente del catálogo.
function limpiarBusquedaOrigen(){
  campoProd('buscarOrigen').value='';
  campoProd('resultadosOrigen').replaceChildren();
  campoProd('modoOrigen').value='borrador';
}
function buscarOrigenMezcla(){
  const lista=campoProd('resultadosOrigen'), q=normalizar(campoProd('buscarOrigen').value);
  lista.replaceChildren();
  if(!q) return;
  const unicos=new Set(), resultados=[];
  for(const f of [...(window.FORMULAS_PROPIAS||[]),...(window.DATABASE_SW||[])]){
    if(!f?.colorantes?.length||unicos.has(f.id||f)) continue;
    const codigo=normalizar(f.codigo);
    if(!codigo.includes(q)&&!normalizar(f.nombre).includes(q)) continue;
    unicos.add(f.id||f);
    resultados.push({f,orden:codigo===q?0:codigo.startsWith(q)?1:2});
  }
  if(!resultados.length) lista.textContent='Sin fórmulas con tintas para esta búsqueda.';
  for(const {f} of resultados.sort((a,b)=>a.orden-b.orden).slice(0,30)){
    const btn=document.createElement('button');
    btn.type='button';
    btn.className='btn secundario';
    btn.textContent=[f.codigo,f.nombre,f.tipo==='igualacion'?'Igualación':f.esPropia?'Propia':'Línea',
      f.marca||'SHERWIN WILLIAMS',f.tipo_pintura||f.linea,f.base_color||f.base,f.producto,f.cliente,f.tamano].filter(Boolean).join(' · ');
    btn.onclick=()=>cargarOrigenMezcla(f);
    lista.append(btn);
  }
  if(resultados.length>30) lista.append('Se muestran 30 coincidencias. Escribe más para filtrar.');
}
function seleccionarOrigen(id,valor){
  const el=campoProd(id);
  if(valor&&![...el.options].some(o=>o.value===valor)) el.add(new Option(valor,valor));
  el.value=valor||'';
}
function dosisOrigen(f,litros){
  if(!Number.isFinite(litros)||litros<=0) return;
  const tam=[1,4,19].includes(litros)?litros:4;
  const colorantes=[];
  for(const c of f.colorantes){
    const oz=tam===19?ozCubeta(f,c):tam===4?c.oz_galon:c.oz_litro;
    if(!String(c.tinta||'').trim()||/[<>]/.test(c.tinta)||oz==null||!String(oz).trim()||!Number.isFinite(+oz)||+oz<0) return;
    colorantes.push({tinta:c.tinta,oz_galon:+oz*litros/tam});
  }
  const mapa=dosisComparacion({colorantes},4);
  if([...mapa.values()].some(n=>!Number.isFinite(n))) return;
  const positivas=[...mapa].filter(([,n])=>n>0);
  return positivas.length?Object.fromEntries(positivas):null;
}
function cargarOrigenMezcla(f){
  if(!claveMezcla||almacenMezcla?.bloqueado) return alert('Espera a que se cargue tu sesión.');
  const litros=leerTamanoIgualacion()?.litros, original=dosisOrigen(f,litros);
  if(!original) return alert('Revisa el tamaño y las dosis de esta presentación. No se cargaron tintas.');
  const dosificado=campoProd('modoOrigen').value==='dosificado';
  if((SESION_IGUALAR.origen||SESION_IGUALAR.pasos.length||campoProd('mezcladorCantidad').value||
    campoProd('mezcladorNombreColor').value||campoProd('mezcladorCodigoColor').value)&&
    !confirm('¿Reemplazar la fórmula, nombre, código y pasos actuales? Se conservan cliente y notas.')) return;
  const {codigo,nombre,marca,tipo_pintura,linea,base_color,base,producto,colorantes,tipo,tamano}=f;
  const fuente={maquina:divisionTinta(f),codigo,nombre,marca,tipo_pintura,linea,base_color,base,producto,tipo,tamano,
    colorantes:colorantes.map(({tinta,oz_litro,oz_galon,oz_cubeta})=>({tinta,oz_litro,oz_galon,oz_cubeta}))};
  SESION_IGUALAR={tintas:{...original},pasos:[],origen:{f:fuente,original,litros,dosificado}};
  seleccionarOrigen('marcaRescate',marca||'SHERWIN WILLIAMS');
  seleccionarOrigen('lineaRescate',tipo_pintura||linea);
  campoProd('mezcladorBase').value=base_color||base||'';
  if(producto) campoProd('mezcladorProducto').value=producto;
  campoProd('mezcladorNombreColor').value=(nombre||codigo)+' · Ajuste';
  for(const id of ['mezcladorCodigoColor','mezcladorTinta','mezcladorCantidad']) campoProd(id).value='';
  limpiarBusquedaOrigen();
  renderizarSesionMezclador();
}
function referenciaMezcla(){
  const {f,litros}=SESION_IGUALAR.origen;
  return [f.codigo,f.nombre,f.marca,f.base_color||f.base,litros+' L'].filter(Boolean).join(' · ');
}
function textoDosisOrigen(n){
  const o=SESION_IGUALAR.origen;
  // Mismo redondeo visual que Preparar. La dosis original se conserva para los cálculos.
  return formatearOZConMaquina(n,o?.f.maquina||divisionTinta({tipo_pintura:lineaMezcla()}),!!o?.exacto)||'< 1/512';
}
function validarOrigenMezcla(){
  const o=SESION_IGUALAR.origen;
  if(!o) return true;
  if(o.litros!==leerTamanoIgualacion()?.litros||!campoProd('mezcladorBase').value.trim()){
    alert('Comprueba el tamaño y la base de la fórmula.'); return false;
  }
  return true;
}
function cambiarTamanoOrigen(){
  const o=SESION_IGUALAR.origen;
  if(!o) return;
  const litros=leerTamanoIgualacion()?.litros;
  if(litros===o.litros) return;
  if(!litros&&campoProd('mezcladorTamano').value==='__CUSTOM__'&&!o.dosificado) return;
  const ajustada=dosisOrigen(o.f,litros);
  if(!o.dosificado&&ajustada&&(!SESION_IGUALAR.pasos.length||
    confirm('¿Cargar las dosis originales del nuevo tamaño? Se descartarán los ajustes actuales.'))){
    o.litros=litros;
    o.original=ajustada;
    SESION_IGUALAR.tintas={...ajustada};
    SESION_IGUALAR.pasos=[];
  }else{
    if(!ajustada||o.dosificado) alert('No se puede cambiar a esta presentación.');
    campoProd('mezcladorTamano').value=({0.25:'1/4 LITRO',1:'LITRO',4:'GALON',19:'CUBETA'})[o.litros]||'__CUSTOM__';
    campoProd('mezcladorTamanoCustom').value=o.litros;
    toggleCustomMezclador('Tamano',false);
  }
  renderizarSesionMezclador();
}
function cambiarModoOrigen(){
  const o=SESION_IGUALAR.origen;
  if(!o) return;
  if(!o.dosificado&&validarOrigenMezcla()&&confirm('¿Confirmas que ya dosificaste la mezcla actual? Solo podrás agregar tinta.')) o.dosificado=true;
  renderizarSesionMezclador();
}
function registrarCambioOrigen(tinta,cantidadTexto,tintas){
  const s=SESION_IGUALAR;
  s.pasos.push({tinta,cantidadTexto,hora:new Date().toLocaleTimeString(),previa:{...s.tintas}});
  s.tintas=tintas;
  renderizarSesionMezclador();
}
function cambiarDosisOrigen(tinta,n){
  const s=SESION_IGUALAR, previo=s.tintas[tinta]||0;
  if(!s.origen||!validarOrigenMezcla()) return;
  if(!Number.isFinite(n)||n<0||!tinta||/[<>]/.test(tinta)) return alert('Cantidad o tinta inválida.');
  if(s.origen.dosificado&&n<previo) return alert('No se puede retirar tinta dosificada.');
  if(n===previo) return renderizarSesionMezclador();
  const tintas={...s.tintas,[tinta]:n};
  if(!n) delete tintas[tinta];
  registrarCambioOrigen(tinta,textoDosisOrigen(previo)+' → '+textoDosisOrigen(n),tintas);
}
function botonOrigen(texto,accion,titulo=texto){
  const btn=document.createElement('button');
  btn.type='button';
  btn.className='btn secundario btn-sm';
  btn.textContent=texto;
  btn.setAttribute('aria-label',titulo);
  btn.title=titulo;
  btn.onclick=accion;
  return btn;
}
function pintarReferenciaOrigen(){
  const panel=campoProd('referenciaOrigen'), o=SESION_IGUALAR.origen;
  panel.replaceChildren();
  const modo=campoProd('modoOrigen');
  modo.disabled=!!o?.dosificado;
  campoProd('mezcladorTamano').disabled=!!o?.dosificado;
  campoProd('mezcladorTamanoCustom').disabled=!!o?.dosificado;
  campoProd('tonoEstimado').hidden=!!o;
  campoProd('deshacerIgualacion').disabled=!!o?.dosificado;
  if(!o) return;
  modo.value=o.dosificado?'dosificado':'borrador';
  const titulo=document.createElement('strong');
  titulo.textContent='Origen · '+referenciaMezcla();
  panel.append(titulo);
  if(![1,4,19].includes(o.litros)) panel.append(' · Proporcional a la dosis de 4 L.');
  const muestras=document.createElement('div');
  muestras.className='muestras-origen';
  for(const [nombre,mapa] of [['Original',o.original],['Ajustado',SESION_IGUALAR.tintas]]){
    const d=datosRescate();
    const tintas=Object.entries(mapa).map(([tinta,n])=>({tinta,oz_galon:n/128*(o.litros===19?1/5:4/o.litros)}));
    const base=mapa===o.original ? normalizar(o.f.base_color||o.f.base) : d.base;
    const linea=mapa===o.original ? o.f.tipo_pintura||o.f.linea||d.linea : d.linea;
    const estimar=lista=>calcularRGBDesdeTintas(lista,base,linea);
    const hex=tintas.length&&base&&!d.conflicto&&tintas.every(t=>estimar([t]))&&estimar(tintas);
    const item=document.createElement('span');
    if(/^[a-f0-9]{6}$/i.test(hex)){
      const color=document.createElement('i');
      color.style.backgroundColor='#'+hex;
      item.append(color,nombre+' #'+hex);
    }else item.textContent=nombre+' · Sin estimación';
    muestras.append(item);
  }
  panel.append(muestras,'Estimación SW. Verifica con una muestra seca. Se guardará una fórmula nueva.');
  if(!o.dosificado) panel.append(botonOrigen('Restablecer tintas',()=>{
    if(confirm('¿Volver a las cantidades originales de '+referenciaMezcla()+'?'))
      registrarCambioOrigen('Restablecer','Fórmula original',{...o.original});
  }));
}
function pintarDosisOrigen(panel){
  panel.replaceChildren();
  const {origen:o,tintas}=SESION_IGUALAR;
  const nota=document.createElement('p');
  nota.className='small-note';
  nota.textContent=o.dosificado?'Solo adiciones. Cada + suma 1/128.':'Edita el total de cada tinta. Los botones − y + ajustan 1/128.';
  const exactas=document.createElement('label'), check=document.createElement('input');
  check.type='checkbox';
  check.checked=!!o.exacto;
  check.style.width='auto';
  check.onchange=()=>{o.exacto=check.checked;renderizarSesionMezclador();};
  exactas.append(check,' Mostrar fracciones exactas (1/256, 1/512)');
  panel.append(exactas,nota);
  for(const tinta of new Set([...Object.keys(o.original),...Object.keys(tintas)])){
    const n=tintas[tinta]||0, fila=document.createElement('div');
    fila.className='dosis-origen';
    const nombre=document.createElement('b');
    nombre.textContent=tinta;
    const inicial=document.createElement('small');
    const base=o.original[tinta]||0, diferencia=n-base;
    inicial.textContent='Original · '+textoDosisOrigen(base)+(Math.abs(diferencia)>1e-8?
      ' · '+(diferencia>0?'Agregado +':'Reducido −')+textoDosisOrigen(Math.abs(diferencia))+
      ' ('+mlTinta(Math.abs(diferencia)).toFixed(3)+' mL)':' · Sin cambios');
    const cantidad=document.createElement('input');
    cantidad.type='text';
    cantidad.value=textoDosisOrigen(n);
    cantidad.setAttribute('aria-label','Total de '+tinta);
    cantidad.readOnly=o.dosificado;
    cantidad.onchange=()=>{
      const valor=cantidad.value.trim();
      if(valor===textoDosisOrigen(n)) return;
      const nuevo=parsearCantidadA128(valor);
      if(!valor||valor.split('+').some(p=>!p.trim())||!Number.isFinite(nuevo)){
        cantidad.value=textoDosisOrigen(n);
        return alert('Escribe una cantidad válida, por ejemplo 2/64 + 1/128.');
      }
      if(!o.exacto&&Math.round(nuevo*4)!==Math.round(nuevo)*4) o.exacto=true;
      cambiarDosisOrigen(tinta,nuevo);
    };
    cantidad.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();cantidad.blur();}};
    const acciones=document.createElement('div');
    if(!o.dosificado) acciones.append(botonOrigen('−',()=>cambiarDosisOrigen(tinta,Math.max(0,n-1)),'Reducir '+tinta));
    acciones.append(cantidad,botonOrigen('+',()=>cambiarDosisOrigen(tinta,n+1),'Aumentar '+tinta));
    if(!o.dosificado&&n) acciones.append(botonOrigen('Quitar',()=>cambiarDosisOrigen(tinta,0),'Quitar '+tinta));
    fila.append(nombre,inicial,acciones);
    panel.append(fila);
  }
}
