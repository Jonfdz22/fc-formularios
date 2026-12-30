// Datos de trabajo locales por cuenta y sucursal.
const campoProd = id => document.getElementById(id);
function listaLocal(tipo) {
  if (!claveMezcla) return [];
  return almacenMezcla[tipo].slice();
}
async function escribirLista(tipo, lista) {
  const almacen=almacenMezcla;
  if (!claveMezcla || almacen.bloqueado || almacen.sincronizando) {
    alert('Espera a que termine la sincronización y vuelve a intentarlo.');
    return false;
  }
  almacen.bloqueado=true;
  try {
    await guardarTrabajoIDB(almacen,{[tipo]:lista});
    return almacen===almacenMezcla;
  } catch {
    alert('No se pudo guardar. Revisa el espacio disponible.');
    return false;
  } finally {
    almacen.bloqueado=false;
    if(almacen===almacenMezcla) programarTrabajo();
  }
}

function idFavorita(f) {
  return JSON.stringify([!!f.esPropia, f.id || [f.codigo,f.nombre,f.marca,f.base_color,f.tipo_pintura || f.linea,f.producto,f.cliente]]);
}
function textoFavorita(f) {
  return listaLocal('favoritas').includes(idFavorita(f)) ? '★ Quitar favorita' : '☆ Favorita';
}
async function alternarFavorita(i, btn) {
  const f = window.busquedaActual[i];
  if (!f || !_tabPermitida('tab-prep')) return;
  const ids = new Set(listaLocal('favoritas'));
  const id = idFavorita(f);
  if (!ids.delete(id)) ids.add(id);
  if (!await escribirLista('favoritas', [...ids])) return;
  btn.textContent = textoFavorita(f);
  if (campoProd('prepFiltroOrigen').value === 'FAVORITAS') buscarParaPreparar();
}

async function pausarMezcla(indice = -1) {
  if (!_tabPermitida('tab-igualar') || !claveMezcla) return;
  const almacen = almacenMezcla;
  if (!almacen || almacen.bloqueado) return;
  if (almacen.sincronizando) return alert("Actualizando pausas. Intenta de nuevo en un momento.");
  const lista = listaLocal('pausas');
  const actual = capturaMezcla();
  const c = actual.campos;
  const activa = actual.pasos.length || Object.keys(actual.tintas).length ||
    c.mezcladorCliente || c.mezcladorProducto || c.mezcladorNotas ||
    c.mezcladorNombreColor || c.mezcladorCodigoColor || c.mezcladorBase !== 'EXTRA WHITE' ||
    c.mezcladorTamano !== 'LITRO' || c.tonoMeta !== '#ffffff' || c.tonoReal !== '#ffffff';
  if (indice < 0 && !activa) return alert('Agrega datos a la igualación antes de pausarla.');
  const siguiente = lista[indice];
  if (indice >= 0 && !siguiente) return;
  if (activa) lista.push({...actual, id:crypto.randomUUID(), fecha:new Date().toLocaleString('es-MX')});
  if (siguiente) lista.splice(indice,1);
  almacen.bloqueado = true;
  campoProd('tab-igualar').inert = true;
  try {
    await guardarTrabajoIDB(almacen,{activa:siguiente || {}, pausas:lista});
  } catch {
    if (almacen===almacenMezcla) campoProd('avisoMezcla').textContent =
      'No se pudo cambiar de mezcla. Conservamos la actual en pantalla. Libera espacio sin borrar los datos de la app y vuelve a intentar.';
    return;
  } finally {
    almacen.bloqueado = false;
    if (almacen===almacenMezcla) campoProd('tab-igualar').inert = false;
  }
  if (almacen !== almacenMezcla) return;
  campoProd('avisoMezcla').textContent = '';
  programarTrabajo();
  cargarMezclaActiva();
}

function claveLimite() {
  const producto = campoProd('mezcladorProducto').value.trim().toUpperCase();
  const base = campoProd('mezcladorBase').value.trim().toUpperCase();
  const litros = leerTamanoIgualacion()?.litros;
  if (producto && base && litros) return 'fc_limite:' + JSON.stringify([sucursalDestino(),producto,base,litros]);
}
function definirLimite() {
  if (!esAdminActual()) return;
  const key = claveLimite();
  if (!key) return alert('Selecciona producto, base y tamaño.');
  const txt = prompt('Límite de tinta en ml según la ficha técnica para este producto, base y tamaño. Solo en este dispositivo. Deja vacío para quitarlo.', localStorage.getItem(key) || '');
  if (txt === null) return;
  const n = Number(txt.replace(',','.'));
  if (!txt.trim()) localStorage.removeItem(key);
  else if (Number.isFinite(n) && n > 0) localStorage.setItem(key,String(n));
  else return alert('Escribe una cantidad positiva en ml.');
  actualizarProduccion();
}
function actualizarProduccion() {
  campoProd('opcionesRescate').replaceChildren();
  const panel = campoProd('pausadas');
  panel.replaceChildren();
  if (!claveMezcla) return;
  listaLocal('pausas').forEach(({campos,fecha},i) => {
    const btn = document.createElement('button');
    btn.className = 'btn secundario';
    btn.textContent = 'Retomar · ' + (campos.mezcladorNombreColor || campos.mezcladorCodigoColor || campos.mezcladorProducto || 'Mezcla') + ' · ' + fecha;
    btn.onclick = () => pausarMezcla(i);
    panel.append(btn);
  });
  campoProd('definirCapacidad').hidden = !esAdminActual();
  pintarCapacidad();
  const lab = id => rgbLab(campoProd(id).value);
  campoProd('distancia').textContent = ' ΔE00 ' + deltaE00(lab('tonoMeta'), lab('tonoReal')).toFixed(2);
}

function resumenAcumulado(h, ajustes) {
  if (!ajustes.length) return '';
  const revisar = '<p>Fórmula final pendiente de revisión. Verifica las dosis y los envases de cada ajuste.</p>';
  const suma = acumularTicket(h,ajustes);
  if (!suma) return revisar;
  const lineas = [...suma].map(([t,n])=>safe(t)+' = '+formatearOZExacto(n));
  return '<section class="total-tintes"><b>Fórmula final acumulada · aprox. a 1/512</b><pre>'+lineas.join('\n')+'</pre></section>';
}
function acumularTicket(h,ajustes) {
  const suma = new Map();
  for (const r of [h,...ajustes]) {
    if (Number(r.cantidad ?? 1) !== 1) return null;
    for (const linea of String(r.formula || '').trim().replace(/\|$/,'').split(/[|\n]/)) {
      const m = /^([^=]+)=([^=]+)$/.exec(linea);
      if (!m || !m[1].trim() || /[<>]/.test(m[1])) return null;
      const nombre = m[1].trim().toUpperCase();
      const partes = m[2].replace(/\s*\(~[0-9.]+ (?:mL|LT)\)\s*$/, "").split('+');
      for (const parte of partes) {
        if (!/(?:\/(?:32|64|128|256|512)|hoz|oz|onzas?|ml|cc|lt|litros?)\s*$/i.test(parte)) return null;
        const n = parsearCantidadA128(parte);
        if (!(n > 0) || !Number.isFinite(n)) return null;
        suma.set(nombre,(suma.get(nombre) || 0) + n);
      }
    }
  }
  return suma;
}

async function repetirTicket(i, boton) {
  const h = window.HISTORIAL_PREP[i];
  const sesion = claveMezcla;
  const permitido = () => sesion && sesion === claveMezcla && _tabPermitida('tab-hist') && _tabPermitida('tab-prep') && window.HISTORIAL_PREP[i] === h;
  if (!permitido() || !h?.formula || (h.tipo && !["preparacion","igualacion"].includes(h.tipo))) return;
  if (!confirm(['¿Crear otro folio con la fórmula original, sin ajustes ni comentarios?',h.codigo+' '+h.nombre,h.producto+' · '+h.base+' · '+h.tamano,h.cliente,h.formula].join('\n'))) return;
  boton.disabled = true;
  try {
    const usuario = await obtenerOperador();
    if (!usuario || !permitido()) return;
    const contador = await siguienteFolio();
    if (!contador || !permitido()) return;
    const ahora = new Date();
    reimprimirDesdeHistorial(i, {
      contador, usuario, timestamp:ahora.getTime(), esReimpresion:false, comentarios:'',
      fecha:ahora.toLocaleDateString('es-ES',{weekday:'long',year:'numeric',month:'long',day:'numeric'})+' '+ahora.toLocaleTimeString('es-ES',{hour:'2-digit',minute:'2-digit'}),
      clienteId:h.clienteId || '', formulaId:h.formulaId || '', tipo_pintura:h.tipo_pintura || '', maquina:h.maquina || 64
    });
  } catch (e) { console.error(e); alert('No se pudo preparar el nuevo folio.'); }
  finally { boton.disabled = false; }
}

function limpiarBusquedaGeneral() {
  campoProd('consultaGeneral').value = '';
  campoProd('hallazgos').replaceChildren();
}
function buscarGeneral() {
  const panel = campoProd('hallazgos');
  panel.replaceChildren();
  const q = normalizar(campoProd('consultaGeneral').value);
  if (q.length < 2) return;
  function grupo(tab, titulo, datos, describir, abrir) {
    if (!_tabPermitida(tab)) return;
    let total = 0;
    for (const item of datos || []) {
      const texto = describir(item).filter(Boolean).join(' · ');
      if (!normalizar(texto).includes(q)) continue;
      const btn = document.createElement('button');
      btn.className = 'btn secundario';
      btn.textContent = titulo+' · '+texto;
      btn.onclick = () => {
        if (!_tabPermitida(tab)) return;
        irATab(tab);
        abrir(item);
      };
      panel.append(btn);
      if (++total === 5) break;
    }
  }
  grupo('tab-clientes','Cliente',window.CLIENTES,c=>[c.nombre,c.telefono],c=>{
    campoProd('buscarClienteInput').value = c.nombre;
    renderizarListaClientes();
  });
  grupo('tab-hist','Ticket',window.HISTORIAL_PREP,h=>[h.contador,h.codigo,h.nombre,h.producto,h.cliente],h=>{
    limpiarFiltrosHistorial();
    campoProd('histBuscar').value = h.contador || h.codigo || h.nombre;
    aplicarFiltrosHistorial();
  });
  grupo('tab-prep','Fórmula',window.DATABASE_SW,f=>[f.codigo,f.nombre,f.base_color,f.producto,f.cliente],f=>{
    campoProd('prepBuscar').value = f.codigo || f.nombre;
    campoProd('prepCodigoExacto').checked = false;
    campoProd('prepProducto').value = '';
    limpiarPrepFiltros();
  });
  if (!panel.childElementCount) panel.textContent = 'Sin coincidencias';
}

// Máximos observados en los libros SW, en unidades de 1/128 oz para 1, 4 y 19 L.
// No extrapolar a otras presentaciones ni tratarlos como límites del fabricante.
const referenciasSW = {
  'BASE AGUA': {
    EXTRAWHITE:[129,516,2580], DEEP:[387,1548,7740], ULTRADEEP:[386,1542,7710],
    REALRED:[429,1716,8580], VIVIDYELLOW:[449,1793,8965], LIGHTYELLOW:[499,1994,9971]
  },
  'BASE SOLVENTE': {
    EXTRAWHITE:[129,515,2692], DEEP:[385,1541,7801], ULTRADEEP:[385,1541,7824],
    VIVIDYELLOW:[384,1536,7680]
  }
};
const mlTinta = unidades => unidades / 128 * (964/32);
function datosRescate() {
  const producto = campoProd('mezcladorProducto').value.trim();
  const base = normalizar(campoProd('mezcladorBase').value);
  const litros = leerTamanoIgualacion()?.litros;
  const marca = campoProd('marcaRescate').value;
  const detectada = lineaDeProducto(producto);
  const linea = campoProd('lineaRescate').value || detectada;
  const conflicto = detectada !== 'TODAS' && detectada !== linea;
  const especial = /^(PROCONSTRUCTOR|PABMETALICO|MINWAX)/.test(normalizar(producto));
  const cromatica = ['VIVIDYELLOW','REALRED','LIGHTYELLOW'].includes(base) && linea==='BASE AGUA';
  const restringida = cromatica && !['KEMTONEACABADOPERFECTOSATIN','SUPERKEMTONEAUTOLAVABLE'].includes(normalizar(producto));
  const k = claveLimite();
  const manual = k && Number(localStorage.getItem(k));
  const libro = marca==='SHERWIN WILLIAMS' && producto && !conflicto && !especial && !restringida
    ? referenciasSW[linea]?.[base]?.[[1,4,19].indexOf(litros)] : null;
  const max = manual || (libro && mlTinta(libro));
  return {producto,base,litros,marca,linea,conflicto,especial,restringida,max,manual};
}

function pintarCapacidad() {
  pintarEstimacion();
  const {max,manual} = datosRescate();
  const ml = mlTinta(Object.values(SESION_IGUALAR.tintas).reduce((a,b)=>a+b,0));
  const texto = campoProd('capacidad'), barra = campoProd('barraTinta');
  barra.hidden = !max;
  texto.classList.toggle('exceso', !!max && ml>max);
  texto.textContent = 'Tinta · '+ml.toFixed(2)+' ml';
  if (!max) {
    texto.textContent += ' · Sin referencia. Revisa marca, producto, línea y tamaño.';
    return;
  }
  const porcentaje = ml/max*100;
  barra.value = Math.min(100,porcentaje);
  barra.style.accentColor = ml>max ? '#dc3545' : porcentaje>=80 ? '#d88a00' : '#139562';
  texto.textContent += ' de '+max.toFixed(2)+' ml ('+(max*32/964).toFixed(2)+' oz) · '+porcentaje.toFixed(1)+' % · '+
    (manual?'Límite configurado':'Referencia orientativa SW')+' · '+
    (ml>max ? (manual?'Límite superado':'Referencia superada')+' por '+(ml-max).toFixed(2)+' ml' :
      (porcentaje>=80?'Precaución · ':'')+(max-ml).toFixed(2)+' ml hasta la referencia');
}

function candidatosRescate(datos, actual, filtro, paso, diluir=false) {
  const {marca,base,producto,linea,litros,max} = datos;
  const opciones = [];
  for (const f of window.DATABASE_SW || []) {
    if (!f || normalizar(f.marca || 'SHERWIN WILLIAMS')!==normalizar(marca) ||
        normalizar(f.base_color || f.base)!==base ||
        normalizar(f.tipo_pintura || f.linea)!==normalizar(linea) ||
        !f.colorantes?.length || (f.producto && normalizar(f.producto)!==normalizar(producto)) ||
        (filtro && !normalizar(f.codigo).includes(filtro) && !normalizar(f.nombre).includes(filtro))) continue;
    const dosis = f.colorantes.map(c=>litros===1 ? c.oz_litro : litros===19 ? ozCubeta(f,c) : c.oz_galon);
    if (dosis.some((n,i)=>!String(f.colorantes[i].tinta||'').trim() || n==null || n==='' || !Number.isFinite(+n) || +n<0)) continue;
    const objetivo = dosisComparacion(f,litros);
    let factor=1;
    for (const [t,n] of actual) factor=Math.max(factor,n/(objetivo.get(t)||0));
    if (!Number.isFinite(factor) || (!diluir && factor>1+1e-10)) continue;
    const baseMl=Math.ceil((factor-1)*litros*1000-1e-8);
    if (!Number.isSafeInteger(baseMl)) continue;
    factor=1+baseMl/(litros*1000);
    const agregar = [];
    let total=0, extra=0, exacta=true;
    for (const [tinta,dosisObjetivo] of objetivo) {
      const n=dosisObjetivo*factor;
      total+=n;
      const diferencia=n-(actual.get(tinta)||0);
      if (diferencia<=1e-8) continue;
      extra+=diferencia;
      const pasos=diferencia*paso/128;
      if (Math.abs(pasos-Math.round(pasos))>1e-8) exacta=false;
      agregar.push([tinta,diferencia]);
    }
    opciones.push({f,agregar,extra,baseMl,exacta,excede:!!max && mlTinta(total)>max*factor+1e-8});
  }
  return opciones.sort((a,b)=>Number(a.excede)-Number(b.excede)||Number(b.exacta)-Number(a.exacta)||a.baseMl-b.baseMl||a.extra-b.extra);
}

function buscarRescate() {
  const salida = campoProd('opcionesRescate');
  salida.replaceChildren();
  if (!_tabPermitida('tab-igualar') || !_tabPermitida('tab-prep')) {
    salida.textContent='Se requiere acceso a Igualar y Preparar.';
    return;
  }
  const d = datosRescate();
  const tintas=Object.entries(SESION_IGUALAR.tintas).filter(([,n])=>n>0);
  if (!tintas.length || !d.producto || !d.marca || !d.base || d.base==='NA' || d.linea==='TODAS') {
    salida.textContent='Agrega las tintas actuales y confirma producto, marca, base y línea.';
    return;
  }
  if (d.conflicto || d.restringida || d.especial) {
    salida.textContent='Revisa la línea y el producto. Esta combinación necesita un formulario compatible.';
    return;
  }
  if (![1,4,19].includes(d.litros) || campoProd('mezcladorTamano').value==='__CUSTOM__') {
    salida.textContent='Selecciona la presentación de 1, 4 o 19 L para comparar dosis del catálogo.';
    return;
  }
  if (campoProd('mezcladorCantidad').value.trim()) {
    salida.textContent='Hay una cantidad sin registrar. Agrégala o limpia el campo antes de buscar.';
    return;
  }
  const actual=dosisComparacion({colorantes:tintas.map(([tinta,n])=>({tinta,oz_galon:n/128}))},4);
  const opciones=candidatosRescate(d,actual,normalizar(campoProd('buscarRescate').value),Number(campoProd('pasoRescate').value),campoProd('diluirRescate').checked);
  const resumen=document.createElement('p');
  resumen.textContent=opciones.length ? d.linea+' · '+d.litros+' L · '+opciones.length+' opciones. Se priorizan capacidad, dosis compatibles, menor base adicional y menor tinta.' :
    'Sin opciones para estos datos. Se excluyen fórmulas incompatibles, incompletas o que requieren retirar tinta.';
  salida.append(resumen);
  for (const {f,agregar,extra,baseMl,exacta,excede} of opciones.slice(0,10)) {
    const ficha=document.createElement('article');
    ficha.className='seguimiento-tintes';
    const titulo=document.createElement('strong');
    titulo.textContent=[f.codigo,f.nombre].filter(Boolean).join(' · ');
    ficha.append(titulo);
    const detalle=document.createElement('p');
    detalle.textContent=extra ? 'Agregar '+mlTinta(extra).toFixed(3)+' ml en total' : 'Las dosis ya coinciden';
    if (baseMl) detalle.textContent='Estimación · añadir '+baseMl+' ml de la misma base sin teñir, nunca agua ni solvente. Usa un recipiente mayor y verifica con una muestra. '+(extra ? detalle.textContent : 'Sin tinta adicional.');
    if (!exacta) detalle.textContent+=' · La máquina no dosifica esta diferencia exacta. No redondees sin revisar.';
    if (excede) detalle.textContent+=' · Supera la referencia de capacidad';
    if (!d.max) detalle.textContent+=' · Capacidad sin verificar';
    ficha.append(detalle);
    for (const [tinta,n] of agregar) {
      const renglon=document.createElement('div');
      const cantidad=Math.abs(n*4-Math.round(n*4))<1e-8 ? formatearOZExacto(n) : (n/128).toPrecision(6)+' oz aprox.';
      renglon.textContent=tinta+' · + '+cantidad+' · '+mlTinta(n).toFixed(3)+' mL · Total '+formatearOZExacto((actual.get(tinta)||0)+n);
      ficha.append(renglon);
    }
    salida.append(ficha);
  }
}

function cargarMezclaRescate(modo) {
  if (!_tabPermitida('tab-igualar') || !_tabPermitida('tab-prep')) return;
  const estado=campoProd('estadoCargaRescate');
  const avisar=mensaje=>{estado.textContent=mensaje;};
  if (campoProd('mezcladorCantidad').value.trim()) return avisar('Agrega o limpia la cantidad pendiente del mezclador.');
  let dosis, origen='Texto pegado';
  if (modo==='codigo') {
    const d=datosRescate();
    const codigo=normalizar(campoProd('origenRescate').value);
    if (!codigo) return avisar('Escribe el código actual.');
    if (!d.marca || !d.producto || !d.base || d.base==='NA' || d.linea==='TODAS' ||
        d.conflicto || d.especial || d.restringida || ![1,4,19].includes(d.litros) ||
        campoProd('mezcladorTamano').value==='__CUSTOM__')
      return avisar('Revisa marca, producto, base, línea y presentación de 1, 4 o 19 L.');
    const opciones=candidatosRescate(d,new Map(),codigo,128)
      .filter(({f})=>normalizar(f.codigo)===codigo);
    if (!opciones.length) return avisar('No hay una fórmula compatible con ese código y los datos del envase.');
    if (opciones.length>1) return avisar('Hay varias fórmulas compatibles. Pega las tintas de la correcta.');
    const {f}=opciones[0];
    origen=[f.codigo,f.nombre,d.litros+' L'].filter(Boolean).join(' · ');
    dosis=dosisComparacion(f,d.litros);
  } else {
    const lineas=campoProd('textoRescate').value.split(/\r?\n/);
    const colorantes=[];
    for (const [i,linea] of lineas.entries()) {
      if (!linea.trim()) continue;
      const m=linea.trim().match(/^([^=:<>]+?)\s*[=:]\s*(.+)$/);
      const n=m && parsearCantidadA128(m[2]);
      if (!Number.isFinite(n) || n<=0 || m[2].split('+').some(p=>!p.trim()))
        return avisar('Revisa la línea '+(i+1)+'. Ejemplo de formato · Ocre (Y3) = 14/64');
      colorantes.push({tinta:m[1],oz_galon:n/128});
    }
    // Las cantidades pegadas ya corresponden al envase completo.
    dosis=dosisComparacion({colorantes},4);
  }
  const pasos=[];
  const hora=new Date().toLocaleTimeString();
  for (const [tinta,u128] of dosis) {
    if (!u128) continue;
    if (!tinta || /[<>]/.test(tinta) || !Number.isFinite(u128)) return avisar('Revisa las tintas de la fórmula.');
    pasos.push({tinta,u128,hora,cantidadTexto:formatearOZExacto(u128)});
  }
  if (!pasos.length) return avisar('Faltan tintas con cantidad positiva.');
  if (Object.keys(SESION_IGUALAR.tintas).length &&
      !confirm('¿Reemplazar las tintas y los ajustes actuales con '+origen+'?')) return;
  delete SESION_IGUALAR.origen;
  SESION_IGUALAR.tintas=Object.fromEntries(pasos.map(p=>[p.tinta,p.u128]));
  SESION_IGUALAR.pasos=pasos;
  campoProd('opcionesRescate').replaceChildren();
  renderizarSesionMezclador();
  avisar(origen+' · '+pasos.length+' tintas cargadas. Revisa las cantidades en el mezclador.');
}

function accesosPreparar() {
  const panel=campoProd('accesosPrep');
  panel.replaceChildren();
  panel.hidden=true;
  if (!_tabPermitida('tab-hist') || !_tabPermitida('tab-prep')) return;
  const porCodigo=new Map();
  for (const h of window.HISTORIAL_PREP || []) {
    if (!h?.codigo || (h.tipo && h.tipo!=='preparacion')) continue;
    const codigo=String(h.codigo).trim().toUpperCase();
    const item=porCodigo.get(codigo) || {codigo,veces:0,fecha:0};
    item.veces++;
    item.fecha=Math.max(item.fecha,Number(h.timestamp)||0);
    porCodigo.set(codigo,item);
  }
  const lista=[...porCodigo.values()].sort((a,b)=>b.fecha-a.fecha);
  function fila(titulo,items) {
    if (!items.length) return;
    panel.hidden=false;
    const fila=document.createElement('div');
    fila.className='small-note';
    fila.append(titulo+' ');
    for (const item of items.slice(0,4)) {
      const boton=document.createElement('button');
      boton.className='btn-chip';
      boton.textContent=item.codigo;
      boton.onclick=()=>{
        campoProd('prepBuscar').value=item.codigo;
        buscarParaPreparar();
      };
      fila.append(boton);
    }
    panel.append(fila);
  }
  fila('Recientes',lista);
  fila('Frecuentes',lista.filter(i=>i.veces>1).sort((a,b)=>b.veces-a.veces));
}

function pintarEstimacion() {
  const panel=campoProd('tonoEstimado');
  panel.replaceChildren();
  const d=datosRescate();
  if (!d.litros || !d.base || d.conflicto || d.linea==='TODAS') return;
  const tintas=Object.entries(SESION_IGUALAR.tintas).map(([tinta,n])=>({
    tinta,oz_galon:n/128*(d.litros===19 ? 1/5 : 4/d.litros)
  }));
  if (!tintas.length) return;
  const estimar=lista=>calcularRGBDesdeTintas(lista,d.base,d.linea);
  if (tintas.some(t=>!estimar([t]))) {
    panel.textContent='Vista previa no disponible para todas las tintas.';
    return;
  }
  const hex=estimar(tintas);
  if (!/^[0-9A-F]{6}$/i.test(hex)) return;
  const muestra=document.createElement('span');
  muestra.style.cssText='display:inline-block;width:64px;height:36px;vertical-align:middle;border:1px solid currentColor;border-radius:8px;background:#'+hex;
  panel.append(muestra,' Estimación con modelo SW · #'+hex+' · Verifica con una muestra seca.');
}

function rescatarTicket(i) {
  if (!_tabPermitida('tab-igualar') || !_tabPermitida('tab-hist') || !_tabPermitida('tab-prep')) return;
  const h=window.HISTORIAL_PREP[i];
  if (!h || !almacenMezcla || almacenMezcla.bloqueado) return alert('Espera a que se cargue la sesión de Igualar.');
  const ajustes=agruparAjustes(window.HISTORIAL_PREP).get(h)||[];
  const suma=acumularTicket(h,ajustes);
  const litros=String(h.tamano).match(/^(?:GAL[ÓO]N\s*\(|CUBETA\s*\()?\s*(1|4|19)\s*L(?:T|ITROS?)?\s*\)?$/i)?.[1];
  if (!litros || !suma?.size || !h.base || !h.producto || ajustes.some(a=>a.tamano && a.tamano!==h.tamano))
    return alert('Revisa las cantidades, la base y el tamaño. Solo se admite un envase de 1, 4 o 19 L con dosis completas.');
  const detalle=[...suma].map(([t,n])=>t+' = '+formatearOZExacto(n)).join('\n');
  if (!confirm(['¿Cargar el ticket '+h.contador+' con '+ajustes.length+' ajustes en Igualar?',
    h.codigo+' · '+h.producto+' · '+h.base+' · '+h.tamano,detalle,
    'Se reemplazará la sesión activa. Si necesitas conservarla, cancela y ponla en pausa primero.'].join('\n'))) return;
  const hora=new Date().toLocaleTimeString();
  SESION_IGUALAR={tintas:Object.fromEntries(suma),pasos:[...suma].map(([tinta,u128])=>({tinta,u128,hora,cantidadTexto:formatearOZExacto(u128)}))};
  const campos={mezcladorProducto:h.producto,mezcladorBase:h.base,marcaRescate:h.marca||'',
    lineaRescate:h.tipo_pintura||'',mezcladorTamano:({1:'LITRO',4:'GALON',19:'CUBETA'})[litros],
    mezcladorNotas:'Rescate de '+h.contador+' · '+ajustes.length+' ajustes',tonoMeta:'#ffffff',tonoReal:'#ffffff'};
  for (const id of [..._CAMPOS_IGUALAR,'mezcladorCantidad','textoRescate','buscarRescate','origenRescate'])
    campoProd(id).value=campos[id]||'';
  campoProd('diluirRescate').checked=false;
  toggleCustomMezclador('Tamano',false);
  renderizarSesionMezclador();
  irATab('tab-igualar');
  campoProd('rescate').scrollIntoView();
}
