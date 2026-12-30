/* ==========================================================================
   FC FORMULARIOS V4 — USUARIOS, PERMISOS Y PIN
   - Pantalla de entrada (Entrar / Registrarme / Olvidé mi contraseña)
   - Cuentas pendientes hasta que el admin aprueba
   - Pestañas visibles por usuario
   - PC TIENDA: "¿Quién eres?" + PIN, con lapso de tiempo
   Requiere: firebase-config.js (fcAuth, fcDb, ADMIN_PRINCIPAL)
   Se carga DESPUÉS de app.js.
   ========================================================================== */

const PESTANAS_CONTROLABLES = [
  ["tab-prep", "🎨 Preparar"],
  ["tab-clientes", "👥 Clientes"],
  ["tab-igualar", "🧴 Igualar Color"],
  ["tab-emerald", "🌿 Emerald"],
  ["tab-conv", "🧪 Convertidor"],
  ["tab-comp", "⚖️ Comparar"],
  ["tab-rgb", "🎯 Buscar RGB"],
  ["tab-hist", "📋 Historial"],
  ["tab-config", "📚 Gestor de catálogo en Ajustes"]
];
const PESTANAS_DEFECTO = PESTANAS_CONTROLABLES.map(p => p[0]).filter(id => id !== "tab-config");
const MINUTOS_PC_DEFECTO = 5;
const MAX_INTENTOS_PIN = 5;
const MINUTOS_BLOQUEO_PIN = 5;

/* ==================== SUCURSALES ==================== */
// Lista inicial. El admin puede agregar más (se guardan en config/general.sucursales).
const SUCURSALES_DEFECTO = [
  { id: "calpulalpan", nombre: "Calpulalpan", pref: "CAL" },
  { id: "shagun", nombre: "Shagún", pref: "SHA" },
  { id: "san-miguel-1", nombre: "San Miguel 1", pref: "SM1" },
  { id: "san-miguel-2", nombre: "San Miguel 2", pref: "SM2" },
  { id: "chapala", nombre: "Chapala", pref: "CHA" },
  { id: "ajijic", nombre: "Ajijic", pref: "AJI" },
  { id: "san-juan", nombre: "San Juan", pref: "SJU" },
  { id: "arandas", nombre: "Arandas", pref: "ARA" }
];
function listaSucursales() {
  const extra = (FC_AUTH.config && Array.isArray(FC_AUTH.config.sucursales)) ? FC_AUTH.config.sucursales : null;
  if (extra && extra.length) return extra;
  try { const c = JSON.parse(localStorage.getItem("fc_sucursales_cache") || "null"); if (Array.isArray(c) && c.length) return c; } catch (e) {}
  return SUCURSALES_DEFECTO;
}
function nombreSucursal(id) { const s = listaSucursales().find(x => x.id === id); return s ? s.nombre : (id ? id : "Sin sucursal"); }
function prefijoSucursal(id) { const s = listaSucursales().find(x => x.id === id); return s ? s.pref : "GEN"; }
function opcionesSucursal(sel, conVacio = true) {
  return (conVacio ? `<option value="">— Elige tu sucursal —</option>` : "") +
    listaSucursales().map(s => `<option value="${_esc(s.id)}" ${s.id === sel ? "selected" : ""}>${_esc(s.nombre)}</option>`).join("");
}
/** Sucursal "de trabajo" del usuario actual (los datos de la tienda se guardan aquí). */
function sucursalDe(u) { return (u && u.sucursal) || "shagun"; }   // los usuarios que ya existían son de Shagún
function sucursalActual() { return sucursalDe(FC_AUTH.perfil); }

const FC_AUTH = {
  user: null,
  perfil: null,
  usuarios: [],
  config: { minutosPC: MINUTOS_PC_DEFECTO, sucursales: null },
  operador: null,          // PC TIENDA: { uid, nombre, expira }
  registrando: false,
  unsubPerfil: null,
  unsubUsuarios: null,
  unsubConfig: null,
  _resolverQuien: null,
  _timer: null
};

/* ==================== UTILIDADES ==================== */

function _esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function _val(id) { const el = document.getElementById(id); return el ? el.value.trim() : ""; }

function _errorES(e) {
  const code = e && e.code ? e.code : "";
  const m = {
    "auth/invalid-email": "El correo no es válido.",
    "auth/user-not-found": "Correo o contraseña incorrectos.",
    "auth/wrong-password": "Correo o contraseña incorrectos.",
    "auth/invalid-credential": "Correo o contraseña incorrectos.",
    "auth/invalid-login-credentials": "Correo o contraseña incorrectos.",
    "auth/email-already-in-use": "Ese correo ya está registrado. Si no recuerdas la contraseña usa \"Olvidé mi contraseña\".",
    "auth/weak-password": "La contraseña debe tener al menos 6 caracteres.",
    "auth/too-many-requests": "Demasiados intentos. Espera unos minutos e intenta de nuevo.",
    "auth/network-request-failed": "Sin conexión a internet. Revisa tu red.",
    "auth/user-disabled": "Esta cuenta fue deshabilitada.",
    "permission-denied": "No tienes permiso para esta acción.",
    "unavailable": "Sin conexión a internet. Intenta de nuevo.",
    "pin-ocupado": "Ese PIN no está disponible. Elige otros 4 números."
  };
  if (e && typeof _revisarErrorFirestore === "function") _revisarErrorFirestore(e.message || e);
  return m[code] || ("Ocurrió un error: " + (e && e.message ? e.message : e));
}

function _fechaTexto(ts) {
  try {
    if (!ts) return "";
    const d = ts.toDate ? ts.toDate() : (ts.seconds ? new Date(ts.seconds * 1000) : new Date(ts));
    return d.toLocaleDateString("es-MX", { day: "2-digit", month: "short", year: "numeric" });
  } catch (e) { return ""; }
}

/* ==================== PIN (inicial + 4 números) ====================
   El PIN completo es la INICIAL del nombre + 4 números (ej. DAVID → D1234).
   Se guarda solo una "huella" (hash) en pinIndex/{huella} = { uid }.
   Así la PC encuentra al usuario con solo escribir el PIN, y no puede
   haber dos personas con el mismo PIN.
   ================================================================== */

const PIN_SAL_APP = "fc-relma-pin-v1";

function inicialPIN(nombre) {
  const limpio = String(nombre || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
  const m = limpio.match(/[A-Z]/);
  return m ? m[0] : "X";
}
async function _sha256(texto) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, "0")).join("");
}
function _normalizarCodigoPIN(codigo) {
  return String(codigo || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/\s+/g, "");
}
async function _huellaPIN(codigo) {
  return _sha256(PIN_SAL_APP + ":" + _normalizarCodigoPIN(codigo));
}

// Guarda el PIN (4 números) de un usuario. Devuelve el PIN completo (ej. "D1234").
async function guardarPIN(uid, nombre, digitos) {
  const codigo = inicialPIN(nombre) + digitos;
  const huella = await _huellaPIN(codigo);
  let anterior = null;
  try {
    const s = await fcDb.collection("pines").doc(uid).get();
    if (s.exists) anterior = s.data().indice || null;
  } catch (e) { /* sin PIN anterior */ }
  if (anterior === huella) return codigo;
  try {
    await fcDb.collection("pinIndex").doc(huella).set({ uid, creado: firebase.firestore.FieldValue.serverTimestamp() });
  } catch (e) {
    if (e && e.code === "permission-denied") throw { code: "pin-ocupado" };
    throw e;
  }
  await fcDb.collection("pines").doc(uid).set({ indice: huella, actualizado: firebase.firestore.FieldValue.serverTimestamp() });
  if (anterior) { try { await fcDb.collection("pinIndex").doc(anterior).delete(); } catch (e) {} }
  return codigo;
}

// Devuelve el uid dueño de ese PIN, o null
async function buscarUsuarioPorPIN(codigo) {
  const snap = await fcDb.collection("pinIndex").doc(await _huellaPIN(codigo)).get();
  return snap.exists ? snap.data().uid : null;
}

/* ==================== PANTALLA DE ENTRADA ==================== */

function _overlay(html) {
  const o = document.getElementById("pantallaAcceso");
  if (!o) return;
  o.style.display = "flex";
  o.innerHTML = `
    <div class="acceso-caja">
      <div class="acceso-logo">🧪 FC Formularios</div>
      <div class="acceso-sub">RELMA · Sherwin-Williams Sahagún</div>
      ${html}
    </div>`;
}
function _ocultarOverlay() {
  const o = document.getElementById("pantallaAcceso");
  if (o) { o.style.display = "none"; o.innerHTML = ""; }
}
function _msgAcceso(texto, tipo = "error") {
  const el = document.getElementById("accMsg");
  if (el) { el.textContent = texto; el.className = "acceso-msg " + tipo; }
  else if (tipo === "error" && texto) alert(texto);
  document.querySelectorAll(".acceso-caja button[type=submit]").forEach(b => b.disabled = false);
}
function _ojito(idInput) {
  return `<button type="button" class="acceso-ojo" onclick="const i=document.getElementById('${idInput}'); i.type = i.type==='password' ? 'text' : 'password';">👁️</button>`;
}

function vistaCargando(texto = "Cargando…") {
  _overlay(`<div class="acceso-cargando"><div class="acceso-spinner"></div><p>${_esc(texto)}</p></div>`);
}

function vistaLogin(mensaje = "", tipo = "error") {
  _overlay(`
    <form onsubmit="event.preventDefault(); accesoEntrar();">
      <h3>Iniciar sesión</h3>
      <label>Correo
        <input type="email" id="accCorreo" autocomplete="email" placeholder="tucorreo@gmail.com" required>
      </label>
      <label>Contraseña
        <div class="acceso-pass"><input type="password" id="accPass" autocomplete="current-password" required>${_ojito("accPass")}</div>
      </label>
      <div id="accMsg" class="acceso-msg ${tipo}">${_esc(mensaje)}</div>
      <button type="submit" class="btn exito acceso-btn">Entrar</button>
    </form>
    <div class="acceso-links">
      <a href="#" onclick="event.preventDefault(); vistaRegistro();">Registrarme</a>
      <a href="#" onclick="event.preventDefault(); vistaOlvido();">Olvidé mi contraseña</a>
    </div>`);
  if (matchMedia("(hover: hover) and (pointer: fine)").matches) setTimeout(() => document.getElementById("accCorreo")?.focus(), 50);
}

function vistaRegistro() {
  _overlay(`
    <form onsubmit="event.preventDefault(); accesoRegistrar();">
      <h3>Registrarme</h3>
      <label>Nombre (así aparecerá en etiquetas e historial)
        <input type="text" id="regNombre" maxlength="20" placeholder="Ej. DAVID" style="text-transform:uppercase;" oninput="_refrescarInicial()" required>
      </label>
      <label>Correo
        <input type="email" id="regCorreo" autocomplete="email" required>
      </label>
      <label>Sucursal donde trabajas
        <select id="regSucursal" required>${opcionesSucursal("")}</select>
      </label>
      <div class="acceso-fila">
        <label>Contraseña
          <div class="acceso-pass"><input type="password" id="regPass" autocomplete="new-password" minlength="6" required>${_ojito("regPass")}</div>
        </label>
        <label>Repite contraseña
          <input type="password" id="regPass2" autocomplete="new-password" minlength="6" required>
        </label>
      </div>
      <div class="acceso-fila">
        <label>PIN: tu inicial + 4 números
          <div class="pin-prefijo"><span id="regInicial">${_inicialVisible()}</span><input type="text" id="regPin" name="pin-no-guardar-1" class="pin-oculto" autocomplete="off" spellcheck="false" data-lpignore="true" data-1p-ignore inputmode="numeric" maxlength="4" pattern="[0-9]{4}" required></div>
        </label>
        <label>Repite PIN
          <input type="text" id="regPin2" name="pin-no-guardar-2" class="pin-oculto" autocomplete="off" spellcheck="false" data-lpignore="true" data-1p-ignore inputmode="numeric" maxlength="4" pattern="[0-9]{4}" required>
        </label>
      </div>
      <p class="acceso-nota">En la PC de la tienda escribirás tu PIN completo (ej. <b>D1234</b>) para registrar quién hizo cada operación. No lo compartas.</p>
      <div id="accMsg" class="acceso-msg"></div>
      <button type="submit" class="btn exito acceso-btn">Crear mi cuenta</button>
    </form>
    <div class="acceso-links"><a href="#" onclick="event.preventDefault(); vistaLogin();">← Ya tengo cuenta</a></div>`);
}

function vistaOlvido() {
  _overlay(`
    <form onsubmit="event.preventDefault(); accesoOlvido();">
      <h3>Recuperar contraseña</h3>
      <p class="acceso-nota">Escribe tu correo y te llegará un enlace para crear una contraseña nueva. Revisa también la carpeta de spam.</p>
      <label>Correo
        <input type="email" id="olvCorreo" autocomplete="email" required>
      </label>
      <div id="accMsg" class="acceso-msg"></div>
      <button type="submit" class="btn exito acceso-btn">Enviar enlace</button>
    </form>
    <p class="acceso-nota">¿No recuerdas con qué correo te registraste? Pídeselo al administrador.</p>
    <div class="acceso-links"><a href="#" onclick="event.preventDefault(); vistaLogin();">← Regresar</a></div>`);
}

function vistaPendiente() {
  const p = FC_AUTH.perfil || {};
  _overlay(`
    <div class="acceso-estado">
      <div class="acceso-icono">⏳</div>
      <h3>Cuenta pendiente</h3>
      <p>Hola <b>${_esc(p.nombre)}</b>, tu cuenta ya está creada.<br>El administrador debe aprobarla para que puedas entrar.</p>
      <p class="acceso-nota">Esta pantalla se abrirá sola en cuanto te aprueben.</p>
      <button class="btn secundario acceso-btn" onclick="cerrarSesion(true)">Salir</button>
    </div>`);
}

function vistaInactivo(estado) {
  const txt = estado === "rechazado" ? "Tu solicitud de cuenta fue rechazada." : "Tu cuenta está desactivada.";
  _overlay(`
    <div class="acceso-estado">
      <div class="acceso-icono">🚫</div>
      <h3>Sin acceso</h3>
      <p>${txt}<br>Si crees que es un error, habla con el administrador.</p>
      <button class="btn secundario acceso-btn" onclick="cerrarSesion(true)">Salir</button>
    </div>`);
}

function _inicialVisible() {
  const el = document.getElementById("regNombre");
  return el && el.value.trim() ? inicialPIN(el.value) : "?";
}
function _refrescarInicial() {
  const sp = document.getElementById("regInicial");
  if (sp) sp.textContent = _inicialVisible();
}

function vistaCompletarPerfil(mensaje = "") {
  const u = FC_AUTH.user || (fcAuth && fcAuth.currentUser);
  _overlay(`
    <form onsubmit="event.preventDefault(); accesoCompletarPerfil();">
      <h3>Completa tu registro</h3>
      <p class="acceso-nota">Correo: <b>${_esc(u && u.email)}</b></p>
      <label>Nombre (así aparecerá en etiquetas e historial)
        <input type="text" id="regNombre" maxlength="20" style="text-transform:uppercase;" value="${_esc(u && u.displayName)}" oninput="_refrescarInicial()" required>
      </label>
      <label>Sucursal donde trabajas
        <select id="regSucursal" required>${opcionesSucursal("")}</select>
      </label>
      <div class="acceso-fila">
        <label>PIN: tu inicial + 4 números
          <div class="pin-prefijo"><span id="regInicial">${_inicialVisible()}</span><input type="text" id="regPin" name="pin-no-guardar-1" class="pin-oculto" autocomplete="off" spellcheck="false" data-lpignore="true" data-1p-ignore inputmode="numeric" maxlength="4" pattern="[0-9]{4}" required></div>
        </label>
        <label>Repite PIN
          <input type="text" id="regPin2" name="pin-no-guardar-2" class="pin-oculto" autocomplete="off" spellcheck="false" data-lpignore="true" data-1p-ignore inputmode="numeric" maxlength="4" pattern="[0-9]{4}" required>
        </label>
      </div>
      <div id="accMsg" class="acceso-msg error">${_esc(mensaje)}</div>
      <button type="submit" class="btn exito acceso-btn">Guardar</button>
    </form>
    <div class="acceso-links"><a href="#" onclick="event.preventDefault(); cerrarSesion(true);">Salir</a></div>`);
  setTimeout(_refrescarInicial, 30);
}

function vistaPerfilLento() {
  const u = FC_AUTH.user || (fcAuth && fcAuth.currentUser) || {};
  _overlay(`
    <div class="acceso-estado">
      <div class="acceso-icono">🐢</div>
      <h3>Está tardando más de lo normal</h3>
      <p>No se pudo cargar tu perfil todavía.</p>
      <p class="acceso-nota">Internet: <b>${navigator.onLine ? "sí" : "no"}</b> · Cuenta: <b>${_esc(u.email || "—")}</b>${FC_AUTH.ultimoError ? " · Detalle: <b>" + _esc(FC_AUTH.ultimoError) + "</b>" : ""}</p>
      <button class="btn exito acceso-btn" onclick="location.reload()">🔄 Reintentar</button>
      <button class="btn secundario acceso-btn" style="margin-top:8px;" onclick="cerrarSesion(true)">Salir</button>
    </div>`);
}

function vistaError(texto) {
  _overlay(`
    <div class="acceso-estado">
      <div class="acceso-icono">📡</div>
      <h3>No se pudo conectar</h3>
      <p>${_esc(texto)}</p>
      <button class="btn exito acceso-btn" onclick="location.reload()">🔄 Reintentar</button>
    </div>`);
}

/* ==================== ACCIONES DE ENTRADA ==================== */

async function accesoEntrar() {
  const correo = _val("accCorreo").toLowerCase();
  const pass = document.getElementById("accPass")?.value || "";
  if (!correo || !pass) return _msgAcceso("Escribe tu correo y contraseña.");
  _msgAcceso("Entrando…", "info");
  document.querySelectorAll(".acceso-caja button[type=submit]").forEach(b => b.disabled = true);
  try {
    await fcAuth.signInWithEmailAndPassword(correo, pass);
    // onAuthStateChanged se encarga del resto
  } catch (e) {
    _msgAcceso(_errorES(e));
  }
}

function _validarNombrePin() {
  const nombre = _val("regNombre").toUpperCase().replace(/\s+/g, " ");
  const pin = _val("regPin");
  const pin2 = _val("regPin2");
  const sucursal = _val("regSucursal");
  if (!sucursal) return { error: "Elige la sucursal donde trabajas." };
  if (nombre.length < 2) return { error: "Escribe tu nombre (mínimo 2 letras)." };
  if (!/^\d{4}$/.test(pin)) return { error: "El PIN debe ser de 4 números." };
  if (pin !== pin2) return { error: "Los PIN no coinciden." };
  const repetido = FC_AUTH.usuarios.some(u => (u.nombre || "").toUpperCase() === nombre && u.uid !== (FC_AUTH.user && FC_AUTH.user.uid));
  if (repetido) return { error: "Ya existe un usuario con ese nombre. Agrega tu apellido o una inicial." };
  return { nombre, pin, sucursal };
}

function _perfilNuevo(nombre, correo, sucursal) {
  const esPrincipal = correo === ADMIN_PRINCIPAL;
  return {
    nombre,
    correo,
    estado: esPrincipal ? "activo" : "pendiente",
    esAdmin: esPrincipal,
    esAdminPrincipal: esPrincipal,
    esPC: false,
    sucursal: sucursal || "",
    sucursalesVer: [],
    pestanas: esPrincipal ? PESTANAS_CONTROLABLES.map(p => p[0]) : PESTANAS_DEFECTO.slice(),
    fechaCreacion: firebase.firestore.FieldValue.serverTimestamp()
  };
}

async function accesoRegistrar() {
  const v = _validarNombrePin();
  if (v.error) return _msgAcceso(v.error);
  const correo = _val("regCorreo").toLowerCase();
  const pass = document.getElementById("regPass")?.value || "";
  const pass2 = document.getElementById("regPass2")?.value || "";
  if (!correo) return _msgAcceso("Escribe tu correo.");
  if (pass.length < 6) return _msgAcceso("La contraseña debe tener al menos 6 caracteres.");
  if (pass !== pass2) return _msgAcceso("Las contraseñas no coinciden.");

  _msgAcceso("Creando cuenta…", "info");
  document.querySelectorAll(".acceso-caja button[type=submit]").forEach(b => b.disabled = true);
  FC_AUTH.registrando = true;
  try {
    const cred = await fcAuth.createUserWithEmailAndPassword(correo, pass);
    const uid = cred.user.uid;
    try { await cred.user.updateProfile({ displayName: v.nombre }); } catch (e) { /* no importa */ }
    try {
      await guardarPIN(uid, v.nombre, v.pin);
    } catch (e) {
      // La cuenta ya existe: que complete el registro con otro PIN
      FC_AUTH.registrando = false;
      vistaCompletarPerfil(_errorES(e));
      const n = document.getElementById("regNombre"); if (n) n.value = v.nombre;
      _refrescarInicial();
      return;
    }
    await fcDb.collection("usuarios").doc(uid).set(_perfilNuevo(v.nombre, correo, v.sucursal));
  } catch (e) {
    _msgAcceso(_errorES(e));
  } finally {
    FC_AUTH.registrando = false;
  }
}

async function accesoCompletarPerfil() {
  const v = _validarNombrePin();
  if (v.error) return _msgAcceso(v.error);
  const u = FC_AUTH.user || (fcAuth && fcAuth.currentUser);
  if (!u) return vistaLogin();
  _msgAcceso("Guardando…", "info");
  try {
    await guardarPIN(u.uid, v.nombre, v.pin);
    await fcDb.collection("usuarios").doc(u.uid).set(_perfilNuevo(v.nombre, (u.email || "").toLowerCase(), v.sucursal));
  } catch (e) {
    _msgAcceso(_errorES(e));
  }
}

async function accesoOlvido() {
  const correo = _val("olvCorreo").toLowerCase();
  if (!correo) return _msgAcceso("Escribe tu correo.");
  try {
    await fcAuth.sendPasswordResetEmail(correo);
    _msgAcceso("✅ Listo. Si ese correo está registrado, te llegará un enlace (revisa spam).", "ok");
  } catch (e) {
    _msgAcceso(_errorES(e));
  }
}

async function cerrarSesion(sinPreguntar = false) {
  if (!sinPreguntar && !confirm("¿Cerrar sesión en este aparato?")) return;
  _limpiarOperador();
  _detenerEscuchas();
  try { localStorage.removeItem("fc_perfil_cache"); } catch (e) {}
  cerrarModalAuth("modalMiCuenta");
  try { await fcAuth.signOut(); } catch (e) {}
}

/* ==================== SESIÓN Y PERFIL ==================== */

function _detenerEscuchas() {
  etqConexion = null;
  clearTimeout(FC_AUTH.timerPerfil);
  ["unsubPerfil", "unsubUsuarios", "unsubConfig"].forEach(k => {
    if (FC_AUTH[k]) { try { FC_AUTH[k](); } catch (e) {} FC_AUTH[k] = null; }
  });
  if (typeof detenerSync === "function") detenerSync();
}

function _guardarCachePerfil(p) {
  try { localStorage.setItem("fc_perfil_cache", JSON.stringify(p)); } catch (e) {}
}
function _leerCachePerfil() {
  try { return JSON.parse(localStorage.getItem("fc_perfil_cache") || "null"); } catch (e) { return null; }
}

function _iniciarSesion(user) {
  _detenerEscuchas();
  vistaCargando("Cargando tu perfil…");
  FC_AUTH.ultimoError = "";
  clearTimeout(FC_AUTH.timerPerfil);
  FC_AUTH.primerPerfil = false;
  // Si en 10 s no llega el perfil, se ofrecen salidas (reintentar / salir)
  FC_AUTH.timerPerfil = setTimeout(() => {
    if (!FC_AUTH.primerPerfil && !FC_AUTH.registrando) vistaPerfilLento();
  }, 10000);
  FC_AUTH.unsubPerfil = fcDb.collection("usuarios").doc(user.uid).onSnapshot(snap => {
    if (snap.exists || !snap.metadata.fromCache) { FC_AUTH.primerPerfil = true; clearTimeout(FC_AUTH.timerPerfil); }
    if (!snap.exists) {
      if (FC_AUTH.registrando) return;
      if (snap.metadata.fromCache) {
        const c = _leerCachePerfil();
        if (c && c.uid === user.uid) return _procesarPerfil(c);
        return vistaCargando("Conectando…");
      }
      return vistaCompletarPerfil();
    }
    const perfil = Object.assign({ uid: user.uid }, snap.data());
    _guardarCachePerfil(perfil);
    _procesarPerfil(perfil);
  }, err => {
    console.error("Perfil:", err);
    FC_AUTH.ultimoError = (err && err.code) || "error";
    clearTimeout(FC_AUTH.timerPerfil);
    const c = _leerCachePerfil();
    if (c && c.uid === user.uid) return _procesarPerfil(c);
    vistaError("No se pudo leer tu perfil. Revisa tu conexión a internet.");
  });
}

function _procesarPerfil(perfil) {
  FC_AUTH.perfil = perfil;
  if (perfil.estado !== "activo") {
    for (const k of ["unsubUsuarios", "unsubConfig"]) {
      FC_AUTH[k]?.();
      FC_AUTH[k] = null;
    }
    FC_AUTH.usuarios = [];
    if (typeof detenerSync === "function") detenerSync();
    _aplicarPermisos();
  }
  if (perfil.estado === "pendiente") return vistaPendiente();
  if (perfil.estado !== "activo") { _limpiarOperador(); return vistaInactivo(perfil.estado); }

  _ocultarOverlay();
  // Si el admin le cambió la sucursal a este usuario, se reinicia la sincronización con la nueva
  if (typeof SYNC !== "undefined" && SYNC.activo && typeof sucursalDestino === "function" && SYNC.sucursal !== sucursalDestino()) {
    try { detenerSync(); } catch (e) {}
    if (typeof mostrarToast === "function") mostrarToast("🏬 Tu sucursal cambió. Cargando sus datos…");
  }
  if (typeof iniciarSync === "function") iniciarSync();
  _aplicarPermisos();
  _pintarEncabezado();
  // El directorio completo solo es necesario para administración y selección por PIN.
  if (perfil.esAdmin || perfil.esPC) {
    if (!FC_AUTH.unsubUsuarios) _escucharUsuarios();
  } else {
    FC_AUTH.unsubUsuarios?.();
    FC_AUTH.unsubUsuarios = null;
    FC_AUTH.usuarios = [perfil];
    _llenarDatalistOperadores();
  }
  if (!FC_AUTH.unsubConfig) _escucharConfig();

  if (perfil.esPC) {
    _restaurarOperador();
    _precargarPines();
    _iniciarReloj();
  } else {
    _limpiarOperador();
    try { localStorage.setItem("fc_operador_actual", perfil.nombre); } catch (e) {}
  }
  _actualizarCamposOperador();
}

function _escucharUsuarios() {
  FC_AUTH.unsubUsuarios = fcDb.collection("usuarios").onSnapshot(qs => {
    FC_AUTH.usuarios = qs.docs.map(d => Object.assign({ uid: d.id }, d.data()));
    _llenarDatalistOperadores();
    if (document.getElementById("panelUsuarios")) renderPanelUsuarios();
  }, err => console.warn("Usuarios:", err && err.code));
}

function _escucharConfig() {
  const conexion = etqIniciarConexion();
  FC_AUTH.unsubConfig = fcDb.collection("config").doc("general").onSnapshot({includeMetadataChanges:true}, snap => {
    if (conexion !== etqConexion || snap.metadata.hasPendingWrites) return;
    if (snap.metadata.fromCache && (!snap.exists || navigator.onLine)) return;
    const d = snap.exists ? snap.data() : {};
    FC_AUTH.config.skuGlobal = d.skuGlobal || {};
    FC_AUTH.config.minutosPC = Number(d.minutosPC) > 0 ? Number(d.minutosPC) : MINUTOS_PC_DEFECTO;
    FC_AUTH.config.sucursales = Array.isArray(d.sucursales) && d.sucursales.length ? d.sucursales : null;
    try { localStorage.setItem("fc_sucursales_cache", JSON.stringify(listaSucursales())); } catch (e) {}
    if (typeof etqConfigDeNube === "function") etqConfigDeNube(d.etiquetas || {});
    if (!snap.metadata.fromCache) conexion.resolver(true);
    mostrarSucursalHistorial();
    _pintarEncabezado();
    estLlenarSucursales();
    if (document.getElementById("tab-inicio").classList.contains("activo")) actualizarDashboard();
    if (document.getElementById("panelUsuarios")) renderPanelUsuarios();
  }, err => { conexion.resolver(false); console.warn("Config:", err && err.code); });
}

function operadoresActivos() {
  return FC_AUTH.usuarios
    .filter(u => u.estado === "activo" && !u.esPC && (u.esAdmin || sucursalDe(u) === sucursalTrabajo()))
    .sort((a, b) => (a.nombre || "").localeCompare(b.nombre || ""));
}

function _llenarDatalistOperadores() {
  const dl = document.getElementById("listaOperadoresDatalist");
  if (dl) dl.innerHTML = operadoresActivos().map(u => `<option value="${_esc(u.nombre)}">`).join("");
}

/* ==================== PERMISOS DE PESTAÑAS ==================== */

function esAdminActual() { return !!(FC_AUTH.perfil && FC_AUTH.perfil.estado === "activo" && FC_AUTH.perfil.esAdmin); }

function _tabPermitida(id) {
  if (id === "tab-db") id = "tab-config";
  if (id === "tab-inicio") return true;
  const p = FC_AUTH.perfil;
  if (!p || p.estado !== "activo") return false;
  if (id==="tab-stock") return puedeAjustar("inventario");
  if (p.esAdmin || id === "tab-config") return true;
  return Array.isArray(p.pestanas) && p.pestanas.includes(id);
}

function _aplicarPermisos() {
  limpiarBusquedaGeneral();
  const admin = esAdminActual();
  document.body.classList.toggle("es-admin", admin);
  document.body.classList.toggle("es-pc-tienda", !!(FC_AUTH.perfil && FC_AUTH.perfil.esPC));
  if (typeof actualizarColaImpresion === "function") actualizarColaImpresion();
  document.querySelectorAll(".tab-btn").forEach(b => {
    const t = b.dataset.target;
    if (t === "tab-inicio") return;
    b.style.display = _tabPermitida(t) ? "" : "none";
  });
  actualizarAjustes();
  mostrarSucursalHistorial();
  const activo = document.querySelector(".tab-btn.activo");
  if (activo && activo.style.display === "none" && typeof irATab === "function") irATab("tab-inicio");
}

// Bloquear el cambio a pestañas no permitidas (también desde accesos directos)
(function protegerCambioDePestana() {
  if (typeof window.cambiarTab !== "function") return;
  const original = window.cambiarTab;
  window.cambiarTab = function (id, btn) {
    if (!_tabPermitida(id)) {
      if (typeof mostrarToast === "function") mostrarToast("🔒 No tienes acceso a esa pestaña");
      else alert("🔒 No tienes acceso a esa pestaña");
      return;
    }
    const r = original(id, btn);
    if ((id === "tab-config" || id === "tab-db") && esAdminActual()) renderPanelUsuarios();
    return r;
  };
})();

/* ==================== ENCABEZADO ==================== */

function _pintarEncabezado() {
  const p = FC_AUTH.perfil;
  const chip = document.getElementById("chipUsuario");
  if (chip && p) {
    const icono = p.esPC ? "🖥️" : (p.esAdmin ? "⭐" : "👤");
    const vista = (typeof sucursalTrabajo === "function" && p.esAdmin) ? sucursalTrabajo() : sucursalDe(p);
    const otra = p.esAdmin && vista !== sucursalDe(p);
    chip.innerHTML = `${icono} ${_esc(p.nombre)} <small style="opacity:.8;${otra ? "color:var(--advertencia);font-weight:bold;" : ""}">· ${_esc(nombreSucursal(vista))}${p.esAdmin ? " ▾" : ""}</small>`;
    chip.style.display = "";
  }
  _pintarOperador();
}

function _pintarOperador() {
  const el = document.getElementById("chipOperador");
  if (!el) return;
  const p = FC_AUTH.perfil;
  if (!p || !p.esPC) { el.style.display = "none"; return; }
  el.style.display = "";
  const op = FC_AUTH.operador;
  if (op && Date.now() < op.expira) {
    const seg = Math.max(0, Math.round((op.expira - Date.now()) / 1000));
    const mm = Math.floor(seg / 60), ss = String(seg % 60).padStart(2, "0");
    el.innerHTML = `👤 <b>${_esc(op.nombre)}</b> · ${mm}:${ss} · <u>Cambiar</u>`;
    el.classList.add("activo");
  } else {
    el.innerHTML = `👤 Sin operador`;
    el.classList.remove("activo");
  }
}

function _iniciarReloj() {
  if (FC_AUTH._timer) return;
  FC_AUTH._timer = setInterval(() => {
    const op = FC_AUTH.operador;
    if (op && Date.now() >= op.expira) {
      _limpiarOperador();
    }
    _pintarOperador();
  }, 1000);
}

function clicChipOperador() {
  const op = FC_AUTH.operador;
  if (op && Date.now() < op.expira) {
    if (confirm(`¿Terminar el turno de ${op.nombre}? La siguiente operación pedirá usuario y PIN.`)) {
      _limpiarOperador();
      _pedirQuienEres();
    }
  } else {
    _pedirQuienEres();
  }
}

/* ==================== OPERADOR (PC TIENDA) ==================== */

function _restaurarOperador() {
  try {
    const op = JSON.parse(localStorage.getItem("fc_operador_pc") || "null");
    FC_AUTH.operador = (op && Date.now() < op.expira) ? op : null;
  } catch (e) { FC_AUTH.operador = null; }
  try { localStorage.setItem("fc_operador_actual", FC_AUTH.operador ? FC_AUTH.operador.nombre : ""); } catch (e) {}
}

function _guardarOperador() {
  try {
    localStorage.setItem("fc_operador_pc", JSON.stringify(FC_AUTH.operador));
    localStorage.setItem("fc_operador_actual", FC_AUTH.operador ? FC_AUTH.operador.nombre : "");
  } catch (e) {}
}

function _limpiarOperador() {
  FC_AUTH.operador = null;
  try {
    localStorage.removeItem("fc_operador_pc");
    localStorage.setItem("fc_operador_actual", "");
  } catch (e) {}
  _pintarOperador();
  _actualizarCamposOperador();
}

function _renovarOperador() {
  if (!FC_AUTH.operador) return;
  FC_AUTH.operador.expira = Date.now() + FC_AUTH.config.minutosPC * 60000;
  _guardarOperador();
  _pintarOperador();
}

// Descarga los PIN a la memoria de la PC para que funcione aunque falle el internet
function _precargarPines() {
  fcDb.collection("pinIndex").get().catch(e => console.warn("Pines:", e && e.code));
}

// Texto que se muestra en los campos "Operador" de las tarjetas
function textoOperadorVisible() {
  const p = FC_AUTH.perfil;
  if (!p) return "";
  if (!p.esPC) return p.nombre;
  const op = FC_AUTH.operador;
  return (op && Date.now() < op.expira) ? op.nombre : "(se pedirá PIN)";
}

function _actualizarCamposOperador() {
  const t = textoOperadorVisible();
  document.querySelectorAll(".campo-operador").forEach(i => { i.value = t; });
}

/**
 * Devuelve (Promise) el nombre de quien hace la operación, o null si se cancela.
 * - Celular/PC personal: el usuario conectado.
 * - PC TIENDA: el operador vigente o pide "¿Quién eres?" + PIN.
 */
function obtenerOperador() {
  const p = FC_AUTH.perfil;
  if (!p || p.estado !== "activo") { alert("Inicia sesión primero."); return Promise.resolve(null); }
  if (!p.esPC) return Promise.resolve(p.nombre);
  const op = FC_AUTH.operador;
  if (op && Date.now() < op.expira) {
    _renovarOperador();
    return Promise.resolve(op.nombre);
  }
  return _pedirQuienEres();
}

function _pedirQuienEres() {
  return new Promise(resolve => {
    if (FC_AUTH._resolverQuien) FC_AUTH._resolverQuien(null);
    FC_AUTH._resolverQuien = resolve;
    _modal("modalQuienEres", `
      <h3>👤 ¿Quién eres?</h3>
      <form onsubmit="event.preventDefault(); confirmarQuienEres();">
        <label>Escribe tu PIN (tu inicial + 4 números)
          <input type="text" id="qePin" name="pin-no-guardar" maxlength="5" autocomplete="off" autocorrect="off" spellcheck="false" data-lpignore="true" data-1p-ignore autocapitalize="characters" class="input-pin pin-oculto" placeholder="Ej. D1234">
        </label>
        <div id="qeMsg" class="acceso-msg"></div>
        <p class="acceso-nota">La PC te recordará ${FC_AUTH.config.minutosPC} min después de cada operación.</p>
        <div class="auth-modal-botones">
          <button type="button" class="btn secundario" onclick="cancelarQuienEres()">Cancelar</button>
          <button type="submit" class="btn exito">Aceptar</button>
        </div>
      </form>
    `);
    if (matchMedia("(hover: hover) and (pointer: fine)").matches) setTimeout(() => document.getElementById("qePin")?.focus(), 50);
  });
}

// Bloqueo de la PC tras varios PIN incorrectos seguidos
function _leerBloqueo() {
  try { return JSON.parse(localStorage.getItem("fc_pin_bloqueo_pc") || '{"fallos":0,"hasta":0}'); }
  catch (e) { return { fallos: 0, hasta: 0 }; }
}
function _guardarBloqueo(b) {
  try { localStorage.setItem("fc_pin_bloqueo_pc", JSON.stringify(b)); } catch (e) {}
}

async function confirmarQuienEres() {
  const msg = t => { const el = document.getElementById("qeMsg"); if (el) { el.textContent = t; el.className = "acceso-msg error"; } };
  const pinEl = document.getElementById("qePin");
  const codigo = _normalizarCodigoPIN(pinEl ? pinEl.value : "");
  if (!/^[A-Z][0-9]{4}$/.test(codigo)) return msg("El PIN es tu inicial + 4 números. Ej. D1234");

  const b = _leerBloqueo();
  if (b.hasta > Date.now()) {
    const min = Math.ceil((b.hasta - Date.now()) / 60000);
    return msg(`🔒 Demasiados PIN incorrectos. Espera ${min} min.`);
  }

  let uid = null;
  try { uid = await buscarUsuarioPorPIN(codigo); }
  catch (e) { return msg(_errorES(e)); }
  const u = uid ? FC_AUTH.usuarios.find(x => x.uid === uid) : null;

  const otraSuc = !!(u && !u.esAdmin && sucursalDe(u) !== sucursalTrabajo());
  if (!u || u.estado !== "activo" || u.esPC || otraSuc) {
    b.fallos = (b.fallos || 0) + 1;
    if (b.fallos >= MAX_INTENTOS_PIN) {
      b.fallos = 0;
      b.hasta = Date.now() + MINUTOS_BLOQUEO_PIN * 60000;
      _guardarBloqueo(b);
      return msg(`🔒 ${MAX_INTENTOS_PIN} intentos fallidos. La PC queda bloqueada ${MINUTOS_BLOQUEO_PIN} min.`);
    }
    _guardarBloqueo(b);
    if (pinEl) { pinEl.value = ""; pinEl.focus(); }
    return msg(otraSuc ? "Ese PIN es de otra sucursal." : (u && u.estado !== "activo" ? "Ese usuario no está activo." : `PIN incorrecto. Te quedan ${MAX_INTENTOS_PIN - b.fallos} intentos.`));
  }

  _guardarBloqueo({ fallos: 0, hasta: 0 });
  FC_AUTH.operador = { uid, nombre: u.nombre, expira: Date.now() + FC_AUTH.config.minutosPC * 60000 };
  _guardarOperador();
  _pintarOperador();
  _actualizarCamposOperador();
  cerrarModalAuth("modalQuienEres");
  if (typeof mostrarToast === "function") mostrarToast(`👋 Hola ${u.nombre}`);
  const r = FC_AUTH._resolverQuien; FC_AUTH._resolverQuien = null;
  if (r) r(u.nombre);
}

function cancelarQuienEres() {
  cerrarModalAuth("modalQuienEres");
  const r = FC_AUTH._resolverQuien; FC_AUTH._resolverQuien = null;
  if (r) r(null);
}

/* ==================== VENTANAS (MODALES) ==================== */

function _modal(id, html) {
  let m = document.getElementById(id);
  if (!m) {
    m = document.createElement("div");
    m.id = id;
    m.className = "auth-modal";
    document.body.appendChild(m);
  }
  m.innerHTML = `<div class="auth-modal-caja">${html}</div>`;
  m.style.display = "flex";
  return m;
}
function cerrarModalAuth(id) {
  const m = document.getElementById(id);
  if (m) m.style.display = "none";
}

/* ==================== MI CUENTA ==================== */

function abrirMiCuenta() {
  const p = FC_AUTH.perfil;
  if (!p) return;
  const rol = p.esAdminPrincipal ? "⭐ Administrador principal" : (p.esAdmin ? "🛡️ Administrador" : (p.esPC ? "🖥️ PC TIENDA" : "👤 Usuario"));
  _modal("modalMiCuenta", `
    <h3>Mi cuenta</h3>
    <p><b>${_esc(p.nombre)}</b><br><span class="acceso-nota">${_esc(p.correo)} · ${rol}</span><br><span class="acceso-nota">🏬 Sucursal: <b>${_esc(nombreSucursal(sucursalDe(p)))}</b>${(p.sucursalesVer || []).length ? " · también ve: " + _esc(p.sucursalesVer.map(nombreSucursal).join(", ")) : ""}</span></p>
    ${p.esPC ? "" : `<p class="acceso-nota">Tu PIN empieza con la letra <b>${inicialPIN(p.nombre)}</b> seguida de tus 4 números.</p>`}
    ${p.esAdmin ? `<label style="display:block; margin:8px 0;">🏬 Ver / atender la sucursal:
      <select onchange="cambiarSucursalVista(this.value)" style="padding:8px; width:100%;">${opcionesSucursal(sucursalTrabajo(), false)}</select>
      <span class="acceso-nota">Cada sucursal tiene su propio historial, clientes y folio. La app se recarga al cambiar.</span></label>` : ""}
    <div class="auth-lista-botones">
      ${p.esPC ? "" : `<button class="btn" onclick="cambiarMiPIN()">🔢 Cambiar mi PIN</button>`}
      <button class="btn secundario" onclick="enviarCambioPassword()">🔑 Cambiar mi contraseña (por correo)</button>
      <button class="btn peligro" onclick="cerrarSesion()">🚪 Salir</button>
    </div>
    <div id="mcMsg" class="acceso-msg"></div>
    <div class="auth-modal-botones"><button class="btn secundario" onclick="cerrarModalAuth('modalMiCuenta')">Cerrar</button></div>
  `);
}

async function cambiarMiPIN() {
  const ini = inicialPIN(FC_AUTH.perfil.nombre);
  const pin = prompt(`Escribe los 4 números de tu PIN nuevo (quedará ${ini} + números):`);
  if (pin === null) return;
  if (!/^\d{4}$/.test(pin.trim())) return alert("El PIN debe ser de 4 números.");
  const pin2 = prompt("Repite tu PIN nuevo:");
  if (pin2 === null) return;
  if (pin.trim() !== pin2.trim()) return alert("Los PIN no coinciden.");
  try {
    await guardarPIN(FC_AUTH.user.uid, FC_AUTH.perfil.nombre, pin.trim());
    alert(`✅ PIN actualizado. Tu PIN es ${ini} + los 4 números que elegiste.`);
  } catch (e) { alert(_errorES(e)); }
}

async function enviarCambioPassword() {
  const correo = FC_AUTH.user && FC_AUTH.user.email;
  if (!correo) return;
  try {
    await fcAuth.sendPasswordResetEmail(correo);
    alert(`✅ Te enviamos un enlace a ${correo} para cambiar tu contraseña (revisa spam).`);
  } catch (e) { alert(_errorES(e)); }
}

/* ==================== CONFIGURACIÓN → USUARIOS (ADMIN) ==================== */

function renderPanelUsuarios() {
  const cont = document.getElementById("panelUsuarios");
  if (!cont) return;
  if (!esAdminActual()) { cont.innerHTML = ""; return; }

  const yo = FC_AUTH.user ? FC_AUTH.user.uid : "";
  const todos = FC_AUTH.usuarios.slice().sort((a, b) => (a.nombre || "").localeCompare(b.nombre || ""));
  const pendientes = todos.filter(u => u.estado === "pendiente");
  const activos = todos.filter(u => u.estado === "activo");
  const otros = todos.filter(u => u.estado !== "pendiente" && u.estado !== "activo");

  const tarjetaPendiente = u => `
    <div class="usr-card pendiente">
      <div class="usr-info"><b>${_esc(u.nombre)}</b><span>${_esc(u.correo)} · solicitó ${_fechaTexto(u.fechaCreacion)}</span>
        <span>🏬 Sucursal: <select id="sucSel-${u.uid}" style="padding:4px;">${opcionesSucursal(u.sucursal, true)}</select></span></div>
      <div class="usr-acciones">
        <button class="btn exito btn-sm" onclick="aprobarUsuario('${u.uid}')">✅ Aprobar</button>
        <button class="btn peligro btn-sm" onclick="rechazarUsuario('${u.uid}')">❌ Rechazar</button>
      </div>
    </div>`;

  const tarjetaActivo = u => {
    const principal = !!u.esAdminPrincipal;
    const badges = [
      principal ? `<span class="usr-badge principal">⭐ Admin principal</span>` : (u.esAdmin ? `<span class="usr-badge admin">🛡️ Admin</span>` : ""),
      u.esPC ? `<span class="usr-badge pc">🖥️ PC TIENDA</span>` : "",
      `<span class="usr-badge">🏬 ${_esc(nombreSucursal(sucursalDe(u)))}</span>`,
      u.uid === yo ? `<span class="usr-badge yo">Tú</span>` : ""
    ].join("");
    const pest = PESTANAS_CONTROLABLES.map(([id, nom]) => `
      <label class="usr-check">
        <input type="checkbox" ${u.esAdmin || (u.pestanas || []).includes(id) ? "checked" : ""} ${u.esAdmin ? "disabled" : ""}
          onchange="cambiarPestanaUsuario('${u.uid}', '${id}', this.checked)"> ${nom}
      </label>`).join("");
    return `
    <details class="usr-card">
      <summary><div class="usr-info"><b>${_esc(u.nombre)}</b> ${badges}<span>${_esc(u.correo)}</span></div></summary>
      <div class="usr-detalle">
        <div class="usr-sub">🏬 Sucursal a la que pertenece:</div>
        <select onchange="cambiarSucursalUsuario('${u.uid}', this.value)" style="padding:6px; margin-bottom:6px;">${opcionesSucursal(sucursalDe(u), false)}</select>
        ${u.esAdmin ? `<div class="usr-sub"><em>El administrador ve todas las sucursales.</em></div>` : `
        <div class="usr-sub">También puede ver (opcional, ej. un supervisor):</div>
        <div class="usr-pestanas">${listaSucursales().filter(x => x.id !== sucursalDe(u)).map(x => `<label class="usr-check"><input type="checkbox" ${(u.sucursalesVer || []).includes(x.id) ? "checked" : ""} onchange="cambiarSucursalVerUsuario('${u.uid}', '${x.id}', this.checked)"> ${_esc(x.nombre)}</label>`).join("")}</div>`}
        <div class="usr-sub">Pestañas que puede ver ${u.esAdmin ? "<em>(el admin ve todas)</em>" : ""}:</div>
        <div class="usr-pestanas">${pest}</div>
        ${u.esAdmin ? "" : `<div class="usr-sub">Encargado · permisos individuales de su sucursal</div>
        <div class="usr-pestanas">${Object.entries(permisosAjustes).map(([k,t]) =>
          `<label class="usr-check"><input type="checkbox" ${u.ajustes?.includes(k) ? "checked" : ""}
           onchange="_actualizarUsuario('${u.uid}', {ajustes: firebase.firestore.FieldValue[this.checked ? 'arrayUnion' : 'arrayRemove']('${k}')}, (this.checked ? 'Concedido · ' : 'Retirado · ') + '${k}')"> ${t}</label>`).join("")}</div>`}
        <div class="usr-sub">Permisos:</div>
        <label class="usr-check"><input type="checkbox" ${u.esAdmin ? "checked" : ""} ${principal ? "disabled" : ""}
          onchange="cambiarAdminUsuario('${u.uid}', this.checked, this)"> 🛡️ Es administrador</label>
        <label class="usr-check"><input type="checkbox" ${u.esPC ? "checked" : ""}
          onchange="cambiarPCUsuario('${u.uid}', this.checked)"> 🖥️ Es PC TIENDA (pide "¿Quién eres?" + PIN)</label>
        <div class="usr-acciones">
          ${u.esPC ? "" : `<button class="btn secundario btn-sm" onclick="restablecerPINUsuario('${u.uid}')">🔢 Restablecer PIN</button>`}
          ${principal ? "" : `<button class="btn peligro btn-sm" onclick="desactivarUsuario('${u.uid}')">⛔ Desactivar</button>`}
        </div>
      </div>
    </details>`;
  };

  const tarjetaOtro = u => `
    <div class="usr-card inactivo">
      <div class="usr-info"><b>${_esc(u.nombre)}</b><span>${_esc(u.correo)} · ${u.estado === "rechazado" ? "Rechazado" : "Desactivado"}</span></div>
      <div class="usr-acciones">
        <button class="btn btn-sm" onclick="reactivarUsuario('${u.uid}')">♻️ Activar</button>
        ${u.estado === "rechazado" ? `<button class="btn peligro btn-sm" onclick="borrarUsuario('${u.uid}')">🗑 Borrar</button>` : ""}
      </div>
    </div>`;

  cont.innerHTML = `
    <div class="usr-ajuste">
      <label>⏱️ Minutos que la PC TIENDA recuerda al operador:
        <input type="number" id="cfgMinutosPC" min="1" max="60" value="${FC_AUTH.config.minutosPC}" style="width:80px;">
      </label>
      <button class="btn btn-sm" onclick="guardarMinutosPC()">Guardar</button>
    </div>
    <div class="usr-ajuste">
      <span>🏬 Sucursales · Al renombrar se conservan los folios, usuarios e historial.</span>
      <button class="btn secundario btn-sm" onclick="agregarSucursal()">➕ Agregar sucursal</button>
    </div>

    <h4 class="usr-titulo">🖥️ PC de cada sucursal</h4>
    <div class="usr-pcs">${listaSucursales().map(sc => {
      const pc = todos.find(u => u.esPC && u.estado === "activo" && sucursalDe(u) === sc.id);
      return `<div class="usr-pc-fila"><span>🏬 <b>${_esc(sc.nombre)}</b> · ${_esc(sc.pref)}</span>
        <button class="btn secundario btn-sm" data-sucursal="${_esc(sc.id)}" onclick="renombrarSucursal(this.dataset.sucursal)">Renombrar</button>` + (pc
        ? `<span class="usr-badge pc">✅ ${_esc(pc.nombre)}</span>`
        : `<span class="usr-badge" style="color:var(--alerta);">⚠️ Sin PC</span> <button class="btn btn-sm" onclick="crearPCSucursal('${sc.id}')">➕ Crear PC</button>`) + `</div>`;
    }).join("")}</div>
    <p class="acceso-nota">Cada PC imprime solo las etiquetas de su sucursal. Al crearla eliges su contraseña y la usas una sola vez para entrar en esa PC.</p>

    <h4 class="usr-titulo">⏳ Pendientes de aprobar (${pendientes.length})</h4>
    ${pendientes.length ? pendientes.map(tarjetaPendiente).join("") : `<p class="acceso-nota">No hay solicitudes nuevas.</p>`}

    <h4 class="usr-titulo">✅ Usuarios activos (${activos.length}) <span class="acceso-nota">— toca un nombre para ver sus permisos</span></h4>
    ${activos.map(tarjetaActivo).join("")}

    ${otros.length ? `
    <details class="usr-otros">
      <summary>⛔ Desactivados / rechazados (${otros.length})</summary>
      ${otros.map(tarjetaOtro).join("")}
    </details>` : ""}

    <p class="acceso-nota" style="margin-top:12px;">💡 Para crear la cuenta de la PC: en la PC entra a "Registrarme" con el nombre <b>PC TIENDA</b> y el correo <b>formucherwin+pc@gmail.com</b>. Luego apruébala aquí y marca "Es PC TIENDA".</p>
  `;
}

function _nombreAdmin() { return FC_AUTH.perfil ? FC_AUTH.perfil.nombre : ""; }

async function _actualizarUsuario(uid, datos, okTexto) {
  try {
    await fcDb.collection("usuarios").doc(uid).update(datos);
    auditar("Actualizar usuario",uid+" · "+Object.keys(datos).join(", ")+" · "+(okTexto || ""));
    if (okTexto && typeof mostrarToast === "function") mostrarToast(okTexto);
  } catch (e) {
    alert(_errorES(e));
    renderPanelUsuarios();
  }
}

function cambiarSucursalUsuario(uid, id) {
  _actualizarUsuario(uid, { sucursal: id, modificadoPor: _nombreAdmin() }, "Sucursal actualizada");
}

function cambiarSucursalVerUsuario(uid, id, activar) {
  const u = FC_AUTH.usuarios.find(x => x.uid === uid);
  const set = new Set((u && u.sucursalesVer) || []);
  if (activar) set.add(id); else set.delete(id);
  _actualizarUsuario(uid, { sucursalesVer: Array.from(set), modificadoPor: _nombreAdmin() }, "Acceso a sucursales actualizado");
}

async function crearPCSucursal(sid) {
  if (!esAdminActual()) return;
  const suc = listaSucursales().find(x => x.id === sid);
  if (!suc) return;
  const nombre = ("PC " + suc.nombre).toUpperCase().slice(0, 20);
  const [local, dominio] = ADMIN_PRINCIPAL.split("@");
  const correo = `${local}+pc-${sid}@${dominio}`.toLowerCase();
  const pass = prompt(`Crear la PC de ${suc.nombre}\n\nCorreo de la cuenta: ${correo}\n(llega a tu mismo correo principal)\n\nEscribe una CONTRASEÑA para esa PC (mínimo 6 caracteres). Anótala: la usarás una vez para entrar en la PC de la sucursal:`);
  if (!pass) return;
  if (pass.length < 6) return alert("La contraseña debe tener al menos 6 caracteres.");
  let app2 = null;
  try {
    app2 = firebase.initializeApp(FIREBASE_CONFIG, "pc-" + Date.now());
    const cred = await app2.auth().createUserWithEmailAndPassword(correo, pass);
    const uid = cred.user.uid;
    // El propio usuario nuevo crea su perfil "pendiente" (así lo piden las reglas) y luego el admin lo activa
    await app2.firestore().collection("usuarios").doc(uid).set({
      nombre, correo, estado: "pendiente", esAdmin: false, esAdminPrincipal: false, esPC: false,
      sucursal: sid, sucursalesVer: [], pestanas: PESTANAS_DEFECTO.slice(),
      fechaCreacion: firebase.firestore.FieldValue.serverTimestamp()
    });
    await app2.auth().signOut();
    await fcDb.collection("usuarios").doc(uid).update({
      estado: "activo", esPC: true, sucursal: sid, aprobadoPor: _nombreAdmin(),
      fechaAprobacion: firebase.firestore.FieldValue.serverTimestamp()
    });
    alert(`✅ Listo: ${nombre} creada.\n\nEn la PC de ${suc.nombre} abre la app, entra con:\nCorreo: ${correo}\nContraseña: la que acabas de escribir.`);
  } catch (e) {
    alert("❌ No se pudo crear la PC: " + _errorES(e) + (e && e.code === "auth/email-already-in-use" ? "\n\nEse correo ya existe: probablemente ya se creó. Revisa 'Desactivados / rechazados' o la lista de usuarios." : ""));
  } finally {
    try { if (app2) await app2.delete(); } catch (e) {}
  }
}

function claveSucursal(nombre) {
  return nombre.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

async function guardarSucursal(nombre, anterior, pref) {
  if (!esAdminActual()) return;
  nombre = (nombre || "").trim().replace(/\s+/g, " ");
  if (!nombre || nombre === anterior?.nombre) return;
  const clave = claveSucursal(nombre);
  if (!clave || nombre.length > 60 || /[<>]/.test(nombre)) return alert("Usa un nombre válido de hasta 60 caracteres.");
  const ref = fcDb.collection("config").doc("general");
  try {
    await fcDb.runTransaction(async tx => {
      const guardadas = (await tx.get(ref)).data()?.sucursales;
      const lista = guardadas?.length ? guardadas : SUCURSALES_DEFECTO;
      if (lista.some(sc => sc.id !== anterior?.id && claveSucursal(sc.nombre) === clave))
        throw Error("Ya existe una sucursal con ese nombre.");
      let nueva;
      if (anterior) {
        const actual = lista.find(sc => sc.id === anterior.id);
        if (!actual || actual.nombre !== anterior.nombre)
          throw Error("La sucursal cambió en otro equipo. Revisa el nombre e inténtalo de nuevo.");
        nueva = lista.map(sc => sc.id === actual.id ? {...sc, nombre} : sc);
      } else {
        if (lista.some(sc => sc.id === clave || sc.pref === pref))
          throw Error("El identificador o prefijo ya está ocupado. Usa otro nombre o prefijo.");
        nueva = [...lista, {id:clave, nombre, pref}];
      }
      tx.set(ref, {sucursales:nueva}, {merge:true});
    });
    auditar(anterior ? "Renombrar sucursal" : "Agregar sucursal",
      anterior ? anterior.nombre+" → "+nombre+" · "+anterior.pref : nombre);
    mostrarToast("✅ Sucursal guardada · "+nombre);
  } catch (e) {
    alert(e.code ? _errorES(e) : e.message);
  }
}

function renombrarSucursal(id) {
  if (!esAdminActual()) return;
  const sc = listaSucursales().find(x => x.id === id);
  if (!sc) return;
  const nombre = prompt("Nuevo nombre de la sucursal. Se conserva el prefijo "+sc.pref+" de los tickets.",sc.nombre);
  return guardarSucursal(nombre,sc);
}

function agregarSucursal() {
  if (!esAdminActual()) return;
  const nombre = (prompt("Nombre de la nueva sucursal (ej. Zapotlanejo):") || "").trim();
  if (!nombre) return;
  const pref = (prompt("Letras para el folio de tickets (3 letras, ej. ZAP):", claveSucursal(nombre).replace(/-/g,"").slice(0,3).toUpperCase()) || "").trim().toUpperCase().slice(0,4);
  if (pref) return guardarSucursal(nombre,null,pref);
}

function aprobarUsuario(uid) {
  const suc = (document.getElementById("sucSel-" + uid) || {}).value;
  const u0 = FC_AUTH.usuarios.find(x => x.uid === uid);
  if (!suc && !(u0 && u0.sucursal)) return alert("Elige la sucursal de este usuario antes de aprobar.");
  _actualizarUsuario(uid, {
    sucursal: suc || u0.sucursal,
    ...(u0?.estado === "pendiente" ? { ajustes: [], sucursalesVer: [], pestanas: PESTANAS_DEFECTO.slice() } : {}),
    estado: "activo",
    aprobadoPor: _nombreAdmin(),
    fechaAprobacion: firebase.firestore.FieldValue.serverTimestamp()
  }, "✅ Usuario aprobado");
}

function rechazarUsuario(uid) {
  const u = FC_AUTH.usuarios.find(x => x.uid === uid);
  if (!confirm(`¿Rechazar la solicitud de ${u ? u.nombre : "este usuario"}?`)) return;
  _actualizarUsuario(uid, { estado: "rechazado", modificadoPor: _nombreAdmin() }, "Solicitud rechazada");
}

function cambiarPestanaUsuario(uid, idPestana, activar) {
  const u = FC_AUTH.usuarios.find(x => x.uid === uid);
  if (!u) return;
  const set = new Set(u.pestanas || []);
  if (activar) set.add(idPestana); else set.delete(idPestana);
  _actualizarUsuario(uid, { pestanas: Array.from(set) }, "Pestañas actualizadas");
}

function cambiarAdminUsuario(uid, activar, chk) {
  const u = FC_AUTH.usuarios.find(x => x.uid === uid);
  if (!u || u.esAdminPrincipal) return;
  const txt = activar
    ? `¿Dar permisos de ADMINISTRADOR a ${u.nombre}? Podrá aprobar usuarios, cambiar permisos y descargar el catálogo.`
    : `¿Quitar permisos de administrador a ${u.nombre}?`;
  if (!confirm(txt)) { if (chk) chk.checked = !activar; return; }
  _actualizarUsuario(uid, { esAdmin: !!activar, modificadoPor: _nombreAdmin() }, "Permisos actualizados");
}

function cambiarPCUsuario(uid, activar) {
  _actualizarUsuario(uid, { esPC: !!activar }, activar ? "🖥️ Marcado como PC TIENDA" : "Ya no es PC TIENDA");
}

async function restablecerPINUsuario(uid) {
  const u = FC_AUTH.usuarios.find(x => x.uid === uid);
  if (!u) return;
  const pin = prompt(`4 números del PIN nuevo para ${u.nombre} (quedará ${inicialPIN(u.nombre)} + números):`);
  if (pin === null) return;
  if (!/^\d{4}$/.test(pin.trim())) return alert("El PIN debe ser de 4 números.");
  try {
    const codigo = await guardarPIN(uid, u.nombre, pin.trim());
    alert(`✅ PIN restablecido: ${codigo}\nDíselo a ${u.nombre} y pídele que lo cambie desde "Mi cuenta".`);
  } catch (e) { alert(_errorES(e)); }
}

function desactivarUsuario(uid) {
  const u = FC_AUTH.usuarios.find(x => x.uid === uid);
  if (!u || u.esAdminPrincipal) return;
  if (!confirm(`¿Desactivar a ${u.nombre}? Ya no podrá entrar, pero su historial se conserva.`)) return;
  _actualizarUsuario(uid, { estado: "inactivo", modificadoPor: _nombreAdmin() }, "Usuario desactivado");
}

function reactivarUsuario(uid) {
  _actualizarUsuario(uid, { estado: "activo", modificadoPor: _nombreAdmin() }, "✅ Usuario activado");
}

async function borrarUsuario(uid) {
  const u = FC_AUTH.usuarios.find(x => x.uid === uid);
  if (!u || u.esAdminPrincipal) return;
  if (!confirm(`¿Borrar definitivamente la solicitud de ${u.nombre}?`)) return;
  try {
    await fcDb.collection("usuarios").doc(uid).delete();
    auditar("Eliminar solicitud de usuario",uid);
    try {
      const s = await fcDb.collection("pines").doc(uid).get();
      if (s.exists && s.data().indice) await fcDb.collection("pinIndex").doc(s.data().indice).delete();
      await fcDb.collection("pines").doc(uid).delete();
    } catch (e) {}
  } catch (e) { alert(_errorES(e)); }
}

async function guardarMinutosPC() {
  const n = parseInt(_val("cfgMinutosPC"), 10);
  if (!(n >= 1 && n <= 60)) return alert("Escribe un número de 1 a 60.");
  try {
    await fcDb.collection("config").doc("general").set({ minutosPC: n }, { merge: true });
    if (typeof mostrarToast === "function") mostrarToast("✅ Guardado");
  } catch (e) { alert(_errorES(e)); }
}

/* ==================== ARRANQUE ==================== */

document.addEventListener("DOMContentLoaded", function arrancarAcceso() {
  if (!fcAuth || !fcDb) {
    vistaError("No se pudo cargar el sistema de usuarios. Revisa tu conexión a internet y vuelve a intentar.");
    return;
  }
  if (!window.crypto || !crypto.subtle) {
    vistaError("Abre la app desde su dirección segura (https://…). Desde un archivo local no funcionan los usuarios.");
    return;
  }
  vistaCargando("Verificando tu sesión…");
  vigilarInicio();
  fcAuth.onAuthStateChanged(user => {
    try {
      FC_AUTH.user = user;
      if (!user) {
        FC_AUTH.perfil = null;
        actualizarAjustes();
        FC_AUTH.usuarios = [];
        _detenerEscuchas();
        document.body.classList.remove("es-admin");
        document.body.classList.remove("es-pc-tienda");
        const chip = document.getElementById("chipUsuario");
        if (chip) chip.style.display = "none";
        _pintarOperador();
        vistaLogin();
        return;
      }
      _iniciarSesion(user);
    } catch (e) {
      console.error("Inicio de sesión",e);
      vistaError("No se pudo iniciar la sesión. Vuelve a intentarlo.");
    }
  }, () => vistaError("No se pudo verificar la sesión. Revisa tu conexión."));
}, {once:true});
