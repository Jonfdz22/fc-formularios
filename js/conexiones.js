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
const CLIENTE_DRIVE='710047841215-qdmu0j0s4fv32e7k6sl5cre4elgnr17d.apps.googleusercontent.com';
function mostrarUltimaDrive(ultima) {
  const ver=campoProd('abrirCarpetaWeb');
  ver.hidden=!ultima?.carpeta;
  ver.removeAttribute('href');
  if (ultima?.carpeta) ver.href='https://drive.google.com/drive/folders/'+encodeURIComponent(ultima.carpeta);
  const enlace=campoProd('abrirDriveWeb');
  enlace.hidden=!ultima?.id;
  enlace.removeAttribute('href');
  if (ultima?.id) enlace.href='https://drive.google.com/open?id='+encodeURIComponent(ultima.id);
  campoProd('ultimaDriveWeb').textContent=ultima ?
    'Última subida verificada desde este navegador · '+new Date(ultima.fecha).toLocaleString('es-MX')+' · '+ultima.nombre :
    'Sin subida verificada desde este navegador para esta sucursal.';
}
async function prepararDrive() {
  const sesion=contextoSeguro(), clave='driveVerificado:'+sesion;
  campoProd('destinoDriveWeb').textContent=esAdminActual() ? 'Mi unidad / '+RAIZ_RESPALDOS+' / '+subcarpetaSucursal(sucursalTrabajo()) : '';
  campoProd('estadoDriveWeb').textContent='Sin conexión permanente. Autoriza cada subida con Google.';
  mostrarUltimaDrive(null);
  if (!esAdminActual()) return;
  const local=leerJSONSeguro(clave,null);
  mostrarUltimaDrive(local);
  const ultima=await idbGet(clave).catch(()=>null);
  if (sesion===contextoSeguro() && esAdminActual() && ultima?.fecha>=(local?.fecha||0)) mostrarUltimaDrive(ultima);
}
async function carpetaWeb(token,sesion,padre,nombre,crear=true) {
  const mimeType='application/vnd.google-apps.folder';
  const url='https://www.googleapis.com/drive/v3/files';
  const headers={Authorization:'Bearer '+token};
  const validar=()=>{
    if (!esAdminActual() || contextoSeguro()!==sesion) throw Error('Cambió la sesión.');
  };
  validar();
  const params=new URLSearchParams({
    q:"trashed = false and mimeType = '"+mimeType+"' and name = '"+nombre+"' and '"+padre+"' in parents",
    spaces:'drive',fields:'nextPageToken,files(id)',pageSize:'100'
  });
  let id;
  do {
    validar();
    const r=await fetch(url+'?'+params,{headers,cache:'no-store'});
    if (!r.ok) throw Error('No se pudo consultar la carpeta '+nombre+' en Drive ('+r.status+').');
    const pagina=await r.json();
    for (const archivo of pagina.files) {
      if (id) throw Error('Hay varias carpetas llamadas '+nombre+'. Revisa los duplicados en Drive.');
      id=archivo.id;
    }
    if (!pagina.nextPageToken) break;
    params.set('pageToken',pagina.nextPageToken);
  } while (true);
  if (!id && !crear) return null;
  if (!id) {
    validar();
    const r=await fetch(url+'?fields=id',{
      method:'POST',headers:{...headers,'Content-Type':'application/json'},
      body:JSON.stringify({name:nombre,mimeType,parents:[padre]})
    });
    if (!r.ok) throw Error('No se pudo crear la carpeta '+nombre+' en Drive ('+r.status+').');
    id=(await r.json()).id;
  }
  if (!/^[\w-]+$/.test(id||'')) throw Error('Drive no confirmó la carpeta '+nombre);
  return id;
}
async function destinoWebRespaldo(token,sesion,sid) {
  const sub=subcarpetaSucursal(sid);
  const resolver=async()=>{
    const raiz=await carpetaWeb(token,sesion,'root',RAIZ_RESPALDOS);
    return carpetaWeb(token,sesion,raiz,sub);
  };
  return navigator.locks ? navigator.locks.request('carpetas-relma',resolver) : resolver();
}

async function subirDriveWeb(token,sesion) {
  const sid = sucursalTrabajo();
  const contenido = JSON.stringify(await crearRespaldoLocal(sid));
  const nombre = 'RELMA_'+sid+'_'+new Date().toISOString().replace(/:/g,'-')+'.json';
  const limite='relma_'+crypto.randomUUID();
  const carpeta=await destinoWebRespaldo(token,sesion,sid);
  const metadata=JSON.stringify({name:nombre,mimeType:'application/json',parents:[carpeta]});
  const body=new Blob([
    '--'+limite+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n',metadata,
    '\r\n--'+limite+'\r\nContent-Type: application/json\r\n\r\n',contenido,
    '\r\n--'+limite+'--\r\n'
  ]);
  const headers = {Authorization:'Bearer '+token};
  if (!esAdminActual() || contextoSeguro()!==sesion) throw Error('Cambió la sesión');
  const r = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id',
    {method:'POST',headers:{...headers,'Content-Type':'multipart/related; boundary='+limite},body});
  if (!r.ok) throw Error('Drive rechazó la copia ('+r.status+'). Revisa la cuenta y Drive API.');
  const {id} = await r.json();
  if (!id) throw Error('Drive no confirmó el archivo');
  const copia = await fetch('https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(id)+'?alt=media',
    {headers,cache:'no-store'});
  if (!copia.ok || await copia.text()!==contenido) throw Error('Archivo creado sin verificar. Revisa '+nombre);
  if (contextoSeguro()===sesion && esAdminActual()) {
    const ultima={id,nombre,carpeta,fecha:Date.now()}, clave='driveVerificado:'+sesion;
    mostrarUltimaDrive(ultima);
    publicarCopias(sesion,null,ultima);
    try { localStorage.setItem(clave,JSON.stringify(ultima)); }
    catch { await idbSet(clave,ultima).catch(()=>{}); }
    auditar('Drive web verificado',nombre);
  }
  return nombre;
}
async function autorizarDrive(sesion,estado) {
    if (!window.google?.accounts?.oauth2) {
      estado.textContent='Conectando con Google…';
      await new Promise((ok,mal)=>{
        const script=document.createElement('script');
        script.onload=ok;
        script.onerror=()=>mal(Error('No se pudo conectar con Google.'));
        script.src='https://accounts.google.com/gsi/client';
        document.head.append(script);
      });
      if (sesion!==contextoSeguro() || !esAdminActual()) return;
      estado.textContent='Google listo. Pulsa de nuevo para elegir la cuenta.';
      return;
    }
    estado.textContent='Esperando autorización de Google…';
    const token = await new Promise((ok,mal)=>{
      google.accounts.oauth2.initTokenClient({
        client_id:CLIENTE_DRIVE, scope:'https://www.googleapis.com/auth/drive.file',
        include_granted_scopes:false,
        callback:r=>r.access_token ? ok(r.access_token) : mal(Error('Google no autorizó la copia.')),
        error_callback:e=>mal(Error(e?.type==='popup_failed_to_open'
          ? 'Ventana bloqueada. Permite ventanas emergentes para '+location.hostname+' y vuelve a intentar.'
          : 'Se cerró la autorización. Selecciona la cuenta y acepta el permiso de Drive.'))
      }).requestAccessToken({prompt:'select_account'});
    });
    if (sesion!==contextoSeguro() || !esAdminActual()) return;
    return token;
}
async function conectarDriveWeb(btn) {
  if (!esAdminActual()) return;
  const sesion = contextoSeguro(), estado = campoProd('estadoDriveWeb');
  btn.disabled=true;
  try {
    const token=await autorizarDrive(sesion,estado);
    if (!token || !sesionDriveValida(sesion)) return;
    if (!confirm('¿Subir el respaldo de '+nombreSucursal(sucursalTrabajo())+' con clientes, historial y fórmulas a la cuenta elegida?')) {
      estado.textContent='Subida cancelada. No se envió ningún archivo.';
      return;
    }
    estado.textContent='Cuenta autorizada · Subiendo y verificando…';
    await subirDriveWeb(token,sesion);
    if (sesion===contextoSeguro() && esAdminActual()) estado.textContent='✓ Copia verificada en Mi unidad.';
  } catch(e) {
    if (sesion===contextoSeguro()) estado.textContent=e.message;
  } finally {btn.disabled=false;}
}
