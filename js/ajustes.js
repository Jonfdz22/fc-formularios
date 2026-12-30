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
  const paleta=document.getElementById("paletaRetro");
  paleta.hidden=!retro;
  paleta.textContent=estilo==="xp"?"Luna · Azul y crema":"Escritorio · Verde y gris";
  document.getElementById("modoColor").hidden=retro;
  document.body.classList.toggle("light-mode", retro || modo === "light" || (modo === "auto" && !sistemaColor.matches));
  document.body.classList.toggle("medio",!retro&&modo==="medio");
  const siguiente=retro?(estilo==="xp"?"98":"XP"):modo==="medio"?"claro":document.body.classList.contains("light-mode")?"oscuro":"medio";
  document.querySelector(".tema-movil").textContent="Tema "+siguiente;
  document.querySelectorAll('[onclick="toggleTema()"]').forEach(b=>b.title="Cambiar a tema "+siguiente);
  document.body.classList.toggle("moderno", document.getElementById("estiloVista").value === "moderno");
  document.body.classList.remove("mas-abierto");
}
sistemaColor.addEventListener("change", pintarTema);

function aplicarVista(v) {
  document.getElementById("modoColor").value = ["light","medio","dark","auto"].includes(v?.modo) ? v.modo : modoInicial;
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
  if (!uid) return;
  const clave = "fc_vista_" + uid;
  try { aplicarVista(JSON.parse(localStorage.getItem(clave))); } catch {}
  const ref = fcDb.collection("preferencias").doc(uid);
  const sesion = cuentaVista = { uid, ref, clave, cancelar: () => {} };
  // Solo se escucha el documento privado, sin invalidar la lista compartida de usuarios.
  sesion.cancelar = ref.onSnapshot({includeMetadataChanges:true}, snap => {
    if (sesion !== cuentaVista) return;
    const v = snap.data();
    if (!v && snap.metadata.fromCache) {
      estado.textContent = "Esperando preferencias de la nube";
      return;
    }
    if (v) { try { localStorage.setItem(clave, JSON.stringify(v)); } catch {} }
    const json = JSON.stringify(v ? { modo:v.modo, estilo:v.estilo, orden:v.orden } : null);
    if (sesion.anterior !== json) aplicarVista(v);
    sesion.anterior = json;
    estado.textContent = snap.metadata.hasPendingWrites ? "Pendiente de sincronizar" :
      snap.metadata.fromCache ? "Copia local" : v ? "Preferencias sincronizadas" : "Usando los ajustes originales de este dispositivo";
  }, () => {
    if (sesion === cuentaVista) estado.textContent = "Sin acceso a preferencias. Revisa las reglas de Firebase.";
  });
}

function guardarVista() {
  pintarTema();
  const s = cuentaVista;
  if (!s) return;
  const v = { modo: document.getElementById("modoColor").value, estilo: document.getElementById("estiloVista").value, orden: ordenActual() };
  if (JSON.stringify(v) === s.anterior) return;
  try { localStorage.setItem(s.clave, JSON.stringify(v)); } catch {}
  s.ref.set(v).catch(() => {
    if (s === cuentaVista) document.getElementById("estadoVista").textContent = "No se pudo guardar la preferencia en Firebase.";
  });
}
