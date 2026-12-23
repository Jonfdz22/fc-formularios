const equipoEl = id=>document.getElementById(id);
const claveTeclas = ()=> 'teclas:'+FC_AUTH.user?.uid;
const claveSalida = ()=> 'salida:'+sucursalTrabajo();
const sistema = 'sistema';
function nombreSalida(id) {
  return id===sistema ? 'Sistema · Brother, otras o PDF' : id?.slice(5) || 'Sin predeterminada';
}
function cargarEquipo() {
  equipoEl("compartirEq").hidden=!esAdminActual();
  equipoEl('teclasMovil').hidden=true;
  const lista=leerJSONSeguro(claveTeclas(),[]);
  document.querySelectorAll('#opTeclas input').forEach(el=>el.checked=lista.includes(el.value));
  dibujarTeclas(null);
  equipoEl('miSalida').textContent='Predeterminada · '+nombreSalida(localStorage.getItem(claveSalida()));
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

function detectarSalida() {
  const lista=equipoEl('listaSalida');
  lista.replaceChildren(new Option('Elige un destino',''));
  try {
    const disponibles=dymo.label.framework.getPrinters();
    for (const p of Array.from(disponibles)) {
      if (p.name && p.isConnected!==false && p.isConnected!=='False' && (!p.printerType || p.printerType==='LabelWriterPrinter'))
        lista.add(new Option(p.name,'dymo:'+p.name));
    }
  } catch {}
  lista.add(new Option(nombreSalida(sistema),sistema));
  const pred=localStorage.getItem(claveSalida());
  const encontrada=Array.from(lista.options).some(o=>o.value===pred);
  equipoEl('avisoSalida').textContent=pred && !encontrada ?
    'No se encontró '+nombreSalida(pred)+'. Selecciona otra impresora o cancela.' :
    'Predeterminada · '+nombreSalida(pred);
  if (encontrada) lista.value=pred;
  return encontrada ? pred : null;
}
async function elegirSalida(forzar=false, configurar=false, ticket='') {
  const dialogo=equipoEl('elegirSalida');
  if (dialogo.open) throw Error('Hay una selección de impresora pendiente.');
  const sesion=contextoSeguro();
  const pred=detectarSalida();
  if (pred && !forzar) return pred;
  equipoEl('recordarSalida').hidden=configurar || !puedeAjustar('impresora');
  equipoEl('fijarSalida').checked=false;
  equipoEl('usarSalida').textContent=configurar?'Guardar':'Continuar';
  dialogo.querySelector('h3').textContent='Elegir impresora '+ticket;
  dialogo.returnValue='';
  const cerrado=new Promise(resolve=>dialogo.addEventListener('close',resolve,{once:true}));
  dialogo.showModal();
  await cerrado;
  const id=equipoEl('listaSalida').value;
  if (dialogo.returnValue!=='usar' || !id || contextoSeguro()!==sesion) throw Error('Selección cancelada.');
  if ((configurar || equipoEl('fijarSalida').checked) && puedeAjustar('impresora')) {
    localStorage.setItem(claveSalida(),id);
    equipoEl('miSalida').textContent='Predeterminada · '+nombreSalida(id);
  }
  return id;
}
async function ajustarSalida() {
  if (!puedeAjustar('impresora')) return;
  try { await elegirSalida(true,true); } catch(e) { mostrarToast(e.message); }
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
