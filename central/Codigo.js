// RELMA · proyecto privado de Apps Script. Nunca desplegar como aplicación web.
// Asociar al proyecto de Google Cloud 710047841215 y ejecutar instalar una vez.
const BASE='projects/fc-formularios-relma/databases/(default)/documents';
const FIRE='https://firestore.googleapis.com/v1/'+BASE;
const DRIVE='https://www.googleapis.com/drive/v3/files';
const INICIALES=['calpulalpan','shagun','san-miguel-1','san-miguel-2','chapala','ajijic','san-juan','arandas'];
const LIMITE=5000;
const ESTADO='config/respaldoCentral';
let fin,lecturas,props,instante;

function instalar() {
  const completo=respaldar();
  if (!ScriptApp.getProjectTriggers().some(t=>t.getHandlerFunction()==='respaldar'))
    ScriptApp.newTrigger('respaldar').timeBased().atHour(2).everyDays(1).inTimezone('America/Mexico_City').create();
  console.log(completo?'Copia verificada y horario activo':'Horario activo. Revisa el estado por sucursal en FC Formularios.');
}
function detener() {
  ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()==='respaldar').forEach(t=>ScriptApp.deleteTrigger(t));
}
function llamar(url,op={}) {
  const r=UrlFetchApp.fetch(url,{...op,headers:{Authorization:'Bearer '+ScriptApp.getOAuthToken()},
    escaping:false,followRedirects:false,muteHttpExceptions:true});
  const codigo=r.getResponseCode();
  if(codigo<200 || codigo>=300) throw Error((url.startsWith(FIRE)?'Firestore':'Drive')+' HTTP '+codigo);
  return r;
}
function json(url,body,method='post') {
  const op=body ? {method,contentType:'application/json',payload:JSON.stringify(body)} : {};
  return JSON.parse(llamar(url,op).getContentText());
}
function validarTiempo() {
  if(Date.now()>fin) throw Error('Tiempo preventivo agotado');
}
function reservar(n) {
  validarTiempo();
  if(lecturas+n>LIMITE) throw Error('Límite preventivo de lecturas');
  lecturas+=n;
  props.setProperty('lecturas',String(lecturas));
}
function listar(ruta,procesar) {
  let token='';
  do {
    const n=Math.min(100,LIMITE-lecturas);
    if(n<1) throw Error('Límite preventivo de lecturas');
    reservar(n);
    const pagina=json(FIRE+'/'+ruta+'?pageSize='+n+'&readTime='+encodeURIComponent(instante)+
      (token?'&pageToken='+encodeURIComponent(token):''));
    const docs=pagina.documents||[];
    lecturas-=n-Math.max(1,docs.length);
    props.setProperty('lecturas',String(lecturas));
    for(const doc of docs) procesar(doc.name.split('/').pop(),doc.fields||{});
    token=pagina.nextPageToken;
  } while(token);
}
function registros(ruta) {
  const filas=[];
  listar(ruta,(id,f)=>{
    if(f.borrado?.booleanValue===true) return;
    const dato=JSON.parse(f.d?.stringValue);
    if(!dato || typeof dato!=='object'||Array.isArray(dato)) throw Error('Registro inválido');
    filas.push({...dato,id});
  });
  return filas;
}
function sucursal(sid) {
  const ruta=sid==='shagun'?'':'sucursales/'+sid+'/';
  reservar(1);
  const [stock]=json(FIRE+':batchGet',{documents:[BASE+'/config/tintas_'+sid],readTime:instante});
  const inventario=stock.missing?null:JSON.parse(stock.found.fields.registro.stringValue);
  return {inventario,formato:'relma-central-1',sucursalId:sid,fecha:instante,
    fc_clientes:registros(ruta+'clientes'),fc_formulas_propias:registros(ruta+'formulasPropias'),
    fc_formulas_agregadas:registros(ruta+'catalogoAgregado'),fc_hist_prep:registros(ruta+'historial')};
}
function globales(config) {
  reservar(1);
  const [p]=json(FIRE+':batchGet',{documents:[BASE+'/config/preciosTintas'],readTime:instante});
  const preciosTintas=p.missing?null:JSON.parse(p.found.fields.registro.stringValue);
  const traspasos=[];
  listar('traspasos',(id,campos)=>traspasos.push({id,campos}));
  const trozos=[], datos={formato:'relma-global-1',fecha:instante,preciosTintas,traspasos,
    etiquetasFirestore:config.etiquetas||null,sucursalesFirestore:config.sucursales||null,
    compartidas:registros('formulasCompartidas')};
  let meta;
  listar('catalogo',(id,f)=>{
    if(id==='meta') meta=f;
    if(id==='equivalencias') datos.fc_equivalencias=JSON.parse(f.d.stringValue);
    if(/^c\d+$/.test(id)) trozos.push([Number(id.slice(1)),JSON.parse(f.d.stringValue)]);
  });
  if(meta || trozos.length) {
    trozos.sort((a,b)=>a[0]-b[0]);
    if(trozos.length!==Number(meta?.chunks?.integerValue) || trozos.some(([i,v],j)=>i!==j||!Array.isArray(v)))
      throw Error('Catálogo incompleto');
    datos.fc_conv_db=trozos.flatMap(t=>t[1]);
    if(datos.fc_conv_db.length!==Number(meta.total?.integerValue)) throw Error('Total de catálogo incorrecto');
  }
  return datos;
}
function carpeta(padre,nombre) {
  const mimeType='application/vnd.google-apps.folder';
  const q="trashed = false and mimeType = '"+mimeType+"' and name = '"+nombre+"' and '"+padre+"' in parents";
  const r=json(DRIVE+'?fields=files(id,shared),nextPageToken&q='+encodeURIComponent(q));
  if(r.nextPageToken || r.files.length>1 || r.files[0]?.shared) throw Error('Carpeta compartida o duplicada');
  const id=r.files[0]?.id||json(DRIVE+'?fields=id',{name:nombre,mimeType,parents:[padre]}).id;
  if(!id) throw Error('Carpeta sin confirmar');
  return id;
}
function huella(bytes) {
  return Array.from(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,bytes))
    .map(n=>(n&255).toString(16).padStart(2,'0')).join('');
}
function guardar(raiz,clave,datos) {
  validarTiempo();
  const dir=carpeta(raiz,clave);
  const name='RELMA_'+clave+'_'+instante.replace(/[:.]/g,'-')+'.json.gz';
  const texto=JSON.stringify(datos);
  if(texto.length>18000000) throw Error('Tamaño preventivo agotado');
  const b=Utilities.gzip(Utilities.newBlob(texto,'application/json','datos.json'),name);
  const bytes=b.getBytes();
  if(bytes.length>4500000) throw Error('Copia comprimida demasiado grande');
  const sha=huella(bytes);
  const limite='relma_'+Utilities.getUuid();
  const meta=JSON.stringify({name,parents:[dir],mimeType:'application/gzip',appProperties:{relma:props.getProperty('origen')}});
  const inicio='--'+limite+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+meta+
    '\r\n--'+limite+'\r\nContent-Type: application/gzip\r\n\r\n';
  const payload=Array.from(Utilities.newBlob(inicio).getBytes()).concat(Array.from(bytes),Array.from(Utilities.newBlob('\r\n--'+limite+'--\r\n').getBytes()));
  const r=llamar('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id',
    {method:'post',contentType:'multipart/related; boundary='+limite,payload});
  const {id}=JSON.parse(r.getContentText());
  if(!id || huella(llamar(DRIVE+'/'+id+'?alt=media').getContent())!==sha)
    throw Error('Drive no confirmó el contenido');
  return {id,sha,fecha:instante,bytes:bytes.length};
}
function activarLimpieza(){PropertiesService.getScriptProperties().setProperty('limpiar','1');}
function desactivarLimpieza(){PropertiesService.getScriptProperties().setProperty('limpiar','0');}
function limpiarCopias(dir,clave,copias){
  validarTiempo();
  const origen=props.getProperty('origen');
  if(!/^[a-z0-9-]+$/i.test(origen)) return;
  const q="'"+dir+"' in parents and trashed=false and appProperties has { key='relma' and value='"+origen+"' }";
  const r=json(DRIVE+'?fields=files(id,name,createdTime,shared,ownedByMe)&pageSize=100&orderBy=createdTime%20desc&q='+encodeURIComponent(q));
  for(const f of r.files.slice(14)){
    if(!f.ownedByMe||f.shared||!f.name.startsWith('RELMA_'+clave+'_')||!f.name.endsWith('.json.gz')) continue;
    if(copias.some(c=>c.id===f.id)||!(Date.parse(f.createdTime)<Date.now()-30*86400000)) continue;
    validarTiempo();
    json(DRIVE+'/'+encodeURIComponent(f.id)+'?fields=id,trashed',{trashed:true},'patch');
  }
}
function respaldar() {
  const lock=LockService.getScriptLock();
  if(!lock.tryLock(1000)) throw Error('Ya hay un respaldo en curso');
  try {
    fin=Date.now()+255000;
    props=PropertiesService.getScriptProperties();
    const dia=Utilities.formatDate(new Date(),'America/Los_Angeles','yyyy-MM-dd');
    if(props.getProperty('dia')!==dia) props.setProperties({dia,lecturas:'0'});
    lecturas=Number(props.getProperty('lecturas')||0);
    reservar(2);
    const docs=json(FIRE+':batchGet',{documents:[BASE+'/config/general',BASE+'/'+ESTADO]});
    const documento=r=>docs.find(d=>(d.found?.name||d.missing)===BASE+'/'+r);
    const general=documento('config/general'), estado=documento(ESTADO);
    instante=general.readTime;
    if(!instante || !estado) throw Error('Sin fecha de lectura');
    const config=general.found?.fields||{};
    const lista=config.sucursales?.arrayValue?.values;
    const ids=lista?.length?lista.map(v=>v.mapValue.fields.id.stringValue):INICIALES;
    if(ids.some(id=>!id || !/^[a-z0-9_-]+$/.test(id)) || new Set(ids).size!==ids.length)
      throw Error('Identificadores de sucursal no válidos');
    const origen=props.getProperty('origen')||Utilities.getUuid();
    const anterior=JSON.parse(estado.found?.fields?.resumen?.stringValue||'{}');
    if(anterior.origen && anterior.origen!==origen) throw Error('Ya existe otro servicio central');
    props.setProperty('origen',origen);
    const raiz=carpeta('root','fc-formularios');
    const grupos=anterior.grupos||{};
    const claves=ids.map(id=>'suc-'+id).concat('general');
    claves.sort((a,b)=>(Date.parse(grupos[a]?.copias?.[0]?.fecha)||0)-(Date.parse(grupos[b]?.copias?.[0]?.fecha)||0));
    let completo=true;
    for(const clave of claves) {
      const copias=grupos[clave]?.copias||[];
      try {
        validarTiempo();
        const datos=clave==='general'?globales(config):sucursal(clave.slice(4));
        const nueva=guardar(raiz,clave,datos);
        grupos[clave]={copias:[nueva,...copias].slice(0,14)};
      } catch(e) {
        completo=false;
        const mensaje=/^(Drive HTTP|Firestore HTTP|Tiempo preventivo|Límite preventivo|Tamaño preventivo|Copia comprimida|Catálogo incompleto|Carpeta compartida)/.test(e.message)?e.message:'Copia sin verificar';
        grupos[clave]={copias,error:mensaje};
        console.warn(clave+' · '+mensaje);
      }
    }
    const condicion=estado.found?'updateTime='+encodeURIComponent(estado.found.updateTime):'exists=false';
    const resumen=JSON.stringify({origen,fecha:instante,grupos,lecturas});
    json(FIRE+'/'+ESTADO+'?currentDocument.'+condicion,{fields:{resumen:{stringValue:resumen}}},'patch');
    // Solo el índice de la tienda. Sin nombres de clientes, rutas, enlaces ni datos de Drive.
    for(const sid of ids){
      try {
        validarTiempo();
        const grupo=grupos['suc-'+sid];
        const vista={fecha:instante,pendiente:!!grupo.error,
          copias:grupo.copias.map(({fecha,bytes})=>({fecha,bytes}))};
        json(FIRE+'/respaldosSucursal/'+sid,{fields:{resumen:{stringValue:JSON.stringify(vista)}}},'patch');
      } catch(e) {
        completo=false;
        console.warn('Índice pendiente · '+sid);
      }
    }
    if(completo&&props.getProperty('limpiar')==='1'){
      for(const clave of claves){
        try{limpiarCopias(carpeta(raiz,clave),clave,grupos[clave].copias);}
        catch(e){console.warn('Limpieza pendiente · '+clave);}
      }
    }
    return completo;
  } finally {lock.releaseLock();}
}
