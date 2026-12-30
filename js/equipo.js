const equipoEl = id=>document.getElementById(id);
const claveTeclas = ()=> 'teclas:'+FC_AUTH.user?.uid;
const claveSalida = ()=> 'salida:'+sucursalTrabajo();
const claveReporte=()=> 'reportes:'+sucursalTrabajo();
const salidaReporte=()=>leerDestino(claveReporte()) || 'sistema';
const sistema = 'sistema';
// Ningún fallo al guardar una preferencia debe cancelar un trabajo de impresión.
const destinosAlternos=new Map();
const lecturasDestino=new Map();
function destinoLocal(clave) {
  try { return localStorage.getItem(clave); } catch { return null; }
}
function leerDestino(clave) {
  return destinosAlternos.get(clave) || destinoLocal(clave);
}
function recuperarDestino(clave) {
  if (leerDestino(clave)) return Promise.resolve();
  if (!lecturasDestino.has(clave)) {
    const lectura=idbGet('impresora:'+clave).then(id=>{
      if (!leerDestino(clave) && typeof id==='string' && /^(sistema$|dymo:.|qz:.)/.test(id))
        destinosAlternos.set(clave,id);
    }).catch(e=>console.warn('Preferencia de impresión no disponible',e));
    lecturasDestino.set(clave,lectura);
  }
  return lecturasDestino.get(clave);
}
function guardarDestino(clave,id) {
  const anterior=destinoLocal(clave);
  try {
    localStorage.setItem(clave,id);
    destinosAlternos.delete(clave);
    return;
  } catch {
    destinosAlternos.set(clave,id);
  }
  const k='impresora:'+clave;
  idbSet(k,id).then(()=>idbGet(k)).then(copia=>{
    if (destinosAlternos.get(clave)!==id) return;
    if (copia!==id) throw Error('Sin espacio para la impresora');
    // Si la nueva selección era más larga, retira solo la preferencia obsoleta.
    if (anterior && destinoLocal(clave)===anterior) localStorage.removeItem(clave);
  }).catch(()=>{
    if (destinosAlternos.get(clave)===id && typeof mostrarToast==='function')
      mostrarToast('Impresora disponible en esta sesión. No se pudo guardar para la próxima.');
  });
}
function nombreSalida(id) {
  if (id?.startsWith('qz:')) return id.slice(3)+' · QZ Tray';
  return id===sistema ? 'Sistema · Brother, otras o PDF' : id?.slice(5) || 'Sin predeterminada';
}
function cargarEquipo() {
  equipoEl("compartirEq").hidden=!esAdminActual();
  equipoEl('teclasMovil').hidden=true;
  const lista=leerJSONSeguro(claveTeclas(),[]);
  document.querySelectorAll('#opTeclas input').forEach(el=>el.checked=lista.includes(el.value));
  dibujarTeclas(null);
  const clave=claveSalida();
  Promise.all([recuperarDestino(clave),recuperarDestino(claveReporte())]).then(()=>{
    if (clave!==claveSalida()) return;
    mostrarSalida(leerDestino(clave));
    equipoEl('miReporte').textContent=nombreSalida(salidaReporte());
  });
  equipoEl('miReporte').textContent=nombreSalida(salidaReporte());
  mostrarSalida(leerDestino(clave));
  if (FC_AUTH.perfil?.estado==='activo' && !esMovil() && !leerDestino(clave) && !sondeos.has(clave)) {
    sondeos.add(clave);
    setTimeout(async()=>{
      await recuperarDestino(clave);
      if (clave===claveSalida() && FC_AUTH.perfil?.estado==='activo' &&
          !leerDestino(clave) && !equipoEl('elegirSalida').open)
        detectarUnicaDymo(impresorasDymo());
    },800);
  }
}
equipoEl('opTeclas').onchange=()=>{
  const opciones=Array.from(document.querySelectorAll('#opTeclas input:checked'),el=>el.value);
  try { localStorage.setItem(claveTeclas(),JSON.stringify(opciones)); }
  catch { alert('No se pudo guardar la preferencia en este dispositivo.'); }
  cargarEquipo();
};
function dibujarTeclas(input) {
  const panel=equipoEl(input?'teclasMovil':'ejemploTeclas');
  panel.replaceChildren();
  const activo=valor=>document.querySelector('#opTeclas input[value="'+valor+'"]').checked;
  const cantidad=!input || input.matches('#mezcladorCantidad,.fp-tinta-cant,#ajusteTintes');
  const teclas=activo('numeros')?[...'1234567890']:[];
  if ((!input || !cantidad) && activo('codigos')) teclas.unshift('SW');
  function fila(valores) {
    if (!valores.length) return;
    const grupo=document.createElement('div');
    for (const valor of valores) {
      const b=document.createElement('button');
      b.type='button'; b.textContent=valor;
      b.disabled=!input;
      b.onpointerdown=e=>e.preventDefault();
      b.onmousedown=e=>e.preventDefault();
      b.onclick=()=>{
        if (document.activeElement!==input || input.readOnly) return;
        const nuevo=input.value.length+valor.length-(input.selectionEnd-input.selectionStart);
        if (input.maxLength>=0 && nuevo>input.maxLength) return;
        input.setRangeText(valor,input.selectionStart,input.selectionEnd,'end');
        input.dispatchEvent(new Event('input',{bubbles:true}));
      };
      grupo.append(b);
    }
    panel.append(grupo);
  }
  fila(teclas);
  if (cantidad && activo('fracciones')) fila(['/32','/64','/128','+','oz','ml']);
  panel.hidden=!panel.childElementCount;
}
function ubicarTeclas() {
  const v=window.visualViewport;
  if (v) equipoEl('teclasMovil').style.bottom=Math.max(0,innerHeight-v.height-v.offsetTop)+'px';
}
document.addEventListener('focusin',e=>{
  const el=e.target;
  const panel=equipoEl('teclasMovil');
  panel.hidden=true;
  if (!esMovil() || el.readOnly || !el.matches('#emeraldBuscar,#prepBuscar,#histBuscar,#inputBuscarSW,#consultaGeneral,#mezcladorTinta,#mezcladorCantidad,#mezcladorCodigoColor,#fpCodigo,#convCodigo,#buscarRescate,.comp-codigo,.fp-tinta-cant,.fp-tinta-nombre,#ajusteTintes')) return;
  dibujarTeclas(el);
  ubicarTeclas();
});
document.addEventListener('focusout',()=>equipoEl('teclasMovil').hidden=true);
window.visualViewport?.addEventListener('resize',ubicarTeclas);
window.visualViewport?.addEventListener('scroll',ubicarTeclas);

const sondeos=new Set();
function mostrarSalida(id) {
  equipoEl('miSalida').textContent='Predeterminada · '+nombreSalida(id);
}
function impresorasDymo() {
  const todas=new Set(), conectadas=new Set();
  try {
    for (const p of Array.from(dymo.label.framework.getPrinters())) {
      if (!p.name || (p.printerType && p.printerType!=='LabelWriterPrinter')) continue;
      const id='dymo:'+p.name;
      todas.add(id);
      if (String(p.isConnected).toLowerCase()!=='false') conectadas.add(id);
    }
  } catch { return {todas:new Set(),conectadas:new Set()}; }
  return {todas,conectadas};
}
function guardarSalida(id) {
  guardarDestino(claveSalida(),id);
  mostrarSalida(id);
  return id;
}
function detectarUnicaDymo({todas,conectadas}) {
  if (todas.size===1 && conectadas.size===1 && !leerDestino(claveSalida()))
    return guardarSalida([...conectadas][0]);
}
function salidaImpresion() {
  const pred=leerDestino(claveSalida());
  if (pred===sistema || pred?.startsWith('qz:')) return pred;
  const equipos=impresorasDymo();
  if (pred) {
    if (equipos.conectadas.has(pred)) return pred;
    throw Error('No se encontró '+nombreSalida(pred)+'. Revisa la conexión y DYMO Connect. Si cambiaste de equipo, entra en Configuración → Impresoras.');
  }
  const unica=detectarUnicaDymo(equipos);
  if (unica) return unica;
  throw Error('Configura una impresora para esta PC y sucursal en Configuración → Impresoras.');
}
function detectarSalida(reporte=false) {
  const lista=equipoEl('listaSalida');
  lista.replaceChildren(new Option('Elige un destino',''));
  const conectadas=reporte ? new Set() : impresorasDymo().conectadas;
  for (const id of conectadas) lista.add(new Option(nombreSalida(id),id));
  lista.add(new Option(nombreSalida(sistema),sistema));
  const pred=reporte ? salidaReporte() : leerDestino(claveSalida());
  if (pred?.startsWith('qz:')) {
    lista.add(new Option(nombreSalida(pred),pred));
    conectadas.add(pred);
  }
  const encontrada=pred===sistema || conectadas.has(pred);
  equipoEl('avisoSalida').textContent=pred && !encontrada ?
    'No se encontró '+nombreSalida(pred)+'. Puedes volver a detectar o guardar otra impresora.' :
    'Predeterminada · '+nombreSalida(pred);
  if (encontrada) lista.value=pred;
  else if (!pred && conectadas.size===1) lista.value=[...conectadas][0];
}
async function configurarSalida(reporte) {
  const dialogo=equipoEl('elegirSalida');
  if (dialogo.open || !puedeAjustar('impresora')) return;
  const sesion=contextoSeguro();
  const clave=claveSalida();
  await recuperarDestino(reporte ? claveReporte() : clave);
  if (dialogo.open || sesion!==contextoSeguro() || !puedeAjustar('impresora')) return;
  dialogo.querySelector('h3').textContent=reporte?'Impresora de reportes':'Impresora de etiquetas';
  equipoEl('volverDymo').hidden=reporte;
  detectarSalida(reporte);
  dialogo.returnValue='';
  const cerrado=new Promise(resolve=>dialogo.addEventListener('close',resolve,{once:true}));
  dialogo.showModal();
  await cerrado;
  const id=equipoEl('listaSalida').value;
  if (dialogo.returnValue!=='usar' || !id || contextoSeguro()!==sesion ||
      clave!==claveSalida() || !puedeAjustar('impresora')) return;
  if (reporte) {
    guardarDestino(claveReporte(),id);
    equipoEl('miReporte').textContent=nombreSalida(id);
  } else guardarSalida(id);
  mostrarToast('Impresora guardada · '+nombreSalida(id));
}
async function ajustarSalida(reporte=false) {
  if (!puedeAjustar('impresora')) return;
  try { await configurarSalida(reporte); } catch(e) { mostrarToast(e.message); }
}

// Un documento aislado evita sustituir la vista previa de otro ticket al recibir pedidos.
async function salidaSistema(etq,cantidad,cfg) {
  const canvas=document.createElement('canvas');
  await etqDibujar(canvas,etqDatos(etq),cfg || _etqCompletar({diseno:'A'}));
  const frame=document.createElement('iframe');
  frame.style.cssText='position:fixed;width:1px;height:1px;bottom:0;left:0;border:0';
  document.body.append(frame);
  try {
    const doc=frame.contentDocument;
    doc.title='Etiqueta '+etq.contador;
    const style=doc.createElement('style');
    style.textContent='@page{size:101.6mm 58.67mm;margin:0}body{margin:0}canvas{display:block;width:100%;height:auto;break-after:page}canvas:last-child{break-after:auto}';
    doc.head.append(style);
    for(let i=0;i<cantidad;i++){
      const pagina=canvas.cloneNode();
      pagina.getContext('2d').drawImage(canvas,0,0);
      doc.body.append(pagina);
    }
    frame.contentWindow.focus();
    frame.contentWindow.print();
    if (!confirm('¿Confirmas la salida de '+cantidad+' etiqueta(s) del ticket '+etq.contador+'? Si cancelaste o solo guardaste un PDF, pulsa Cancelar para no registrar la impresión.'))
      throw Error('Salida sin confirmar. Revisa el resultado antes de repetir.');
  } finally {frame.remove();}
}

async function probarSalida(boton) {
  if (!puedeAjustar('impresora') || esMovil()) return mostrarToast('Prueba desde la PC con permiso de impresora.');
  const sesion=contextoSeguro();
  boton.disabled=true;
  try {
    await recuperarDestino(claveSalida());
    const destino=salidaImpresion();
    if (!confirm('¿Enviar una etiqueta de prueba a '+nombreSalida(destino)+' sin registrar una venta?')) return;
    await etqEsperarConfig();
    if (sesion!==contextoSeguro() || !puedeAjustar('impresora') || salidaImpresion()!==destino)
      throw Error('Cambió la sesión o la impresora.');
    await _imprimirEnDymo({...ETQ_MUESTRA,contador:'PRUEBA',nombre:'PRUEBA DE IMPRESIÓN',codigo:'TEST',cliente:'',comentarios:'',imprimirFormula:false,formula:'',timestamp:Date.now()},1,etqDisenoNuevo());
    if (sesion===contextoSeguro()) mostrarToast('Prueba enviada. Verifica la etiqueta física.');
  } catch(e) { alert(e.message); }
  finally { boton.disabled=false; }
}

let conexionQZ;
async function impresorasQZ() {
  if (!conexionQZ) conexionQZ=(async()=>{
    if (!window.qz) await _estCargarScript('js/vendor/qz-tray.js?v=230');
    if (!qz.websocket.isActive()) await qz.websocket.connect({retries:0});
  })().finally(()=>{conexionQZ=null;});
  try {
    await conexionQZ;
    return await qz.printers.find();
  } catch {
    throw Error('Abre QZ Tray en esta PC y autoriza la conexión. Se conserva tu impresora guardada.');
  }
}

async function buscarQZ(boton) {
  const sesion=contextoSeguro(), dialogo=equipoEl('elegirSalida');
  const aviso=equipoEl('avisoSalida'), lista=equipoEl('listaSalida');
  const reporte=equipoEl('volverDymo').hidden;
  if (!puedeAjustar('impresora')) return;
  boton.disabled=true;
  aviso.textContent='Buscando impresoras en esta PC…';
  try {
    const nombres=await impresorasQZ();
    if (!dialogo.open || sesion!==contextoSeguro() || reporte!==equipoEl('volverDymo').hidden) return;
    const previa=lista.value;
    for (const opcion of Array.from(lista.options)) if (opcion.value.startsWith('qz:')) opcion.remove();
    for (const nombre of nombres) lista.add(new Option(nombre+' · QZ Tray','qz:'+nombre));
    lista.value=previa;
    aviso.textContent=nombres.length?'Elige la impresora de '+(reporte?'reportes.':'etiquetas.'):'No hay impresoras instaladas en el sistema.';
  } catch(e) { aviso.textContent=e.message; }
  finally { boton.disabled=false; }
}

async function imprimirQZ(destino,sesion,formato,data,copias=1,permiso='exportar') {
  const nombre=destino.slice(3);
  const disponibles=await impresorasQZ();
  if (!nombre || !disponibles.includes(nombre)) throw Error('No se encontró '+nombre+'. Revisa la conexión y el controlador.');
  const reporte=formato==='pdf';
  if (sesion!==contextoSeguro() || (reporte && !puedeAjustar(permiso)) ||
      destino!==(reporte?salidaReporte():salidaImpresion())) throw Error('Cambió la sesión o el destino de impresión.');
  const opciones={copies:copias,scaleContent:true,jobName:reporte?'Reporte RELMA':'Etiqueta RELMA'};
  if (reporte) Object.assign(opciones,{units:'in',size:{width:8.5,height:11}});
  else Object.assign(opciones,{orientation:'landscape',margins:0});
  await qz.print(qz.configs.create(nombre,opciones),[{type:'pixel',format:formato,flavor:'base64',data}]);
}

async function imprimirReporte(doc,destino,sesion,permiso='exportar') {
  if (destino.startsWith('qz:'))
    return imprimirQZ(destino,sesion,'pdf',doc.output('datauristring').split(',')[1],1,permiso);
  if (destino!==sistema || sesion!==contextoSeguro() || destino!==salidaReporte() || !puedeAjustar(permiso))
    throw Error('Revisa la sesión y la impresora de reportes.');
  const visor=document.createElement('iframe');
  const url=URL.createObjectURL(doc.output('blob'));
  visor.style.cssText='position:fixed;bottom:0;right:0;width:1px;height:1px;border:0';
  const limpiar=()=>{visor.remove();URL.revokeObjectURL(url);};
  await new Promise((ok,fallo)=>{
    const timer=setTimeout(()=>{limpiar();fallo(Error('Descarga el PDF para imprimirlo desde tu visor.'));},15000);
    visor.onload=()=>{
      clearTimeout(timer);
      try {
        if (sesion!==contextoSeguro() || !puedeAjustar(permiso) || salidaReporte()!==destino)
          throw Error('Cambió la sesión o el destino.');
        visor.contentWindow.focus();
        visor.contentWindow.print();
        setTimeout(limpiar,90000);
        ok();
      } catch(e) { limpiar(); fallo(e); }
    };
    visor.src=url;
    document.body.append(visor);
  });
}

async function probarReporte(boton) {
  const sesion=contextoSeguro();
  await recuperarDestino(claveReporte());
  const destino=salidaReporte();
  if (!puedeAjustar('impresora') || !confirm('¿Imprimir una hoja de prueba en '+nombreSalida(destino)+'?')) return;
  boton.disabled=true;
  try {
    await _estLibPDF();
    const doc=new jspdf.jsPDF({unit:'pt',format:'letter'});
    doc.text('RELMA · Prueba de reportes',50,60);
    doc.text('Papel carta · '+nombreSalida(destino),50,95);
    await vistaInforme({doc,destino,sesion,imprimir:true,permiso:'impresora',nombre:'Prueba de reportes.pdf'});
  } catch(e) { alert(e.message); }
  finally { boton.disabled=false; }
}
