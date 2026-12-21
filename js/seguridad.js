// Administración local por sucursal. No genera colecciones adicionales en Firebase.
const gruposSeguros = {clientes:"Clientes", propias:"Fórmulas propias", historial:"Historial",
  agregadas:"Catálogo agregado", compartidas:"Compartidas", fabrica:"Catálogo local"};
const porIdSeg = id => document.getElementById(id);
function autorizarAccion(accion) {
  if (puedeAjustar(accion)) return true;
  alert("Tu cuenta no tiene permiso para " + accion + ". Consulta al administrador.");
  return false;
}

function contextoSeguro() {
  return JSON.stringify([FC_AUTH.user?.uid, sucursalTrabajo()]);
}

function claveRegistro(k,r) {
  if (k === "clientes") return _normCli(r.nombre);
  if (k === "historial") return _claveHist(r);
  if (k === "propias") return JSON.stringify([_clavePropia(r),r.nombre,r.producto,r.tamano]);
  return claveFormula(r);
}

function descripcionRegistro(r) {
  return [r.contador,r.codigo,r.nombre].filter(Boolean).join(" · ") || r.id || "Registro";
}

// La transacción serializa cambios de varias pestañas. Un fallo impide eliminar.
async function cambiarDiario(accion,detalle,modificar) {
  const suc = sucursalTrabajo(), clave = "diario139:" + suc;
  const evento = {fecha:Date.now(), cuenta:FC_AUTH.perfil?.nombre, uid:FC_AUTH.user?.uid,
    operador:FC_AUTH.perfil?.esPC ? FC_AUTH.operador?.nombre : "", accion,detalle};
  const db = await abrirIDB();
  try {
    await new Promise((resolve,reject) => {
      const tx = db.transaction(IDB_STORE,"readwrite"), store = tx.objectStore(IDB_STORE);
      const leer = store.get(clave);
      leer.onsuccess = () => {
        try {
          const diario = leer.result || {papelera:[], eventos:[]};
          modificar?.(diario);
          diario.eventos.unshift(evento);
          diario.eventos = diario.eventos.slice(0,1000);
          store.put(diario,clave);
        } catch (e) { tx.abort(); reject(e); }
      };
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error || Error("No se pudo guardar el movimiento"));
    });
  } finally { db.close(); }
}

function auditar(accion,detalle) {
  cambiarDiario(accion,detalle).catch(() => mostrarToast("No se pudo guardar la bitácora local"));
}

const eliminando = new Set();
async function enviarPapelera(k,filas,retirar) {
  if (!autorizarAccion("eliminar") || !filas.length || eliminando.has(k)) return;
  if (sucursalTrabajo() !== (localStorage.getItem("fc_data_sucursal") || "shagun"))
    return alert("Espera a que termine de cargar tu sucursal.");
  eliminando.add(k);
  const sesion = contextoSeguro();
  const copia = structuredClone(filas);
  const entradas = copia.map(registro=>({registro,k,fecha:Date.now(),clave:crypto.randomUUID()}));
  try {
    await cambiarDiario("Enviar a papelera",gruposSeguros[k]+" · "+(filas.length===1 ? descripcionRegistro(filas[0]) : filas.length+" registros"),
      d=>{ d.papelera = entradas.concat(d.papelera); });
    if (sesion!==contextoSeguro() || !puedeAjustar("eliminar")) return;
    const actuales = k==="fabrica" ? window.DATABASE_SW : SYNC_COLS[k].get();
    const presentes = new Set(actuales);
    if (filas.some((r,i)=>!presentes.has(r) || _hashItem(r)!==_hashItem(copia[i])))
      return alert("Los datos cambiaron. Se guardó la copia y se canceló la eliminación.");
    if (SYNC_COLS[k]) {
      const known=SYNC.known[k] ||= _leerKnown(k) || {};
      for (const r of filas) if (r.id) known[r.id]="pendiente";
      _guardarKnown(k);
    }
    retirar();
    _refrescarTodo();
    mostrarToast("Enviado a la papelera de este equipo");
  } catch (e) { alert("No se pudo completar la operación. Revisa la papelera y el registro. "+e.message); }
  finally { eliminando.delete(k); }
}

async function restaurarEntrada(clave) {
  if (!esAdminActual()) return;
  const sesion = contextoSeguro();
  const diario = await idbGet("diario139:"+sucursalTrabajo());
  const entrada = diario?.papelera.find(e=>e.clave===clave);
  if (!entrada || !esAdminActual() || sesion!==contextoSeguro()) return;
  const {k,registro:r} = entrada;
  if ((localStorage.getItem("fc_data_sucursal") || "shagun") !== sucursalTrabajo()) return alert("La sucursal está cargando.");
  const lista = k==="fabrica" ? window.DATABASE_SW : SYNC_COLS[k].get();
  if (lista.some(x=>(r.id && x.id===r.id) || claveRegistro(k,x)===claveRegistro(k,r)))
    return alert("Ya existe un registro equivalente. No se reemplazó ni duplicó.");
  if (!confirm("¿Restaurar en "+nombreSucursal(sucursalTrabajo())+"? "+descripcionRegistro(r))) return;
  if (k==="propias") r.compartida=false;
  if (SYNC_COLS[k] && r.id) {
    SYNC.known[k] ||= _leerKnown(k) || {};
    SYNC.known[k][r.id]="restaurar";
    _guardarKnown(k);
  }
  lista.unshift(r);
  if (k==="propias") reconciliarPropias();
  if (k==="agregadas") reconciliarAgregadas();
  guardarEnStorage(k==="fabrica" ? "fc_conv_db" : SYNC_COLS[k].clave,lista);
  _refrescarTodo();
  // Conservar la copia si el almacenamiento de destino no se pudo verificar.
  const campo = k==="fabrica" ? "fc_conv_db" : SYNC_COLS[k].clave;
  const guardado = await idbGet(campo);
  if (!guardado || !JSON.parse(guardado).some(x=>_hashItem(x)===_hashItem(r)))
    return alert("No se verificó la escritura local. Se conserva la copia.");
  if (sesion!==contextoSeguro() || !esAdminActual()) return;
  await cambiarDiario("Restaurar",descripcionRegistro(r),d=>{d.papelera=d.papelera.filter(e=>e.clave!==clave);});
  await mostrarSeguridad();
}

function actualizarSeguridad() {
  prepararDrive();
  const panel = porIdSeg("seguridadLocal");
  panel.hidden = !esAdminActual();
  panel.open=false;
  for (const permiso of ["editar","eliminar","exportar"]) {
    document.body.classList.toggle("permite-"+permiso,puedeAjustar(permiso));
  }
  porIdSeg("listaPapelera").replaceChildren();
  porIdSeg("listaEventos").replaceChildren();
  porIdSeg("estadoAuto").textContent="";
  porIdSeg("resumenSync").textContent="";
  if (esAdminActual()) revisarCopia();
}

async function mostrarSeguridad() {
  if (!esAdminActual() || !porIdSeg("seguridadLocal").open) return;
  const sesion = contextoSeguro(), sid = sucursalTrabajo();
  const d = await idbGet("diario139:"+sid);
  if (!esAdminActual() || sesion!==contextoSeguro()) return;
  const papel = porIdSeg("listaPapelera");
  papel.textContent = d?.papelera.length ? "" : "Papelera vacía";
  for (const e of d?.papelera || []) {
    const fila=document.createElement("p"), btn=document.createElement("button");
    fila.textContent = new Date(e.fecha).toLocaleString()+" · "+gruposSeguros[e.k]+" · "+descripcionRegistro(e.registro)+" ";
    btn.className="btn secundario btn-sm";
    btn.textContent="Restaurar";
    btn.onclick=()=>restaurarEntrada(e.clave).catch(err=>alert(err.message));
    fila.append(btn); papel.append(fila);
  }
  porIdSeg("listaEventos").textContent = d?.eventos.map(e=>[new Date(e.fecha).toLocaleString(),e.cuenta,e.operador,e.accion,e.detalle].filter(Boolean).join(" · ")).join("\n") || "Aún no hay movimientos";
  porIdSeg("autoDrive").checked=localStorage.getItem("autoDrive:"+sesion)==="1";
  pintarCopia();
  pintarPendientes();
}

let copiando = false;
function pintarCopia() {
  const sesion=contextoSeguro();
  const ultimo=Number(localStorage.getItem("ultimaDrive:"+sesion));
  porIdSeg("estadoAuto").textContent = localStorage.getItem("errorDrive:"+sesion) ||
    (ultimo ? "Última copia verificada en carpeta · "+new Date(ultimo).toLocaleString() : "Sin copia diaria verificada");
}
async function activarAutoDrive() {
  if (!esAdminActual()) return;
  const sesion=contextoSeguro(), box=porIdSeg("autoDrive");
  if (box.checked) {
    const carpeta=await obtenerHandleDrive() || await seleccionarCarpetaGoogleDrive();
    if (!carpeta || !esAdminActual() || sesion!==contextoSeguro()) { box.checked=false; return; }
    if (await carpeta.requestPermission({mode:"readwrite"})!=="granted") {
      box.checked=false; return alert("Autoriza la escritura en la carpeta.");
    }
  }
  if (sesion!==contextoSeguro() || !esAdminActual()) return;
  localStorage.setItem("autoDrive:"+sesion,box.checked?"1":"0");
  auditar("Respaldo diario",box.checked?"Activado":"Desactivado");
  revisarCopia();
}
async function revisarCopia() {
  if (!esAdminActual() || copiando) return;
  const sesion=contextoSeguro(), clave="ultimaDrive:"+sesion;
  if (localStorage.getItem("autoDrive:"+sesion)!=="1") return;
  const hacer=async()=>{
    if (!esAdminActual() || sesion!==contextoSeguro() || localStorage.getItem("autoDrive:"+sesion)!=="1") return;
    if (Date.now()-Number(localStorage.getItem(clave))<86400000) return;
    try {
      if (!SYNC.activo || !SYNC.listo || !["clientes","propias","historial"].every(k=>SYNC.primeraCarga[k]))
        throw Error("Esperando la carga de la sucursal");
      await respaldarEnGoogleDrive(true);
      localStorage.setItem(clave,String(Date.now()));
      localStorage.removeItem("errorDrive:"+sesion);
    } catch(e) { localStorage.setItem("errorDrive:"+sesion,"Copia pendiente · "+e.message); }
    if (sesion===contextoSeguro() && esAdminActual()) pintarCopia();
  };
  copiando=true;
  try {
    if (navigator.locks) await navigator.locks.request(clave,hacer);
    else await hacer();
  } finally { copiando=false; }
}
setInterval(revisarCopia, 15*60*1000);
document.addEventListener("visibilitychange",()=>{if (!document.hidden) revisarCopia();});

const usoSync={recibidos:0, enviados:0};
const erroresSync=new Map();
function pintarPendientes() {
  if (!esAdminActual()) return;
  const lineas=[], vistos=new Set();
  if (!SYNC.listo) { porIdSeg("resumenSync").textContent="Esperando conexión con la sucursal"; return; }
  for (const [k,c] of Object.entries(SYNC_COLS)) {
    const known=SYNC.known[k] || {}, ids=new Set();
    let n=0;
    for (const r of c.get() || []) {
      if (!r?.id) continue;
      ids.add(String(r.id));
      if (known[r.id]!==_hashItem(r)) {
        n++;
        if (n<=12) lineas.push(gruposSeguros[k]+" · "+descripcionRegistro(r));
      }
      if (["clientes","propias","historial"].includes(k)) {
        const clave=k+":"+claveRegistro(k,r);
        if (vistos.has(clave)) lineas.push("Posible duplicado · "+descripcionRegistro(r));
        vistos.add(clave);
      }
    }
    const eliminados=Object.keys(known).filter(id=>!ids.has(id) && known[id]==="pendiente");
    eliminados.slice(0,12).forEach(id=>lineas.push("Baja pendiente · "+gruposSeguros[k]+" · "+id));
    if (n>12 || eliminados.length>12) lineas.push(gruposSeguros[k]+" · "+(n+eliminados.length)+" pendientes en total");
    if (erroresSync.has(k)) lineas.push(gruposSeguros[k]+" · "+erroresSync.get(k));
  }
  const enCurso=Array.from(lotesMovil.keys()).reduce((n,l)=>n+l.length,0);
  porIdSeg("resumenSync").textContent = [nombreSucursal(sucursalTrabajo())+" · "+(navigator.onLine?"Con red":"Sin conexión"),
    "En curso · "+enCurso+" operaciones",...(lineas.length?lineas:["Sin diferencias locales detectadas"]),
    "Desde que se abrió la aplicación · "+usoSync.recibidos+" cambios recibidos y "+usoSync.enviados+" escrituras confirmadas en colecciones sincronizadas. No representa la cuota ni la facturación de Firebase."].join("\n");
}
async function reintentarSync(btn) {
  if (!esAdminActual() || !navigator.onLine || !SYNC.listo) return alert("Espera la conexión y la carga de tu sucursal.");
  const sesion=contextoSeguro();
  btn.disabled=true;
  try {
    for (const k of Object.keys(SYNC_COLS)) {
      if (sesion!==contextoSeguro() || !esAdminActual() || !SYNC.listo) break;
      if (SYNC.fallidas.has(k)) iniciarEscucha(k);
      try { await empujar(k); } catch(e) { erroresSync.set(k,e.code || e.message); }
    }
  } finally { btn.disabled=false; pintarPendientes(); }
}

function formulaRepetida(f) {
  const clave = _clavePropia(f);
  if (!window.FORMULAS_PROPIAS.some(x=>_clavePropia(x)===clave && x.tamano===f.tamano && x.producto===f.producto && x.nombre===f.nombre)) return false;
  alert("Ya existe esta fórmula para el mismo cliente, producto y tamaño.");
  return true;
}

function marcarBajaCompartida(id) {
  if (!id) return;
  SYNC.known.compartidas ||= _leerKnown("compartidas") || {};
  SYNC.known.compartidas[id]="pendiente";
  _guardarKnown("compartidas");
  auditar("Retirar fórmula compartida",id);
}

function insertarTicketUnico(r) {
  const lista = window.HISTORIAL_PREP;
  if (lista.some(x=> x===r || (r.id && x.id===r.id) ||
    (r.contador && x.contador===r.contador && r.timestamp && r.timestamp===x.timestamp && _claveHist(x)===_claveHist(r)))) return;
  lista.unshift(r);
}

// Escribir la copia en una transacción antes de actualizar la caché de lectura rápida.
async function restaurarCopiaNativa(datos) {
  const sid=sucursalTrabajo(), sesion=contextoSeguro();
  const permitido=()=>esAdminActual() && contextoSeguro()===sesion &&
    (!datos.sucursalId || datos.sucursalId===sid) &&
    (localStorage.getItem("fc_data_sucursal")||"shagun")===sid;
  if (!permitido()) throw Error("Comprueba la cuenta y sucursal de la copia.");
  const campos=CLAVES_RESPALDO.filter(k=>Object.hasOwn(datos,k)).map(k=>
    [k,typeof datos[k]==="string"?datos[k]:JSON.stringify(datos[k])]);
  const db=await abrirIDB();
  try {
    if (!permitido()) throw Error("Cambió la sesión");
    await new Promise((resolve,reject)=>{
      const tx=db.transaction(IDB_STORE,"readwrite"), tabla=tx.objectStore(IDB_STORE);
      tx.oncomplete=resolve;
      tx.onabort=()=>reject(tx.error || Error("Copia cancelada"));
      for(const [k,v] of campos) tabla.put(v,k);
      // Un respaldo no reemplaza ni borra la bitácora del equipo.
      const pap=datos.seguridadLocal?.papelera;
      if (Array.isArray(pap) && datos.sucursalId===sid) {
        const clave="diario139:"+sid, req=tabla.get(clave);
        req.onsuccess=()=>{
          const diario=req.result || {papelera:[],eventos:[]};
          const ids=new Set(diario.papelera.map(e=>e.clave));
          for (const e of pap) {
            if (!e?.clave || ids.has(e.clave) || !e.registro || typeof e.registro!=="object" ||
                !["historial","clientes","propias","fabrica","agregadas"].includes(e.k)) continue;
            diario.papelera.push(e);
            ids.add(e.clave);
          }
          tabla.put(diario,clave);
        };
      }
    });
  } finally { db.close(); }
  if (!permitido()) throw Error("Cambió la sesión, verifica los datos locales.");
  for (const [k,v] of campos) {
    try { localStorage.setItem(k,v); } catch { localStorage.removeItem(k); }
  }
}
