// Sincronizar diferencias contra la última versión confirmada en este equipo.
// Una pausa es una captura inmutable. Al retomarla se elimina de la lista.
let timerTrabajo, ocupadoTrabajo = false, repetirTrabajo = false;
function programarTrabajo() {
  clearTimeout(timerTrabajo);
  if (claveMezcla) timerTrabajo = setTimeout(sincronizarTrabajo, 1200);
  else document.getElementById('estadoTrabajo').textContent = '';
}
function trabajoLocal() {
  return {favoritas:listaLocal('favoritas'), pausas:listaLocal('pausas')};
}
function unirTrabajo(base, local, nube) {
  const salida = {};
  for (const tipo of ['favoritas','pausas']) {
    const clave = v => tipo === 'favoritas' ? v : v.id || JSON.stringify(v);
    const mapa = lista => new Map((lista || []).map(v => [clave(v),v]));
    const antes = mapa(base[tipo]), ahora = mapa(local[tipo]), total = mapa(nube[tipo]);
    for (const k of antes.keys()) if (!ahora.has(k)) total.delete(k);
    for (const [k,v] of ahora) if (!antes.has(k)) total.set(k,v);
    salida[tipo] = [...total.values()];
  }
  return salida;
}
async function sincronizarTrabajo() {
  clearTimeout(timerTrabajo);
  if (ocupadoTrabajo) { repetirTrabajo = true; return; }
  const sesion = claveMezcla;
  const estado = document.getElementById('estadoTrabajo');
  if (!sesion) return;
  const [sid,uid] = JSON.parse(sesion.slice('fc_igualar_sesion:'.length));
  const almacen = almacenMezcla;
  const vigente = () => almacen === almacenMezcla && sesion === claveMezcla && FC_AUTH.user?.uid === uid &&
    FC_AUTH.perfil?.estado === 'activo' && sucursalDestino() === sid;
  estado.textContent = 'Guardado local · sincronización pendiente';
  if (!vigente() || !navigator.onLine || !fcDb?.runTransaction) return;
  ocupadoTrabajo = true;
  try {
    estado.textContent = "Sincronizando favoritos y pausas…";
    await almacen.listo;
    if (!vigente() || almacen.bloqueado) return;
    const base = almacen.confirmado;
    const inicio = trabajoLocal();
    const ref = fcDb.collection('usuarios').doc(uid).collection('trabajos').doc(sid);
    const final = await fcDb.runTransaction(async tx => {
      const doc = await tx.get(ref);
      if (!vigente()) throw Error('Sesión cambiada');
      const remoto = doc.exists ? JSON.parse(doc.data().listas) : {favoritas:[],pausas:[]};
      const union = unirTrabajo(base,inicio,remoto);
      const listas = JSON.stringify(union);
      if (new Blob([listas]).size > 850000) throw Error('Demasiadas pausas. Termina algunas mezclas.');
      if (listas !== JSON.stringify(remoto)) tx.set(ref,{listas});
      return union;
    });
    if (!vigente()) return;
    if (almacen.bloqueado) { repetirTrabajo=true; return; }
    const actual = trabajoLocal();
    const combinado = unirTrabajo(inicio,actual,final);
    if (JSON.stringify(actual.favoritas)!==JSON.stringify(combinado.favoritas))
      localStorage.setItem(sesion+':favoritas',JSON.stringify(combinado.favoritas));
    if (JSON.stringify(base)!==JSON.stringify(final) || JSON.stringify(actual.pausas)!==JSON.stringify(combinado.pausas)) {
      almacen.sincronizando = true;
      try {
        await guardarTrabajoIDB(almacen,{pausas:combinado.pausas, confirmado:final});
      } finally { almacen.sincronizando = false; }
      if (!vigente()) return;
    }
    if (JSON.stringify(actual.pausas)!==JSON.stringify(combinado.pausas)) {
      actualizarProduccion();
      if (document.getElementById('tab-inicio').classList.contains('activo')) actualizarDashboard();
    }
    if (JSON.stringify(actual.favoritas)!==JSON.stringify(combinado.favoritas)) {
      if (campoProd('prepFiltroOrigen').value==='FAVORITAS' && !window.prepTemporal) buscarParaPreparar();
      else document.querySelectorAll('[data-favorita]').forEach(btn=>{
        const f = window.busquedaActual[btn.dataset.favorita];
        if (f) btn.textContent = textoFavorita(f);
      });
    }
    estado.textContent = 'Última sincronización · '+new Date().toLocaleTimeString();
  } catch(e) {
    if (vigente()) estado.textContent = 'Pendiente · '+(e.code==='permission-denied' ?
      'Revisa los permisos de trabajos en Firebase.' : e.message);
  } finally {
    ocupadoTrabajo = false;
    if (repetirTrabajo) { repetirTrabajo=false; programarTrabajo(); }
  }
}
window.addEventListener('online',programarTrabajo);
document.addEventListener('visibilitychange',()=>{if (!document.hidden) programarTrabajo();});

// Google Identity Services. El token solo vive durante una copia manual.
function prepararDrive() {
  campoProd('origenDrive').textContent=location.origin;
  const input = campoProd('clienteDrive');
  const ultima=esAdminActual() && leerJSONSeguro('driveVerificado:'+contextoSeguro(),null);
  campoProd('estadoDriveWeb').textContent = ultima ? 'Última copia verificada en esta PC · '+new Date(ultima.fecha).toLocaleString('es-MX')+' · '+ultima.nombre : '';
  input.value = esAdminActual() ? localStorage.getItem('driveOAuth:'+contextoSeguro()) || '' : '';
}
async function subirDriveWeb(token,sesion) {
  const sid = sucursalTrabajo();
  const contenido = JSON.stringify(await crearRespaldoLocal(sid));
  const nombre = 'RELMA_'+sid+'_'+new Date().toISOString().replace(/:/g,'-')+'.json';
  const body = new FormData();
  body.append('metadata',new Blob([JSON.stringify({name:nombre,mimeType:'application/json'})],{type:'application/json'}));
  body.append('file',new Blob([contenido],{type:'application/json'}),nombre);
  const headers = {Authorization:'Bearer '+token};
  if (!esAdminActual() || contextoSeguro()!==sesion) throw Error('Cambió la sesión');
  const r = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id',
    {method:'POST',headers,body});
  if (!r.ok) throw Error('Drive rechazó la copia ('+r.status+'). Revisa la cuenta y Drive API.');
  const {id} = await r.json();
  if (!id) throw Error('Drive no confirmó el archivo');
  const copia = await fetch('https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(id)+'?alt=media',
    {headers,cache:'no-store'});
  if (!copia.ok || await copia.text()!==contenido) throw Error('Archivo creado sin verificar. Revisa '+nombre);
  if (contextoSeguro()===sesion) {
    localStorage.setItem('driveVerificado:'+sesion,JSON.stringify({nombre,fecha:Date.now()}));
    auditar('Drive web verificado',nombre);
  }
  return nombre;
}
async function conectarDriveWeb(btn) {
  if (!esAdminActual()) return;
  const sesion = contextoSeguro(), estado = campoProd('estadoDriveWeb');
  const cliente = campoProd('clienteDrive').value.trim();
  if (!/^[\w-]+\.apps\.googleusercontent\.com$/.test(cliente)) {
    estado.textContent='Falta el ID de cliente OAuth web de Google Cloud. Nunca introduzcas un secreto.';
    return;
  }
  btn.disabled=true;
  try {
    localStorage.setItem('driveOAuth:'+sesion,cliente);
    if (!window.google?.accounts?.oauth2) {
      await new Promise((ok,mal)=>{
        const script=document.createElement('script');
        script.onload=ok;
        script.onerror=()=>mal(Error('No se pudo conectar con Google.'));
        script.src='https://accounts.google.com/gsi/client';
        document.head.append(script);
      });
      estado.textContent='Google listo. Pulsa de nuevo para elegir la cuenta.';
      return;
    }
    if (!confirm('¿Subir una copia de '+nombreSucursal(sucursalTrabajo())+' con clientes, historial y fórmulas a la cuenta de Google que elijas?')) return;
    estado.textContent='Esperando autorización de Google…';
    const token = await new Promise((ok,mal)=>{
      google.accounts.oauth2.initTokenClient({
        client_id:cliente, scope:'https://www.googleapis.com/auth/drive.file',
        include_granted_scopes:false,
        callback:r=>r.access_token ? ok(r.access_token) : mal(Error('Google no autorizó la copia.')),
        error_callback:()=>mal(Error('Autorización cancelada o ventana bloqueada.'))
      }).requestAccessToken({prompt:'select_account'});
    });
    if (sesion!==contextoSeguro() || !esAdminActual()) return;
    estado.textContent='Subiendo y verificando…';
    const nombre=await subirDriveWeb(token,sesion);
    if (sesion===contextoSeguro()) estado.textContent='Copia verificada en Mi unidad · '+nombre;
  } catch(e) {
    if (sesion===contextoSeguro()) estado.textContent=e.message;
  } finally {btn.disabled=false;}
}
