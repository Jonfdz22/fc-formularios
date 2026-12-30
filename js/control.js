// Lectura explícita y paginada. El archivo nunca se mezcla con la cola de escrituras.
let paginaArchivo=null;
function limpiarControl(){
  paginaArchivo=null;
  consultaInicio=null;
  for(const id of ['listaTiendas','estadoAuditoria','auditoriaSucursal','listaArchivo','estadoArchivo','resultadoDiagnostico','panelStock','estadoStock','recuperacionDelegada'])
    campoProd(id).replaceChildren();
  campoProd('masArchivo').hidden=true;
  campoProd('archivoDelegado').value='';
  campoProd('delegado').hidden=esAdminActual()||!puedeAjustar('restaurar');
  campoProd('panelTiendas').hidden=!esAdminActual();
  campoProd('panelTiendas').open=false;
  campoProd('alertaExistencias').hidden=true;
  campoProd('controlTintas').hidden=!puedeAjustar('inventario');
  estadoInventario=null;
  for(const id of ['fpLinea','lineaRescate','filtroLineaBusqueda']){
    const selector=campoProd(id);
    if(selector) for(const opt of selector.options){
      if(/INDUSTRIAL/.test(opt.value)) opt.hidden=sucursalTrabajo()!=='shagun';
    }
  }
}
async function leerArchivo(mas=false){
  const s=contextoSeguro(), panel=campoProd('listaArchivo'), aviso=campoProd('estadoArchivo');
  if(!_tabPermitida('tab-hist')||!navigator.onLine) return aviso.textContent='Revisa el acceso a Historial y la conexión.';
  const desde=campoProd('archivoDesde').value, hasta=campoProd('archivoHasta').value;
  if(!desde||!hasta||desde>hasta) return aviso.textContent='Selecciona un intervalo válido.';
  const fin=new Date(hasta+'T00:00:00');
  fin.setDate(fin.getDate()+1);
  const clave=JSON.stringify([s,desde,hasta]);
  if(!mas||paginaArchivo?.clave!==clave){panel.replaceChildren();paginaArchivo={clave,n:0};}
  const pagina=paginaArchivo;
  if(pagina.cargando) return;
  pagina.cargando=true;
  campoProd('masArchivo').hidden=true;
  aviso.textContent='Consultando la sucursal…';
  try{
    let q=fcCol('historial').where('t','>=',+new Date(desde+'T00:00:00')).where('t','<',+fin).orderBy('t','desc');
    if(pagina.cursor) q=q.startAfter(pagina.cursor);
    const snap=await q.limit(100).get({source:'server'});
    if(s!==contextoSeguro()||pagina!==paginaArchivo||!_tabPermitida('tab-hist')) return;
    for(const doc of snap.docs){
      pagina.cursor=doc;
      if(doc.data().borrado) continue;
      const h=JSON.parse(doc.data().d);
      const item=document.createElement('details'), titulo=document.createElement('summary'), texto=document.createElement('p');
      titulo.textContent=[h.contador,h.codigo,h.nombre,h.fecha].filter(Boolean).join(' · ');
      texto.textContent=[h.cliente,h.usuario,h.producto,h.base,h.tamano,h.formula,h.comentarios].filter(Boolean).join(' · ');
      item.append(titulo,texto);panel.append(item);pagina.n++;
    }
    aviso.textContent=nombreSucursal(sucursalTrabajo())+' · '+pagina.n+' registros disponibles en Firebase · Solo lectura';
    campoProd('masArchivo').hidden=snap.size<100;
  }catch(e){if(pagina===paginaArchivo) aviso.textContent=e.message;}
  finally{pagina.cargando=false;}
}
async function diagnosticar(btn){
  if(!esAdminActual()) return;
  const s=contextoSeguro(),sid=sucursalTrabajo(), panel=campoProd('resultadoDiagnostico');
  const vigente=()=>sesionDriveValida(s);
  const linea=t=>{if(vigente()){const p=document.createElement('p');p.textContent=t;panel.append(p);}};
  panel.replaceChildren();btn.disabled=true;
  try{
    linea(nombreSucursal(sid)+' · '+(SYNC.listo?'Sincronización iniciada':'Carga pendiente'));
    const espacio=await navigator.storage?.estimate?.();
    if(espacio?.quota) linea('Almacenamiento del navegador · '+Math.round(espacio.usage/1048576)+' de '+Math.round(espacio.quota/1048576)+' MB');
    if(!vigente()) return;
    const equipo=estacion?.datos;
    linea('Etiquetadora · '+(equipo?.host?nombreSalida(equipo.salida)+(equipoReceptor()?' · Esta PC':' · PC remota, disponibilidad sin confirmar'):'Sin asignación'));
    linea('DYMO detectadas aquí · '+impresorasDymo().conectadas.size+' · Reportes · '+nombreSalida(salidaReporte()));
    const doc=await fcDb.collection('config').doc('respaldoCentral').get({source:'server'});
    const grupo=doc.exists?JSON.parse(doc.data().resumen).grupos['suc-'+sid]:null;
    const f=grupo?.copias[0]?.fecha;
    linea('Respaldo central · '+(f?fechaCentral(f):'Sin confirmar')+(grupo?.error||Date.now()-Date.parse(f)>36*3600000?' · Revisar':''));
    const corte=Date.now()-SYNC_VENTANA_HISTORIAL_DIAS*86400000;
    for(const k of ['clientes','propias','agregadas','historial']){
      if(!vigente()) return;
      const c=SYNC_COLS[k];
      let q=fcCol(c.col,sid);
      if(c.ventana) q=q.where('t','>=',corte);
      const snap=await q.limit(501).get({source:'server'});
      if(!vigente()) return;
      if(snap.size>500){linea(gruposSeguros[k]+' · Más de 500 documentos, comparación incompleta');continue;}
      const locales=(c.get()||[]).filter(r=>!c.ventana||c.ts(r)>=corte);
      const ids=new Map(locales.map(r=>[r.id,r]));
      let faltan=0,diferentes=0;
      for(const d of snap.docs){
        if(d.data().borrado) continue;
        if(!ids.has(d.id)) faltan++;
        else if(_hashItem(ids.get(d.id))!==_hashItem(JSON.parse(d.data().d))) diferentes++;
        ids.delete(d.id);
      }
      linea(gruposSeguros[k]+(c.ventana?' · 30 días':'')+' · '+locales.length+' locales · '+faltan+' faltantes · '+(ids.size+locales.length-new Set(locales.map(r=>r.id)).size)+' solo aquí o repetidos · '+diferentes+' diferentes');
    }
  }catch(e){linea('Diagnóstico incompleto · '+e.message);}
  finally{btn.disabled=false;}
}

// Una sola unidad contable (mL). Presentación comercial independiente de la onza del dosificador.
const tintasStock=[
  ['B1','Negro',3780],['Y3','Ocre',3780],['W1','Blanco',3780],
  ['R2','Rojo óxido',946],['R4','Rojo nuevo',946],['Y1','Amarillo limón',946],
  ['L1','Azul',946],['G2','Verde',946],['R3','Magenta',946],['N1','Café',946]
];
const aliasStock=new Map();
for(const [id,nombre] of tintasStock){
  const nombres=[nombre,...({G2:['Verde nuevo'],Y1:['Amarillo']}[id]||[])];
  for(const texto of [id,...nombres,...nombres.map(n=>n+id)]) aliasStock.set(normalizar(texto),id);
}
const mlStock=n=>Number(n.toFixed(3));
const pesosStock=n=>n.toLocaleString('es-MX',{style:'currency',currency:'MXN'});
let estadoInventario=null;
const maxitoner147=Object.entries({BU:'Tierra sombra',LB:'Negro',MY:'Amarillo medio',OY:'Amarillo limón',PB:'Azul',PG:'Verde',QR:'Rojo marrón',QV:'Violeta',RO:'Rojo óxido',TW:'Blanco',UO:'Naranja',YO:'Amarillo óxido'});
function divisionTinta(f){
  return /INDUSTRIAL|MAXITONER|ACCURATE/i.test(f.tipo_pintura||f.linea)||sucursalTrabajo()!=='shagun'?32:64;
}
function catalogoTintas(sid,datos){
  const lista=tintasStock.map(([id,nombre,envase])=>({id,nombre,envase,familia:'Blend-A-Color',caja:envase===946?6:2}));
  if(sid==='shagun'){
    for(const [familia,pares] of [['Maxitoner',maxitoner147],['Accurate',Object.entries(datos.accurate||{})]]){
      for(const [codigo,nombre] of pares){
        if(!/^[A-Z0-9]{1,12}$/.test(codigo)||typeof nombre!=='string') continue;
        lista.push({id:familia[0]+'-'+codigo,codigo,nombre,envase:946,caja:6,familia});
      }
    }
  }
  return lista;
}
function aliasIndustriales(lista,familia){
  const mapa=new Map();
  for(const t of lista.filter(x=>x.familia===familia)){
    for(const k of [t.codigo,t.nombre,t.codigo+t.nombre,t.nombre+t.codigo]) mapa.set(normalizar(k),t.id);
  }
  return mapa;
}
function dosisTicket(h,mapas={}){
  if(h.tipo==='conversion'||h.esReimpresion) return null;
  const linea=normalizar(h.tipo_pintura||h.linea);
  const industrial=[linea,h.linea,h.producto,h.marca].some(v=>/INDUSTRIAL|MAXITONER|ACCURATE/i.test(v));
  const salida={linea,ml:{},revisar:[]};
  if(industrial&&!mapas.Maxitoner) return null;
  const mapa=industrial?mapas[/ACCURATE/i.test(linea)?'Accurate':'Maxitoner']:aliasStock;
  if(!industrial&&!['BASEAGUA','BASESOLVENTE'].includes(linea)){salida.revisar.push('línea sin confirmar');return salida;}
  if(industrial&&!/INDUSTRIAL|MAXITONER|ACCURATE/.test(linea)){salida.revisar.push('confirmar familia industrial');return salida;}
  const cantidad=h.tipo==='ajuste'?1:Number(h.cantidad??h.copias??1);
  if(!Number.isInteger(cantidad)||cantidad<1||!h.formula){salida.revisar.push('falta cantidad o fórmula');return salida;}
  for(const parte of String(h.formula).split(/[|\n]/).filter(p=>p.trim())){
    const trozos=parte.split('='), id=mapa.get(normalizar(trozos[0]));
    const txt=trozos[1]?.replace(/\s*\(~[\d.]+\s*(?:ml|lt)\)\s*$/i,'').trim();
    const n=txt&&parsearCantidadA128(txt);
    if(!id||trozos.length!==2||!Number.isFinite(n)||n<0||txt.split('+').some(v=>!v.trim())){
      salida.revisar.push(parte.trim());continue;
    }
    salida.ml[id]=(salida.ml[id]||0)+mlTinta(n)*cantidad;
  }
  return salida;
}
// Cada tarifa entra en vigor desde su captura. Dejar la tarifa local vacía reactiva la global.
function precioStock(precios,sid,id,fecha=Date.now()){
  for(const clave of [sid+'/'+id,'*/'+id]){
    const p=precios[clave]?.find(v=>v.fecha<=fecha);
    if(p?.precio!=null) return p.precio;
  }
  return null;
}
function resumenStock(datos,historial,sid='',precios={}){
  const filas={},tickets=[],avisos=[],vistos=new Set(),lista=catalogoTintas(sid,datos);
  const mapas=sid==='shagun'?{Maxitoner:aliasIndustriales(lista,'Maxitoner'),Accurate:aliasIndustriales(lista,'Accurate')}:{};
  const ahora=Date.now(),dia=86400000;
  for(const tinta of lista){
    const cfg=datos.tintas[tinta.id]||{};
    const t=filas[tinta.id]={...cfg,...tinta,agua:0,solvente:0,industrial:0,mes:0,consumo:0};
    t.skuLocal=cfg.sku||'';
    t.sku=t.skuLocal||FC_AUTH.config?.skuGlobal?.[t.id]||'';
    t.precio=precioStock(precios,sid,t.id);
    t.nivel=cfg.recarga?.nivel;
  }
  for(const h of historial){
    if(h.id&&vistos.has(h.id)) continue;
    if(h.id) vistos.add(h.id);
    const dosis=dosisTicket(h,mapas);
    if(!dosis) continue;
    const fecha=_msSync(h.timestamp||h.fechaCreacion),ticket=h.contador||h.codigo||h.id;
    if(!fecha){avisos.push(ticket+' · Sin fecha');continue;}
    if(dosis.revisar.length) avisos.push(ticket+' · '+dosis.revisar.join(', '));
    let costo=0,completo=!dosis.revisar.length;
    for(const [id,n] of Object.entries(dosis.ml)){
      const t=filas[id];
      if(fecha>=ahora-30*dia) t.mes+=n;
      if(!t.desde||fecha>=t.desde){
        t[dosis.linea==='BASEAGUA'?'agua':dosis.linea==='BASESOLVENTE'?'solvente':'industrial']+=n;
        t.consumo+=n;
        if(t.recarga&&fecha>=t.recarga.fecha) t.nivel-=n;
      }
      const precio=precioStock(precios,sid,id,fecha);
      if(precio==null) completo=false;
      else costo+=n*precio/t.envase;
    }
    tickets.push({ticket,costo:completo?costo:null,fecha});
  }
  for(const t of Object.values(filas)){
    if(!t.desde){t.estado='Sin conteo';continue;}
    t.saldo=mlStock(t.inicial+t.movimientos-t.consumo);
    t.dias=t.mes?Math.max(0,Math.floor(30*t.saldo/t.mes)):null;
    t.estado=t.saldo<0?'Faltante':t.saldo===0?'Agotado':t.saldo<=t.min?'Reponer':t.saldo>t.max?'Excedente':'En rango';
    t.pedido=t.familia!=='Maxitoner'&&t.saldo<=t.min?Math.ceil((t.max-t.saldo)/t.envase):0;
    t.cajas=Math.ceil(t.pedido/t.caja);
  }
  return {filas,tickets,avisos};
}
const refStock=sid=>fcDb.collection('config').doc('tintas_'+sid);
const datosStock=snap=>snap.exists?JSON.parse(snap.data().registro):{tintas:{},bitacora:[],revision:0};
const vigenteStock=a=>a===estadoInventario&&a.s===contextoSeguro()&&puedeAjustar('inventario')&&a.admin===esAdminActual();
function anotarStock(d,id,texto){
  d.bitacora.unshift({fecha:Date.now(),por:_quienSync(),id,texto});
  d.bitacora=d.bitacora.slice(0,500);
  d.revision++;
}
async function calcularStock(sid,datos,precios){
  const fechas=Object.values(datos.tintas).map(t=>t.desde).filter(Boolean);
  const corte=Date.now()-30*86400000,desde=Math.min(corte,...fechas);
  let registros=[],incompleto=false;
  const local=sid===sucursalTrabajo()&&SYNC.listo&&SYNC.primeraCarga.historial;
  if(local) registros=(window.HISTORIAL_PREP||[]).filter(h=>_msSync(h.timestamp||h.fechaCreacion)>=corte);
  if(!local||desde<corte){
    let q=fcCol('historial',sid).where('t','>=',desde);
    if(local) q=q.where('t','<',corte);
    const snap=await q.limit(1001).get({source:'server'});
    incompleto=snap.size>1000;
    for(const d of snap.docs) if(!d.data().borrado) registros.push({...JSON.parse(d.data().d),id:d.id});
  }
  if(fechas.length){
    const bajas=await fcCol('historial',sid).where('consumido','>=',desde).limit(1001).get({source:'server'});
    if(bajas.size>1000) incompleto=true;
    for(const doc of bajas.docs){
      const d=doc.data();
      if(d.borrado&&d.dosis) registros.push({...JSON.parse(d.dosis),id:doc.id,contador:'Consumo conservado · '+doc.id});
    }
  }
  return {resumen:resumenStock(datos,registros,sid,precios),incompleto};
}
async function abrirStock(){
  if(!puedeAjustar('inventario')) return;
  campoProd('listaTiendas').replaceChildren();
  campoProd('panelTiendas').hidden=!esAdminActual();
  const sid=sucursalTrabajo(),aviso=campoProd('estadoStock');
  const a=estadoInventario={sid,s:contextoSeguro(),admin:esAdminActual(),precios:{},viajes:[]};
  campoProd('panelStock').replaceChildren();
  aviso.textContent='Leyendo inventario…';
  try{
    if(!fcDb||!navigator.onLine) throw Error('Se necesita conexión para consultar el inventario de la sucursal.');
    a.ref=refStock(sid);
    const leer=r=>r.get({source:'server'});
    a.datos=datosStock(await leer(a.ref));
    if(!vigenteStock(a)) return;
    if(a.admin){
      a.tarifas=fcDb.collection('config').doc('preciosTintas');
      const p=await leer(a.tarifas);
      if(p.exists) a.precios=JSON.parse(p.data().registro);
      const viajes=await fcDb.collection('traspasos').where('pendiente','==',true).get({source:'server'}).catch(e=>{if(e.code!=='permission-denied') throw e; a.sinReglas=true;return {docs:[]};});
      a.todos=viajes.docs.map(d=>({...d.data(),folio:d.id}));
      a.viajes=a.todos.filter(t=>[t.origen,t.destino].includes(sid));
    }
    Object.assign(a,await calcularStock(sid,a.datos,a.precios));
    if(!vigenteStock(a)) return;
    aviso.textContent=nombreSucursal(sid)+' · '+new Date().toLocaleString('es-MX')+
      (a.incompleto?' · Más de 1,000 registros fuera de la ventana local. Actualiza el conteo físico.':' · Consumo desde cada conteo. Promedios de los últimos 30 días.');
    ajustarPedidos(a.resumen,sid,a.viajes);
    pintarStock(a);
    mostrarAlertaStock(a);
  }catch(e){if(vigenteStock(a)) aviso.textContent='Inventario no disponible · '+e.message;}
}
function botonStock(panel,texto,accion){
  const btn=document.createElement('button');
  btn.type='button';btn.className='btn secundario';btn.textContent=texto;
  btn.onclick=async()=>{
    btn.disabled=true;
    try{await accion();}catch(e){alert(e.message);}finally{btn.disabled=false;}
  };
  panel.append(btn);
  return btn;
}
function pintarStock(a){
  const {filas,avisos,tickets}=a.resumen,panel=campoProd('panelStock');
  panel.replaceChildren();
  const lista=Object.values(filas);
  function detalle(titulo,datos){
    const bloque=document.createElement('details'),resumen=document.createElement('summary');
    resumen.textContent=titulo;bloque.append(resumen);
    for(const texto of datos){const p=document.createElement('p');p.textContent=texto;bloque.append(p);}
    panel.append(bloque);
  }
  if(avisos.length) detalle('Revisar '+avisos.length+' tickets · Consumo parcial',avisos);
  if(a.sinReglas) detalle('Traspasos sin acceso',['Actualiza las reglas de Firestore y vuelve a consultar.']);
  if(!a.incompleto){
    const pedidos=lista.filter(t=>t.cajas);
    detalle('Criterio de pedido',['Se consideran 6 días de entrega y 4 de reserva, el mínimo registrado y los traspasos entrantes confirmados. Se redondea a cajas completas hasta el máximo. Las recomendaciones dependen del historial disponible.']);
    detalle('Pedido sugerido · '+pedidos.length+' tintas',pedidos.map(t=>(t.sku?t.sku+' · ':'')+t.nombre+' · '+t.id+' · '+t.cajas+' cajas de '+t.caja+' piezas'));
    if(puedeAjustar('exportar')){
      botonStock(panel,'Exportar CSV',()=>reporteStock(a,'csv'));
      botonStock(panel,'Imprimir inventario',()=>reporteStock(a,'impresora'));
      botonStock(panel,'Pedido PDF',()=>reporteStock(a,'pedido'));
    }
    if(a.admin&&pedidos.length) botonStock(panel,'Consultar excedentes de otras sucursales',()=>excedentesStock(a,pedidos,panel));
  }
  for(const v of a.viajes){
    const p=document.createElement('p');
    p.textContent=v.folio+' · '+nombreSucursal(v.origen)+' → '+nombreSucursal(v.destino)+' · '+v.id+' · En tránsito '+(v.piezas-v.recibidas)+' piezas · '+v.por;
    panel.append(p);
    if(v.destino===a.sid) botonStock(p,'Confirmar recepción',()=>resolverStock(a,v,false));
    else botonStock(p,'Cancelar saldo pendiente',()=>resolverStock(a,v,true));
  }
  const editor=document.createElement('div');editor.id='editarStock';panel.append(editor);
  for(const familia of ['Blend-A-Color','Maxitoner','Accurate']){
    if(familia!=='Blend-A-Color'&&a.sid!=='shagun') continue;
    const titulo=document.createElement('h3');titulo.textContent=familia+(familia==='Maxitoner'?' · Hasta agotar existencias':'');
    panel.append(titulo);
    if(familia==='Accurate'&&a.admin) botonStock(panel,'Registrar tinta Accurate',()=>altaAccurate(a));
    const grid=document.createElement('div');grid.className='stock-grid';panel.append(grid);
    for(const t of lista.filter(t=>t.familia===familia)){
      const tarjeta=document.createElement('button');
      tarjeta.className='stock-item';
      const calculado=t.desde&&!a.incompleto;
      if(calculado&&t.estado!=='En rango') tarjeta.classList.add('stock-alerta');
      const contenido=[t.nombre+' · '+(t.codigo||t.id)+(t.sku?' · SKU '+t.sku:''),t.envase+' mL · Caja de '+t.caja];
      if(calculado){
        contenido.push(t.saldo+' mL · '+t.estado,'Mín. '+t.min+' / Máx. '+t.max+' mL',
          t.codigo?'Consumo '+mlStock(t.industrial)+' mL':'Agua '+mlStock(t.agua)+' · Solvente '+mlStock(t.solvente)+' mL',
          t.dias==null?'Sin consumo en 30 días':t.dias+' días estimados');
        if(t.entrante) contenido.push('En camino · '+t.entrante+' mL');
        if(t.cajas) contenido.push('Pedir '+t.cajas+' caja(s)');
        if(t.recarga) contenido.push('Depósito ≈ '+Math.max(0,Math.round(t.nivel))+' mL'+(t.nivel<=t.recarga.capacidad*.2?' · Recargar':''));
        if(a.admin) contenido.push(t.precio==null?'Costo pendiente':pesosStock(t.precio)+' por envase · '+pesosStock(t.saldo*t.precio/t.envase)+' en stock');
      }else contenido.push(t.desde?'Cálculo pendiente':'Configurar conteo');
      contenido.forEach((s,i)=>{const el=document.createElement(i===0?'strong':i===2?'b':'small');el.textContent=s;tarjeta.append(el);});
      tarjeta.onclick=()=>editarStock(a,t);grid.append(tarjeta);
    }
  }
  if(a.admin){
    detalle('Costo de tintas por ticket · Últimos 100 consultados',tickets.sort((x,y)=>y.fecha-x.fecha).slice(0,100).map(r=>r.ticket+' · '+(r.costo==null?'Sin tarifa vigente o dosis incompleta':pesosStock(r.costo))));
  }
  detalle('Movimientos · Últimos 500',a.datos.bitacora.map(m=>fechaCentral(m.fecha)+' · '+m.por+' · '+m.id+' · '+m.texto));
}
async function guardarStock(a,id,texto,cambiar){
  if(!vigenteStock(a)) throw Error('Actualiza la sesión.');
  await fcDb.runTransaction(async tx=>{
    const d=datosStock(await tx.get(a.ref));
    if(!vigenteStock(a)||d.revision!==a.datos.revision) throw Error('Cambió la sesión o el inventario. Actualiza antes de continuar.');
    await cambiar(d,tx);
    if(!vigenteStock(a)) throw Error('Cambió la sesión.');
    anotarStock(d,id,texto);
    tx.set(a.ref,{registro:JSON.stringify(d)});
  });
  if(vigenteStock(a)){auditar('Inventario · '+id,texto);await abrirStock();}
}
function altaAccurate(a){
  const codigo=normalizar(prompt('Código Accurate')),nombre=prompt('Nombre de la tinta')?.trim();
  if(!a.admin||!nombre||nombre.length>60||!/^[A-Z0-9]{1,12}$/.test(codigo)||a.datos.accurate?.[codigo]) return;
  return guardarStock(a,codigo,'Alta Accurate · '+nombre,d=>{(d.accurate??={})[codigo]=nombre;});
}
function editarStock(a,t){
  const panel=campoProd('editarStock'),form=document.createElement('form');
  form.innerHTML='<h4>'+safe(t.familia+' · '+t.nombre+' · '+t.id)+'</h4><div class="stock-grid"></div>';
  const grid=form.lastChild;
  function numero(k,label,valor,min=0,entero=false){
    const el=document.createElement('label');el.textContent=label;
    const input=document.createElement('input');
    Object.assign(input,{name:k,type:'number',step:entero?'1':'0.001',min,value:valor??'',required:true});
    el.append(input);grid.append(el);
  }
  const acciones=document.createElement('label');
  acciones.innerHTML='Movimiento<select name="tipo">'+(t.desde?'<option>Entrada</option><option>Merma</option><option>Salida</option><option>Solo límites</option>':'')+'<option>Conteo físico</option></select>';
  grid.append(acciones);
  numero('cajas','Cajas de '+t.caja+' piezas',0,0,true);
  numero('unidades','Piezas adicionales',0,0,true);
  numero('suelto','Abiertos y máquina (mL)',0);
  numero('min','Mínimo (mL)',t.min);
  numero('max','Máximo (mL)',t.max,1);
  const nota=document.createElement('label');
  nota.innerHTML='Motivo<input type="text" name="motivo" maxlength="120" required>';grid.append(nota);
  const aviso=document.createElement('p'),btn=document.createElement('button');
  btn.className='btn';btn.textContent='Guardar movimiento';
  form.append(aviso,btn);panel.replaceChildren(form);
  const skuForm=document.createElement('form');
  skuForm.className='fila';
  skuForm.innerHTML='<label>Código de producto / SKU<input type="text" maxlength="40" name="sku" placeholder="Ej. 001-AZ"></label><button class="btn secundario">Guardar SKU</button>';
  skuForm.elements.sku.value=t.skuLocal;
  skuForm.elements.sku.placeholder=FC_AUTH.config?.skuGlobal?.[t.id]||'Ej. 001-AZ';
  const leyenda=document.createElement('small');
  leyenda.textContent='SKU de esta sucursal. Déjalo vacío para usar el global · '+(FC_AUTH.config?.skuGlobal?.[t.id]||'Sin definir');
  skuForm.append(leyenda);
  if(a.admin) botonStock(skuForm,'Editar SKU global',()=>editarSkuGlobal(a,t));
  panel.insertBefore(skuForm,form);
  skuForm.onsubmit=async e=>{
    e.preventDefault();
    const sku=skuForm.elements.sku.value.trim();
    if(sku===t.skuLocal) return;
    if(!sku&&!confirm('¿Quitar el SKU de esta tinta?')) return;
    try{
      await guardarStock(a,t.id,'SKU · '+(sku||'Retirado'),d=>{
        if(sku&&Object.values(a.resumen.filas).some(x=>x.id!==t.id&&String(x.sku||'').toUpperCase()===sku.toUpperCase())) throw Error('Ese SKU ya pertenece a otra tinta de la sucursal.');
        (d.tintas[t.id]??={}).sku=sku;
      });
    }catch(err){alert(err.message);}
  };
  const leer=()=>Object.fromEntries(new FormData(form));
  const volumen=d=>mlStock((d.cajas*t.caja+Number(d.unidades))*t.envase+Number(d.suelto));
  form.oninput=()=>{aviso.textContent='Cantidad · '+volumen(leer())+' mL';};
  if(t.mes) botonStock(form,'Sugerir límites de 10 y 30 días',()=>{
    form.elements.min.value=Math.ceil(t.mes/3);
    form.elements.max.value=Math.max(Math.ceil(t.mes),Math.ceil(t.mes/3)+1);
  });
  form.onsubmit=async e=>{
    e.preventDefault();
    const d=leer(),ml=volumen(d),min=+d.min,max=+d.max;
    const contar=d.tipo==='Conteo físico',solo=d.tipo==='Solo límites';
    if(!Number.isFinite(ml)||max<=min||!d.motivo.trim()||(solo&&ml)||(!solo&&!contar&&!ml))
      return aviso.textContent='Revisa cantidad, motivo y máximo superior al mínimo.';
    if(!confirm(nombreSucursal(a.sid)+' · '+t.nombre+' · '+d.tipo+' · '+ml+' mL'+(contar?'\nEste conteo sustituye el saldo anterior e incluye el depósito.':'')+'\n¿Guardar?')) return;
    btn.disabled=true;
    try{
      await guardarStock(a,t.id,d.tipo+' · '+ml+' mL · '+d.motivo.trim(),datos=>{
        const anterior=datos.tintas[t.id];
        datos.tintas[t.id]=contar?{sku:anterior?.sku||"",min,max,inicial:ml,desde:Date.now(),movimientos:0}:
          {...anterior,min,max,movimientos:mlStock(anterior.movimientos+(d.tipo==='Entrada'?ml:-ml))};
      });
    }catch(err){aviso.textContent=err.message;btn.disabled=false;}
  };
  if(t.desde&&!a.incompleto) botonStock(panel,'Actualizar nivel de máquina (opcional)',()=>{
    const capacidad=Number(prompt('Capacidad del depósito en mL',t.recarga?.capacidad??(a.sid==='shagun'&&!t.codigo?2300:'')));
    if(!(capacidad>0&&Number.isFinite(capacidad))) return;
    const respuesta=prompt('Nivel estimado tras la recarga (mL). El total de existencias se conserva.',capacidad);
    const nivel=Number(respuesta);
    if(!respuesta||!(nivel>=0&&nivel<=capacidad&&nivel<=t.saldo)) return alert('Revisa el nivel y el saldo disponible.');
    return guardarStock(a,t.id,'Nivel de máquina · '+nivel+' mL',d=>{d.tintas[t.id].recarga={fecha:Date.now(),capacidad,nivel};});
  });
  if(a.admin){
    botonStock(panel,'Costo global',()=>tarifaStock(a,t,'*'));
    botonStock(panel,'Costo de esta sucursal',()=>tarifaStock(a,t,a.sid));
    const p=document.createElement('p');
    p.textContent=t.precio==null?'Sin tarifa':pesosStock(t.precio)+' por pieza · '+pesosStock(t.precio*t.caja)+' por caja · '+(t.precio/t.envase).toFixed(4)+' MXN/mL';
    panel.append(p);
    const tarifas=document.createElement('details');tarifas.innerHTML='<summary>Historial de precios</summary>';
    for(const sid of ['*',a.sid]) for(const v of a.precios[sid+'/'+t.id]||[]){
      const item=document.createElement('p');
      item.textContent=(sid==='*'?'Global':nombreSucursal(sid))+' · '+fechaCentral(v.fecha)+' · '+(v.precio==null?'Usar global':pesosStock(v.precio))+' · '+v.por;
      tarifas.append(item);
    }
    panel.append(tarifas);
    if(!t.codigo&&t.desde&&!a.incompleto&&!a.sinReglas){
      const select=document.createElement('select');select.add(new Option('Destino del traspaso',''));
      listaSucursales().filter(s=>s.id!==a.sid).forEach(s=>select.add(new Option(s.nombre,s.id)));
      panel.append(select);
      botonStock(panel,'Enviar traspaso',()=>enviarStock(a,t,select.value));
    }
  }
  panel.scrollIntoView({block:'nearest'});
}
async function tarifaStock(a,t,sid){
  const valor=prompt('Precio por envase en MXN · '+(sid==='*'?'Global':'Sucursal. Deja vacío para volver al precio global.'),t.precio??'');
  if(valor===null) return;
  const precio=valor.trim()===''?null:Number(valor);
  if(precio===null?sid==='*':!(precio>0&&Number.isFinite(precio))) throw Error('Precio inválido.');
  const clave=sid+'/'+t.id;
  await fcDb.runTransaction(async tx=>{
    const snap=await tx.get(a.tarifas),d=snap.exists?JSON.parse(snap.data().registro):{};
    if(!vigenteStock(a)||!a.admin||JSON.stringify(d[clave])!==JSON.stringify(a.precios[clave])) throw Error('Actualiza las tarifas antes de guardar.');
    (d[clave]??=[]).unshift({precio,fecha:Date.now(),por:_quienSync()});
    tx.set(a.tarifas,{registro:JSON.stringify(d)});
  });
  if(vigenteStock(a)){auditar('Tarifa de tinta',clave+' · '+(precio??'global'));await abrirStock();}
}
async function enviarStock(a,t,destino){
  if(!a.admin||t.codigo||!destino||destino===a.sid) throw Error('Elige otra sucursal.');
  const piezas=Number(prompt('Piezas cerradas a enviar · '+t.caja+' piezas por caja'));
  if(!piezas) return;
  const ml=piezas*t.envase;
  if(!Number.isSafeInteger(piezas)||piezas<1||ml>t.saldo) throw Error('Revisa las piezas y el saldo.');
  const ref=fcDb.collection('traspasos').doc('TR-'+crypto.randomUUID());
  if(!confirm('Confirma que tienes '+piezas+' piezas cerradas de '+t.nombre+' para enviar a '+nombreSucursal(destino)+'.')) return;
  await guardarStock(a,t.id,ref.id+' · Envío a '+nombreSucursal(destino)+' · −'+ml+' mL',async(d,tx)=>{
    const receptor=datosStock(await tx.get(refStock(destino)));
    if(!receptor.tintas[t.id]?.desde) throw Error('Primero registra el conteo inicial en destino.');
    d.tintas[t.id].movimientos=mlStock(d.tintas[t.id].movimientos-ml);
    tx.set(ref,{id:t.id,piezas,envase:t.envase,origen:a.sid,destino,fecha:Date.now(),por:_quienSync(),recibidas:0,pendiente:true});
  });
}
async function resolverStock(a,v,cancelar){
  const resto=v.piezas-v.recibidas;
  const n=cancelar?resto:Number(prompt('Piezas recibidas ahora',resto));
  if(!n) return;
  if(!a.admin||!Number.isInteger(n)||n<1||n>resto) throw Error('Cantidad inválida.');
  const motivo=cancelar?prompt('Motivo de cancelación. Confirma que las piezas regresaron al origen.')?.trim():'Recepción';
  if(!motivo||!confirm(v.folio+' · '+motivo+' · '+n+' piezas. ¿Confirmar?')) return;
  const ref=fcDb.collection('traspasos').doc(v.folio);
  const ml=n*v.envase;
  await guardarStock(a,v.id,v.folio+' · '+(cancelar?'Cancelación · ':'')+motivo+' · +'+ml+' mL',async(d,tx)=>{
    const r=(await tx.get(ref)).data();
    if(!r?.pendiente||r.recibidas!==v.recibidas||a.sid!==(cancelar?r.origen:r.destino)) throw Error('Traspaso actualizado. Consulta de nuevo.');
    const t=d.tintas[r.id];
    t.movimientos=mlStock(t.movimientos+ml);
    if(cancelar) r.cancelacion={motivo,piezas:n};
    else r.recibidas+=n;
    r.pendiente=!cancelar&&r.recibidas<r.piezas;
    r.actualizado=Date.now();r.responsable=_quienSync();
    tx.set(ref,r);
  });
}
async function excedentesStock(a,pedidos,panel){
  const lineas=[];
  for(const s of listaSucursales()){
    if(s.id===a.sid||!vigenteStock(a)||!a.admin) continue;
    const d=datosStock(await refStock(s.id).get({source:'server'}));
    if(!pedidos.some(t=>d.tintas[t.id]?.desde)) continue;
    const {resumen,incompleto}=await calcularStock(s.id,d,{});
    if(incompleto||resumen.avisos.length){lineas.push(s.nombre+' · Verificar inventario');continue;}
    for(const t of pedidos){
      const f=resumen.filas[t.id];
      if(!f?.desde) continue;
      const n=Math.floor((f.saldo-f.max)/f.envase);
      if(n>0) lineas.push(s.nombre+' · '+t.nombre+' · '+n+' piezas estimadas sobre el máximo. Verifica envases cerrados antes del traspaso.');
    }
  }
  if(!vigenteStock(a)) return;
  const p=document.createElement('p');p.textContent=lineas.join(' / ')||'Sin excedentes registrados.';panel.prepend(p);
}
async function reporteStock(a,modo){
  if(!vigenteStock(a)||!puedeAjustar('exportar')) return;
  const filas=Object.values(a.resumen.filas).filter(t=>t.desde&&(modo!=='pedido'||t.cajas));
  if(!filas.length) throw Error('No hay tintas para este reporte.');
  const tabla=[['Familia','Código','SKU','Nombre','Saldo mL','Mín.','Máx.','Pzas/caja','Pedir cajas'],...filas.map(t=>[t.familia,t.id,t.sku||"",t.nombre,t.saldo,t.min,t.max,t.caja,t.cajas])];
  if(modo==='csv'){
    const csv=tabla.map(f=>f.map(v=>'"'+String(v).replace(/^\s*[=+@-]/,"'$&").replaceAll('"','""')+'"').join(',')).join('\r\n');
    return vistaTexto('Inventario-'+a.sid+'.csv','\uFEFF'+csv,'text/csv;charset=utf-8');
  }
  await _estLibPDF();
  if(!vigenteStock(a)||!puedeAjustar('exportar')) return;
  const pdf=new jspdf.jsPDF({orientation:'landscape',unit:'pt',format:'letter'});
  pdf.setFontSize(12);
  pdf.text((modo==='pedido'?'Pedido sugerido':'Inventario estimado')+' · '+nombreSucursal(a.sid)+' · '+fechaCentral(Date.now())+(a.resumen.avisos.length?' · Revisar consumo parcial':''),30,30);
  pdf.autoTable({head:[tabla[0]],body:tabla.slice(1),startY:48,margin:30,styles:{fontSize:9,overflow:'linebreak'},headStyles:{fillColor:[21,69,120]}});
  await recuperarDestino(claveReporte());
  return vistaInforme({doc:pdf,nombre:(modo==='pedido'?'Pedido-':'Inventario-')+a.sid+'.pdf',destino:salidaReporte(),imprimir:modo!=='pedido',sesion:a.s,validar:()=>vigenteStock(a)});
}

function ajustarPedidos(resumen,sid,viajes){
  for(const t of Object.values(resumen.filas)){
    if(!t.desde) continue;
    t.entrante=viajes.filter(v=>v.destino===sid&&v.id===t.id&&v.pendiente)
      .reduce((ml,v)=>ml+(v.piezas-v.recibidas)*v.envase,0);
    const disponible=t.saldo+t.entrante;
    const punto=Math.min(t.max,Math.max(t.min,t.mes*10/30));
    t.pedido=t.familia!=='Maxitoner'&&disponible<=punto?Math.max(0,Math.ceil((t.max-disponible)/t.envase)):0;
    t.cajas=Math.ceil(t.pedido/t.caja);
  }
}
async function editarSkuGlobal(a,t){
  const anterior=FC_AUTH.config.skuGlobal?.[t.id]||'';
  const entrada=prompt('SKU global de '+t.nombre+'. Se respetan las excepciones locales. Vacío para retirar.',anterior);
  if(entrada===null||entrada.trim()===anterior) return;
  const sku=entrada.trim();
  if(sku.length>40) throw Error('El SKU admite hasta 40 caracteres.');
  const ref=fcDb.collection('config').doc('general');
  await fcDb.runTransaction(async tx=>{
    const snap=await tx.get(ref);
    if(!vigenteStock(a)||!a.admin) throw Error('Cambió la sesión.');
    const globales=snap.data()?.skuGlobal||{};
    if((globales[t.id]||'')!==anterior) throw Error('Otro administrador cambió el SKU. Actualiza el inventario.');
    if(sku&&Object.entries(globales).some(([id,v])=>id!==t.id&&v.toUpperCase()===sku.toUpperCase())) throw Error('El SKU global ya está en uso.');
    tx.set(ref,{skuGlobal:{[t.id]:sku}},{merge:true});
  });
  if(!vigenteStock(a)) return;
  (FC_AUTH.config.skuGlobal??={})[t.id]=sku;
  auditar('SKU global',t.id+' · '+(sku||'Retirado'));
  await abrirStock();
}
async function consultarTiendas(btn){
  const a=estadoInventario,panel=campoProd('listaTiendas');
  if(!a?.admin||!vigenteStock(a)||!a.resumen) return alert('Primero actualiza el inventario.');
  btn.disabled=true;panel.textContent='Consultando…';
  try{
    const viajes=await fcDb.collection('traspasos').where('pendiente','==',true).get({source:'server'});
    const pendientes=viajes.docs.map(d=>d.data());
    if(!vigenteStock(a)) return;
    panel.replaceChildren();
    for(const s of listaSucursales()){
      if(!vigenteStock(a)) return;
      const fila=document.createElement('article'),titulo=document.createElement('strong'),info=document.createElement('p');
      titulo.textContent=s.nombre;fila.append(titulo,info);panel.append(fila);
      try{
        const datos=datosStock(await refStock(s.id).get({source:'server'}));
        if(!vigenteStock(a)) return;
        const n=Object.values(datos.tintas).filter(t=>t.desde).length;
        if(!n){info.textContent='Sin conteos registrados';continue;}
        const {resumen,incompleto}=await calcularStock(s.id,datos,a.precios);
        if(!vigenteStock(a)) return;
        if(incompleto){info.textContent='Consulta incompleta. Revisa los conteos.';continue;}
        ajustarPedidos(resumen,s.id,pendientes);
        const lista=Object.values(resumen.filas).filter(t=>t.desde);
        const enCamino=pendientes.filter(v=>v.destino===s.id).length;
        const valor=lista.reduce((total,t)=>total+Math.max(0,t.saldo)*(t.precio||0)/t.envase,0);
        info.textContent=n+' tintas con conteo · '+lista.filter(t=>t.saldo<=t.min).length+' en mínimo o por debajo · '+
          lista.reduce((total,t)=>total+t.cajas,0)+' cajas sugeridas · '+enCamino+' traspasos entrantes · '+
          pesosStock(valor)+(lista.some(t=>t.precio==null)?' (valor parcial)':' estimados')+' · '+resumen.avisos.length+' tickets por revisar';
        const detalle=document.createElement('details');detalle.innerHTML='<summary>Existencias y pedidos</summary>';
        for(const t of lista){
          const p=document.createElement('p');
          p.textContent=[t.familia,t.nombre,t.sku,t.saldo+' mL',t.estado,t.cajas?'Pedir '+t.cajas+' cajas':''].filter(Boolean).join(' · ');
          detalle.append(p);
        }
        fila.append(detalle);
      }catch(e){info.textContent='Consulta incompleta · '+e.message;}
    }
  }catch(e){if(vigenteStock(a)) panel.textContent=e.message;}
  finally{btn.disabled=false;}
}

let consultaInicio=null;
function mostrarAlertaStock(a){
  const boton=campoProd('alertaExistencias');
  if(a.s!==contextoSeguro()||!puedeAjustar('inventario')) return;
  const bajas=Object.values(a.resumen.filas).filter(t=>t.desde&&t.saldo<=t.min);
  boton.hidden=!a.incompleto&&!bajas.length;
  boton.textContent=a.incompleto?'Inventario incompleto · Revisar conteos':
    'Inventario · '+bajas.length+' en mínimo o por debajo · '+bajas.slice(0,3).map(t=>t.nombre).join(', ')+' →';
}
async function alertaStockInicio(){
  const s=contextoSeguro(),sid=sucursalTrabajo();
  if(!puedeAjustar('inventario')||!fcDb||!SYNC.listo||!SYNC.primeraCarga.historial||!navigator.onLine||
     !campoProd('tab-inicio').classList.contains('activo')) return;
  if(consultaInicio?.s===s&&Date.now()-consultaInicio.fecha<300000) return;
  const peticion=consultaInicio={s,fecha:Date.now()};
  try{
    const d=datosStock(await refStock(sid).get({source:'server'}));
    if(peticion!==consultaInicio||s!==contextoSeguro()) return;
    const fechas=Object.values(d.tintas).map(t=>t.desde).filter(Boolean);
    if(!fechas.length) return;
    // Evitar consultas grandes del archivo fuera de Inventario.
    if(Math.min(...fechas)<Date.now()-30*86400000){
      const b=campoProd('alertaExistencias');b.hidden=false;b.textContent='Hay conteos de más de 30 días · Revisar inventario →';return;
    }
    const resultado=await calcularStock(sid,d,{});
    if(peticion===consultaInicio) mostrarAlertaStock({s,...resultado});
  }catch{if(peticion===consultaInicio) consultaInicio=null;}
}
