/* ==========================================================================
   FC FORMULARIOS V4 — DISEÑOS DE ETIQUETA (v1.36)
   Cada diseño se dibuja en un lienzo (canvas) de 1200 x 694 puntos = 4" x 2.31" a 300 ppp,
   que es lo que mide la etiqueta DYMO 30256. La misma imagen se muestra en la vista previa
   de Ajustes y se manda a la DYMO, así que lo que ves es lo que sale impreso.
   Diseños: "actual" (la de siempre, no cambia nada), A, B, C y D.
   ========================================================================== */

const ETQ_KEY = "fc_etq_cfg";
const ETQ_W = 1200, ETQ_H = 694;
const ETQ_URL_APP = "https://jonfdz22.github.io/fc-formularios/";

const ETQ_DISENOS = {
  actual: { nombre: "Actual (clásica o plantilla de esta PC)", desc: "Sin cambios. Los datos de abajo no le aplican." },
  A: { nombre: "A · Limpia y ordenada", desc: "Ticket en recuadro, color grande, tamaño y base en cajitas." },
  B: { nombre: "B · Color protagonista", desc: "Banda negra con el código del color gigante (más tinta negra)." },
  C: { nombre: "C · Fórmula en tabla", desc: "Cada tinta en su cuadrito, fácil de leer al mezclar." },
  D: { nombre: "D · Ticket lateral", desc: "Franja negra con el ticket grande para buscar el bote." }
};

// Qué datos se imprimen (en los diseños nuevos)
const ETQ_CAMPOS = [
  { k: "logo", t: "Logo RELMA", s: true },
  { k: "marca", t: "Marca SHERWIN-WILLIAMS", s: true },
  { k: "producto", t: "Producto", s: true },
  { k: "ticket", t: "Número de ticket", s: true },
  { k: "fecha", t: "Fecha y hora", s: true },
  { k: "tamano", t: "Tamaño", s: true },
  { k: "base", t: "Base de color", s: true },
  { k: "formula", t: "Fórmula (si en la preparación marcas incluirla)", s: true },
  { k: "cliente", t: "Cliente (si en la preparación marcas incluirlo)", s: true },
  { k: "comentarios", t: "Comentarios", s: true },
  { k: "sucursal", t: "Nombre de la sucursal", s: false },
  { k: "servicio", t: "Leyenda (ej. Servicio a domicilio)", s: true },
  { k: "telefono", t: "Teléfonos", s: true },
  { k: "direccion", t: "Dirección", s: true },
  { k: "qr", t: "Código QR del ticket", s: false }
];
const ETQ_TEXTOS_DEF = {
  servicio: "SERVICIO A DOMICILIO",
  telefono: "7915961197 · 7713923110",
  direccion: "Av. Hidalgo 170, Col. Centro"
};

/* ---------- configuración (se guarda en la nube en config/general.etiquetas) ---------- */

// La copia en memoria sigue vigente incluso si el almacenamiento local está lleno.
let etqEnMemoria = null;
let etqConexion = null;
function etqLeerTodo() {
  if (etqEnMemoria) return etqEnMemoria;
  try { const o = JSON.parse(localStorage.getItem(ETQ_KEY) || "{}"); return (o && typeof o === "object") ? o : {}; } catch (e) { return {}; }
}

function _etqCompletar(o) {
  o = o || {};
  const campos = {}; ETQ_CAMPOS.forEach(c => { campos[c.k] = (o.campos && c.k in o.campos) ? !!o.campos[c.k] : c.s; });
  return { logo: o.logo || "", diseno: ETQ_DISENOS[o.diseno] ? o.diseno : "actual", campos, textos: Object.assign({}, ETQ_TEXTOS_DEF, o.textos || {}) };
}

/** Configuración que le toca a una sucursal (la suya si la personalizaron, si no la general). */
function etqResolver(sid) {
  const g = etqLeerTodo();
  return _etqCompletar((g.suc && sid && g.suc[sid]) || g.pred);
}

function _etqSucActual() { try { return (typeof sucursalTrabajo === "function" && sucursalTrabajo()) || "shagun"; } catch (e) { return "shagun"; } }

/* ---------- datos de la etiqueta ---------- */

const _p2 = n => String(n).padStart(2, "0");

// El aviso de uso pertenece al catálogo y al historial, no al nombre impreso.
function etqNombreImpreso(nombre) {
  return String(nombre ?? "").trim()
    .replace(/(?:\*+\s*\(?|\()\s*(?:s[oó]lo\s+(?:para\s+)?)?interior(?:es)?\s*\)?\s*\**$/i, "")
    .replace(/\s+s[oó]lo\s+(?:para\s+)?interior(?:es)?$/i, "")
    .trim();
}

function etqDatos(e) {
  e = e || {};
  let fecha = e.fecha || "";
  if (e.timestamp) { const t = new Date(e.timestamp); fecha = `${_p2(t.getDate())}/${_p2(t.getMonth() + 1)}/${t.getFullYear()} ${_p2(t.getHours())}:${_p2(t.getMinutes())}`; }
  const up = s => String(s == null ? "" : s).trim();
  const emerald = !!e.esEmerald;
  const obs = [];
  if (e.imprimirCliente && e.cliente) obs.push("Cliente: " + up(e.cliente));
  if (e.comentarios) obs.push(up(e.comentarios));
  if (emerald && e.nombre) obs.unshift("PEDIDO: " + etqNombreImpreso(e.nombre));
  const partes = [];
  if (e.imprimirFormula && e.formula) {
    String(e.formula).split(/\s*\|\s*|\n/).map(s => s.trim()).filter(Boolean).forEach(s => {
      const m = s.split("=");
      if (m.length >= 2) partes.push({ c: m[0].trim(), q: m.slice(1).join("=").replace(/\s*\+\s*/g, "+").replace(/\s+/g, " ").trim() });
      else partes.push({ c: "", q: s });
    });
  }
  let suc = ""; try { suc = (typeof nombreSucursal === "function") ? nombreSucursal(_etqSucActual()) : ""; } catch (err) {}
  return {
    ticket: up(e.contador).replace(/^No\.\s*/i, ""),
    fecha,
    producto: up(e.producto),
    codigo: emerald ? up(e.codigo) + " (EMERALD)" : up(e.codigo),
    nombre: emerald ? "→ " + up(e.codigoSnap) + " " + etqNombreImpreso(e.nombreSnap) : etqNombreImpreso(e.nombre),
    tamano: up(e.tamano), base: up(e.base),
    partes, obs: obs.join(" · "),
    sucursal: suc
  };
}

const ETQ_MUESTRA = {
  contador: "No. SHA-0054", timestamp: 1797341400000, codigo: "SW 6204", nombre: "SEA SALT", producto: "SUPERPAINT INTERIOR",
  tamano: "GALÓN (4 LT)", base: "EXTRA WHITE", cliente: "JUAN PÉREZ", imprimirCliente: true, comentarios: "Recámara",
  formula: "B1 = 5/64 | L = 2 HOZ + 1/64 | Y3 = 18/64 | W1 = 1 HOZ + 7/64", imprimirFormula: true
};

/* ---------- utilidades de dibujo ---------- */

const _FUENTE = "Arial, Helvetica, sans-serif";
function _f(ctx, size, bold, italic) { ctx.font = (italic ? "italic " : "") + (bold ? "bold " : "") + Math.round(size) + "px " + _FUENTE; }

/** Escribe una línea que se encoge para caber en w. Devuelve el alto usado. */
function _txt(ctx, s, x, y, w, o) {
  o = o || {}; s = String(s == null ? "" : s); if (!s) return 0;
  let size = o.size || 30; const min = o.min || Math.max(14, size * 0.5);
  _f(ctx, size, o.bold, o.italic);
  while (ctx.measureText(s).width > w && size > min) { size -= 1; _f(ctx, size, o.bold, o.italic); }
  let t = s;
  while (ctx.measureText(t).width > w && t.length > 1) t = t.slice(0, -1);
  if (t !== s) t = t.slice(0, -1) + "…";
  ctx.fillStyle = o.color || "#000"; ctx.textBaseline = "top"; ctx.textAlign = o.align || "left";
  try { ctx.letterSpacing = o.esp ? o.esp + "px" : "0px"; } catch (e) {}
  const ax = o.align === "center" ? x + w / 2 : o.align === "right" ? x + w : x;
  ctx.fillText(t, ax, y);
  try { ctx.letterSpacing = "0px"; } catch (e) {}
  return Math.round(size * 1.15);
}

function _ancho(ctx, s, size, bold) { _f(ctx, size, bold); return ctx.measureText(s).width; }

function _lineas(ctx, s, w, size, bold) {
  _f(ctx, size, bold);
  const pal = String(s).split(/\s+/), out = []; let cur = "";
  pal.forEach(p => { const t = cur ? cur + " " + p : p; if (ctx.measureText(t).width > w && cur) { out.push(cur); cur = p; } else cur = t; });
  if (cur) out.push(cur);
  return out;
}

function _rr(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.arcTo(x + w, y, x + w, y + r, r); ctx.lineTo(x + w, y + h - r);
  ctx.arcTo(x + w, y + h, x + w - r, y + h, r); ctx.lineTo(x + r, y + h); ctx.arcTo(x, y + h, x, y + h - r, r); ctx.lineTo(x, y + r); ctx.arcTo(x, y, x + r, y, r); ctx.closePath();
}
function _caja(ctx, x, y, w, h, lw, r) { ctx.strokeStyle = "#000"; ctx.lineWidth = lw; _rr(ctx, x + lw / 2, y + lw / 2, w - lw, h - lw, r == null ? 14 : r); ctx.stroke(); }
function _relleno(ctx, x, y, w, h) { ctx.fillStyle = "#000"; ctx.fillRect(x, y, w, h); }

function _logo(ctx, img, x, y, w, h, invertir) {
  if (!img) return;
  const k = Math.min(w / img.width, h / img.height), dw = img.width * k, dh = img.height * k;
  if (!invertir) { ctx.drawImage(img, x, y + (h - dh) / 2, dw, dh); return; }
  const c = document.createElement("canvas"); c.width = Math.round(dw); c.height = Math.round(dh);
  const cx = c.getContext("2d"); cx.fillStyle = "#fff"; cx.fillRect(0, 0, c.width, c.height); cx.drawImage(img, 0, 0, c.width, c.height);
  const id = cx.getImageData(0, 0, c.width, c.height), p = id.data;
  for (let i = 0; i < p.length; i += 4) { p[i] = 255 - p[i]; p[i + 1] = 255 - p[i + 1]; p[i + 2] = 255 - p[i + 2]; }
  cx.putImageData(id, 0, 0); ctx.drawImage(c, x, y + (h - dh) / 2);
}

/** Texto de la fórmula en renglones; baja el tamaño hasta que quepa en maxH. Devuelve alto usado. */
function _formulaTexto(ctx, d, x, y, w, maxH, size, color) {
  if (!d.partes.length) return 0;
  const s = d.partes.map(p => (p.c ? p.c + " " : "") + p.q).join("  ·  ");
  let sz = size, l;
  for (;;) { l = _lineas(ctx, s, w, sz, true); if (l.length * Math.round(sz * 1.25) <= maxH || sz <= 22) break; sz -= 2; }
  const lh = Math.round(sz * 1.25);
  l.forEach((t, i) => _txt(ctx, t, x, y + i * lh, w, { size: sz, bold: 1, color }));
  return l.length * lh;
}

function _obsTexto(ctx, d, x, y, w, size, maxH) {
  if (!d.obs) return 0;
  const l = _lineas(ctx, d.obs, w, size, false).slice(0, 2), lh = Math.round(size * 1.2);
  if (maxH != null && l.length * lh > maxH) return 0;
  l.forEach((t, i) => _txt(ctx, t, x, y + i * lh, w, { size }));
  return l.length * lh;
}

function _qrCanvas(d) {
  if (typeof qrcode !== "function" || !d.ticket) return null;
  const q = qrcode(0, "L");
  q.addData(ETQ_URL_APP + "?t=" + encodeURIComponent(d.ticket)); q.make();
  const n = q.getModuleCount(), cell = 4, tam = n * cell + 2 * cell;
  const c = document.createElement("canvas"); c.width = c.height = tam;
  const cx = c.getContext("2d"); cx.fillStyle = "#fff"; cx.fillRect(0, 0, tam, tam); cx.fillStyle = "#000";
  for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (q.isDark(r, k)) cx.fillRect((k + 1) * cell, (r + 1) * cell, cell, cell);
  return c;
}

/** Pie de la etiqueta. Devuelve la altura hasta donde puede llegar el cuerpo. */
function _pie(ctx, d, cfg, im, x0, x1, yBot, o) {
  const c = cfg.campos, t = cfg.textos, S = (o && o.size) || 30, LH = S + 8, L = [], R = [];
  if (c.fecha && !(o && o.sinFecha) && d.fecha) L.push({ s: d.fecha, b: 1 });
  if (c.servicio && t.servicio) L.push({ s: t.servicio, b: 1 });
  if (c.sucursal && d.sucursal) R.push({ s: "Sucursal " + d.sucursal, b: 1 });
  if (c.telefono && t.telefono) R.push({ s: "Tel. " + t.telefono });
  if (c.direccion && t.direccion) R.push({ s: t.direccion });
  const qr = im.qr, H = Math.max(Math.max(L.length, R.length) * LH, qr ? qr.height : 0);
  if (!H) return yBot;
  const top = yBot - H;
  _relleno(ctx, x0, top - 14, x1 - x0, 3);
  const qw = qr ? qr.width + 18 : 0, total = x1 - x0 - qw;
  const wL = R.length ? Math.round(total * 0.46) : total, wR = L.length ? total - wL - 10 : total;
  L.forEach((r, i) => _txt(ctx, r.s, x0, top + i * LH, wL, { size: S, bold: r.b }));
  R.forEach((r, i) => _txt(ctx, r.s, x0 + total - wR, top + i * LH, wR, { size: S, bold: r.b, align: "right" }));
  if (qr) ctx.drawImage(qr, x1 - qr.width, yBot - qr.height);
  return top - 26;
}

/* ---------- los 4 diseños ---------- */

function _dA(ctx, d, cfg, im) {
  const c = cfg.campos, X = 52, W = 1096; let y = 34;
  const hdr = im.logo || c.marca || (c.producto && d.producto) || (c.ticket && d.ticket);
  if (hdr) {
    let tx = X;
    if (im.logo) { _logo(ctx, im.logo, X, y, 210, 100); tx = 285; }
    const tw = ((c.ticket && d.ticket) ? 895 : 1148) - tx;
    let ty = y + 2;
    if (c.marca) { _txt(ctx, "SHERWIN-WILLIAMS", tx, ty, tw, { size: 30, bold: 1, esp: 3 }); ty += 40; } else ty += 20;
    if (c.producto) _txt(ctx, d.producto, tx, ty, tw, { size: 46, bold: 1, min: 24 });
    if (c.ticket && d.ticket) {
      _caja(ctx, 915, y, 233, 100, 5, 18);
      _txt(ctx, "TICKET", 915, y + 10, 233, { size: 24, bold: 1, align: "center", esp: 2 });
      _txt(ctx, d.ticket, 925, y + 40, 213, { size: 44, bold: 1, align: "center", min: 24 });
    }
    y = 150; _relleno(ctx, X, y, W, 6); y += 16;
  }
  const lim = _pie(ctx, d, cfg, im, X, 1148, ETQ_H - 40);
  if (d.codigo || d.nombre) {
    let sz = 96; const gap = 22;
    const medir = k => _ancho(ctx, d.codigo, 96 * k, true) + (d.nombre && !d.nombre.startsWith("→") ? gap + _ancho(ctx, d.nombre, 64 * k, true) : 0);
    let k = 1; const wt = medir(1); if (wt > W) k = W / wt;
    _f(ctx, 96 * k, true); ctx.fillStyle = "#000"; ctx.textBaseline = "alphabetic"; ctx.textAlign = "left";
    ctx.fillText(d.codigo, X, y + 84 * k);
    const wc = ctx.measureText(d.codigo).width;
    if (d.nombre && !d.nombre.startsWith("→")) { _f(ctx, 64 * k, true); ctx.fillText(d.nombre, X + wc + gap, y + 84 * k); }
    y += Math.round(112 * k);
    if (d.nombre && d.nombre.startsWith("→")) y += _txt(ctx, d.nombre, X, y - 6, W, { size: 40, bold: 1, min: 22 }) + 4;
  }
  const chips = []; if (c.tamano && d.tamano) chips.push("TAMAÑO: " + d.tamano); if (c.base && d.base) chips.push("BASE: " + d.base);
  if (chips.length) {
    let ch = chips.map(s => ({ s, w: _ancho(ctx, s, 38, true) + 36 })), tot = ch.reduce((a, b) => a + b.w, 0) + 18 * (ch.length - 1), k = tot > W ? W / tot : 1, x = X;
    ch.forEach(p => { const w = p.w * k; _caja(ctx, x, y, w, 58, 4, 14); _txt(ctx, p.s, x + 8, y + 9, w - 16, { size: 38 * k, bold: 1, align: "center", min: 18 }); x += w + 18 * k; });
    y += 78;
  }
  const hObs = d.obs ? 80 : 0;
  if (c.formula && d.partes.length) {
    const avail = lim - y - hObs; if (avail > 70) {
      const tmp = document.createElement("canvas").getContext("2d");
      const need = _formulaTexto(tmp, d, 0, 0, W - 36, avail - 46, 40) + 56, h = Math.min(avail, need);
      _caja(ctx, X, y, W, h, 4, 14);
      _txt(ctx, "FÓRMULA", X + 18, y + 8, 300, { size: 22, bold: 1, esp: 3 });
      _formulaTexto(ctx, d, X + 18, y + 40, W - 36, h - 48, 40);
      y += h + 12;
    }
  }
  if (c.comentarios || c.cliente) _obsTexto(ctx, d, X, y, W, 34, lim - y);
}

function _dB(ctx, d, cfg, im) {
  const c = cfg.campos, X = 52, W = 1096;
  ctx.fillStyle = "#000"; _rr(ctx, 14, 14, ETQ_W - 28, 236, 40); ctx.fill();
  let tx = X;
  if (im.logo) { _logo(ctx, im.logo, X, 24, 150, 70, true); tx = 225; }
  let y0 = 24;
  if (c.marca) { _txt(ctx, "SHERWIN-WILLIAMS", tx, y0, 900, { size: 28, bold: 1, esp: 3, color: "#fff" }); y0 += 36; }
  if (c.producto && d.producto) _txt(ctx, d.producto, tx, y0, 900, { size: 34, bold: 1, color: "#fff", min: 20 });
  const sub = d.nombre.startsWith("→");
  const medir = k => _ancho(ctx, d.codigo, 118 * k, true) + (d.nombre && !sub ? 30 + _ancho(ctx, d.nombre, 70 * k, true) : 0);
  let k = 1; const wt = medir(1); if (wt > W) k = W / wt;
  if (sub) k = Math.min(k, 0.78);
  const yc = sub ? 100 : ((im.logo || c.marca || c.producto) ? 112 : 70);
  _f(ctx, 118 * k, true); ctx.fillStyle = "#fff"; ctx.textBaseline = "alphabetic"; ctx.textAlign = "left";
  ctx.fillText(d.codigo, X, yc + 100 * k);
  if (d.nombre && !sub) { _f(ctx, 70 * k, true); ctx.textAlign = "right"; ctx.fillText(d.nombre, X + W, yc + 100 * k); }
  if (sub) _txt(ctx, d.nombre, X, 202, W, { size: 34, bold: 1, color: "#fff", min: 18 });
  let y = 268;
  const lim = _pie(ctx, d, cfg, im, X, 1148, ETQ_H - 40);
  const tb = [c.tamano && d.tamano ? d.tamano : "", c.base && d.base ? d.base : ""].filter(Boolean).join("  ·  ");
  const tk = c.ticket && d.ticket;
  if (tb || tk) {
    if (tb) _txt(ctx, tb, X, y, tk ? 780 : W, { size: 48, bold: 1, min: 24 });
    if (tk) { _caja(ctx, 860, y, 288, 66, 5, 16); _txt(ctx, d.ticket, 868, y + 8, 272, { size: 44, bold: 1, align: "center", min: 22 }); }
    y += 84;
  }
  if (c.formula && d.partes.length) { _relleno(ctx, X, y, W, 5); y += 12; y += _formulaTexto(ctx, d, X, y, W, lim - y - (d.obs ? 50 : 0), 42) + 8; }
  if (c.comentarios || c.cliente) _obsTexto(ctx, d, X, y, W, 32, lim - y);
}

function _dC(ctx, d, cfg, im) {
  const c = cfg.campos, X = 52, W = 1096; let y = 28;
  const tk = c.ticket && d.ticket;
  if (im.logo || c.marca || (c.producto && d.producto) || tk) {
    let tx = X;
    if (im.logo) { _logo(ctx, im.logo, X, y, 170, 90); tx = 240; }
    const tw = (tk ? 860 : 1148) - tx; let ty = y + 2;
    if (c.marca) { _txt(ctx, "SHERWIN-WILLIAMS", tx, ty, tw, { size: 26, bold: 1, esp: 3 }); ty += 34; } else ty += 16;
    if (c.producto) _txt(ctx, d.producto, tx, ty, tw, { size: 40, bold: 1, min: 22 });
    if (tk) { _caja(ctx, 880, y, 268, 80, 5, 16); _txt(ctx, d.ticket, 890, y + 14, 248, { size: 42, bold: 1, align: "center", min: 22 }); }
    y = 126;
  }
  const lim = _pie(ctx, d, cfg, im, X, 1148, ETQ_H - 40);
  y += _txt(ctx, (d.codigo + " " + d.nombre).trim(), X, y, W, { size: 62, bold: 1, min: 28 }) + 2;
  const tb = [c.tamano && d.tamano ? d.tamano : "", c.base && d.base ? "BASE " + d.base : ""].filter(Boolean).join("  |  ");
  if (tb) y += _txt(ctx, tb, X, y, W, { size: 36, bold: 1, min: 20 }) + 8;
  const hObs = d.obs ? 76 : 0;
  if (c.formula && d.partes.length) {
    const n = d.partes.length, cols = n === 1 ? 1 : (n <= 4 ? 2 : 3), rows = Math.ceil(n / cols);
    const avail = lim - y - hObs - 6;
    if (avail > 60) {
      const h = Math.min(avail, rows * 120), ch = h / rows, cw = W / cols;
      _caja(ctx, X, y, W, h, 5, 12);
      ctx.strokeStyle = "#000"; ctx.lineWidth = 3;
      for (let i = 1; i < cols; i++) { ctx.beginPath(); ctx.moveTo(X + cw * i, y); ctx.lineTo(X + cw * i, y + h); ctx.stroke(); }
      for (let i = 1; i < rows; i++) { ctx.beginPath(); ctx.moveTo(X, y + ch * i); ctx.lineTo(X + W, y + ch * i); ctx.stroke(); }
      d.partes.forEach((p, i) => {
        const cx = X + (i % cols) * cw + 16, cy = y + Math.floor(i / cols) * ch;
        const sl = Math.min(30, ch * 0.28), sv = Math.min(50, ch * 0.4);
        if (p.c) { _txt(ctx, p.c, cx, cy + ch * 0.1, cw - 28, { size: sl, bold: 1, min: 14 }); _txt(ctx, p.q, cx, cy + ch * 0.1 + sl * 1.15, cw - 28, { size: sv, bold: 1, min: 16 }); }
        else _txt(ctx, p.q, cx, cy + ch * 0.25, cw - 28, { size: sv, bold: 1, min: 16 });
      });
      y += h + 10;
    }
  }
  if (c.comentarios || c.cliente) _obsTexto(ctx, d, X, y, W, 32, lim - y);
}

function _dD(ctx, d, cfg, im) {
  const c = cfg.campos, tk = c.ticket && d.ticket;
  const X = tk ? 225 : 52, X1 = 1148, W = X1 - X; let y = 30;
  if (tk) {
    ctx.fillStyle = "#000"; _rr(ctx, 14, 14, 176, ETQ_H - 28, 36); ctx.fill();
    ctx.save(); ctx.translate(102, ETQ_H / 2); ctx.rotate(-Math.PI / 2);
    _txt(ctx, "TICKET", -300, -78, 600, { size: 26, bold: 1, align: "center", esp: 4, color: "#fff" });
    _txt(ctx, d.ticket, -300, -48, 600, { size: 80, bold: 1, align: "center", min: 30, color: "#fff" });
    if (c.fecha && d.fecha) _txt(ctx, d.fecha, -300, 52, 600, { size: 24, align: "center", color: "#fff" });
    ctx.restore();
  }
  if (im.logo || c.marca || (c.producto && d.producto)) {
    let tx = X; if (im.logo) { _logo(ctx, im.logo, X, y, 170, 80); tx = X + 190; }
    let ty = y + 2;
    if (c.marca) { _txt(ctx, "SHERWIN-WILLIAMS", tx, ty, X1 - tx, { size: 26, bold: 1, esp: 3 }); ty += 34; } else ty += 14;
    if (c.producto) _txt(ctx, d.producto, tx, ty, X1 - tx, { size: 42, bold: 1, min: 22 });
    y = 128; _relleno(ctx, X, y, W, 5); y += 14;
  }
  const lim = _pie(ctx, d, cfg, im, X, X1, ETQ_H - 40, { size: 26, sinFecha: tk });
  y += _txt(ctx, d.codigo, X, y, W, { size: 90, bold: 1, min: 40 }) + 2;
  if (d.nombre) y += _txt(ctx, d.nombre, X, y, W, { size: 54, bold: 1, min: 24 }) + 6;
  const chips = []; if (c.tamano && d.tamano) chips.push(d.tamano); if (c.base && d.base) chips.push(d.base);
  if (chips.length) {
    let ch = chips.map(s => ({ s, w: _ancho(ctx, s, 34, true) + 32 })), tot = ch.reduce((a, b) => a + b.w, 0) + 16 * (ch.length - 1), k = tot > W ? W / tot : 1, x = X;
    ch.forEach(p => { const w = p.w * k; _caja(ctx, x, y, w, 52, 4, 14); _txt(ctx, p.s, x + 6, y + 8, w - 12, { size: 34 * k, bold: 1, align: "center", min: 16 }); x += w + 16 * k; });
    y += 68;
  }
  if (c.formula && d.partes.length) { _relleno(ctx, X, y, W, 4); y += 10; y += _formulaTexto(ctx, d, X, y, W, lim - y - (d.obs ? 40 : 0), 36) + 6; }
  if (c.comentarios || c.cliente) _obsTexto(ctx, d, X, y, W, 30, lim - y);
}

/* ---------- lienzo, vista previa y XML para DYMO ---------- */

const _imgCache = {};
function _cargarImg(src) {
  if (_imgCache[src]) return _imgCache[src];
  return (_imgCache[src] = new Promise(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; }));
}
async function etqLogo(input) {
  const file = input.files[0], borrador = _etqBorrador;
  if (!file || !puedeAjustar("etiquetas")) return;
  try {
    if (!["image/png","image/jpeg"].includes(file.type) || file.size > 3000000) throw Error("Elige un PNG o JPG de hasta 3 MB.");
    const img = await createImageBitmap(file);
    const cv = document.createElement("canvas");
    const escala = Math.min(300 / img.width, 130 / img.height, 1);
    cv.width = Math.max(1, Math.round(img.width * escala));
    cv.height = Math.max(1, Math.round(img.height * escala));
    const ctx = cv.getContext("2d");
    ctx.fillStyle = "white"; ctx.fillRect(0,0,cv.width,cv.height);
    ctx.drawImage(img,0,0,cv.width,cv.height);
    img.close();
    const logo = cv.toDataURL("image/jpeg", 0.8);
    if (logo.length > 24000) throw Error("El logo es demasiado complejo. Usa una imagen más sencilla.");
    if (borrador === _etqBorrador) { borrador.cfg.logo = logo; etqRenderPanel(); }
  } catch (err) { alert(err.message); }
}

async function _logoActual(logo) {
  if (logo && /^data:image\/jpeg;base64,/.test(logo)) return _cargarImg(logo);
  let g = ""; try { g = localStorage.getItem("fc_logo_base64") || ""; } catch (e) {}
  const src = g ? (/^data:/i.test(g) ? g : "data:image/png;base64," + g) : "data:image/png;base64," + (typeof FC_LOGO_DEFECTO === "string" ? FC_LOGO_DEFECTO : "");
  return _cargarImg(src);
}

async function etqDibujar(canvas, d, cfg) {
  canvas.width = ETQ_W; canvas.height = ETQ_H;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, ETQ_W, ETQ_H);
  const im = { logo: cfg.campos.logo ? await _logoActual(cfg.logo) : null, qr: (cfg.campos.qr && d.ticket) ? _qrCanvas(d) : null };
  ({ A: _dA, B: _dB, C: _dC, D: _dD }[cfg.diseno] || _dA)(ctx, d, cfg, im);
}

function _binarizar(canvas) {
  const ctx = canvas.getContext("2d"), id = ctx.getImageData(0, 0, canvas.width, canvas.height), p = id.data;
  for (let i = 0; i < p.length; i += 4) { const v = (p[i] * 0.3 + p[i + 1] * 0.59 + p[i + 2] * 0.11) < 150 ? 0 : 255; p[i] = p[i + 1] = p[i + 2] = v; p[i + 3] = 255; }
  ctx.putImageData(id, 0, 0);
}

/** La plantilla local solo se aplica al diseño Actual, en generarDymoXml. */
function etqDisenoNuevo(cfg = etqResolver(_etqSucActual())) {
  return cfg.diseno === "actual" ? null : cfg;
}

// Esperar la primera confirmación de la escucha compartida, sin leer por cada ticket.
function etqIniciarConexion() {
  let resolver;
  const lista = new Promise(resolve => { resolver = resolve; });
  return etqConexion = { lista, resolver };
}

async function etqEsperarConfig() {
  const conexion = etqConexion;
  if (!conexion || !navigator.onLine) return;
  let timer;
  try {
    const lista = await Promise.race([conexion.lista,
      new Promise(resolve => { timer = setTimeout(() => resolve(false), 8000); })]);
    if (!lista || conexion !== etqConexion) {
      throw Error("No se pudo confirmar la etiqueta de la sucursal. Revisa la conexión y vuelve a intentarlo.");
    }
  } finally { clearTimeout(timer); }
}

async function etqVistaImpresion(etq) {
  await etqEsperarConfig();
  if (etq !== window.etiquetaTemporal) throw Error("Cambió la etiqueta seleccionada.");
  const color = document.getElementById("lblCodigoColor");
  if (color) color.textContent = etqNombreImpreso(color.textContent);
  if (etq.esEmerald && etq.nombre) {
    const obs = document.getElementById("lblComentarios");
    if (obs) obs.textContent = obs.textContent.replace(etq.nombre, () => etqNombreImpreso(etq.nombre));
  }
  const vista = document.getElementById("preview-etiqueta");
  const cfg = etqDisenoNuevo();
  vista.querySelector("canvas")?.remove();
  vista.classList.toggle("con-diseno", !!cfg);
  if (!cfg) return;
  const canvas = document.createElement("canvas");
  vista.appendChild(canvas);
  await etqDibujar(canvas, etqDatos(etq), cfg);
}

function etqAbrirVista() {
  document.getElementById("modalEtiqueta").style.display = "flex";
  etqVistaImpresion(window.etiquetaTemporal).catch(e => {
    alert("No se pudo mostrar el diseño elegido: " + e.message);
  });
}

/** Margen (en twips, 1440 = 1") que la DYMO no imprime al inicio de la etiqueta. Se guarda por PC. */
function etqMargenInicio() {
  let v = NaN; try { v = parseInt(localStorage.getItem("fc_etq_margen"), 10); } catch (e) {}
  return isFinite(v) ? Math.max(0, Math.min(1000, v)) : 450;
}
function etqGuardarMargen(v) { if (!puedeAjustar("impresora")) return; try { localStorage.setItem("fc_etq_margen", String(Math.max(0, Math.min(1000, parseInt(v, 10) || 0)))); } catch (e) {} }

/** XML de DYMO con la etiqueta completa como una sola imagen (blanco y negro, 300 ppp). */
async function etqGenerarXml(etq, cfg) {
  const cv = document.createElement("canvas");
  await etqDibujar(cv, etqDatos(etq), cfg);
  _binarizar(cv);
  const b64 = cv.toDataURL("image/png").split(",")[1];
  // La DYMO no imprime los primeros ~0.3" de la etiqueta (por donde sale). Se reduce un poco la
  // imagen y se recorre para que todo caiga en la zona imprimible. Ajustable por PC en Ajustes.
  const off = etqMargenInicio(), bw = 5760 - off, bh = Math.round(bw * 3331 / 5760), by = Math.round((3331 - bh) / 2);
  return `<?xml version="1.0" encoding="utf-8"?>
<DieCutLabel Version="8.0" Units="twips">
  <PaperOrientation>Landscape</PaperOrientation>
  <Id>Address</Id>
  <PaperName>30256 Shipping</PaperName>
  <DrawCommands>
      <RoundRectangle X="0" Y="0" Width="3331" Height="5760" Rx="270" Ry="270" />
  </DrawCommands>
  <ObjectInfo>
      <ImageObject>
          <Name>ETIQUETA</Name>
          <ForeColor Alpha="255" Red="0" Green="0" Blue="0" />
          <BackColor Alpha="0" Red="255" Green="255" Blue="255" />
          <LinkedObjectName />
          <Rotation>Rotation0</Rotation>
          <IsMirrored>False</IsMirrored>
          <IsVariable>False</IsVariable>
          <GroupID>-1</GroupID>
          <IsOutlined>False</IsOutlined>
          <Image>${b64}</Image>
          <ScaleMode>Uniform</ScaleMode>
          <BorderWidth>0</BorderWidth>
          <BorderColor Alpha="255" Red="0" Green="0" Blue="0" />
          <HorizontalAlignment>Center</HorizontalAlignment>
          <VerticalAlignment>Center</VerticalAlignment>
      </ImageObject>
      <Bounds X="${off}" Y="${by}" Width="${bw}" Height="${bh}" />
  </ObjectInfo>
</DieCutLabel>`;
}

/* ---------- panel de Ajustes ---------- */

let _etqBorrador = null;   // { ambito: "pred" | sid, cfg: {diseno,campos,textos} }

function _etqAmbitos() {
  const g = etqLeerTodo();
  const l = [{ id: "pred", t: "Todas las sucursales (predeterminada)" }];
  (typeof listaSucursales === "function" ? listaSucursales() : []).forEach(s => l.push({ id: s.id, t: s.nombre + ((g.suc && g.suc[s.id]) ? " ✏️ personalizada" : "") }));
  return esAdminActual() ? l : l.filter(x => x.id === sucursalActual());
}

function etqElegirAmbito(id) {
  if (!puedeAjustar("etiquetas") || (!esAdminActual() && id !== sucursalActual())) return;
  const g = etqLeerTodo();
  const base = id === "pred" ? g.pred : ((g.suc && g.suc[id]) || g.pred);
  _etqBorrador = { ambito: id, cfg: _etqCompletar(base) };
  etqRenderPanel();
}

function etqRenderPanel() {
  const p = document.getElementById("etqPanel"); if (!p) return;
  if (!puedeAjustar("etiquetas")) return;
  if (!_etqBorrador) { const suc = _etqSucActual(), g = etqLeerTodo(); _etqBorrador = { ambito: (!esAdminActual() || (g.suc && g.suc[suc])) ? suc : "pred", cfg: _etqCompletar((g.suc && g.suc[suc]) || g.pred) }; }
  const b = _etqBorrador, cfg = b.cfg, esNuevo = cfg.diseno !== "actual";
  const esc = s => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  p.innerHTML = `
    <label>Configurar para:
      <select id="etqAmbito" onchange="etqElegirAmbito(this.value)">${_etqAmbitos().map(a => `<option value="${a.id}" ${a.id === b.ambito ? "selected" : ""}>${esc(a.t)}</option>`).join("")}</select>
    </label>
    <p class="small-note">Lo que guardes en una sucursal solo aplica a la PC de esa sucursal. "Todas" aplica a las que no tengan una propia. La etiqueta sale en la DYMO de la PC; desde el celular se manda a esa PC.</p>
    <div id="etqDisenos" style="display:grid; grid-template-columns:repeat(auto-fit,minmax(230px,1fr)); gap:10px; margin:10px 0;">
      ${Object.keys(ETQ_DISENOS).map(k => `<div onclick="etqElegirDiseno('${k}')" style="cursor:pointer; border:3px solid ${cfg.diseno === k ? "var(--primario)" : "var(--borde)"}; border-radius:12px; padding:6px; background:#fff; color:#111;">
        ${k === "actual" ? `<div style="aspect-ratio:1200/694; display:flex; align-items:center; justify-content:center; text-align:center; color:#555; font-size:.85rem; padding:8px;">Etiqueta clásica de siempre<br>(sin cambios)</div>` : `<canvas id="etqMini-${k}" style="width:100%; display:block; border-radius:8px;"></canvas>`}
        <div style="font-weight:bold; font-size:.9rem; margin-top:4px;">${cfg.diseno === k ? "✅ " : ""}${esc(ETQ_DISENOS[k].nombre)}</div>
        <div style="margin:0; font-size:.78rem; color:#444;">${esc(ETQ_DISENOS[k].desc)}</div></div>`).join("")}
    </div>
    <div style="${esNuevo ? "" : "opacity:.45; pointer-events:none;"}">
      <label>Logo para diseños A–D · ${cfg.logo ? "Personalizado" : "Predeterminado"}
        <input type="file" accept="image/png,image/jpeg" onchange="etqLogo(this)"></label>
      ${cfg.logo ? '<button class="btn secundario" onclick="_etqBorrador.cfg.logo=String();etqRenderPanel()">Restablecer logo</button>' : ""}
      <h4 style="margin:12px 0 4px;">Qué datos se imprimen</h4>
      <div style="display:grid; grid-template-columns:repeat(auto-fit,minmax(250px,1fr)); gap:2px 12px;">
        ${ETQ_CAMPOS.map(c => `<label style="flex-direction:row; align-items:center; gap:8px; cursor:pointer;"><input type="checkbox" ${cfg.campos[c.k] ? "checked" : ""} onchange="etqCambiarCampo('${c.k}',this.checked)"> ${esc(c.t)}</label>`).join("")}
      </div>
      <p class="small-note">Sugerencia: deja lo esencial (color, tamaño, base, fórmula, ticket). Quita teléfonos y dirección si necesitas más espacio para la fórmula. El QR abre la app en esa preparación al escanearlo con el celular.</p>
      <h4 style="margin:12px 0 4px;">Textos fijos</h4>
      <div class="fila">
        <label>Leyenda: <input type="text" value="${esc(cfg.textos.servicio)}" oninput="etqCambiarTexto('servicio',this.value)"></label>
        <label>Teléfonos: <input type="text" value="${esc(cfg.textos.telefono)}" oninput="etqCambiarTexto('telefono',this.value)"></label>
      </div>
      <label>Dirección: <input type="text" value="${esc(cfg.textos.direccion)}" oninput="etqCambiarTexto('direccion',this.value)"></label>
    </div>
    <h4 style="margin:12px 0 4px;">Vista previa (con datos de ejemplo)</h4>
    ${esNuevo ? `<canvas id="etqGrande" style="width:100%; max-width:640px; display:block; border:2px solid var(--borde); border-radius:22px;"></canvas>` : `<p class="small-note">Con la etiqueta actual no hay vista previa; es la de siempre.</p>`}
    <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:12px;">
      <button class="btn exito" onclick="etqGuardar()">💾 Guardar en esta selección</button>
      ${esAdminActual() ? '<button class="btn" onclick="etqAplicarDisenoGlobal()">Aplicar diseño a todas las sucursales</button>' : ""}
      ${b.ambito !== "pred" ? `<button class="btn secundario" onclick="etqQuitarPersonalizada()">↩️ Usar la de "todas"</button>` : ""}
      <button class="btn secundario" onclick="etqImprimirPrueba()">🖨️ Imprimir etiqueta de prueba</button>
    </div>
    <p class="small-note" id="etqEstado"></p>`;
  etqPintar();
}

async function etqPintar() {
  if (!_etqBorrador) return;
  const cfg = _etqBorrador.cfg, d = etqDatos(ETQ_MUESTRA); d.sucursal = d.sucursal || "Shagún";
  for (const k of ["A", "B", "C", "D"]) { const cv = document.getElementById("etqMini-" + k); if (cv) await etqDibujar(cv, d, Object.assign({}, cfg, { diseno: k })); }
  const g = document.getElementById("etqGrande"); if (g) await etqDibujar(g, d, cfg);
}

function etqElegirDiseno(k) { if (!_etqBorrador) return; _etqBorrador.cfg.diseno = k; etqRenderPanel(); }
function etqCambiarCampo(k, v) { _etqBorrador.cfg.campos[k] = !!v; etqPintar(); }
function etqCambiarTexto(k, v) { _etqBorrador.cfg.textos[k] = v; etqPintar(); }

async function _etqSubir(id, cfg) {
  if (!puedeAjustar("etiquetas") || (!esAdminActual() && id !== sucursalActual())) throw Error("Sin permiso para esta sucursal");
  const ref = fcDb.collection("config").doc("general");
  // Una sola ruta por guardado. No sobrescribir preferencias concurrentes de otras tiendas.
  const ruta = id === "pred" ? ["etiquetas","pred"] : ["etiquetas","suc",id];
  const valor = cfg || firebase.firestore.FieldValue.delete();
  const campo = new firebase.firestore.FieldPath(...ruta);
  if (!cfg) return ref.update(campo, valor);
  const datos = id === "pred" ? {pred: cfg} : {suc:{[id]:cfg}};
  return ref.set({etiquetas:datos}, {mergeFields:[campo]});
}

async function etqAplicarDisenoGlobal() {
  if (!esAdminActual() || !_etqBorrador) return;
  const diseno = _etqBorrador.cfg.diseno;
  if (!confirm("¿Aplicar " + ETQ_DISENOS[diseno].nombre + " a todas las sucursales, incluso las personalizadas? Solo cambia el diseño. Se conservan los logos, textos y campos guardados.")) return;
  const ref = fcDb.collection("config").doc("general");
  try {
    await fcDb.runTransaction(async tx => {
      const snap = await tx.get(ref);
      const suc = {};
      for (const id of Object.keys(snap.data()?.etiquetas?.suc || {})) {
        suc[id] = {diseno};
      }
      const etiquetas = {pred:{diseno}};
      if (Object.keys(suc).length) etiquetas.suc = suc;
      tx.set(ref, {etiquetas}, {merge:true});
    });
    mostrarToast("✅ Diseño actualizado para todas las sucursales");
  } catch (e) { alert("No se pudo aplicar el diseño: " + (e.code || e.message)); }
}

async function etqGuardar() {
  if (!puedeAjustar("etiquetas") || !_etqBorrador) return;
  const g = etqLeerTodo(), b = _etqBorrador, est = document.getElementById("etqEstado");
  const actual = b.ambito === "pred" ? g.pred : g.suc?.[b.ambito];
  if (actual && JSON.stringify(_etqCompletar(actual)) === JSON.stringify(b.cfg)) {
    if (est) est.textContent = "Este diseño ya está guardado." + (esAdminActual() ? " Para incluir las sucursales personalizadas usa «Aplicar diseño a todas las sucursales»." : "");
    return;
  }

  if (est) est.textContent = "Guardando en la nube…";
  let mensaje;
  try {
    await _etqSubir(b.ambito, b.cfg);
    if (!puedeAjustar("etiquetas")) return;
    const excepciones = b.ambito === "pred" && Object.keys(g.suc || {}).length;
    mensaje = excepciones
      ? "✅ Guardado. Las sucursales personalizadas conservan su diseño. Para aplicar el general, selecciona la sucursal y pulsa «Usar la de todas»."
      : "✅ Guardado. Las PCs lo toman en unos segundos.";
    if (typeof mostrarToast === "function") mostrarToast("✅ Etiqueta guardada");
  } catch (e) {
    mensaje = "❌ No se pudo guardar en la nube: " + ((e && e.code) || e);
  }
  etqRenderPanel();
  const estado = document.getElementById("etqEstado");
  if (estado) estado.textContent = mensaje;
}

async function etqQuitarPersonalizada() {
  const id = _etqBorrador?.ambito;
  if (!id || id === "pred") return;
  try { await _etqSubir(id, null); etqElegirAmbito(esAdminActual() ? "pred" : id); }
  catch (e) { alert("No se pudo guardar: " + (e.code || e.message)); }
}

async function etqImprimirPrueba() {
  const est = document.getElementById("etqEstado"); if (!_etqBorrador) return;
  if (!(await _esperarDymo())) { if (est) est.textContent = "⚠️ Esta PC no tiene DYMO Connect abierto. La prueba se imprime desde la PC de la tienda."; return; }
  try { await _imprimirEnDymo(Object.assign({}, ETQ_MUESTRA, { timestamp: Date.now() }), 1, etqDisenoNuevo(_etqBorrador.cfg)); if (est) est.textContent = "✅ Prueba enviada a la DYMO."; }
  catch (e) { if (est) est.textContent = "❌ " + e.message; }
}

/** Cuando llega una configuración nueva de la nube */
function etqConfigDeNube(obj) {
  const anterior = etqEnMemoria;
  etqEnMemoria = obj || {};
  const modal = document.getElementById("modalEtiqueta");
  if (anterior && modal?.offsetWidth && window.etiquetaTemporal &&
      JSON.stringify(anterior) !== JSON.stringify(etqEnMemoria)) {
    etqVistaImpresion(window.etiquetaTemporal).catch(e => console.warn("Vista de etiqueta:", e));
  }
  try { localStorage.setItem(ETQ_KEY, JSON.stringify(obj || {})); } catch (e) {}
  if (!_etqEditando()) _etqBorrador = null;
  const det = document.getElementById("grpEtiquetas");
  if (det && det.open && !_etqBorrador) etqRenderPanel();
}
function _etqEditando() { const a = document.activeElement; return !!(a && a.closest && a.closest("#etqPanel")); }

/** Al escanear el QR: la app abre con ?t=SHA-0054 y se muestra esa preparación en Historial */
function etqAbrirTicketDeURL() {
  let t = ""; try { t = new URLSearchParams(location.search).get("t") || ""; } catch (e) {}
  if (!t) return;
  let n = 0;
  const iv = setInterval(() => {
    n++;
    const ok = typeof irATab === "function" && document.getElementById("histBuscar") && window.HISTORIAL_PREP && window.HISTORIAL_PREP.length && typeof FC_AUTH !== "undefined" && FC_AUTH.perfil && FC_AUTH.perfil.estado === "activo";
    if (ok) { clearInterval(iv); irATab("tab-hist"); const i = document.getElementById("histBuscar"); i.value = t; if (typeof aplicarFiltrosHistorial === "function") aplicarFiltrosHistorial(); try { history.replaceState(null, "", location.pathname); } catch (e) {} }
    else if (n > 60) clearInterval(iv);
  }, 1000);
}
window.addEventListener("load", etqAbrirTicketDeURL);
