// El cliente consulta metadatos. Google solo autoriza al administrador de Apps Script.
async function copiarCentral(btn,archivo) {
  if(!esAdminActual() || !['appsscript.json','Codigo.js'].includes(archivo)) return;
  const texto=btn.textContent;
  try {
    const r=await fetch('./central/'+archivo,{cache:'no-store'});
    const contenido=await r.text();
    if(!r.ok || !contenido.startsWith(archivo==='Codigo.js'?'// RELMA':'{')) throw Error();
    await navigator.clipboard.writeText(contenido);
    btn.textContent='Copiado ✓';
  } catch {
    window.open('./central/'+archivo,'_blank','noopener');
    btn.textContent='Copia el contenido del archivo';
  }
  setTimeout(()=>btn.textContent=texto,4000);
}
function fechaCentral(fecha) {
  return new Date(fecha).toLocaleString('es-MX',{dateStyle:'medium',timeStyle:'short'});
}
async function consultarCentral() {
  if(!esAdminActual()) return;
  const sesion=contextoSeguro(), panel=porIdSeg('listaCentral'), aviso=porIdSeg('estadoCentral');
  panel.replaceChildren();
  aviso.textContent='Consultando Firebase…';
  try {
    const snap=await fcDb.collection('config').doc('respaldoCentral').get({source:'server'});
    if(!sesionDriveValida(sesion)) return;
    if(!snap.exists) {
      aviso.textContent='Apps Script aún no registró copias. Para un archivo .json usa Restaurar respaldo.';
      return;
    }
    const {fecha,grupos,lecturas}=JSON.parse(snap.data().resumen);
    const tiendas=listaSucursales().map(s=>({nombre:s.nombre,clave:'suc-'+s.id}));
    tiendas.push({nombre:'Catálogo y configuración general',clave:'general'});
    const antiguas=tiendas.filter(t=>{
      const grupo=grupos[t.clave],ultima=grupo?.copias?.[0];
      return grupo?.error || !ultima || Date.now()-Date.parse(ultima.fecha)>36*3600000;
    });
    aviso.textContent=(antiguas.length?'⚠ Pendientes de revisar · '+antiguas.length:'✓ Copias recientes verificadas')+
      ' · Última ejecución '+fechaCentral(fecha)+' · Lecturas estimadas del servicio hoy '+lecturas;
    for(const t of tiendas) {
      const grupo=grupos[t.clave], copias=grupo?.copias||[];
      const bloque=document.createElement('details'), titulo=document.createElement('summary');
      titulo.textContent=(antiguas.includes(t)?'⚠ ':'✓ ')+t.nombre+' · '+
        (copias.length?fechaCentral(copias[0].fecha):'Sin copia')+(grupo?.error?' · '+grupo.error:'');
      bloque.append(titulo);
      if(copias.length) controlesCentral(bloque,t.clave,copias,sesion);
      panel.append(bloque);
    }
  } catch(e) {
    if(sesionDriveValida(sesion)) aviso.textContent='No se pudo consultar el estado. '+e.message;
  }
}
function controlesCentral(panel,clave,copias,sesion) {
  const fecha=document.createElement('select'), enlace=document.createElement('a');
  fecha.setAttribute('aria-label','Fecha del respaldo');
  copias.forEach((c,i)=>fecha.add(new Option(fechaCentral(c.fecha)+' · '+(c.bytes/1024).toFixed(1)+' KB',i)));
  enlace.textContent='Abrir y descargar en Drive ↗';
  enlace.target='_blank';
  enlace.rel='noopener noreferrer';
  const archivo=document.createElement('input'), resultado=document.createElement('div');
  archivo.type='file';
  archivo.accept='.gz';
  archivo.setAttribute('aria-label','Verificar el archivo descargado');
  fecha.onchange=()=>{
    enlace.href='https://drive.google.com/open?id='+encodeURIComponent(copias[fecha.value].id);
    resultado.replaceChildren();
    archivo.value='';
  };
  fecha.onchange();
  panel.append(fecha,enlace);
  const ayuda=document.createElement('p');
  panel.append(ayuda);
  if(clave==='general') {
    ayuda.textContent='Archivo de referencia de catálogo, equivalencias y configuración. Requiere recuperación técnica.';
    return;
  }
  const sid=clave.slice(4);
  if(sid!==sucursalTrabajo()) {
    ayuda.textContent='Para recuperar registros cambia primero a esta sucursal desde tu perfil.';
    return;
  }
  ayuda.textContent='Descarga el archivo y selecciónalo aquí sin descomprimir. Verificaremos el contenido antes de mostrar los registros recuperables.';
  panel.append(archivo,resultado);
  archivo.onchange=async()=>{
    const file=archivo.files[0], copia=copias[fecha.value];
    if(!file) return;
    resultado.textContent='Verificando…';
    try {
      const datos=await verificarCentral(file,copia,sid);
      if(!sesionDriveValida(sesion) || archivo.files[0]!==file || copia!==copias[fecha.value]) return;
      previsualizarCentral(datos,resultado,sesion);
    } catch(e) { resultado.textContent=e.message; }
  };
}
async function verificarCentral(file,copia,sid) {
  if(file.size!==copia.bytes || file.size>4500000) throw Error('El tamaño no coincide con la copia seleccionada.');
  const bytes=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());
  const sha=Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
  if(sha!==copia.sha) throw Error('El archivo no coincide con la copia verificada.');
  const flujo=file.stream().pipeThrough(new DecompressionStream('gzip'));
  const datos=await new Response(flujo).json();
  if(datos.formato!=='relma-central-1'|| datos.sucursalId!==sid || datos.fecha!==copia.fecha)
    throw Error('Revisa la sucursal y la fecha de la copia.');
  return datos;
}
function previsualizarCentral(datos,panel,sesion) {
  panel.textContent='Archivo revisado. Selecciona los registros faltantes. Los existentes se conservan.';
  const candidatos=[];
  for(const [k,titulo] of Object.entries({clientes:'Clientes',propias:'Fórmulas propias',agregadas:'Catálogo agregado',historial:'Historial'})) {
    const c=SYNC_COLS[k], actuales=c.get()||[], ids=new Set(actuales.map(r=>r.id));
    const claves=new Set(actuales.map(r=>claveRegistro(k,r)));
    const lista=datos[c.clave];
    if(!Array.isArray(lista)) throw Error('Copia incompleta.');
    const grupo=document.createElement('details'), resumen=document.createElement('summary');
    grupo.append(resumen);
    let cantidad=0;
    for(const registro of lista) {
      if(!registro.id || registro.id.includes('/') || ids.has(registro.id)) continue;
      const clave=claveRegistro(k,registro);
      if(claves.has(clave)) continue;
      claves.add(clave);
      ids.add(registro.id);
      const fila=document.createElement('label'), input=document.createElement('input');
      input.type='checkbox';
      input.style.width='auto';
      fila.append(input,' '+descripcionRegistro(registro));
      grupo.append(fila);
      candidatos.push({k,registro,input});
      cantidad++;
    }
    resumen.textContent=titulo+' · '+cantidad+' ausentes en esta PC de '+lista.length;
    panel.append(grupo);
  }
  if(datos.inventario?.tintas&&sesionDriveValida(sesion)){
    botonStock(panel,'Recuperar inventario si está ausente',async()=>{
      const sid=datos.sucursalId,ref=refStock(sid);
      if(!confirm('¿Recuperar el inventario de '+nombreSucursal(sid)+'? Verifica después los traspasos y las existencias físicas.')) return;
      await fcDb.runTransaction(async tx=>{
        const snap=await tx.get(ref);
        validarRecuperacion(sid,sesion);
        if(!sesionDriveValida(sesion)||snap.exists) throw Error('Se requiere administrador y un inventario ausente.');
        tx.set(ref,{registro:JSON.stringify(datos.inventario)});
      });
      alert('Inventario recuperado. Revisa el conteo.');
    });
  }
  if(!candidatos.length) return;
  const boton=document.createElement('button'), estado=document.createElement('p');
  boton.className='btn';
  boton.textContent='Recuperar selección';
  panel.append(boton,estado);
  boton.onclick=async()=>{
    const filas=candidatos.filter(c=>c.input.checked);
    if(!filas.length || filas.length>100) {estado.textContent='Selecciona entre 1 y 100 registros.';return;}
    if(!confirm('¿Recuperar '+filas.length+' registros en '+nombreSucursal(datos.sucursalId)+'? Los cambios se sincronizarán con la sucursal.')) return;
    boton.disabled=true;
    try {
      validarRecuperacion(datos.sucursalId,sesion);
      if(sesionDriveValida(sesion) && (!await descargarRespaldo() || !confirm('¿Se descargó la copia preventiva? Acepta para recuperar los datos.'))) return;
      const n=await recuperarCentral(filas,datos.sucursalId,sesion);
      estado.textContent='Recuperados · '+n+' · Ya existentes en Firebase · '+(filas.length-n);
      auditar('Recuperación central',datos.fecha+' · '+n);
      filas.forEach(f=>{f.input.checked=false;f.input.disabled=true;});
    } catch(e) {estado.textContent=e.message;}
    finally {boton.disabled=false;}
  };
}
function puedeRecuperar(s){
  return sesionDriveValida(s)||(s===contextoSeguro() && puedeAjustar('restaurar'));
}
function validarRecuperacion(sid,sesion) {
  if(!puedeRecuperar(sesion)||sucursalTrabajo()!==sid||!SYNC.listo||!SYNC.activo||!navigator.onLine)
    throw Error('Confirma la sucursal y espera a que termine la sincronización.');
}
async function recuperarCentral(filas,sid,sesion) {
  validarRecuperacion(sid,sesion);
  if(!sesionDriveValida(sesion)&&filas.some(f=>!['clientes','propias','historial'].includes(f.k))) throw Error('Sin permiso de recuperación.');
  const refs=filas.map(({k,registro})=>fcCol(SYNC_COLS[k].col,sid).doc(registro.id));
  return fcDb.runTransaction(async tx=>{
    const documentos=await Promise.all(refs.map(ref=>tx.get(ref)));
    validarRecuperacion(sid,sesion);
    let n=0;
    documentos.forEach((doc,i)=>{
      const {k,registro}=filas[i], c=SYNC_COLS[k];
      if(doc.exists && doc.data().borrado!==true) return;
      if((c.get()||[]).some(r=>r.id===registro.id||claveRegistro(k,r)===claveRegistro(k,registro))) return;
      if(SYNC.known[k]?.[registro.id]==="pendiente") throw Error("Hay eliminaciones pendientes. Sincroniza antes de recuperar.");
      if(k==="propias") registro.compartida=false;
      tx.set(refs[i],{d:JSON.stringify(registro),t:c.ts(registro),por:_quienSync(),act:firebase.firestore.FieldValue.serverTimestamp()});
      n++;
    });
    return n;
  });
}

let revisionDrive=0;
function limpiarRevisionDrive(){
  revisionDrive++;
  for(const id of ['archivosDrive','avisoDriveLectura','revisionArchivo']) porIdSeg(id).replaceChildren();
  porIdSeg('archivoSucursal').value='';
}
async function restaurarArchivoSucursal(input,desdeDrive=false) {
  if(!desdeDrive) {
    revisionDrive++;
    porIdSeg('archivosDrive').replaceChildren();
    porIdSeg('avisoDriveLectura').textContent='';
  }
  const revision=revisionDrive;
  const archivo=input.files[0], sesion=contextoSeguro(), sid=sucursalTrabajo();
  const delegado=input===porIdSeg('archivoDelegado');
  const autorizado=()=>delegado?puedeRecuperar(sesion):sesionDriveValida(sesion);
  const panel=porIdSeg(delegado?'recuperacionDelegada':'revisionArchivo');
  panel.replaceChildren();
  if(!archivo || !autorizado()) return;
  try {
    if(archivo.size>25000000) throw Error('Archivo demasiado grande.');
    const d=/\.gz$/i.test(archivo.name)?await new Response(archivo.stream().pipeThrough(new DecompressionStream('gzip'))).json():JSON.parse(await archivo.text());
    if(revision!==revisionDrive||!autorizado()||input.files[0]!==archivo) return;
    if(d.sucursalId!==sid) throw Error('Selecciona un respaldo identificado de '+nombreSucursal(sid)+'.');
    const datos={sucursalId:sid,fecha:archivo.name};
    let total=0;
    for(const k of ['clientes','propias','historial','agregadas']) {
      const clave=SYNC_COLS[k].clave, v=delegado&&k==='agregadas'?[]:d[clave]??[];
      const lista=typeof v==='string'?JSON.parse(v):v;
      if(!Array.isArray(lista)||lista.some(r=>typeof r?.id!=='string'||!r.id||r.id.includes('/')))
        throw Error('Registros sin identificador válido. Revisa el archivo en Datos → Importar.');
      total+=lista.length;
      datos[clave]=lista;
    }
    if(!total) throw Error('Sin registros de sucursal para recuperar.');
    previsualizarCentral(datos,panel,sesion);
  } catch(e) {
    if(revision===revisionDrive&&autorizado()&&input.files[0]===archivo) panel.textContent=e.message;
  }
}

// Solo fechas y programación. Las autorizaciones y rutas permanecen en el equipo.
async function publicarCopias(sesion,plan,web,cambio=false) {
  if(!sesionDriveValida(sesion)||!navigator.onLine||!estacion?.lista) return;
  const actual=estacion, previo=actual.datos;
  const cambios={};
  if(web?.fecha>(previo.web||0)) cambios.web=web.fecha;
  if(plan?.fecha>(previo.disco||0)) cambios.disco=plan.fecha;
  if(plan && (cambio || (plan.activo && previo.diario===undefined))){
    cambios.diario=!!plan.activo;
    cambios.pendiente=!!plan.error;
  }
  if(!Object.keys(cambios).length) return;
  try {
    await fcDb.runTransaction(async tx=>{
      const doc=await tx.get(actual.ref), datos=doc.data()||{};
      if(actual!==estacion||!sesionDriveValida(sesion)) return;
      const nuevos={...cambios};
      for(const k of ['web','disco']) if(nuevos[k]<=(datos[k]||0)) delete nuevos[k];
      if(!cambio && datos.diario!==undefined){delete nuevos.diario;delete nuevos.pendiente;}
      if(Object.keys(nuevos).length) tx.set(actual.ref,nuevos,{merge:true});
    });
  } catch {if(actual===estacion) porIdSeg('copiasSucursal').textContent='No se pudo compartir el estado. Revisa la conexión y los permisos.';}
}
async function compartirAnteriores() {
  if(!esAdminActual()) return;
  const s=contextoSeguro(), clave='driveVerificado:'+s;
  try {
    const a=await idbGet(clave), b=JSON.parse(localStorage.getItem(clave)||'null');
    await publicarCopias(s,await estadoCarpeta(s),a?.fecha>(b?.fecha||0)?a:b);
  } catch(e){console.warn('Estado local no disponible',e);}
}

async function consultarCarpetaTienda(){
  const sesion=contextoSeguro(),sid=sucursalTrabajo();
  const vigente=()=>FC_AUTH.perfil?.estado==='activo' && !esAdminActual() &&
    (FC_AUTH.perfil.sucursal||'shagun')===sid && contextoSeguro()===sesion;
  const aviso=porIdSeg('estadoTienda'), lista=porIdSeg('listaTienda');
  lista.replaceChildren();
  if(!vigente()) return;
  aviso.textContent='Consultando…';
  try {
    const doc=await fcDb.collection('respaldosSucursal').doc(sid).get({source:'server'});
    if(!vigente()) return;
    const v=doc.exists?JSON.parse(doc.data().resumen):{copias:[]};
    aviso.textContent=nombreSucursal(sid)+' · '+(v.copias.length?'Copias automáticas de Drive':'Sin copias automáticas publicadas')+
      (v.pendiente?' · Último intento pendiente':'');
    if(estacion?.sid===sid && estacion.lista){
      for(const [campo,nombre] of [['web','Última subida manual'],['disco','Última copia local']]){
        if(!estacion.datos[campo]) continue;
        const fila=document.createElement('p');
        fila.textContent=nombre+' · '+fechaCentral(estacion.datos[campo]);
        lista.append(fila);
      }
    }
    for(const c of v.copias){
      const fila=document.createElement('p');
      fila.textContent=fechaCentral(c.fecha)+' · '+(c.bytes/1024).toFixed(1)+' KB';
      lista.append(fila);
    }
  } catch(e){
    if(vigente()) aviso.textContent=e.code==='permission-denied'?'Acceso denegado. Pide al administrador revisar las reglas de Firebase.':'No se pudo consultar la sucursal. Revisa la conexión.';
  }
}

async function buscarCopiasDrive(btn){
  const s=contextoSeguro(),sid=sucursalTrabajo();
  if(!sesionDriveValida(s)) return;
  const n=++revisionDrive, vigente=()=>n===revisionDrive && sesionDriveValida(s);
  const aviso=porIdSeg('avisoDriveLectura'),lista=porIdSeg('archivosDrive'), panel=porIdSeg('revisionArchivo');
  lista.replaceChildren();
  panel.replaceChildren();
  porIdSeg('archivoSucursal').value='';
  btn.disabled=true;
  try{
    const token=await autorizarDrive(s,aviso);
    if(!token||!vigente()) return;
    aviso.textContent='Consultando '+nombreSucursal(sid)+'…';
    const headers={Authorization:'Bearer '+token};
    const url='https://www.googleapis.com/drive/v3/files';
    const archivos=[];
    const snap=await fcDb.collection('config').doc('respaldoCentral').get({source:'server'});
    if(!vigente()) return;
    const sub=subcarpetaSucursal(sid);
    if(snap.exists){
      const grupo=JSON.parse(snap.data().resumen).grupos[sub];
      for(const c of grupo?.copias||[]) archivos.push({...c,central:true});
    }
    const raiz=await carpetaWeb(token,s,'root',RAIZ_RESPALDOS,false);
    const dir=raiz && await carpetaWeb(token,s,raiz,sub,false);
    if(!vigente()) return;
    if(dir){
      const params=new URLSearchParams({q:"trashed = false and '"+dir+"' in parents and mimeType = 'application/json'",
        fields:'files(id,name,modifiedTime,size)',orderBy:'modifiedTime desc',pageSize:'50'});
      const r=await fetch(url+'?'+params,{headers,cache:'no-store'});
      if(!r.ok) throw Error('No se pudo consultar Drive.');
      for(const f of (await r.json()).files){
        if(f.name.startsWith('RELMA_'+sid+'_')&&f.name.endsWith('.json'))
          archivos.push({id:f.id,nombre:f.name,fecha:f.modifiedTime,bytes:Number(f.size)});
      }
    }
    if(!vigente()) return;
    archivos.sort((a,b)=>Date.parse(b.fecha)-Date.parse(a.fecha));
    aviso.textContent=nombreSucursal(sid)+' · '+(archivos.length?'Elige una copia reciente.':'Sin copias visibles. Comprueba la cuenta de Google.');
    if(!archivos.length) return;
    const selector=document.createElement('select'), abrir=document.createElement('button');
    selector.setAttribute('aria-label','Copia de Drive');
    archivos.forEach((c,i)=>selector.add(new Option(fechaCentral(c.fecha)+(c.central?' · Automática':' · Manual'),i)));
    selector.onchange=()=>panel.replaceChildren();
    abrir.className='btn';
    abrir.textContent='Revisar copia';
    lista.append(selector,abrir);
    abrir.onclick=async()=>{
      if(!vigente()) return;
      const c=archivos[selector.value];
      selector.disabled=abrir.disabled=true;
      panel.textContent='Leyendo copia…';
      try {
        if(!/^[\w-]+$/.test(c.id)||!(c.bytes>0&&c.bytes<=50000000)) throw Error('Revisa el archivo directamente en Drive.');
        const r=await fetch(url+'/'+c.id+'?alt=media',{headers,cache:'no-store'});
        if(!r.ok) throw Error('Drive no permitió leer la copia. Vuelve a conectar con la cuenta que la creó o descarga el archivo.');
        const file=await r.blob();
        if(!vigente()) return;
        if(file.size!==c.bytes) throw Error('Cambió el tamaño. Actualiza la lista.');
        if(c.central){
          const datos=await verificarCentral(file,c,sid);
          if(vigente()) previsualizarCentral(datos,panel,s);
        } else await restaurarArchivoSucursal({files:[new File([file],c.nombre)]},true);
      } catch(e){if(vigente()) panel.textContent=e.message;}
      finally {selector.disabled=abrir.disabled=false;}
    };
  } catch(e){if(vigente()) aviso.textContent=e.message;}
  finally {btn.disabled=false;}
}
