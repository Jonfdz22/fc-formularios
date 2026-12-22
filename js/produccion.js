// Datos de trabajo locales por cuenta y sucursal.
const campoProd = id => document.getElementById(id);
function listaLocal(tipo) {
  if (!claveMezcla) return [];
  if (tipo==='pausas') return almacenMezcla.pausas.slice();
  const lista = JSON.parse(localStorage.getItem(claveMezcla + ':' + tipo) || '[]');
  if (!Array.isArray(lista)) throw Error('Lista local inválida');
  return lista;
}
function escribirLista(tipo, lista) {
  if (!claveMezcla) return false;
  try {
    localStorage.setItem(claveMezcla + ':' + tipo, JSON.stringify(lista));
    programarTrabajo();
    return true;
  } catch {
    alert('No se pudo guardar. Revisa el espacio disponible.');
    return false;
  }
}

function idFavorita(f) {
  return JSON.stringify([!!f.esPropia, f.id || [f.codigo,f.nombre,f.marca,f.base_color,f.tipo_pintura || f.linea,f.producto,f.cliente]]);
}
function textoFavorita(f) {
  return listaLocal('favoritas').includes(idFavorita(f)) ? '★ Quitar favorita' : '☆ Favorita';
}
function alternarFavorita(i, btn) {
  const f = window.busquedaActual[i];
  if (!f || !_tabPermitida('tab-prep')) return;
  const ids = new Set(listaLocal('favoritas'));
  const id = idFavorita(f);
  if (!ids.delete(id)) ids.add(id);
  if (!escribirLista('favoritas', [...ids])) return;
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
  const key = claveLimite();
  const max = key && Number(localStorage.getItem(key));
  const ml = Object.values(SESION_IGUALAR.tintas).reduce((a,b)=>a+b,0)/128*(964/32);
  const info = campoProd('capacidad');
  info.classList.toggle('exceso', !!max && ml > max);
  info.textContent = 'Tinta · ' + ml.toFixed(2) + ' ml' + (max ? ' de ' + max + ' ml' + (ml > max ? ' · ⚠ Límite superado' : '') : ' · Sin límite configurado');
  const lab = id => rgbLab(campoProd(id).value);
  campoProd('distancia').textContent = ' ΔE00 ' + deltaE00(lab('tonoMeta'), lab('tonoReal')).toFixed(2);
}

function resumenAcumulado(h, ajustes) {
  if (!ajustes.length) return '';
  const revisar = '<p>Fórmula final pendiente de revisión. Verifica las dosis y los envases de cada ajuste.</p>';
  const suma = new Map();
  for (const r of [h,...ajustes]) {
    if (Number(r.cantidad ?? 1) !== 1) return revisar;
    for (const linea of String(r.formula || '').trim().replace(/\|$/,'').split(/[|\n]/)) {
      const m = /^([^=]+)=([^=]+)$/.exec(linea);
      if (!m || !m[1].trim()) return revisar;
      const nombre = m[1].trim().toUpperCase();
      const partes = m[2].replace(/\s*\(~[0-9.]+ (?:mL|LT)\)\s*$/, "").split('+');
      for (const parte of partes) {
        if (!/(?:\/(?:32|64|128|256|512)|hoz|oz|onzas?|ml|cc|lt|litros?)\s*$/i.test(parte)) return revisar;
        const n = parsearCantidadA128(parte);
        if (!(n > 0) || !Number.isFinite(n)) return revisar;
        suma.set(nombre,(suma.get(nombre) || 0) + n);
      }
    }
  }
  const lineas = [...suma].map(([t,n])=>safe(t)+' = '+formatearOZExacto(n));
  return '<section class="total-tintes"><b>Fórmula final acumulada · aprox. a 1/512</b><pre>'+lineas.join('\n')+'</pre></section>';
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
