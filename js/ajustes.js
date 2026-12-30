// Los permisos de gestión se conceden a la cuenta, nunca al operador temporal de una PC.
const permisosAjustes = { inventario:"Gestionar existencias de la sucursal", restaurar:"Recuperar registros faltantes de su sucursal", editar:"Editar registros", eliminar:"Eliminar registros", exportar:"Exportar datos autorizados", etiquetas: "Etiquetas de la sucursal", impresora: "Impresora de este equipo", reportes: "Reportes de la sucursal" };
function puedeAjustar(k) {
  const p = FC_AUTH.perfil;
  if (k === "catalogo") return esAdminActual() || (p?.estado === "activo" && p.pestanas?.includes("tab-config"));
  return !!(p && p.estado === "activo" && (esAdminActual() ||
    (Array.isArray(p.ajustes) && p.ajustes.includes(k) && sucursalTrabajo() === sucursalActual())));
}

function actualizarAjustes() {
  cargarEquipo();
  cambiarSesionMezcla();
  actualizarSeguridad();
  document.querySelectorAll("[data-ajuste]").forEach(el => {
    el.hidden = !puedeAjustar(el.dataset.ajuste);
    if (el.hidden) el.open = false;
  });
  const perfil = FC_AUTH.perfil;
  const grupo = document.getElementById("grpEtiquetas");
  const rol = JSON.stringify([perfil?.uid, perfil?.estado, perfil?.esAdmin, perfil?.ajustes, sucursalTrabajo()]);
  if (grupo.dataset.rol !== rol) {
    grupo.dataset.rol = rol;
    grupo.open = false;
    _etqBorrador = null;
    document.getElementById("etqPanel").replaceChildren();
    document.getElementById("panelUsuarios")?.replaceChildren();
    document.getElementById("datosArea")?.replaceChildren();
    window._datosPend = null;
    document.querySelectorAll("#tab-config details.solo-admin").forEach(d => d.open = false);
    document.getElementById("estEstado").textContent = "";
    document.getElementById("estSucursal").value = "";
  }
  document.getElementById("pinPersonal").hidden = !!perfil?.esPC;
  document.getElementById("tipoCuenta").textContent = perfil?.esPC ? "Preferencias de la cuenta compartida de tienda" : "Mis preferencias";
  document.getElementById("margenLocal").value = etqMargenInicio();
  document.querySelectorAll("[data-ir]").forEach(b => {
    b.hidden = !_tabPermitida(b.dataset.ir);
    b.classList.toggle("seleccion", document.getElementById(b.dataset.ir).classList.contains("activo"));
  });
  iniciarApariencia(perfil?.estado === "activo" ? FC_AUTH.user?.uid : null);
  if (perfil?.estado === "activo" && document.getElementById("tab-inicio").classList.contains("activo")) actualizarDashboard();
}

const sistemaColor = matchMedia("(prefers-color-scheme: dark)");
const tabsOriginales = Array.from(document.querySelectorAll("#tabsContainer .tab-btn"));
const ordenActual = () => Array.from(document.querySelectorAll("#tabsContainer .tab-btn"), b => b.dataset.target);
const modoInicial = localStorage.getItem("fc_tema") === "light" ? "light" : "dark";
let cuentaVista = null;
function pintarTema() {
  const modo = document.getElementById("modoColor").value;
  const estilo=document.getElementById("estiloVista").value;
  const retro=estilo==="win98"||estilo==="xp";
  document.body.dataset.estilo=estilo;
  document.body.classList.toggle("retro",retro);
  const vintage=modo==="win98"||modo==="xp";
  document.body.dataset.paleta=modo;
  document.body.classList.toggle("vintage",vintage);
  document.body.classList.toggle("light-mode", vintage || modo==="light" || (modo==="auto" && !sistemaColor.matches));
  document.body.classList.toggle("medio",modo==="medio");
  const siguiente={dark:"medio",medio:"claro",light:"98",win98:"XP",xp:"oscuro",auto:sistemaColor.matches?"medio":"98"}[modo];
  document.querySelector(".tema-movil").textContent="Tema "+siguiente;
  document.querySelectorAll('[onclick="toggleTema()"]').forEach(b=>b.title="Cambiar a tema "+siguiente);
  document.body.classList.toggle("moderno", document.getElementById("estiloVista").value === "moderno");
  document.body.classList.remove("mas-abierto");
}
sistemaColor.addEventListener("change", pintarTema);

function aplicarVista(v) {
  document.getElementById("modoColor").value = ["light","medio","dark","auto","win98","xp"].includes(v?.modo) ? v.modo : modoInicial;
  document.getElementById("estiloVista").value = ["win98","xp"].includes(v?.estilo)?v.estilo:(v?.estilo === "moderno" || (!v?.estilo && matchMedia("(max-width:768px)").matches)) ? "moderno" : "clasico";
  const tabs = document.getElementById("tabsContainer");
  tabs.append(...tabsOriginales);
  if (Array.isArray(v?.orden)) {
    for (const id of v.orden) {
      const b = tabsOriginales.find(x => x.dataset.target === id);
      if (b) tabs.append(b);
    }
  } else cargarOrdenPestañas();
  pintarTema();
}

function iniciarApariencia(uid) {
  if (cuentaVista?.uid === uid) return;
  if (cuentaVista) cuentaVista.cancelar();
  cuentaVista = null;
  aplicarVista(null);
  const estado = document.getElementById("estadoVista");
  estado.textContent = "";
  document.getElementById("reintentarVista").hidden=true;
  if (!uid) return;
  const clave = "fc_vista_" + uid;
  try { aplicarVista(JSON.parse(localStorage.getItem(clave))); } catch {}
  const ref = fcDb.collection("preferencias").doc(uid);
  const sesion = cuentaVista = { uid, ref, clave, cancelar: () => {} };
  // Una escritura rechazada produce otra instantánea con la preferencia anterior.
  // Recuperar la elección local incluso si localStorage ya estaba lleno.
  idbGet(clave+":pendiente").then(v=>{
    if (!v || sesion!==cuentaVista || sesion.editada || firmaVista(v)===sesion.anterior) return;
    sesion.pendiente=v;
    aplicarVista(v);
    avisoVista("Apariencia local pendiente de sincronizar.");
  }).catch(()=>{});
  // Solo se escucha el documento privado, sin invalidar la lista compartida de usuarios.
  sesion.cancelar = ref.onSnapshot({includeMetadataChanges:true}, snap => {
    if (sesion !== cuentaVista) return;
    const v = snap.data();
    if (snap.metadata.hasPendingWrites) return;
    if (sesion.pendiente) {
      if (snap.metadata.fromCache || firmaVista(v)!==firmaVista(sesion.pendiente)) return;
      confirmarVista(sesion,v);
    }
    if (!v && snap.metadata.fromCache) {
      estado.textContent = "Esperando preferencias de la nube";
      return;
    }
    if (v) { try { localStorage.setItem(clave, JSON.stringify(v)); } catch {} }
    const json = firmaVista(v);
    if (sesion.anterior !== json) aplicarVista(v);
    sesion.anterior = json;
    estado.textContent = snap.metadata.hasPendingWrites ? "Pendiente de sincronizar" :
      snap.metadata.fromCache ? "Copia local" : v ? "Preferencias sincronizadas" : "Usando los ajustes originales de este dispositivo";
  }, () => {
    if (sesion === cuentaVista) estado.textContent = "Sin acceso a preferencias. Revisa las reglas de Firebase.";
  });
}

function firmaVista(v) {
  return JSON.stringify(v ? {modo:v.modo,estilo:v.estilo,orden:v.orden} : null);
}

function cambiarEstiloVista(estilo) {
  if (estilo==="xp" || estilo==="win98") document.getElementById("modoColor").value=estilo;
  guardarVista();
}

function avisoVista(texto) {
  document.getElementById("estadoVista").textContent=texto;
  document.getElementById("reintentarVista").hidden=false;
}

function confirmarVista(s,v) {
  s.anterior=firmaVista(v);
  s.pendiente=null;
  idbSet(s.clave+":pendiente",null).catch(()=>{});
  if (s!==cuentaVista) return;
  document.getElementById("reintentarVista").hidden=true;
  document.getElementById("estadoVista").textContent="Preferencias sincronizadas";
}

async function guardarVista() {
  pintarTema();
  const s = cuentaVista;
  if (!s) return;
  const v = { modo: document.getElementById("modoColor").value, estilo: document.getElementById("estiloVista").value, orden: ordenActual() };
  if (!s.pendiente && firmaVista(v)===s.anterior) return;
  s.editada=true;
  s.pendiente=v;
  document.getElementById("reintentarVista").hidden=true;
  document.getElementById("estadoVista").textContent="Pendiente de sincronizar";
  try { localStorage.setItem(s.clave, JSON.stringify(v)); } catch {}
  idbSet(s.clave+":pendiente",v).catch(()=>{});
  try {
    await s.ref.set(v);
    if (s.pendiente===v && s===cuentaVista) confirmarVista(s,v);
  } catch (error) {
    if (s!==cuentaVista || s.pendiente!==v) return;
    avisoVista(error.code==="permission-denied"
      ? "Apariencia aplicada en este equipo. Firebase rechazó el cambio. Revisa las reglas de preferencias."
      : "Apariencia aplicada en este equipo. Falta sincronizarla con tu cuenta.");
  }
}
