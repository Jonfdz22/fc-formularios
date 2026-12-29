/* ==========================================================================
   FC FORMULARIOS V4 — COLA DE IMPRESIÓN (celulares mandan, la PC TIENDA imprime)
   - Celular / otros aparatos: "Mandar a imprimir en la PC" crea un pedido en la nube.
   - PC TIENDA (cuenta marcada "Es PC TIENDA"): escucha los pedidos y los imprime
     sola en la DYMO. Registra el ticket en el historial UNA sola vez.
   Se carga DESPUÉS de sync-service.js. Usa fcDb, FC_AUTH y dymo-service.js.
   ========================================================================== */

const COLA_VENCE_MIN = 10;          // un pedido con más de 10 min ya no se imprime
const COLA_AVISO_SEG = 30;          // si la PC no responde en 30 s, se avisa en el celular
const COLA_COL = "colaImpresion";

const COLA = {
  unsub: null,        // escucha de la PC
  pendientes: [],     // ids por imprimir (PC)
  ocupado: false,     // true mientras la PC imprime
  actual: null,       // { id, timer } pedido que este aparato está esperando
};

function _colaNombre() {
  return (typeof FC_AUTH !== "undefined" && FC_AUTH.perfil && FC_AUTH.perfil.nombre) || "";
}

/* ==================== LADO CELULAR / OTROS APARATOS ==================== */

function _pintarEnvioPC(texto, opciones = {}) {
  const el = document.getElementById("estadoEnvioPC");
  const btn = document.getElementById("btnMandarPC");
  const cancelar = document.getElementById("btnCancelarEnvioPC");
  if (el) { el.textContent = texto || ""; el.hidden = !texto; }
  if (btn) {
    btn.disabled = !!opciones.bloquear;
    btn.textContent = opciones.bloquear ? "⏳ Enviado…" : "📡 Mandar a imprimir en la PC";
  }
  if (cancelar) cancelar.hidden = !opciones.cancelable;
}

// Se llama al cerrar la ventana de etiqueta: limpia lo que se ve, sin cancelar el pedido
function reiniciarEstadoEnvioPC() {
  if (COLA.actual && COLA.actual.timer) clearTimeout(COLA.actual.timer);
  COLA.actual = null;
  _pintarEnvioPC("", {});
}

async function enviarAImprimirEnPC() {
  if (!window.etiquetaTemporal) return;
  if (COLA.actual) return;   // ya hay un pedido en curso
  if (typeof fcDb === "undefined" || !fcDb || !navigator.onLine) {
    return alert("Sin internet: no se puede mandar a la PC. Intenta de nuevo cuando tengas conexión.");
  }

  const cantInput = document.getElementById("cantEtiquetas");
  const cantidad = Math.max(1, Math.min(10, parseInt(cantInput && cantInput.value, 10) || 1));
  const etq = Object.assign({}, window.etiquetaTemporal, { cantidad, copias: cantidad });
  const id = "j_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6);
  const ref = fcCol(COLA_COL).doc(id);

  COLA.actual = { id, timer: null };
  _pintarEnvioPC("⏳ Enviando a la PC…", { bloquear: true });

  try {
    const escribir = ref.set({
      estado: "pendiente",
      t: Date.now(),
      por: _colaNombre(),
      ticket: etq.contador || "",
      cantidad,
      d: JSON.stringify(etq)
    });
    await Promise.race([escribir, new Promise((_, rej) => setTimeout(() => rej(new Error("sin conexión con la nube")), 8000))]);
  } catch (e) {
    COLA.actual = null;
    _pintarEnvioPC("", {});
    return alert("❌ No se pudo mandar el pedido: " + (e.message || e));
  }

  _pintarEnvioPC("⏳ Enviado. Esperando a la PC…", { bloquear: true, cancelable: true });
  COLA.actual.timer = setTimeout(() => {
    if (COLA.actual && COLA.actual.id === id) {
      _pintarEnvioPC("⚠️ La PC no responde. Revisa que esté prendida y con la app abierta. El pedido se cancela solo a los " + COLA_VENCE_MIN + " minutos.", { bloquear: true, cancelable: true });
    }
  }, COLA_AVISO_SEG * 1000);

  _vigilarPedido(ref, id, etq);
}

// Sigue el pedido hasta que termina (aunque se cierre la ventana de la etiqueta)
function _vigilarPedido(ref, id, etq) {
  const unsub = ref.onSnapshot(snap => {
    if (!snap.exists) { unsub(); return; }
    const d = snap.data();
    const esActual = COLA.actual && COLA.actual.id === id;

    if (d.estado === "imprimiendo") {
      if (esActual) _pintarEnvioPC("🖨️ La PC está imprimiendo…", { bloquear: true });
    } else if (d.estado === "impreso") {
      unsub();
      if (typeof mostrarToast === "function") mostrarToast(`✅ ${etq.contador || "Etiqueta"}: impresa en la PC`);
      if (esActual) { if (typeof limpiarProductoTrasPreparar === 'function') limpiarProductoTrasPreparar(); cerrarModalEtiqueta(); }
    } else if (d.estado === "error") {
      unsub();
      if (esActual) { reiniciarEstadoEnvioPC(); }
      alert("❌ La PC no pudo imprimir:\n\n" + (d.error || "error desconocido") + "\n\nRevisa la impresora en la PC y vuelve a mandarla.");
    } else if (d.estado === "vencido") {
      unsub();
      if (esActual) {
        reiniciarEstadoEnvioPC();
        _pintarEnvioPC("⚠️ El pedido se canceló (la PC no lo tomó a tiempo). Puedes volver a mandarlo.", {});
      }
    }
  }, err => console.warn("Cola: seguimiento", err && err.code));
}

async function cancelarEnvioPC() {
  if (!COLA.actual) return;
  const ref = fcCol(COLA_COL).doc(COLA.actual.id);
  try {
    await fcDb.runTransaction(async tx => {
      const s = await tx.get(ref);
      if (s.exists && s.data().estado === "pendiente") tx.update(ref, { estado: "vencido" });
    });
  } catch (e) { console.warn("Cola: cancelar", e); }
}

/* ==================== LADO PC TIENDA (imprime) ==================== */

function _esEstacionDeImpresion() {
  return !!(estacion?.lista && (!estacion.datos.host || equipoReceptor()) && typeof FC_AUTH !== "undefined" && FC_AUTH.perfil && FC_AUTH.perfil.esPC &&
    FC_AUTH.perfil.estado === "activo") && !esMovil();
}

// Se llama cada vez que cambia el perfil: arranca o apaga la escucha según corresponda
function actualizarColaImpresion() { abrirEstacion(); }

function iniciarColaImpresion() {
  if (COLA.unsub || typeof fcDb === "undefined" || !fcDb) return;

  // Limpieza: se borran pedidos de más de 1 día
  fcCol(COLA_COL).where("t", "<", Date.now() - 86400000).get().then(qs => {
    if (qs.empty) return;
    const batch = fcDb.batch();
    qs.forEach(d => batch.delete(d.ref));
    return batch.commit();
  }).catch(() => {});

  COLA.unsub = fcCol(COLA_COL).where("estado", "==", "pendiente").onSnapshot(snap => {
    snap.docChanges().forEach(ch => {
      if (ch.type === "removed") return;
      if (ch.doc.metadata.hasPendingWrites) return;
      if (!COLA.pendientes.includes(ch.doc.id)) COLA.pendientes.push(ch.doc.id);
    });
    _procesarCola();
  }, err => console.warn("Cola: escucha", err && err.code));
}

function detenerColaImpresion() {
  if (COLA.unsub) { try { COLA.unsub(); } catch (e) {} COLA.unsub = null; }
  COLA.pendientes = [];
}

async function _procesarCola() {
  if (COLA.ocupado) return;
  COLA.ocupado = true;
  try {
    while (COLA.pendientes.length) {
      const id = COLA.pendientes.shift();
      await _imprimirPedido(id);
    }
  } finally {
    COLA.ocupado = false;
  }
}

async function _imprimirPedido(id) {
  const origen=estacion;
  const ref = fcCol(COLA_COL).doc(id);

  // Se "reserva" el pedido para que no lo imprima dos veces (por ejemplo, dos pestañas abiertas)
  let datos = null;
  try {
    datos = await fcDb.runTransaction(async tx => {
      const s = await tx.get(ref);
      if (!s.exists) return null;
      const d = s.data();
      if (d.estado !== "pendiente") return null;
      if (Date.now() - (d.t || 0) > COLA_VENCE_MIN * 60000) { tx.update(ref, { estado: "vencido" }); return null; }
      tx.update(ref, { estado: "imprimiendo", pc: _colaNombre() });
      return d;
    });
  } catch (e) {
    console.warn("Cola: no se pudo reservar el pedido", id, e && e.code);
    return;
  }
  if (!datos) return;

  let etq;
  try { etq = JSON.parse(datos.d); }
  catch (e) { await ref.update({ estado: "error", error: "Los datos del pedido llegaron dañados." }).catch(() => {}); return; }
  const cantidad = Math.max(1, Math.min(10, parseInt(datos.cantidad, 10) || 1));

  try {
    if(origen!==estacion || (origen && !_esEstacionDeImpresion())) throw Error('Cambió la PC receptora.');
    await _imprimirEnDymo(etq, cantidad);
    if(origen!==estacion) throw Error('Cambió la sucursal. Comprueba la impresión antes de repetir.');
    etq.id = "h_pedido_" + id;
    _registrarHistorialRemoto(etq, cantidad);
    await ref.update({ estado: "impreso", fechaImpresion: Date.now() }).catch(() => {});
    if (typeof mostrarToast === "function") mostrarToast(`🖨️ ${cantidad} etiqueta(s) de ${etq.contador || "ticket"} (${datos.por || "celular"})`);
  } catch (e) {
    console.error("Cola: error al imprimir", e);
    await ref.update({ estado: "error", error: String((e && e.message) || e) }).catch(() => {});
  }
}

// El ticket queda en el historial una sola vez, con el operador que lo mandó
function _registrarHistorialRemoto(etq, cantidad) {
  etq.cantidad = cantidad;
  if (etq.esReimpresion) return;
  if (etq.tipo === "ajuste") {
    if (typeof guardarAjusteEnHistorial === "function") guardarAjusteEnHistorial(etq);
  } else {
    insertarTicketUnico(etq);
    guardarEnStorage("fc_hist_prep", window.HISTORIAL_PREP);
    if (typeof aplicarFiltrosHistorial === "function") aplicarFiltrosHistorial();
    if (typeof actualizarDashboard === "function") actualizarDashboard();
  }
}

// Una estación receptora por sucursal. El identificador corresponde al navegador.
let estacion=null;
function cerrarEstacion(){
  estacion?.salir?.();
  estacion=null;
  detenerColaImpresion();
  document.body.classList.remove('etqLocal','etqRemota');
  porIdSeg('copiasSucursal').textContent='';
  porIdSeg('estadoEstacion').textContent='';
  porIdSeg('asignarEstacion').hidden=true;
}
function equipoReceptor(){
  return estacion?.lista && estacion.sid===sucursalTrabajo() &&
    estacion.datos.host===estacion.id && !!estacion.id && !esMovil();
}
function pintarEstacion(){
  const {datos:d,sid}=estacion;
  const local=equipoReceptor();
  document.body.classList.toggle('etqLocal',!!d.host&&local);
  document.body.classList.toggle('etqRemota',!!d.host&&!local);
  porIdSeg('asignarEstacion').hidden=!esAdminActual()||esMovil()||!FC_AUTH.perfil.esPC;
  porIdSeg('estadoEstacion').textContent=nombreSucursal(sid)+' · '+(d.host?
    nombreSalida(d.salida)+(local?' · Esta PC recibe los pedidos':' · Los pedidos se envían a la PC de etiquetas'):
    'Sin asignar. Desde la PC conectada entra con una cuenta de tienda administradora y asigna la impresora.');
  const fecha=t=>t?fechaCentral(t):'sin confirmar';
  porIdSeg('copiasSucursal').textContent=nombreSucursal(sid)+' · Copia local verificada '+fecha(d.disco)+
    ' · Subida manual a Drive '+fecha(d.web)+' · Programación local '+(d.diario?'activada':d.diario===false?'desactivada':'sin confirmar')+
    (d.pendiente?' · Copia pendiente':'');
  if(_esEstacionDeImpresion()) iniciarColaImpresion();
  else detenerColaImpresion();
}
async function abrirEstacion(){
  if(!FC_AUTH.user || FC_AUTH.perfil?.estado!=='activo'||!fcDb) return cerrarEstacion();
  const s=contextoSeguro();
  if(estacion?.s===s){if(estacion.lista) pintarEstacion();return;}
  cerrarEstacion();
  const sid=sucursalTrabajo(), ref=fcDb.collection('config').doc('equipo_'+sid);
  const actual=estacion={s,sid,ref,datos:{},lista:false};
  porIdSeg('estadoEstacion').textContent='Consultando impresora de la sucursal…';
  try {
    actual.id=await idbGet('estacion145');
    if(!actual.id){
      await idbSet('estacion145',crypto.randomUUID());
      actual.id=await idbGet('estacion145');
    }
  } catch {}
  if(actual!==estacion||s!==contextoSeguro()) return;
  actual.salir=ref.onSnapshot({includeMetadataChanges:true},snap=>{
    if(actual!==estacion||s!==contextoSeguro()||snap.metadata.hasPendingWrites) return;
    if(!snap.exists && snap.metadata.fromCache) return;
    actual.datos=snap.data()||{};
    actual.lista=true;
    pintarEstacion();
    if(!actual.revisado&&!snap.metadata.fromCache){
      actual.revisado=true;
      compartirAnteriores();
    }
  },()=>{
    if(actual!==estacion) return;
    cerrarEstacion();
    porIdSeg('estadoEstacion').textContent='No se pudo consultar la impresora. Revisa permisos y conexión.';
  });
}
async function asignarEstacion(){
  const a=estacion;
  if(!a?.lista||!a.id||!esAdminActual()||!FC_AUTH.perfil.esPC||esMovil()||!navigator.onLine)
    return alert('Usa la cuenta PC administradora con conexión en la computadora de etiquetas.');
  try{
    await recuperarDestino(claveSalida());
    if(a!==estacion||a.s!==contextoSeguro()) return;
    const salida=salidaImpresion();
    if(!confirm('¿Usar '+nombreSalida(salida)+' de esta PC para todas las etiquetas de '+nombreSucursal(a.sid)+'? Sustituirá la asignación anterior.')) return;
    await a.ref.set({host:a.id,salida},{merge:true});
    mostrarToast('Impresora asignada a la sucursal');
  }catch(e){alert(e.message);}
}
