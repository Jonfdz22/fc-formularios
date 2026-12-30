/* ==========================================================================
   FC FORMULARIOS V4 — ESTADÍSTICAS Y REPORTES (Excel + PDF)
   Config → 📊 Estadísticas y Reportes
   - Calcula todo a partir de window.HISTORIAL_PREP (el mismo historial de la app).
   - Excel con varias hojas y gráficas (librería ExcelJS) y PDF ejecutivo (jsPDF).
   - Las librerías se cargan SOLO al descargar (no hacen más lenta la app).
   ========================================================================== */

const EST_MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
const EST_DIAS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const EST_PALETA = ["#0ea5e9", "#6366f1", "#10b981", "#f59e0b", "#ef4444", "#8b5cf6", "#14b8a6", "#f97316", "#64748b", "#ec4899"];
const EST_AZUL = "#0b5c8a";       // color de encabezados
const ML_POR_OZ = 30.125;         // mismo valor que usa el resto de la app

/* ---------- utilidades ---------- */
function _estPad(n) { return String(n).padStart(2, "0"); }
function _estFechaCorta(d) { return _estPad(d.getDate()) + "/" + _estPad(d.getMonth() + 1) + "/" + d.getFullYear(); }
function _estFechaHora(d) { return _estFechaCorta(d) + " " + _estPad(d.getHours()) + ":" + _estPad(d.getMinutes()); }
function _estISO(d) { return d.getFullYear() + "-" + _estPad(d.getMonth() + 1) + "-" + _estPad(d.getDate()); }
function _estNum(n, dec = 0) { return (Number(n) || 0).toLocaleString("es-MX", { minimumFractionDigits: dec, maximumFractionDigits: dec }); }
function _estPct(a, b) { return b > 0 ? (a / b) : 0; }
function _estCorta(t, n) { t = String(t == null ? "" : t); return t.length > n ? t.slice(0, n - 1) + "…" : t; }
function _estInicioSemana(d) { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); const dow = (x.getDay() + 6) % 7; x.setDate(x.getDate() - dow); return x; }

function _estLitros(tamano) {
  const t = String(tamano || "");
  let m = t.match(/\((\d+(?:\.\d+)?)\s*LT\)/i) || t.match(/(\d+(?:\.\d+)?)\s*LT/i);
  if (m) return parseFloat(m[1]);
  if (/GAL/i.test(t)) return 4;
  if (/CUBETA/i.test(t)) return 19;
  return 0;
}
function _estNombreTamano(l) { return l === 1 ? "Litro (1 LT)" : l === 4 ? "Galón (4 LT)" : l === 19 ? "Cubeta (19 LT)" : (l > 0 ? l + " LT" : "Sin tamaño"); }

/** Convierte un texto de cantidad ("2 HOZ + 5/64", "1/32", "12 oz") a onzas. null si no se entiende. */
function _estOnzasDeTexto(txt) {
  let total = 0, ok = false;
  for (let p of String(txt || "").split("+")) {
    p = p.trim().toLowerCase();
    if (!p) continue;
    let m = p.match(/^(\d+(?:\.\d+)?)\s*(ml|cc)$/);
    if (m) { total += parseFloat(m[1]) / ML_POR_OZ; ok = true; continue; }
    m = p.match(/^(\d+(?:\.\d+)?)\s*(lt|l|litros?)$/);
    if (m) { total += parseFloat(m[1]) * 1000 / ML_POR_OZ; ok = true; continue; }
    m = p.match(/^(\d+(?:\.\d+)?)\s*(hoz|h|onzas?|oz)?$/);
    if (m) { total += parseFloat(m[1]); ok = true; continue; }
    m = p.match(/^(\d+(?:\.\d+)?)\s*\/\s*(\d+)\s*(hoz|oz)?$/);
    if (m && parseFloat(m[2]) > 0) { total += parseFloat(m[1]) / parseFloat(m[2]); ok = true; continue; }
    return null;
  }
  return ok ? total : null;
}

/** "Y3 = 2 HOZ + 5/64 | L = 1/64"  →  [{tinta:"Y3", oz:2.078}, ...] */
function _estParsearFormula(texto) {
  const out = [];
  String(texto || "").replace(/\s*\(~[0-9.]+ (?:mL|LT)\)/gi,"").split(/[|\n]/).forEach(seg => {
    seg = seg.trim();
    if (!seg) return;
    let tinta, cant;
    let m = seg.match(/^(.+?)\s*=\s*(.+)$/);
    if (m) { tinta = m[1]; cant = m[2]; }
    else { m = seg.match(/^([A-Za-z0-9ÁÉÍÓÚÑáéíóúñ\-\.]+)\s+(.+)$/); if (!m) return; tinta = m[1]; cant = m[2]; }
    const oz = _estOnzasDeTexto(cant);
    if (oz != null && oz > 0) out.push({ tinta: tinta.trim().toUpperCase(), oz });
  });
  return out;
}

/* ---------- periodo ---------- */
function estRangoPeriodo() {
  const a = document.getElementById("estDesde")?.value || "";
  const b = document.getElementById("estHasta")?.value || "";
  const desde = a ? new Date(a + "T00:00:00") : null;
  const hasta = b ? new Date(b + "T23:59:59") : null;
  return { desde, hasta };
}

function estPeriodoRapido(clave) {
  const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
  let d = null, h = new Date(hoy);
  if (clave === "hoy") d = new Date(hoy);
  else if (clave === "semana") d = _estInicioSemana(hoy);
  else if (clave === "mes") d = new Date(hoy.getFullYear(), hoy.getMonth(), 1);
  else if (clave === "mesant") { d = new Date(hoy.getFullYear(), hoy.getMonth() - 1, 1); h = new Date(hoy.getFullYear(), hoy.getMonth(), 0); }
  else if (clave === "30") { d = new Date(hoy); d.setDate(d.getDate() - 29); }
  else if (clave === "anio") d = new Date(hoy.getFullYear(), 0, 1);
  else if (clave === "todo") { d = null; h = null; }
  document.getElementById("estDesde").value = d ? _estISO(d) : "";
  document.getElementById("estHasta").value = h ? _estISO(h) : "";
  document.querySelectorAll("#estRapidos .est-chip").forEach(b => b.classList.toggle("activo", b.dataset.k === clave));
  estActualizarVistaPrevia();
}

function estActualizarVistaPrevia() {
  const el = document.getElementById("estVistaPrevia");
  if (!el) return;
  const { desde, hasta } = estRangoPeriodo();
  const regs = _estRegistros(desde, hasta);
  const prep = regs.filter(r => r.tipo === "preparacion").length;
  el.innerHTML = regs.length
    ? `En este periodo hay <b>${regs.length}</b> registros (<b>${prep}</b> preparaciones).`
    : `No hay registros en este periodo.`;
}

function _estRegistros(desde, hasta, fuente) {
  const out = [];
  (fuente || window.HISTORIAL_PREP || []).forEach(h => {
    const ts = h.timestamp || 0;
    if ((desde || hasta) && !ts) return;
    if (desde && ts < desde.getTime()) return;
    if (hasta && ts > hasta.getTime()) return;
    out.push(h);
  });
  return out;
}

/* ---------- de dónde salen los datos (esta sucursal, otra o todas) ---------- */
async function _estHistorialDeNube(sid) {
  const snap = await fcCol("historial", sid).get({ source: "server" });
  const out = [];
  snap.forEach(d => { const x = d.data(); if (!x || x.borrado || !x.d) return; try { const it = JSON.parse(x.d); it.id = d.id; out.push(it); } catch (e) {} });
  return out;
}

/** Devuelve { fuente, sucursalId, multi, sucursalTexto } según lo elegido en el selector. */
async function _estElegirDatos(aviso) {
  if (!puedeAjustar("reportes")) throw Error("Sin permiso para reportes");
  if ((localStorage.getItem("fc_data_sucursal") || "shagun") !== sucursalTrabajo()) throw Error("Espera a que cargue la sucursal.");
  const sel = (document.getElementById("estSucursal") || {}).value || "";
  const actual = (typeof sucursalTrabajo === "function") ? sucursalTrabajo() : "shagun";
  const nom = id => (typeof nombreSucursal === "function" ? nombreSucursal(id) : id);
  if (sel && sel !== actual && !esAdminActual()) throw Error("Solo puedes consultar tu sucursal");
  if (!sel || sel === actual) return { fuente: window.HISTORIAL_PREP || [], sucursalId: actual, multi: false, sucursalTexto: nom(actual) };
  if (!navigator.onLine) throw new Error("Para ver otra sucursal se necesita internet.");
  if (sel !== "TODAS") {
    if (aviso) aviso.textContent = "⏳ Leyendo datos de " + nom(sel) + "…";
    return { fuente: await _estHistorialDeNube(sel), sucursalId: sel, multi: false, sucursalTexto: nom(sel) };
  }
  const todas = [];
  const ids = (typeof listaSucursales === "function" ? listaSucursales() : []).map(x => x.id);
  for (const id of ids) {
    if (aviso) aviso.textContent = "⏳ Leyendo " + nom(id) + "…";
    let lista;
    if (id === actual) lista = (window.HISTORIAL_PREP || []).slice();
    else { try { lista = await _estHistorialDeNube(id); } catch (e) { lista = []; } }
    lista.forEach(h => todas.push(Object.assign({}, h, { sucursalId: id })));
  }
  return { fuente: todas, sucursalId: "", multi: true, sucursalTexto: "Todas las sucursales" };
}

/* ---------- cálculo de todas las estadísticas ---------- */
function _estAcum(mapa, clave, campos) {
  let o = mapa.get(clave);
  if (!o) { o = Object.assign({ clave }, campos()); mapa.set(clave, o); }
  return o;
}

function calcularEstadisticas(desde, hasta, opc = {}) {
  const fuente = opc.fuente || null;
  const regs = _estRegistros(desde, hasta, fuente);
  const esLineaProd = (typeof lineaDeProducto === "function") ? lineaDeProducto : () => "TODAS";
  const R = []; // registros normalizados

  regs.forEach(h => {
    const tipo = h.tipo === "conversion" ? "conversion" : (h.tipo === "ajuste" ? "ajuste" : "preparacion");
    const f = h.timestamp ? new Date(h.timestamp) : null;
    const envases = tipo === "preparacion" ? Math.max(1, parseInt(h.cantidad, 10) || 1) : 0;
    const lt = _estLitros(h.tamano);
    const linea = h.tipo_pintura || h.linea || esLineaProd(h.producto);
    R.push({
      h, tipo, f, envases, sucursal: h.sucursalId || opc.sucursalId || "",
      litros: tipo === "preparacion" ? lt * envases : 0,
      lt,
      usuario: (h.usuario || "Sin operador").toString().trim() || "Sin operador",
      cliente: (h.cliente || "").toString().trim() || "Sin cliente (mostrador)",
      conCliente: !!(h.cliente && String(h.cliente).trim()),
      marca: (h.marca || "SHERWIN WILLIAMS").toString().trim().toUpperCase(),
      producto: (h.producto || "SIN PRODUCTO").toString().trim().toUpperCase(),
      linea: linea === "TODAS" ? "Otra / sin clasificar" : (linea === "BASE AGUA" ? "Base Agua" : linea === "BASE SOLVENTE" ? "Base Solvente" : linea),
      colorClave: (h.codigo || "S/C") + "|" + (h.marca || "SHERWIN WILLIAMS"),
      tintas: tipo === "conversion" ? [] : _estParsearFormula(h.formula)
    });
  });

  const prep = R.filter(r => r.tipo === "preparacion");
  const conv = R.filter(r => r.tipo === "conversion");
  const ajus = R.filter(r => r.tipo === "ajuste");
  const conTiempo = R.filter(r => r.f);

  // ----- agrupadores genéricos -----
  const agrupar = (lista, fnClave, extra) => {
    const m = new Map();
    lista.forEach(r => {
      const o = _estAcum(m, fnClave(r), () => Object.assign({ prep: 0, envases: 0, litros: 0, conv: 0, ajustes: 0, clientes: new Set(), colores: new Set(), productos: new Map(), coloresCnt: new Map(), ultima: null }, extra ? extra() : {}));
      if (r.tipo === "preparacion") {
        o.prep++; o.envases += r.envases; o.litros += r.litros;
        o.productos.set(r.producto, (o.productos.get(r.producto) || 0) + 1);
        const cn = (r.h.codigo || "S/C") + " " + (r.h.nombre || "");
        o.coloresCnt.set(cn, (o.coloresCnt.get(cn) || 0) + 1);
        o.colores.add(r.colorClave);
      } else if (r.tipo === "conversion") o.conv++;
      else o.ajustes++;
      if (r.conCliente) o.clientes.add(r.cliente);
      if (r.f && (!o.ultima || r.f > o.ultima)) o.ultima = r.f;
    });
    return Array.from(m.values());
  };
  const tope = (mapa) => { let b = null, n = 0; mapa.forEach((v, k) => { if (v > n) { n = v; b = k; } }); return b || "—"; };

  // ----- por operador -----
  const operadores = agrupar(R, r => r.usuario).map(o => Object.assign(o, { productoFav: tope(o.productos), colorFav: tope(o.coloresCnt), nClientes: o.clientes.size }))
    .sort((a, b) => b.prep - a.prep || b.litros - a.litros);

  // ----- por cliente (solo clientes con nombre; "mostrador" aparte) -----
  const clientesTodos = agrupar(R, r => r.cliente).map(o => Object.assign(o, { productoFav: tope(o.productos), colorFav: tope(o.coloresCnt), nColores: o.colores.size }))
    .sort((a, b) => b.prep - a.prep || b.litros - a.litros);

  // ----- marcas / líneas / productos / base color -----
  const marcas = agrupar(R, r => r.marca).sort((a, b) => b.prep - a.prep);
  const lineas = agrupar(R, r => r.linea).sort((a, b) => b.prep - a.prep);
  const productos = agrupar(R, r => r.producto).sort((a, b) => b.prep - a.prep);
  const bases = agrupar(R, r => ((r.h.base || "—") + "").toUpperCase().trim() || "—").sort((a, b) => b.prep - a.prep);

  // ----- tamaños -----
  const tamanos = agrupar(prep, r => r.lt).sort((a, b) => a.clave - b.clave);

  // ----- colores más pedidos -----
  const mc = new Map();
  prep.forEach(r => {
    const o = _estAcum(mc, r.colorClave, () => ({ codigo: r.h.codigo || "S/C", nombre: r.h.nombre || "", marca: r.marca, prep: 0, envases: 0, litros: 0, clientes: new Set(), ultima: null, productos: new Map() }));
    o.prep++; o.envases += r.envases; o.litros += r.litros;
    if (r.conCliente) o.clientes.add(r.cliente);
    o.productos.set(r.producto, (o.productos.get(r.producto) || 0) + 1);
    if (r.f && (!o.ultima || r.f > o.ultima)) o.ultima = r.f;
  });
  const colores = Array.from(mc.values()).map(o => Object.assign(o, { productoFav: tope(o.productos), nClientes: o.clientes.size })).sort((a, b) => b.prep - a.prep || b.litros - a.litros);

  // ----- tintas consumidas -----
  const mt = new Map();
  R.forEach(r => {
    if (!r.tintas.length) return;
    const mult = r.tipo === "preparacion" ? r.envases : 1;
    r.tintas.forEach(t => {
      const codigo=aliasStock.get(normalizar(t.tinta));
      const nombre=codigo?tintasStock.find(v=>v[0]===codigo)[1]:t.tinta;
      const o = _estAcum(mt, /INDUSTRIAL/i.test(r.linea)?r.linea+' · '+t.tinta:nombre, () => ({ oz: 0, usos: 0, ozAjuste: 0 }));
      const oz = t.oz * mult;
      o.oz += oz; o.usos++;
      if (r.tipo === "ajuste") o.ozAjuste += oz;
    });
  });
  const tintas = Array.from(mt.values()).sort((a, b) => b.oz - a.oz);
  const ozTotal = tintas.reduce((s, t) => s + t.oz, 0);

  // ----- tiempo -----
  const mDia = new Map(), mSem = new Map(), mMes = new Map();
  const base0 = () => ({ prep: 0, envases: 0, litros: 0, conv: 0, ajustes: 0 });
  const sumar = (o, r) => { if (r.tipo === "preparacion") { o.prep++; o.envases += r.envases; o.litros += r.litros; } else if (r.tipo === "conversion") o.conv++; else o.ajustes++; };
  conTiempo.forEach(r => {
    const dia = new Date(r.f.getFullYear(), r.f.getMonth(), r.f.getDate());
    const sem = _estInicioSemana(r.f);
    const od = _estAcum(mDia, _estISO(dia), () => Object.assign({ fecha: dia }, base0())); sumar(od, r);
    const os = _estAcum(mSem, _estISO(sem), () => Object.assign({ fecha: sem }, base0())); sumar(os, r);
    const mk = r.f.getFullYear() + "-" + _estPad(r.f.getMonth() + 1);
    const om = _estAcum(mMes, mk, () => Object.assign({ fecha: new Date(r.f.getFullYear(), r.f.getMonth(), 1) }, base0())); sumar(om, r);
  });
  const porDia = Array.from(mDia.values()).sort((a, b) => a.fecha - b.fecha);
  const porSemana = Array.from(mSem.values()).sort((a, b) => a.fecha - b.fecha);
  const porMes = Array.from(mMes.values()).sort((a, b) => a.fecha - b.fecha);

  // ----- horarios (mapa de calor día de la semana × hora) -----
  const calor = Array.from({ length: 7 }, () => Array(24).fill(0));
  const porDow = Array.from({ length: 7 }, (_, i) => ({ dow: i, nombre: EST_DIAS[i], prep: 0, litros: 0 }));
  const porHora = Array.from({ length: 24 }, (_, i) => ({ hora: i, prep: 0, litros: 0 }));
  prep.forEach(r => {
    if (!r.f) return;
    calor[r.f.getDay()][r.f.getHours()]++;
    porDow[r.f.getDay()].prep++; porDow[r.f.getDay()].litros += r.litros;
    porHora[r.f.getHours()].prep++; porHora[r.f.getHours()].litros += r.litros;
  });

  // ----- resumen -----
  const totalEnvases = prep.reduce((s, r) => s + r.envases, 0);
  const totalLitros = prep.reduce((s, r) => s + r.litros, 0);
  const diasActivos = new Set(prep.filter(r => r.f).map(r => _estISO(r.f))).size;
  const clientesNombrados = new Set(R.filter(r => r.conCliente).map(r => r.cliente));
  const nSinCliente = prep.filter(r => !r.conCliente).length;
  const ajustesDeFolio = new Set();
  ajus.forEach(a => { const m = String(a.h.comentarios || "").match(/Origen:\s*([^\s|]+)/); if (m) ajustesDeFolio.add(m[1]); });
  const pico = (arr, key) => arr.reduce((b, x) => (x[key] > (b ? b[key] : -1) ? x : b), null);
  const dowPico = pico(porDow, "prep"), horaPico = pico(porHora, "prep");
  const diaPico = pico(porDia, "prep");

  const resumen = {
    registros: R.length, prep: prep.length, conv: conv.length, ajustes: ajus.length,
    envases: totalEnvases, litros: totalLitros, galones: totalLitros / 4,
    clientes: clientesNombrados.size, nSinCliente,
    coloresDistintos: colores.length,
    diasActivos, promPrepPorDia: diasActivos ? prep.length / diasActivos : 0,
    promLitrosPorDia: diasActivos ? totalLitros / diasActivos : 0,
    tasaAjuste: prep.length ? ajustesDeFolio.size / prep.length : 0,
    ticketsAjustados: ajustesDeFolio.size,
    ozTotal, mlTotal: ozTotal * ML_POR_OZ,
    propias: (window.FORMULAS_PROPIAS || []).length,
    emerald: prep.filter(r => r.h.esEmerald).length,
    clientesRegistrados: (window.CLIENTES || []).length,
    operadorTop: operadores[0] && operadores[0].prep ? operadores[0].clave : "—",
    clienteTop: (clientesTodos.find(c => c.clave.indexOf("Sin cliente") !== 0) || {}).clave || "—",
    colorTop: colores[0] ? colores[0].codigo + " " + colores[0].nombre : "—",
    productoTop: (productos.find(p => p.prep > 0) || {}).clave || "—",
    marcaTop: (marcas.find(p => p.prep > 0) || {}).clave || "—",
    tintaTop: tintas[0] ? "—" : "—",
    diaSemanaPico: dowPico && dowPico.prep ? dowPico.nombre : "—",
    horaPico: horaPico && horaPico.prep ? _estPad(horaPico.hora) + ":00 – " + _estPad(horaPico.hora) + ":59" : "—",
    diaPico: diaPico && diaPico.prep ? _estFechaCorta(diaPico.fecha) + " (" + diaPico.prep + ")" : "—"
  };
  const tintasArr = Array.from(mt.entries()).sort((a, b) => b[1].oz - a[1].oz);
  resumen.tintaTop = tintasArr[0] ? tintasArr[0][0] : "—";
  // tabla de tintas con nombre
  const tintasTabla = tintasArr.map(([tinta, v]) => ({ tinta, oz: v.oz, ml: v.oz * ML_POR_OZ, usos: v.usos, ozAjuste: v.ozAjuste, pct: _estPct(v.oz, ozTotal) }));

  // ----- periodo anterior (misma duración) para comparar -----
  let anterior = null;
  if (desde && hasta) {
    const dur = hasta.getTime() - desde.getTime();
    const dA = new Date(desde.getTime() - dur - 1000), hA = new Date(desde.getTime() - 1000);
    const rA = _estRegistros(dA, hA, fuente);
    let pA = 0, lA = 0;
    rA.forEach(h => { if (h.tipo !== "conversion" && h.tipo !== "ajuste") { const e = Math.max(1, parseInt(h.cantidad, 10) || 1); pA++; lA += _estLitros(h.tamano) * e; } });
    anterior = { prep: pA, litros: lA, conv: rA.filter(h => h.tipo === "conversion").length, ajustes: rA.filter(h => h.tipo === "ajuste").length, desde: dA, hasta: hA };
  }

  // ----- comparativo entre sucursales (solo cuando hay datos de varias) -----
  const sucMap = new Map();
  R.forEach(r => {
    const o = _estAcum(sucMap, r.sucursal || "—", () => ({ prep: 0, envases: 0, litros: 0, conv: 0, ajustes: 0, clientes: new Set(), colores: new Map(), operadores: new Map() }));
    if (r.tipo === "preparacion") {
      o.prep++; o.envases += r.envases; o.litros += r.litros;
      const cn = (r.h.codigo || "S/C") + " " + (r.h.nombre || ""); o.colores.set(cn, (o.colores.get(cn) || 0) + 1);
      o.operadores.set(r.usuario, (o.operadores.get(r.usuario) || 0) + 1);
    } else if (r.tipo === "conversion") o.conv++; else o.ajustes++;
    if (r.conCliente) o.clientes.add(r.cliente);
  });
  const sucursales = Array.from(sucMap.values()).map(o => Object.assign(o, { nombre: (typeof nombreSucursal === "function" && o.clave !== "—") ? nombreSucursal(o.clave) : o.clave, nClientes: o.clientes.size, colorTop: tope(o.colores), operadorTop: tope(o.operadores) })).sort((a, b) => b.prep - a.prep);

  return { desde, hasta, sucursales, multi: !!opc.multi, sucursalTexto: opc.sucursalTexto || "", R, prep, conv, ajus, resumen, anterior, operadores, clientes: clientesTodos, marcas, lineas, productos, bases, tamanos, colores, tintas: tintasTabla, porDia, porSemana, porMes, calor, porDow, porHora };
}

/* ==========================================================================
   GRÁFICAS (se dibujan en un canvas y se incrustan como imagen en Excel / PDF)
   ========================================================================== */
function _lienzo(w, h) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const x = c.getContext("2d");
  x.fillStyle = "#ffffff"; x.fillRect(0, 0, w, h);
  x.textBaseline = "middle";
  return [c, x];
}
function _ticksBonitos(max, n = 5) {
  if (max <= 0) return { max: 1, paso: 1 };
  const bruto = max / n, mag = Math.pow(10, Math.floor(Math.log10(bruto)));
  const f = bruto / mag, paso = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * mag;
  return { max: Math.ceil(max / paso) * paso, paso };
}
function _titulo(x, w, titulo, sub) {
  x.fillStyle = "#0f172a"; x.font = "bold 30px Helvetica, Arial, sans-serif"; x.textAlign = "left";
  x.fillText(titulo, 40, 38);
  if (sub) { x.fillStyle = "#64748b"; x.font = "20px Helvetica, Arial, sans-serif"; x.fillText(sub, 40, 70); }
}

function grafBarras(titulo, etiquetas, valores, op = {}) {
  const W = 1200, H = 600, [c, x] = _lienzo(W, H);
  _titulo(x, W, titulo, op.sub);
  const L = 90, R = 30, T = op.sub ? 100 : 80, B = 120;
  const pw = W - L - R, ph = H - T - B;
  const tk = _ticksBonitos(Math.max.apply(null, valores.concat([0])));
  x.font = "18px Helvetica, Arial, sans-serif"; x.textAlign = "right";
  for (let v = 0; v <= tk.max + 1e-9; v += tk.paso) {
    const y = T + ph - (v / tk.max) * ph;
    x.strokeStyle = "#e2e8f0"; x.lineWidth = 1; x.beginPath(); x.moveTo(L, y); x.lineTo(W - R, y); x.stroke();
    x.fillStyle = "#64748b"; x.fillText(_estNum(v, tk.paso < 1 ? 1 : 0), L - 10, y);
  }
  const n = etiquetas.length || 1, ancho = pw / n, bw = Math.min(70, ancho * 0.7);
  const rotar = n > 8 && n * Math.max.apply(null, etiquetas.map(e => String(e).length)) > 60;
  etiquetas.forEach((e, i) => {
    const v = valores[i] || 0, bx = L + ancho * i + (ancho - bw) / 2, bh = (v / tk.max) * ph, by = T + ph - bh;
    x.fillStyle = op.color || EST_PALETA[0]; x.fillRect(bx, by, bw, bh);
    if (n <= 24 && v > 0) { x.fillStyle = "#0f172a"; x.font = "bold 17px Helvetica, Arial, sans-serif"; x.textAlign = "center"; x.fillText(_estNum(v, op.dec || 0), bx + bw / 2, by - 12); }
    x.save(); x.fillStyle = "#334155"; x.font = "17px Helvetica, Arial, sans-serif";
    if (rotar) { x.translate(bx + bw / 2, T + ph + 14); x.rotate(-Math.PI / 4); x.textAlign = "right"; x.fillText(_estCorta(e, 16), 0, 0); }
    else { x.textAlign = "center"; x.fillText(_estCorta(e, 14), bx + bw / 2, T + ph + 22); }
    x.restore();
  });
  x.strokeStyle = "#94a3b8"; x.beginPath(); x.moveTo(L, T + ph); x.lineTo(W - R, T + ph); x.stroke();
  return c.toDataURL("image/png");
}

function _ajustar(x, texto, maxAncho) {
  texto = String(texto == null ? "" : texto);
  if (x.measureText(texto).width <= maxAncho) return texto;
  while (texto.length > 1 && x.measureText(texto + "…").width > maxAncho) texto = texto.slice(0, -1);
  return texto + "…";
}

function grafBarrasH(titulo, etiquetas, valores, op = {}) {
  const n = etiquetas.length || 1;
  const W = 1200, H = Math.max(360, 110 + n * 38), [c, x] = _lienzo(W, H);
  _titulo(x, W, titulo, op.sub);
  const L = 330, R = 120, T = op.sub ? 100 : 80, B = 20, pw = W - L - R, ph = H - T - B, alto = ph / n, bh = Math.min(26, alto * 0.72);
  const max = Math.max.apply(null, valores.concat([0.0001]));
  etiquetas.forEach((e, i) => {
    const v = valores[i] || 0, y = T + alto * i + (alto - bh) / 2, w = (v / max) * pw;
    x.fillStyle = "#334155"; x.font = "19px Helvetica, Arial, sans-serif"; x.textAlign = "right"; x.fillText(_ajustar(x, e, L - 24), L - 12, y + bh / 2);
    x.fillStyle = op.color || EST_PALETA[i % EST_PALETA.length]; if (op.mono !== false) x.fillStyle = op.color || EST_PALETA[0];
    x.fillRect(L, y, Math.max(2, w), bh);
    x.fillStyle = "#0f172a"; x.font = "bold 18px Helvetica, Arial, sans-serif"; x.textAlign = "left"; x.fillText(_estNum(v, op.dec || 0) + (op.unidad ? " " + op.unidad : ""), L + w + 10, y + bh / 2);
  });
  return c.toDataURL("image/png");
}

function grafLinea(titulo, etiquetas, valores, op = {}) {
  const W = 1200, H = 600, [c, x] = _lienzo(W, H);
  _titulo(x, W, titulo, op.sub);
  const L = 90, R = 40, T = op.sub ? 100 : 80, B = 100, pw = W - L - R, ph = H - T - B;
  const tk = _ticksBonitos(Math.max.apply(null, valores.concat([0])));
  x.font = "18px Helvetica, Arial, sans-serif"; x.textAlign = "right";
  for (let v = 0; v <= tk.max + 1e-9; v += tk.paso) {
    const y = T + ph - (v / tk.max) * ph;
    x.strokeStyle = "#e2e8f0"; x.lineWidth = 1; x.beginPath(); x.moveTo(L, y); x.lineTo(W - R, y); x.stroke();
    x.fillStyle = "#64748b"; x.fillText(_estNum(v, tk.paso < 1 ? 1 : 0), L - 10, y);
  }
  const n = valores.length, px = i => L + (n <= 1 ? pw / 2 : (pw * i) / (n - 1)), py = v => T + ph - (v / tk.max) * ph;
  if (n) {
    x.beginPath(); x.moveTo(px(0), T + ph);
    valores.forEach((v, i) => x.lineTo(px(i), py(v))); x.lineTo(px(n - 1), T + ph); x.closePath();
    x.fillStyle = "rgba(14,165,233,0.15)"; x.fill();
    x.beginPath(); valores.forEach((v, i) => (i ? x.lineTo(px(i), py(v)) : x.moveTo(px(i), py(v))));
    x.strokeStyle = op.color || EST_PALETA[0]; x.lineWidth = 4; x.lineJoin = "round"; x.stroke();
    if (n <= 40) valores.forEach((v, i) => { x.beginPath(); x.arc(px(i), py(v), 5, 0, Math.PI * 2); x.fillStyle = "#fff"; x.fill(); x.lineWidth = 3; x.stroke(); });
    const paso = Math.max(1, Math.ceil(n / 14));
    x.fillStyle = "#334155"; x.font = "16px Helvetica, Arial, sans-serif"; x.textAlign = "center";
    etiquetas.forEach((e, i) => { if (i % paso === 0 || i === n - 1) x.fillText(_estCorta(e, 10), px(i), T + ph + 26); });
  }
  x.strokeStyle = "#94a3b8"; x.lineWidth = 1; x.beginPath(); x.moveTo(L, T + ph); x.lineTo(W - R, T + ph); x.stroke();
  return c.toDataURL("image/png");
}

function grafDona(titulo, etiquetas, valores, op = {}) {
  const W = 900, H = 460, [c, x] = _lienzo(W, H);
  _titulo(x, W, titulo, op.sub);
  const total = valores.reduce((s, v) => s + v, 0);
  const cx = 210, cy = 265, r = 150, r2 = 84;
  if (total <= 0) { x.fillStyle = "#64748b"; x.font = "24px Helvetica"; x.textAlign = "center"; x.fillText("Sin datos en este periodo", W / 2, H / 2); return c.toDataURL("image/png"); }
  let a = -Math.PI / 2;
  valores.forEach((v, i) => {
    const ang = (v / total) * Math.PI * 2;
    x.beginPath(); x.arc(cx, cy, r, a, a + ang); x.arc(cx, cy, r2, a + ang, a, true); x.closePath();
    x.fillStyle = EST_PALETA[i % EST_PALETA.length]; x.fill(); x.strokeStyle = "#fff"; x.lineWidth = 3; x.stroke();
    a += ang;
  });
  x.fillStyle = "#0f172a"; x.textAlign = "center"; x.font = "bold 34px Helvetica, Arial, sans-serif"; x.fillText(_estNum(total, op.dec || 0), cx, cy - 8);
  x.fillStyle = "#64748b"; x.font = "18px Helvetica, Arial, sans-serif"; x.fillText(op.centro || "total", cx, cy + 24);
  x.textAlign = "left";
  etiquetas.forEach((e, i) => {
    const y = 125 + i * 76; if (y > H - 20) return;
    x.fillStyle = EST_PALETA[i % EST_PALETA.length]; x.fillRect(400, y - 18, 24, 24);
    x.fillStyle = "#1e293b"; x.font = "bold 28px Helvetica, Arial, sans-serif"; x.textAlign = "left";
    x.fillText(_ajustar(x, e, W - 450), 440, y - 4);
    x.fillStyle = "#475569"; x.font = "25px Helvetica, Arial, sans-serif";
    x.fillText(_estNum(valores[i], op.dec || 0) + "  (" + _estNum(_estPct(valores[i], total) * 100, 1) + "%)", 440, y + 28);
  });
  return c.toDataURL("image/png");
}

/* ==========================================================================
   CARGA DE LIBRERÍAS (solo cuando se necesitan)
   ========================================================================== */
function _pngDims(dataUrl) {
  // El PNG guarda ancho y alto en los bytes 16-23 del archivo
  const b = atob(dataUrl.slice(dataUrl.indexOf(",") + 1, dataUrl.indexOf(",") + 45));
  const n = i => (b.charCodeAt(i) << 24) | (b.charCodeAt(i + 1) << 16) | (b.charCodeAt(i + 2) << 8) | b.charCodeAt(i + 3);
  return { w: n(16), h: n(20) };
}

function _estCargarScript(src) {
  return new Promise((ok, mal) => {
    if (document.querySelector('script[data-est="' + src + '"]')) return ok();
    const s = document.createElement("script");
    s.src = src; s.dataset.est = src; s.onload = () => ok(); s.onerror = () => mal(new Error("No se pudo cargar " + src));
    document.head.appendChild(s);
  });
}
async function _estLibExcel() { if (!window.ExcelJS) await _estCargarScript("js/vendor/exceljs.bare.min.js?v=1"); if (!window.ExcelJS) throw new Error("ExcelJS no disponible"); }
async function _estLibPDF() {
  if (!(window.jspdf && window.jspdf.jsPDF)) await _estCargarScript("js/vendor/jspdf.umd.min.js?v=1");
  if (!(window.jspdf && window.jspdf.jsPDF.API && window.jspdf.jsPDF.API.autoTable)) await _estCargarScript("js/vendor/jspdf.plugin.autotable.min.js?v=1");
  if (!(window.jspdf && window.jspdf.jsPDF)) throw new Error("jsPDF no disponible");
}

function _estDescargar(blob, nombre) {
  const esIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (esIOS && navigator.canShare && window.File) {
    try {
      const archivo = new File([blob], nombre, { type: blob.type });
      if (navigator.canShare({ files: [archivo] })) {
        navigator.share({ files: [archivo], title: nombre }).catch(() => {});
        return;
      }
    } catch (e) { /* cae a la descarga normal */ }
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = nombre;
  document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
}

function _estNombreArchivo(ext, desde, hasta, suc) {
  const rango = (desde || hasta) ? "_" + (desde ? _estISO(desde) : "inicio") + "_a_" + (hasta ? _estISO(hasta) : "hoy") : "_historial-completo";
  return "Estadisticas_RELMA" + (suc ? "_" + String(suc).normalize("NFD").replace(/[^A-Za-z0-9]+/g, "-") : "") + rango + "." + ext;
}

function _estTextoPeriodo(d, h) {
  if (!d && !h) return "Todo el historial";
  return "Del " + (d ? _estFechaCorta(d) : "inicio") + " al " + (h ? _estFechaCorta(h) : _estFechaCorta(new Date()));
}

function _estGranularidad(E) {
  const n = E.porDia.length;
  if (n <= 31) return { clave: "dia", datos: E.porDia, etiqueta: f => _estPad(f.getDate()) + "/" + _estPad(f.getMonth() + 1), nombre: "día" };
  if (E.porSemana.length <= 40) return { clave: "semana", datos: E.porSemana, etiqueta: f => _estPad(f.getDate()) + "/" + _estPad(f.getMonth() + 1), nombre: "semana (inicia lunes)" };
  return { clave: "mes", datos: E.porMes, etiqueta: f => EST_MESES[f.getMonth()].slice(0, 3) + " " + String(f.getFullYear()).slice(2), nombre: "mes" };
}

function _estDelta(actual, previo) {
  if (previo == null) return "";
  if (previo === 0) return actual > 0 ? "▲ nuevo" : "—";
  const p = ((actual - previo) / previo) * 100;
  return (p >= 0 ? "▲ " : "▼ ") + _estNum(Math.abs(p), 0) + "% vs periodo anterior";
}

function _estGraficas(E) {
  const g = _estGranularidad(E);
  const tr = E.tintas.slice(0, 15), co = E.colores.slice(0, 15), op = E.operadores.filter(o => o.prep || o.conv || o.ajustes).slice(0, 12);
  const cl = E.clientes.filter(c => c.clave.indexOf("Sin cliente") !== 0 && c.prep > 0).slice(0, 15);
  const pr = E.productos.filter(p => p.prep > 0).slice(0, 12);
  return {
    tiempoPrep: grafBarras("Preparaciones por " + g.nombre, g.datos.map(d => g.etiqueta(d.fecha)), g.datos.map(d => d.prep), { color: EST_PALETA[0] }),
    tiempoLitros: grafLinea("Litros preparados por " + g.nombre, g.datos.map(d => g.etiqueta(d.fecha)), g.datos.map(d => d.litros), { color: EST_PALETA[2] }),
    tipos: grafDona("Movimientos por tipo", ["Preparaciones", "Conversiones", "Ajustes de tinte"], [E.resumen.prep, E.resumen.conv, E.resumen.ajustes], { centro: "movimientos" }),
    operadores: grafBarrasH("Preparaciones por operador", op.map(o => o.clave), op.map(o => o.prep), { color: EST_PALETA[1] }),
    clientes: grafBarrasH("Clientes con más preparaciones (top 15)", cl.map(c => c.clave), cl.map(c => c.prep), { color: EST_PALETA[3] }),
    marcas: grafDona("Preparaciones por marca", E.marcas.filter(m => m.prep).map(m => m.clave), E.marcas.filter(m => m.prep).map(m => m.prep), { centro: "preparaciones" }),
    lineas: grafDona("Base Agua vs Base Solvente", E.lineas.filter(m => m.prep).map(m => m.clave), E.lineas.filter(m => m.prep).map(m => m.prep), { centro: "preparaciones" }),
    productos: grafBarrasH("Productos más preparados", pr.map(p => p.clave), pr.map(p => p.prep), { color: EST_PALETA[6] }),
    tamanos: grafDona("Preparaciones por tamaño", E.tamanos.map(t => _estNombreTamano(t.clave)), E.tamanos.map(t => t.prep), { centro: "preparaciones" }),
    colores: grafBarrasH("Colores más pedidos (top 15)", co.map(c => c.codigo + " " + _estCorta(c.nombre, 18)), co.map(c => c.prep), { color: EST_PALETA[5] }),
    tintas: grafBarrasH("Tintas más consumidas (onzas, top 15)", tr.map(t => t.tinta), tr.map(t => t.oz), { color: EST_PALETA[4], dec: 1, unidad: "oz" }),
    sucPrep: E.multi ? grafBarrasH("Preparaciones por sucursal", E.sucursales.map(o => o.nombre), E.sucursales.map(o => o.prep), { color: EST_PALETA[0] }) : null,
    sucLitros: E.multi ? grafBarrasH("Litros por sucursal", E.sucursales.map(o => o.nombre), E.sucursales.map(o => o.litros), { color: EST_PALETA[2], dec: 1, unidad: "L" }) : null,
    dow: grafBarras("Preparaciones por día de la semana", E.porDow.map(d => d.nombre.slice(0, 3)), E.porDow.map(d => d.prep), { color: EST_PALETA[7] }),
    hora: grafBarras("Preparaciones por hora del día", E.porHora.filter(h => h.hora >= 6 && h.hora <= 21).map(h => _estPad(h.hora) + "h"), E.porHora.filter(h => h.hora >= 6 && h.hora <= 21).map(h => h.prep), { color: EST_PALETA[8] })
  };
}

/* ==========================================================================
   EXCEL
   ========================================================================== */
async function descargarExcelEstadisticas() {
  const sesion=contextoSeguro();
  if (!autorizarAccion("exportar")) return;
  const { desde, hasta } = estRangoPeriodo();
  const btns = document.querySelectorAll(".est-btn-desc"); btns.forEach(b => b.disabled = true);
  const aviso = document.getElementById("estEstado");
  try {
    if (aviso) aviso.textContent = "⏳ Preparando el Excel…";
    await _estLibExcel();
    const datos = await _estElegirDatos(aviso);
    const E = calcularEstadisticas(desde, hasta, { fuente: datos.fuente, sucursalId: datos.sucursalId, multi: datos.multi, sucursalTexto: datos.sucursalTexto });
    if (!E.R.length) { if (aviso) aviso.textContent = "No hay registros en ese periodo."; return; }
    const G = _estGraficas(E);
    const wb = new ExcelJS.Workbook();
    wb.creator = "FC Formularios · RELMA"; wb.created = new Date();
    const periodo = (E.sucursalTexto ? E.sucursalTexto + " · " : "") + _estTextoPeriodo(desde, hasta);

    const ESTILO = {
      titulo: { font: { name: "Calibri", size: 20, bold: true, color: { argb: "FF0B5C8A" } } },
      sub: { font: { name: "Calibri", size: 11, color: { argb: "FF64748B" } } },
      th: { font: { name: "Calibri", size: 11, bold: true, color: { argb: "FFFFFFFF" } }, fill: { type: "pattern", pattern: "solid", fgColor: { argb: "FF0B5C8A" } }, alignment: { vertical: "middle", horizontal: "center", wrapText: true }, border: { bottom: { style: "thin", color: { argb: "FF0B5C8A" } } } }
    };
    const imagenId = {};
    const poner = (ws, clave, col, fila, ancho = 600) => {
      if (!imagenId[clave]) imagenId[clave] = wb.addImage({ base64: G[clave], extension: "png" });
      const d = _pngDims(G[clave]);
      ws.addImage(imagenId[clave], { tl: { col, row: fila }, ext: { width: ancho, height: Math.round(ancho * d.h / d.w) } });
    };
    const encabezado = (ws, titulo, ncols) => {
      ws.getCell("A1").value = titulo; ws.getCell("A1").style = ESTILO.titulo; ws.getRow(1).height = 30;
      ws.getCell("A2").value = periodo + "  ·  Generado el " + _estFechaHora(new Date()); ws.getCell("A2").style = ESTILO.sub;
      ws.views = [{ showGridLines: false }];
    };
    // Escribe una tabla con estilo (cabecera azul, filas alternas, formatos). Devuelve la fila siguiente a la tabla.
    const tabla = (ws, fila, columnas, filas, op = {}) => {
      const hr = ws.getRow(fila);
      columnas.forEach((c, i) => { const cel = hr.getCell(i + 1); cel.value = c.t; cel.style = ESTILO.th; });
      hr.height = 28;
      filas.forEach((f, ri) => {
        const r = ws.getRow(fila + 1 + ri);
        columnas.forEach((c, ci) => {
          const cel = r.getCell(ci + 1); cel.value = f[ci];
          if (c.fmt) cel.numFmt = c.fmt;
          cel.alignment = { vertical: "middle", horizontal: c.al || (typeof f[ci] === "number" ? "right" : "left"), wrapText: !!c.wrap };
          cel.font = { name: "Calibri", size: 11 };
          if (ri % 2 === 1) cel.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } };
          cel.border = { bottom: { style: "hair", color: { argb: "FFCBD5E1" } } };
        });
      });
      if (op.total) {
        const r = ws.getRow(fila + 1 + filas.length);
        op.total.forEach((v, ci) => {
          const cel = r.getCell(ci + 1); cel.value = v;
          if (columnas[ci].fmt) cel.numFmt = columnas[ci].fmt;
          cel.font = { bold: true, name: "Calibri", size: 11 };
          cel.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFDBEAFE" } };
          cel.border = { top: { style: "thin", color: { argb: "FF0B5C8A" } } };
        });
        return fila + filas.length + 3;
      }
      return fila + filas.length + 2;
    };
    const anchos = (ws, arr) => arr.forEach((w, i) => { ws.getColumn(i + 1).width = w; });
    const seccion = (ws, fila, texto) => { const c = ws.getCell("A" + fila); c.value = texto; c.font = { name: "Calibri", size: 14, bold: true, color: { argb: "FF0B5C8A" } }; ws.getRow(fila).height = 22; return fila + 1; };

    /* ---------- 1. RESUMEN ---------- */
    {
      const ws = wb.addWorksheet("Resumen", { properties: { tabColor: { argb: "FF0B5C8A" } } });
      encabezado(ws, "Estadísticas RELMA · " + (E.sucursalTexto || "Sherwin-Williams"));
      anchos(ws, [36, 3, 36, 3, 36, 3]);
      const r = E.resumen, ant = E.anterior;
      const kpis = [
        ["Preparaciones", r.prep, "0", _estDelta(r.prep, ant && ant.prep)],
        ["Envases / etiquetas", r.envases, "0", ""],
        ["Litros preparados", r.litros, "#,##0.0", _estDelta(r.litros, ant && ant.litros)],
        ["Galones equivalentes", r.galones, "#,##0.0", ""],
        ["Conversiones", r.conv, "0", _estDelta(r.conv, ant && ant.conv)],
        ["Ajustes de tinte", r.ajustes, "0", _estDelta(r.ajustes, ant && ant.ajustes)],
        ["Clientes atendidos", r.clientes, "0", ""],
        ["Colores distintos", r.coloresDistintos, "0", ""],
        ["Días con actividad", r.diasActivos, "0", ""],
        ["Prom. preparaciones por día activo", r.promPrepPorDia, "0.0", ""],
        ["Prom. litros por día activo", r.promLitrosPorDia, "#,##0.0", ""],
        ["Tasa de ajuste (preps. modificadas)", r.tasaAjuste, "0.0%", r.ticketsAjustados + " ticket(s) con ajuste"],
        ["Tintas usadas (onzas)", r.ozTotal, "#,##0.0", "≈ " + _estNum(r.mlTotal / 1000, 2) + " litros de tinte"],
        ["Preparaciones sin cliente", r.nSinCliente, "0", "mostrador"],
        ["Fórmulas propias (hoy)", r.propias, "0", "total en la app"],
        ["Preparaciones Emerald", r.emerald, "0", ""]
      ];
      let fila = 4;
      fila = seccion(ws, fila, "Indicadores del periodo");
      kpis.forEach((k, i) => {
        const col = (i % 3) * 2 + 1, f = fila + Math.floor(i / 3) * 4;
        const etq = ws.getCell(f, col), val = ws.getCell(f + 1, col), det = ws.getCell(f + 2, col);
        etq.value = k[0]; etq.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FF64748B" } };
        val.value = k[1]; val.numFmt = k[2]; val.font = { name: "Calibri", size: 22, bold: true, color: { argb: "FF0B5C8A" } }; val.alignment = { horizontal: "left" };
        det.value = k[3]; det.font = { name: "Calibri", size: 9, italic: true, color: { argb: String(k[3]).startsWith("▼") ? "FFDC2626" : "FF16A34A" } };
        [etq, val, det].forEach(c => { c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } }; });
        ws.getRow(f + 1).height = 32;
      });
      fila += Math.ceil(kpis.length / 3) * 4 + 1;
      fila = seccion(ws, fila, "Lo más destacado");
      const destacados = [
        ["Operador con más preparaciones", r.operadorTop], ["Cliente con más preparaciones", r.clienteTop], ["Color más pedido", r.colorTop],
        ["Producto más preparado", r.productoTop], ["Marca más preparada", r.marcaTop], ["Tinta más consumida", r.tintaTop],
        ["Día de la semana con más movimiento", r.diaSemanaPico], ["Hora con más movimiento", r.horaPico], ["Día con más preparaciones", r.diaPico]
      ];
      ws.getCell(fila, 1).value = "Concepto"; ws.getCell(fila, 1).style = ESTILO.th;
      ws.getCell(fila, 3).value = "Resultado"; ws.getCell(fila, 3).style = ESTILO.th; ws.mergeCells(fila, 3, fila, 5);
      destacados.forEach((d, i) => {
        const rr = fila + 1 + i;
        ws.getCell(rr, 1).value = d[0]; ws.getCell(rr, 3).value = d[1]; ws.mergeCells(rr, 3, rr, 5);
        [1, 3].forEach(c => { const cel = ws.getCell(rr, c); cel.font = { name: "Calibri", size: 11, bold: c === 3 }; if (i % 2) cel.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } }; });
      });
      fila += destacados.length + 2;
      poner(ws, "tiempoPrep", 0, fila, 560);
      poner(ws, "tipos", 3, fila, 560);
    }

    /* ---------- 1b. COMPARATIVO DE SUCURSALES ---------- */
    if (E.multi) {
      const ws = wb.addWorksheet("Sucursales", { properties: { tabColor: { argb: "FF0B5C8A" } } });
      encabezado(ws, "Comparativo entre sucursales");
      anchos(ws, [22, 14, 12, 12, 12, 12, 12, 12, 30, 20]);
      const tp = E.resumen.prep || 1;
      const filas = E.sucursales.map(o => [o.nombre, o.prep, o.envases, o.litros, o.conv, o.ajustes, o.nClientes, _estPct(o.prep, tp), o.colorTop, o.operadorTop]);
      const fin = tabla(ws, 4, [{ t: "Sucursal", al: "left" }, { t: "Preparaciones", fmt: "0" }, { t: "Envases", fmt: "0" }, { t: "Litros", fmt: "#,##0.0" }, { t: "Conversiones", fmt: "0" }, { t: "Ajustes", fmt: "0" }, { t: "Clientes", fmt: "0" }, { t: "% del total", fmt: "0.0%" }, { t: "Color más preparado", al: "left" }, { t: "Operador con más", al: "left" }], filas,
        { total: ["Total", E.resumen.prep, E.resumen.envases, E.resumen.litros, E.resumen.conv, E.resumen.ajustes, E.resumen.clientes, 1, "", ""] });
      poner(ws, "sucPrep", 0, fin, 620); poner(ws, "sucLitros", 4, fin, 620);
      ws.getCell("A" + (fin + 17)).value = "Nota: de las sucursales que no son la que tienes abierta, se leen los datos guardados en la nube.";
      ws.getCell("A" + (fin + 17)).font = { italic: true, size: 10, color: { argb: "FF64748B" } };
    }

    /* ---------- 2. POR PERIODO ---------- */
    {
      const ws = wb.addWorksheet("Por periodo", { properties: { tabColor: { argb: "FF0EA5E9" } } });
      encabezado(ws, "Movimiento por día, semana y mes");
      anchos(ws, [16, 14, 12, 12, 14, 3, 18, 14, 12, 12, 14, 3, 18, 14, 12, 12, 14]);
      poner(ws, "tiempoPrep", 0, 3, 620, 310); poner(ws, "tiempoLitros", 7, 3, 620, 310);
      const cols = (n) => [{ t: n, al: "left", fmt: "dd/mm/yyyy" }, { t: "Preparaciones", fmt: "0" }, { t: "Envases", fmt: "0" }, { t: "Conversiones", fmt: "0" }, { t: "Litros", fmt: "#,##0.0" }];
      const f0 = 24;
      const sub = (arr, fn) => arr.map(d => [fn(d), d.prep, d.envases, d.conv, d.litros]);
      ws.getCell("A" + (f0 - 1)).value = "Por día"; ws.getCell("A" + (f0 - 1)).font = { bold: true, size: 13, color: { argb: "FF0B5C8A" } };
      ws.getCell("G" + (f0 - 1)).value = "Por semana (inicia lunes)"; ws.getCell("G" + (f0 - 1)).font = { bold: true, size: 13, color: { argb: "FF0B5C8A" } };
      ws.getCell("M" + (f0 - 1)).value = "Por mes"; ws.getCell("M" + (f0 - 1)).font = { bold: true, size: 13, color: { argb: "FF0B5C8A" } };
      const poner3 = (colIni, nombre, arr, fmt) => {
        const cs = cols(nombre);
        cs.forEach((c, i) => { const cel = ws.getRow(f0).getCell(colIni + i); cel.value = c.t; cel.style = ESTILO.th; });
        arr.forEach((d, ri) => {
          const v = [d.fecha, d.prep, d.envases, d.conv, d.litros];
          v.forEach((val, i) => {
            const cel = ws.getRow(f0 + 1 + ri).getCell(colIni + i); cel.value = val;
            cel.numFmt = i === 0 ? fmt : cs[i].fmt; cel.font = { name: "Calibri", size: 11 };
            cel.alignment = { horizontal: i === 0 ? "left" : "right" };
            if (ri % 2) cel.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } };
          });
        });
      };
      poner3(1, "Día", E.porDia, "ddd dd/mm/yyyy"); poner3(7, "Semana del", E.porSemana, "dd/mm/yyyy"); poner3(13, "Mes", E.porMes, "mmmm yyyy");
      ws.getColumn(1).width = 20; ws.getColumn(13).width = 18;
      ws.views = [{ showGridLines: false, state: "frozen", ySplit: 0 }];
    }

    /* ---------- 3. OPERADORES ---------- */
    {
      const ws = wb.addWorksheet("Operadores", { properties: { tabColor: { argb: "FF6366F1" } } });
      encabezado(ws, "Desempeño por operador");
      anchos(ws, [24, 14, 14, 12, 12, 14, 12, 12, 26, 30]);
      const tp = E.resumen.prep || 1;
      const filas = E.operadores.map(o => [o.clave, o.prep, o.envases, o.conv, o.ajustes, o.litros, _estPct(o.prep, tp), o.nClientes, o.productoFav, o.colorFav]);
      const fin = tabla(ws, 4, [{ t: "Operador", al: "left" }, { t: "Preparaciones", fmt: "0" }, { t: "Envases", fmt: "0" }, { t: "Conversiones", fmt: "0" }, { t: "Ajustes", fmt: "0" }, { t: "Litros", fmt: "#,##0.0" }, { t: "% de preps.", fmt: "0.0%" }, { t: "Clientes", fmt: "0" }, { t: "Producto favorito", al: "left" }, { t: "Color más preparado", al: "left" }], filas,
        { total: ["Total", E.resumen.prep, E.resumen.envases, E.resumen.conv, E.resumen.ajustes, E.resumen.litros, 1, "", "", ""] });
      poner(ws, "operadores", 0, fin, 700, Math.max(300, 105 + Math.min(12, E.operadores.length) * 38) * 700 / 1200 * 1.0 + 0);
    }

    /* ---------- 4. CLIENTES ---------- */
    {
      const ws = wb.addWorksheet("Clientes", { properties: { tabColor: { argb: "FFF59E0B" } } });
      encabezado(ws, "Estadísticas por cliente");
      anchos(ws, [34, 14, 12, 12, 12, 14, 14, 28, 30]);
      const filas = E.clientes.map(c => [c.clave, c.prep, c.envases, c.litros, c.nColores, c.ultima || "", _estPct(c.prep, E.resumen.prep || 1), c.productoFav, c.colorFav]);
      const fin = tabla(ws, 4, [{ t: "Cliente", al: "left" }, { t: "Preparaciones", fmt: "0" }, { t: "Envases", fmt: "0" }, { t: "Litros", fmt: "#,##0.0" }, { t: "Colores distintos", fmt: "0" }, { t: "Última visita", fmt: "dd/mm/yyyy", al: "center" }, { t: "% de preps.", fmt: "0.0%" }, { t: "Producto favorito", al: "left" }, { t: "Color más pedido", al: "left" }], filas);
      ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4 + filas.length, column: 9 } };
      ws.views = [{ showGridLines: false, state: "frozen", ySplit: 4 }];
      poner(ws, "clientes", 0, fin, 700, Math.max(300, 105 + 15 * 38) * 700 / 1200);
    }

    /* ---------- 5. MARCAS Y PRODUCTOS ---------- */
    {
      const ws = wb.addWorksheet("Marcas y productos", { properties: { tabColor: { argb: "FF14B8A6" } } });
      encabezado(ws, "Marcas, líneas y productos");
      anchos(ws, [32, 14, 12, 12, 12, 14, 3, 40, 14]);
      const cols = (n) => [{ t: n, al: "left" }, { t: "Preparaciones", fmt: "0" }, { t: "Envases", fmt: "0" }, { t: "Conversiones", fmt: "0" }, { t: "Litros", fmt: "#,##0.0" }, { t: "% de preps.", fmt: "0.0%" }];
      const tp = E.resumen.prep || 1;
      const mapear = a => a.map(o => [o.clave, o.prep, o.envases, o.conv, o.litros, _estPct(o.prep, tp)]);
      let f = 4;
      f = seccion(ws, f, "Por marca"); f = tabla(ws, f, cols("Marca"), mapear(E.marcas));
      f = seccion(ws, f, "Base Agua vs Base Solvente (según el producto)"); f = tabla(ws, f, cols("Línea"), mapear(E.lineas));
      f = seccion(ws, f, "Por producto"); f = tabla(ws, f, cols("Producto"), mapear(E.productos));
      f = seccion(ws, f, "Por base de color (Pastel, Deep, Accent…)"); f = tabla(ws, f, cols("Base"), mapear(E.bases));
      poner(ws, "marcas", 7, 3, 620, 289); poner(ws, "lineas", 7, 19, 620, 289); poner(ws, "productos", 7, 35, 620, 420);
    }

    /* ---------- 6. TAMAÑOS ---------- */
    {
      const ws = wb.addWorksheet("Tamaños", { properties: { tabColor: { argb: "FF10B981" } } });
      encabezado(ws, "Preparaciones por tamaño de envase");
      anchos(ws, [24, 14, 12, 14, 14]);
      const tp = E.resumen.prep || 1;
      const filas = E.tamanos.map(t => [_estNombreTamano(t.clave), t.prep, t.envases, t.litros, _estPct(t.prep, tp)]);
      const fin = tabla(ws, 4, [{ t: "Tamaño", al: "left" }, { t: "Preparaciones", fmt: "0" }, { t: "Envases", fmt: "0" }, { t: "Litros", fmt: "#,##0.0" }, { t: "% de preps.", fmt: "0.0%" }], filas,
        { total: ["Total", E.resumen.prep, E.resumen.envases, E.resumen.litros, 1] });
      poner(ws, "tamanos", 0, fin, 620, 289);
    }

    /* ---------- 7. COLORES ---------- */
    {
      const ws = wb.addWorksheet("Colores más pedidos", { properties: { tabColor: { argb: "FF8B5CF6" } } });
      encabezado(ws, "Colores más pedidos");
      anchos(ws, [6, 14, 30, 20, 14, 12, 12, 12, 14, 28]);
      const filas = E.colores.slice(0, 100).map((c, i) => [i + 1, c.codigo, c.nombre, c.marca, c.prep, c.envases, c.litros, c.nClientes, c.ultima || "", c.productoFav]);
      const fin = tabla(ws, 4, [{ t: "#", fmt: "0", al: "center" }, { t: "Código", al: "left" }, { t: "Nombre", al: "left" }, { t: "Marca", al: "left" }, { t: "Preparaciones", fmt: "0" }, { t: "Envases", fmt: "0" }, { t: "Litros", fmt: "#,##0.0" }, { t: "Clientes", fmt: "0" }, { t: "Última vez", fmt: "dd/mm/yyyy", al: "center" }, { t: "Producto favorito", al: "left" }], filas);
      ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4 + filas.length, column: 10 } };
      ws.views = [{ showGridLines: false, state: "frozen", ySplit: 4 }];
      poner(ws, "colores", 11, 3, 640, 432 * 640 / 1200 * 1.0 + 100);
      ws.getCell("A" + (fin)).value = E.colores.length > 100 ? "Se muestran los 100 colores más pedidos de " + E.colores.length + "." : "";
    }

    /* ---------- 8. TINTAS ---------- */
    {
      const ws = wb.addWorksheet("Consumo de tintas", { properties: { tabColor: { argb: "FFEF4444" } } });
      encabezado(ws, "Consumo estimado de tintas");
      anchos(ws, [18, 14, 14, 14, 16, 14]);
      const filas = E.tintas.map(t => [t.tinta, t.oz, t.ml, t.usos, t.ozAjuste, t.pct]);
      const fin = tabla(ws, 4, [{ t: "Tinta", al: "left" }, { t: "Onzas (oz)", fmt: "#,##0.00" }, { t: "Mililitros", fmt: "#,##0" }, { t: "Veces usada", fmt: "0" }, { t: "Oz en ajustes", fmt: "#,##0.00" }, { t: "% del total", fmt: "0.0%" }], filas,
        { total: ["Total", E.resumen.ozTotal, E.resumen.mlTotal, "", E.tintas.reduce((s, t) => s + t.ozAjuste, 0), 1] });
      ws.getCell("A" + fin).value = "Cómo se calcula: se suman las onzas de cada tinta de las fórmulas guardadas en el historial (preparaciones × número de envases + ajustes de tinte). 1 oz = " + ML_POR_OZ + " mL. Las conversiones no se cuentan porque no son producto preparado. Es una estimación, no sustituye al inventario.";
      ws.getCell("A" + fin).font = { italic: true, size: 10, color: { argb: "FF64748B" } };
      ws.mergeCells("A" + fin + ":J" + (fin + 1)); ws.getCell("A" + fin).alignment = { wrapText: true, vertical: "top" };
      poner(ws, "tintas", 7, 3, 680, Math.max(300, 110 + 15 * 38) * 680 / 1200);
      ws.views = [{ showGridLines: false, state: "frozen", ySplit: 4 }];
    }

    /* ---------- 9. HORARIOS ---------- */
    {
      const ws = wb.addWorksheet("Horarios", { properties: { tabColor: { argb: "FFF97316" } } });
      encabezado(ws, "¿Cuándo hay más movimiento? (preparaciones por día y hora)");
      const horas = []; for (let h = 7; h <= 20; h++) horas.push(h);
      anchos(ws, [14].concat(horas.map(() => 7)).concat([10]));
      const hr = ws.getRow(4);
      hr.getCell(1).value = "Día / hora"; hr.getCell(1).style = ESTILO.th;
      horas.forEach((h, i) => { const c = hr.getCell(i + 2); c.value = _estPad(h) + "h"; c.style = ESTILO.th; });
      hr.getCell(horas.length + 2).value = "Total"; hr.getCell(horas.length + 2).style = ESTILO.th;
      const orden = [1, 2, 3, 4, 5, 6, 0];
      let maxC = 1; orden.forEach(d => horas.forEach(h => { if (E.calor[d][h] > maxC) maxC = E.calor[d][h]; }));
      const mezcla = (t) => { // blanco → azul
        const a = [255, 255, 255], b = [14, 116, 180];
        const c = a.map((v, i) => Math.round(v + (b[i] - v) * t));
        return "FF" + c.map(v => v.toString(16).padStart(2, "0")).join("").toUpperCase();
      };
      orden.forEach((d, ri) => {
        const r = ws.getRow(5 + ri); r.getCell(1).value = EST_DIAS[d]; r.getCell(1).font = { bold: true };
        let tot = 0;
        horas.forEach((h, i) => {
          const v = E.calor[d][h]; tot += v; const c = r.getCell(i + 2); c.value = v || null; c.alignment = { horizontal: "center" };
          const t = v / maxC; c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: mezcla(t) } };
          c.font = { color: { argb: t > 0.55 ? "FFFFFFFF" : "FF0F172A" }, bold: v > 0 };
          c.border = { top: { style: "thin", color: { argb: "FFFFFFFF" } }, left: { style: "thin", color: { argb: "FFFFFFFF" } } };
        });
        const ct = r.getCell(horas.length + 2); ct.value = tot; ct.font = { bold: true }; ct.alignment = { horizontal: "center" };
        r.height = 22;
      });
      const fuera = E.prep.filter(r => r.f && (r.f.getHours() < 7 || r.f.getHours() > 20)).length;
      ws.getCell("A13").value = "Color más oscuro = más preparaciones." + (fuera ? " (" + fuera + " preparación(es) fuera de 07:00–20:59 no aparecen en el mapa, pero sí en las demás tablas.)" : "");
      ws.getCell("A13").font = { italic: true, size: 10, color: { argb: "FF64748B" } };
      poner(ws, "dow", 0, 14, 620, 310); poner(ws, "hora", 8, 14, 620, 310);
      const f0 = 31;
      const tp = E.resumen.prep || 1;
      tabla(ws, f0, [{ t: "Día", al: "left" }, { t: "Preps.", fmt: "0" }, { t: "Litros", fmt: "#,##0.0" }, { t: "%", fmt: "0.0%" }],
        orden.map(d => [E.porDow[d].nombre, E.porDow[d].prep, E.porDow[d].litros, _estPct(E.porDow[d].prep, tp)]));
    }

    /* ---------- 10. DETALLE ---------- */
    {
      const ws = wb.addWorksheet("Detalle completo", { properties: { tabColor: { argb: "FF64748B" } } });
      ws.views = [{ state: "frozen", ySplit: 3, showGridLines: false }];
      ws.getCell("A1").value = "Detalle de todos los registros del periodo"; ws.getCell("A1").style = ESTILO.titulo;
      ws.getCell("A2").value = periodo + " · " + E.R.length + " registros. Usa los filtros de las columnas."; ws.getCell("A2").style = ESTILO.sub;
      const cols = [["Sucursal", 16], ["Ticket", 12], ["Tipo", 14], ["Fecha", 12], ["Hora", 8], ["Operador", 16], ["Cliente", 28], ["Marca", 18], ["Código", 12], ["Color", 26], ["Producto", 24], ["Línea", 18], ["Base de color", 14], ["Tamaño", 14], ["Litros", 9], ["Envases", 9], ["Emerald", 9], ["Fórmula", 60], ["Comentarios", 40]];
      const hr = ws.getRow(3);
      cols.forEach((c, i) => { const cel = hr.getCell(i + 1); cel.value = c[0]; cel.style = ESTILO.th; ws.getColumn(i + 1).width = c[1]; });
      hr.height = 26;
      const lista = E.R.slice().sort((a, b) => (b.h.timestamp || 0) - (a.h.timestamp || 0));
      lista.forEach((r, i) => {
        const h = r.h, row = ws.getRow(4 + i);
        const v = [(typeof nombreSucursal === "function" && r.sucursal) ? nombreSucursal(r.sucursal) : "", h.contador || "", r.tipo === "preparacion" ? "Preparación" : r.tipo === "conversion" ? "Conversión" : "Ajuste", r.f || "", r.f ? _estPad(r.f.getHours()) + ":" + _estPad(r.f.getMinutes()) : "", r.usuario, r.conCliente ? r.cliente : "", r.marca, h.codigo || "", h.nombre || "", r.producto, r.linea, h.base || "", h.tamano || "", r.litros || null, r.envases || null, h.esEmerald ? "Sí" : "", h.formula || "", h.comentarios || ""];
        v.forEach((val, ci) => {
          const cel = row.getCell(ci + 1); cel.value = val; cel.font = { name: "Calibri", size: 10 };
          if (ci === 3) cel.numFmt = "dd/mm/yyyy"; if (ci === 14) cel.numFmt = "#,##0.0";
          if (i % 2) cel.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
        });
      });
      ws.autoFilter = { from: { row: 3, column: 1 }, to: { row: 3 + lista.length, column: cols.length } };
    }

    /* Configuración de impresión en todas las hojas */
    wb.worksheets.forEach(ws => { ws.pageSetup = { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 }; });

    if (aviso) aviso.textContent = "⏳ Generando archivo…";
    const buf = await wb.xlsx.writeBuffer();
    if(!await vistaInforme({libro:wb,sesion,nombre:_estNombreArchivo('xlsx',desde,hasta,E.sucursalTexto),blob:new Blob([buf],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})})){
      if(aviso) aviso.textContent='Descarga cancelada.';
      return;
    }
    if (aviso) aviso.textContent = "✅ Excel listo (" + E.R.length + " registros).";
  } catch (e) {
    console.error(e);
    if (aviso) aviso.textContent = "❌ No se pudo crear el Excel: " + (e && e.message ? e.message : e);
  } finally {
    btns.forEach(b => b.disabled = false);
  }
}

/* ==========================================================================
   PDF EJECUTIVO
   ========================================================================== */
async function _estImagenADataURL(url) {
  try {
    const r = await fetch(url); const b = await r.blob();
    return await new Promise(ok => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.onerror = () => ok(null); fr.readAsDataURL(b); });
  } catch (e) { return null; }
}

async function descargarPDFEstadisticas(imprimir=false) {
  const sesion=contextoSeguro();
  if (imprimir) await recuperarDestino(claveReporte());
  const destino=salidaReporte();
  if (!autorizarAccion("exportar")) return;
  const { desde, hasta } = estRangoPeriodo();
  const btns = document.querySelectorAll(".est-btn-desc"); btns.forEach(b => b.disabled = true);
  const aviso = document.getElementById("estEstado");
  try {
    if (aviso) aviso.textContent = "⏳ Preparando el PDF…";
    await _estLibPDF();
    const datos = await _estElegirDatos(aviso);
    const E = calcularEstadisticas(desde, hasta, { fuente: datos.fuente, sucursalId: datos.sucursalId, multi: datos.multi, sucursalTexto: datos.sucursalTexto });
    if (!E.R.length) { if (aviso) aviso.textContent = "No hay registros en ese periodo."; return; }
    const G = _estGraficas(E);
    const logo = await _estImagenADataURL("icons/icon-192.png");
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: "pt", format: "letter" });
    const PW = doc.internal.pageSize.getWidth(), PH = doc.internal.pageSize.getHeight(), M = 40;
    const periodo = _estTextoPeriodo(desde, hasta);
    const AZUL = [11, 92, 138], GRIS = [100, 116, 139], OSC = [15, 23, 42];
    let y = 0;

    const cabeceraPag = (titulo) => {
      doc.setFillColor(...AZUL); doc.rect(0, 0, PW, 46, "F");
      doc.setTextColor(255, 255, 255); doc.setFont("helvetica", "bold"); doc.setFontSize(15); doc.text(titulo, M, 29);
      doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.text(periodo, PW - M, 29, { align: "right" });
      y = 70;
    };
    let tituloPag = "";
    const nuevaPagina = (titulo) => { tituloPag = titulo; doc.addPage(); cabeceraPag(titulo); };
    const hace = (alto) => { if (y + alto > PH - 50) nuevaPagina(tituloPag + " (cont.)"); };
    const subtitulo = (t) => { hace(40); doc.setTextColor(...AZUL); doc.setFont("helvetica", "bold"); doc.setFontSize(13); doc.text(t, M, y); y += 8; doc.setDrawColor(...AZUL); doc.setLineWidth(1); doc.line(M, y, PW - M, y); y += 14; };
    const imagen = (dataUrl, anchoRel = 1) => {
      const w = (PW - 2 * M) * anchoRel, props = doc.getImageProperties(dataUrl), h = w * props.height / props.width;
      hace(h + 10); doc.addImage(dataUrl, "PNG", M, y, w, h); y += h + 10;
    };
    const imagenes2 = (a, b) => {
      const w = (PW - 2 * M - 14) / 2, pa = doc.getImageProperties(a), pb = doc.getImageProperties(b), h = Math.max(w * pa.height / pa.width, w * pb.height / pb.width);
      hace(h + 10); doc.addImage(a, "PNG", M, y, w, w * pa.height / pa.width); doc.addImage(b, "PNG", M + w + 14, y, w, w * pb.height / pb.width); y += h + 10;
    };
    const tablaPDF = (cabeza, cuerpo, op = {}) => {
      hace(60);
      const numericas = cabeza.map((_, ci) => cuerpo.length > 0 && cuerpo.every(f => /^[\d.,\s%]+$/.test(String(f[ci]))));
      doc.autoTable({
        startY: y, head: [cabeza], body: cuerpo, margin: { left: M, right: M, bottom: 50 }, theme: "striped",
        styles: { font: "helvetica", fontSize: 8.5, cellPadding: 4, textColor: OSC }, headStyles: { fillColor: AZUL, textColor: 255, halign: "center" },
        alternateRowStyles: { fillColor: [241, 245, 249] }, columnStyles: op.cols || {},
        didParseCell: (d) => { if (d.column.index > 0 && numericas[d.column.index]) d.cell.styles.halign = "right"; else if (d.section === "head") d.cell.styles.halign = "left"; }
      });
      y = doc.lastAutoTable.finalY + 22;
    };

    /* --- Portada --- */
    doc.setFillColor(...AZUL); doc.rect(0, 0, PW, 260, "F");
    if (logo) doc.addImage(logo, "PNG", M, 60, 70, 70);
    doc.setTextColor(255, 255, 255); doc.setFont("helvetica", "bold"); doc.setFontSize(30); doc.text("Reporte de estadísticas", M, 185);
    doc.setFont("helvetica", "normal"); doc.setFontSize(15); doc.text("RELMA · " + (E.sucursalTexto || "Sherwin-Williams"), M, 212);
    doc.setFontSize(11); doc.text(periodo + "   |   Generado el " + _estFechaHora(new Date()), M, 236);
    const r = E.resumen, ant = E.anterior;
    const tarjetas = [
      ["Preparaciones", _estNum(r.prep), _estDelta(r.prep, ant && ant.prep)],
      ["Litros preparados", _estNum(r.litros, 1), _estDelta(r.litros, ant && ant.litros)],
      ["Envases / etiquetas", _estNum(r.envases), ""],
      ["Conversiones", _estNum(r.conv), _estDelta(r.conv, ant && ant.conv)],
      ["Ajustes de tinte", _estNum(r.ajustes), _estDelta(r.ajustes, ant && ant.ajustes)],
      ["Clientes atendidos", _estNum(r.clientes), ""],
      ["Colores distintos", _estNum(r.coloresDistintos), ""],
      ["Prom. preps. por día activo", _estNum(r.promPrepPorDia, 1), r.diasActivos + " días con actividad"],
      ["Tintas usadas (oz)", _estNum(r.ozTotal, 1), "aprox. " + _estNum(r.mlTotal / 1000, 2) + " L de tinte"]
    ];
    const tw = (PW - 2 * M - 2 * 12) / 3, th = 74;
    tarjetas.forEach((t, i) => {
      const cx = M + (i % 3) * (tw + 12), cy = 290 + Math.floor(i / 3) * (th + 12);
      doc.setFillColor(241, 245, 249); doc.roundedRect(cx, cy, tw, th, 6, 6, "F");
      doc.setFillColor(...AZUL); doc.rect(cx, cy + 8, 3, th - 16, "F");
      doc.setTextColor(...GRIS); doc.setFont("helvetica", "bold"); doc.setFontSize(9); doc.text(t[0].toUpperCase(), cx + 12, cy + 20);
      doc.setTextColor(...AZUL); doc.setFontSize(24); doc.text(String(t[1]), cx + 12, cy + 48);
      doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(String(t[2]).startsWith("▼") ? 220 : 22, String(t[2]).startsWith("▼") ? 38 : 163, String(t[2]).startsWith("▼") ? 38 : 74);
      doc.text(String(t[2]).replace("▲", "+").replace("▼", "-"), cx + 12, cy + 64);
    });
    y = 290 + 3 * (th + 12) + 10;
    doc.setTextColor(...OSC); doc.setFont("helvetica", "bold"); doc.setFontSize(12); doc.text("Lo más destacado", M, y); y += 6;
    doc.autoTable({
      startY: y, margin: { left: M, right: M }, theme: "plain", styles: { fontSize: 9.5, cellPadding: 3.5, textColor: OSC },
      columnStyles: { 0: { fontStyle: "bold", textColor: GRIS, cellWidth: 190 } },
      body: [["Operador con más preparaciones", r.operadorTop], ["Cliente con más preparaciones", r.clienteTop], ["Color más pedido", r.colorTop], ["Producto más preparado", r.productoTop],
        ["Tinta más consumida", r.tintaTop], ["Día / hora de más movimiento", r.diaSemanaPico + "  ·  " + r.horaPico]]
    });

    /* --- Comparativo de sucursales --- */
    if (E.multi) {
      nuevaPagina("Comparativo de sucursales");
      imagen(G.sucPrep, 0.85); imagen(G.sucLitros, 0.85);
      tablaPDF(["Sucursal", "Preps.", "Envases", "Litros", "Conv.", "Ajustes", "Clientes"],
        E.sucursales.map(o => [o.nombre, o.prep, o.envases, _estNum(o.litros, 1), o.conv, o.ajustes, o.nClientes]));
    }

    /* --- Tiempo --- */
    nuevaPagina("Movimiento en el tiempo");
    imagen(G.tiempoPrep, 0.85); imagen(G.tiempoLitros, 0.85);
    imagenes2(G.tipos, G.tamanos);

    /* --- Operadores y clientes --- */
    nuevaPagina("Operadores y clientes");
    subtitulo("Operadores");
    imagen(G.operadores, 0.85);
    tablaPDF(["Operador", "Preps.", "Envases", "Conv.", "Ajustes", "Litros", "% preps."],
      E.operadores.slice(0, 15).map(o => [o.clave, o.prep, o.envases, o.conv, o.ajustes, _estNum(o.litros, 1), _estNum(_estPct(o.prep, E.resumen.prep || 1) * 100, 1) + "%"]),
      { cols: { 0: { halign: "left" }, 1: { halign: "right" }, 2: { halign: "right" }, 3: { halign: "right" }, 4: { halign: "right" }, 5: { halign: "right" }, 6: { halign: "right" } } });
    subtitulo("Clientes (top 15)");
    imagen(G.clientes, 0.85);
    tablaPDF(["Cliente", "Preps.", "Litros", "Colores", "Última visita", "Producto favorito"],
      E.clientes.filter(c => c.clave.indexOf("Sin cliente") !== 0 && c.prep > 0).slice(0, 15).map(c => [c.clave, c.prep, _estNum(c.litros, 1), c.nColores, c.ultima ? _estFechaCorta(c.ultima) : "—", c.productoFav]));

    /* --- Marcas / productos / colores --- */
    nuevaPagina("Marcas, productos y colores");
    imagenes2(G.marcas, G.lineas);
    imagen(G.productos, 0.85);
    tablaPDF(["Producto", "Preps.", "Envases", "Litros", "% preps."],
      E.productos.filter(p => p.prep > 0).slice(0, 15).map(p => [p.clave, p.prep, p.envases, _estNum(p.litros, 1), _estNum(_estPct(p.prep, E.resumen.prep || 1) * 100, 1) + "%"]));
    subtitulo("Colores más pedidos");
    imagen(G.colores, 0.85);
    tablaPDF(["#", "Código", "Nombre", "Marca", "Preps.", "Litros", "Clientes"],
      E.colores.slice(0, 20).map((c, i) => [i + 1, c.codigo, c.nombre, c.marca, c.prep, _estNum(c.litros, 1), c.nClientes]));

    /* --- Tintas y horarios --- */
    nuevaPagina("Consumo de tintas y horarios");
    imagen(G.tintas, 0.85);
    tablaPDF(["Tinta", "Onzas (oz)", "Mililitros", "Veces usada", "% del total"],
      E.tintas.slice(0, 25).map(t => [t.tinta, _estNum(t.oz, 2), _estNum(t.ml, 0), t.usos, _estNum(t.pct * 100, 1) + "%"]));
    doc.setFont("helvetica", "italic"); doc.setFontSize(8); doc.setTextColor(...GRIS);
    const nota = doc.splitTextToSize("Estimación: suma de las onzas de cada tinta en las fórmulas del historial (preparaciones x envases + ajustes de tinte). 1 oz = " + ML_POR_OZ + " mL. No sustituye al inventario.", PW - 2 * M);
    doc.text(nota, M, y - 4); y += nota.length * 10 + 6;
    subtitulo("Días y horas de más movimiento");
    imagenes2(G.dow, G.hora);

    /* --- pie de página --- */
    const n = doc.internal.getNumberOfPages();
    for (let i = 1; i <= n; i++) {
      doc.setPage(i); doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(...GRIS);
      doc.text("FC Formularios · RELMA", M, PH - 22); doc.text("Página " + i + " de " + n, PW - M, PH - 22, { align: "right" });
    }

    if (aviso) aviso.textContent = "⏳ Generando archivo…";
    if (sesion!==contextoSeguro() || !puedeAjustar('exportar')) return;
    if(!await vistaInforme({doc,destino,sesion,imprimir,nombre:_estNombreArchivo('pdf',desde,hasta,E.sucursalTexto)})){
      if(aviso) aviso.textContent='Operación cancelada.';
      return;
    }
    if(imprimir){
      if(aviso) aviso.textContent=destino===sistema?'Revisa el diálogo de impresión.':'Reporte enviado a '+nombreSalida(destino);
      return;
    }
    if (aviso) aviso.textContent = "✅ PDF listo (" + n + " páginas).";
  } catch (e) {
    console.error(e);
    if (aviso) aviso.textContent = "❌ No se pudo completar el reporte: " + (e && e.message ? e.message : e);
  } finally {
    btns.forEach(b => b.disabled = false);
  }
}

/* ---------- arranque de la sección en Config ---------- */
function estLlenarSucursales() {
  const sel = document.getElementById("estSucursal");
  if (!sel || typeof listaSucursales !== "function") return;
  if (!esAdminActual()) { sel.replaceChildren(new Option("Esta sucursal", "")); return; }
  const actual = sucursalTrabajo(), previo = sel.value;
  sel.innerHTML = `<option value="">Esta sucursal (${nombreSucursal(actual)})</option>` +
    listaSucursales().filter(x => x.id !== actual).map(x => `<option value="${x.id}">${x.nombre}</option>`).join("") +
    `<option value="TODAS">📊 Todas las sucursales (comparativo)</option>`;
  if (previo) sel.value = previo;
}

function estInicializar() {
  estLlenarSucursales();
  if (!document.getElementById("estRapidos")) return;
  if (!document.getElementById("estDesde").value && !document.getElementById("estHasta").value) estPeriodoRapido("mes");
}
document.addEventListener("DOMContentLoaded", () => { try { estInicializar(); } catch (e) { console.warn(e); } });
