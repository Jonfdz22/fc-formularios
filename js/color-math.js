/* ==========================================================================
   FC FORMULARIOS V4 — MATEMÁTICAS DE COLOR, TINTAS Y ALGORITMOS
   ========================================================================== */

/**
 * Escapa caracteres HTML para prevenir inyecciones XSS.
 */
function safe(v) {
  return String(v ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[c]));
}

/**
 * Normaliza cadenas de texto para búsquedas (sin acentos, mayúsculas, solo alfanuméricos).
 */
function normalizar(s) {
  return String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

/**
 * Calcula la distancia de Levenshtein entre dos cadenas para búsquedas difusas.
 */
function distanciaEdicion(a, b) {
  if (Math.abs(a.length - b.length) > 3) return 99;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let k = 1; k <= b.length; k++) {
      cur[k] = Math.min(
        cur[k - 1] + 1,
        prev[k] + 1,
        prev[k - 1] + (a[i - 1] === b[k - 1] ? 0 : 1)
      );
    }
    prev = cur;
  }
  return prev[b.length];
}

/**
 * Asigna una puntuación de coincidencia de búsqueda (0-100) para una fórmula y consulta.
 */
function coincidenciaTexto(formula, q) {
  const nq = normalizar(q);
  if (!nq) return 0;
  
  const code = normalizar(formula.codigo);
  const name = normalizar(formula.nombre);
  const brand = normalizar(formula.marca);
  const base = normalizar(formula.base_color);

  if (code === nq) return 100;
  if (name === nq) return 95;
  if (code.startsWith(nq)) return 90;
  if (name.startsWith(nq)) return 85;
  if (code.includes(nq)) return 78;
  if (name.includes(nq)) return 74;
  if ((brand + ' ' + base).includes(nq)) return 45;

  if (nq.length >= 4) {
    const dc = distanciaEdicion(code, nq);
    const dn = distanciaEdicion(name, nq);
    if (dc <= 1) return 72 - dc;
    if (dn <= 2) return 65 - dn * 3;
  }
  return 0;
}

/**
 * Convierte fracciones de onzas (oz, 1/32, 1/64, 1/128) a total en onzas.
 */
function ozDe(oz, a, b, c) {
  return (oz || 0) + (a || 0) / 32 + (b || 0) / 64 + (c || 0) / 128;
}

/**
 * Parsea cantidades en formatos variados: "1/64", "2 hoz + 3/128", "15 ml".
 * Retorna el total equivalente en unidades de 1/128 de onza.
 */
function parsearCantidad(texto) {
  if (!texto) return null;
  const str = String(texto).trim().toLowerCase().replace(/,/g, ".");
  const partes = str.split("+").map(p => p.trim()).filter(Boolean);
  let total128 = 0;

  for (const parte of partes) {
    let m = parte.match(/^(\d+(?:\.\d+)?)\s*(ml|mililitros?|cc)$/);
    if (m) {
      total128 += (parseFloat(m[1]) / (964 / 32)) * 128;
      continue;
    }
    m = parte.match(/^(\d+(?:\.\d+)?)\s*(lt|l|litros?)$/);
    if (m) {
      total128 += ((parseFloat(m[1]) * 1000) / (964 / 32)) * 128;
      continue;
    }
    m = parte.match(/^(\d+(?:\.\d+)?)\s*(hoz|h|onzas?|oz)$/);
    if (m) {
      total128 += parseFloat(m[1]) * 128;
      continue;
    }
    m = parte.match(/^(\d+(?:\.\d+)?)\s*\/\s*(\d+)$/);
    if (m) {
      if (!Number(m[2])) return null;
      total128 += (parseFloat(m[1]) / parseFloat(m[2])) * 128;
      continue;
    }
    m = parte.match(/^(\d+(?:\.\d+)?)$/);
    if (m) {
      total128 += parseFloat(m[1]) * 128;
      continue;
    }
    return null;
  }
  return total128;
}

/**
 * Formatea total128 en fracciones exactas que incluyen 1/256 y 1/512.
 */
function formatearOZExacto(total128) {
  const total512 = Math.round(total128 * 4);
  const onzasOut = Math.floor(total512 / 512);
  let rem = total512 % 512;
  const r64 = Math.floor(rem / 8); rem %= 8;
  const r128 = Math.floor(rem / 4); rem %= 4;
  const r256 = Math.floor(rem / 2); rem %= 2;
  const r512 = rem;

  let t = "";
  if (onzasOut > 0) t += onzasOut + " HOZ";
  if (r64 > 0) { if (t) t += " + "; t += r64 + "/64"; }
  if (r128 > 0) { if (t) t += " + "; t += r128 + "/128"; }
  if (r256 > 0) { if (t) t += " + "; t += r256 + "/256"; }
  if (r512 > 0) { if (t) t += " + "; t += r512 + "/512"; }

  return t || "0";
}

/**
 * Formatea total128 según la máquina de dosificación (estándar de 64ths y 128ths).
 */
function formatearOZConMaquina(total128, maquina = 64, exacto = false) {
  if (exacto) return formatearOZExacto(total128);

  const val128 = Math.round(total128);
  if (val128 > 0) {
    const onzasOut = Math.floor(val128 / 128);
    const resto128 = val128 % 128;

    if (maquina === 32) {
      const r32 = Math.floor(resto128 / 4);
      const rem32 = resto128 % 4;
      const r64 = Math.floor(rem32 / 2);
      const r128 = rem32 % 2;

      let t = "";
      if (onzasOut > 0) t += onzasOut + " HOZ";
      if (r32 > 0) { if (t) t += " + "; t += r32 + "/32"; }
      if (r64 > 0) { if (t) t += " + "; t += r64 + "/64"; }
      if (r128 > 0) { if (t) t += " + "; t += r128 + "/128"; }
      return t || "0";
    }

    const r64 = Math.floor(resto128 / 2);
    const r128 = resto128 % 2;

    let t = "";
    if (onzasOut > 0) t += onzasOut + " HOZ";
    if (r64 > 0) { if (t) t += " + "; t += r64 + "/64"; }
    if (r128 > 0) { if (t) t += " + "; t += r128 + "/128"; }
    return t || "0";
  }

  if (total128 > 0) {
    const total512 = Math.round(total128 * 4);
    const r256 = Math.floor(total512 / 2);
    const r512 = total512 % 2;

    let t = "";
    if (r256 > 0) { if (t) t += " + "; t += r256 + "/256"; }
    if (r512 > 0) { if (t) t += " + "; t += r512 + "/512"; }
    return t;
  }

  return "0";
}

/**
 * Formatea total128 en Mililitros (mL).
 */
function formatearML(total128) {
  const ml = (total128 / 128) * (964 / 32);
  return ml < 10 ? ml.toFixed(1) + " ML" : Math.round(ml) + " ML";
}

/**
 * Convierte color hexadecimal a objeto RGB {r, g, b}.
 */
function hexToRgb(hex) {
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(String(hex || ''));
  return result ? {
    r: parseInt(result[1], 16),
    g: parseInt(result[2], 16),
    b: parseInt(result[3], 16)
  } : null;
}

/**
 * Convierte color hexadecimal a coordenadas CIELAB para cálculo perceptual Delta E.
 */
function rgbLab(hex) {
  const m = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(String(hex || ''));
  if (!m) return null;
  let [r, g, b] = m.slice(1).map(x => parseInt(x, 16) / 255).map(x => x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4));
  let x = (r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047;
  let y = (r * 0.2126 + g * 0.7152 + b * 0.0722);
  let z = (r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883;
  const f = v => v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116;
  const fx = f(x), fy = f(y), fz = f(z);
  return { L: 116 * fy - 16, a: 500 * (fx - fy), b: 200 * (fy - fz) };
}

/**
 * Retorna '#000000' o '#ffffff' según el contraste óptico sobre el color de fondo.
 */
function getContrastColor(hex) {
  const rgb = hexToRgb(hex);
  if (!rgb) return "#000000";
  const yiq = ((rgb.r * 299) + (rgb.g * 587) + (rgb.b * 114)) / 1000;
  return (yiq >= 128) ? '#000000' : '#ffffff';
}

/**
 * Obtiene el tono estimado de una fórmula.
 * Si cuenta con un RGB válido de 6 caracteres lo utiliza directamente;
 * si no, estima el tono a partir de su base de color para que nunca se vea una caja negra vacía.
 */
const _cacheTonoModelo = new WeakMap();
function obtenerTonoEstimado(formula) {
  if (!formula) return { hex: '1E293B', esReal: false, etiqueta: 'Sin tono' };
  const rawRgb = String(formula.rgb || '').replace('#', '').trim();
  const rgbValido = /^[0-9a-f]{6}$/i.test(rawRgb) && (formula.rgb_manual === true || rawRgb !== '000000');
  const esPropia = !!formula.id && String(formula.id).startsWith('fp_');
  const marca = String(formula.marca || '').toUpperCase();
  // El RGB guardado solo es confiable en Sherwin-Williams (y si el usuario lo escribió a mano en una propia).
  // En Comex/Berel y en propias calculadas no lo es: se estima con el modelo de tintas + base.
  const confiable = rgbValido && (formula.rgb_manual === true || (!esPropia && marca.includes('SHERWIN')));
  if (confiable) {
    return { hex: rawRgb.toUpperCase(), esReal: true, etiqueta: `#${rawRgb.toUpperCase()}` };
  }
  // Diccionario oficial de Sherwin-Williams (solo para fórmulas SW, para no confundir códigos de otras marcas)
  if (!esPropia && marca.includes('SHERWIN') && typeof window !== 'undefined' && window.DICCIONARIO_RGB_SW) {
    const rawCod = String(formula.codigo || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const match = window.DICCIONARIO_RGB_SW[rawCod] || window.DICCIONARIO_RGB_SW[rawCod.replace(/^SW/, '')];
    if (match && match.hex) return { hex: match.hex, esReal: true, etiqueta: `SW ${match.hex}` };
  }
  if (typeof estimarRGBModelo === 'function' && Array.isArray(formula.colorantes) && formula.colorantes.length) {
    let est = _cacheTonoModelo.get(formula);
    if (est === undefined) {
      try { est = estimarRGBModelo(formula.colorantes, formula.base_color, formula.tipo_pintura || formula.linea) || ''; }
      catch (e) { est = ''; }
      _cacheTonoModelo.set(formula, est);
    }
    if (est) return { hex: est, esReal: false, etiqueta: `≈ #${est}` };
  }
  if (rgbValido) return { hex: rawRgb.toUpperCase(), esReal: false, etiqueta: `#${rawRgb.toUpperCase()}` };

  const base = normalizar(formula.base_color || '');
  if (base.includes('EXTRAWHITE') || base.includes('BLANCO')) {
    return { hex: 'F1F5F9', esReal: false, etiqueta: 'Base Extra White' };
  }
  if (base.includes('ULTRADEEP')) {
    return { hex: '222730', esReal: false, etiqueta: 'Base Ultra Deep' };
  }
  if (base.includes('DEEP')) {
    return { hex: '646B78', esReal: false, etiqueta: 'Base Deep' };
  }
  if (base.includes('REALRED') || base.includes('ROJO')) {
    return { hex: '991B1B', esReal: false, etiqueta: 'Base Real Red' };
  }
  if (base.includes('VIVIDYELLOW')) {
    return { hex: 'EAB308', esReal: false, etiqueta: 'Base Vivid Yellow' };
  }
  if (base.includes('LIGHTYELLOW')) {
    return { hex: 'FEF08A', esReal: false, etiqueta: 'Base Light Yellow' };
  }
  return { hex: '1E293B', esReal: false, etiqueta: 'Base estándar' };
}

/**
 * Calcula un esquema completo de colores y sombras con contraste óptimo
 * para que todo texto sobre el fondo de color sea 100% legible.
 */
function calcularEstilosTono(hex) {
  const rgb = hexToRgb(hex) || { r: 30, g: 41, b: 59 };
  const yiq = ((rgb.r * 299) + (rgb.g * 587) + (rgb.b * 114)) / 1000;
  const esClaro = yiq >= 135;

  return {
    hex: hex.toUpperCase(),
    esClaro: esClaro,
    textColor: esClaro ? '#0f172a' : '#ffffff',
    labelColor: esClaro ? 'rgba(15, 23, 42, 0.72)' : 'rgba(255, 255, 255, 0.78)',
    dividerColor: esClaro ? 'rgba(15, 23, 42, 0.20)' : 'rgba(255, 255, 255, 0.22)',
    badgeBg: esClaro ? 'rgba(15, 23, 42, 0.08)' : 'rgba(255, 255, 255, 0.16)',
    badgeBorder: esClaro ? 'rgba(15, 23, 42, 0.20)' : 'rgba(255, 255, 255, 0.30)',
    cardBorder: esClaro ? 'rgba(15, 23, 42, 0.22)' : 'rgba(255, 255, 255, 0.28)',
    shadow: esClaro ? '0 8px 24px rgba(0, 0, 0, 0.10)' : '0 8px 24px rgba(0, 0, 0, 0.35)',
    highlight: esClaro ? '#0284c7' : '#38bdf8'
  };
}

/**
 * Obtiene el estilo visual pulido para cada tinta individual en la tarjeta de fórmula.
 */
function obtenerEstiloTinta(nombreTinta) {
  const t = String(nombreTinta || '').toLowerCase();
  if (t.includes('blanco')) {
    return { bg: '#ffffff', text: '#0f172a', border: '#cbd5e1', dot: '#94a3b8' };
  }
  if (t.includes('negro')) {
    return { bg: '#000000', text: '#ffffff', border: '#cbd5e1', dot: '#000000', barra: '#f1f5f9', aro: '#f1f5f9' };
  }
  if (t.includes('magenta')) {
    return { bg: '#701a75', text: '#ffffff', border: '#86198f', dot: '#d946ef' };
  }
  if (t.includes('azul')) {
    return { bg: '#1e3a8a', text: '#ffffff', border: '#1d4ed8', dot: '#38bdf8' };
  }
  if (t.includes('rojo óxido') || t.includes('rojo oxido')) {
    return { bg: '#b0452a', text: '#ffffff', border: '#8c3320', dot: '#e08a6e' };
  }
  if (t.includes('rojo nuevo')) {
    return { bg: '#dc2626', text: '#ffffff', border: '#ef4444', dot: '#fca5a5' };
  }
  if (t.includes('rojo')) {
    return { bg: '#ef4444', text: '#ffffff', border: '#f87171', dot: '#fee2e2' };
  }
  if (t.includes('ocre')) {
    return { bg: '#c9962b', text: '#1c1400', border: '#a37a1c', dot: '#f0c85a' };
  }
  if (t.includes('amarillo')) {
    return { bg: '#ffe600', text: '#2b2400', border: '#d4bf00', dot: '#ffe600' };
  }
  if (t.includes('verde nuevo') || t.includes('verde')) {
    return { bg: '#14532d', text: '#ffffff', border: '#15803d', dot: '#4ade80' };
  }
  if (t.includes('café') || t.includes('cafe')) {
    return { bg: '#7b4a2b', text: '#ffffff', border: '#5c3820', dot: '#c48a5a' };
  }
  if (t.includes('naranja')) {
    return { bg: '#7c2d12', text: '#ffffff', border: '#c2410c', dot: '#fb923c' };
  }
  if (t.includes('violeta')) {
    return { bg: '#4c1d95', text: '#ffffff', border: '#6d28d9', dot: '#c084fc' };
  }
  return { bg: '#1e293b', text: '#ffffff', border: '#334155', dot: '#94a3b8' };
}


// Igualar antes calculaba la cubeta de 19 L con un factor de 20.
// Corregir solo al leer, sin modificar el catálogo ni acumular ajustes.
function ozCubeta(f, c) {
  if (f.tipo === "igualacion" && /CUBETA/i.test(f.tamano) &&
      c.oz_litro > 0 && Math.abs(c.oz_cubeta - c.oz_litro * 20) < 1e-8) {
    return c.oz_litro * 19;
  }
  return c.oz_cubeta;
}

// CIEDE2000, condiciones de referencia kL = kC = kH = 1.
function deltaE00(p, q) {
  const rad = Math.PI / 180;
  const cos = grados => Math.cos(grados * rad);
  const factor = c => Math.sqrt(c ** 7 / (c ** 7 + 25 ** 7));
  const c0 = (Math.hypot(p.a,p.b) + Math.hypot(q.a,q.b)) / 2;
  const g = (1 - factor(c0)) / 2;
  function polar({a,b}) {
    const x = a * (1 + g);
    return [Math.hypot(x,b), (Math.atan2(b,x) / rad + 360) % 360];
  }
  const [c1,h1] = polar(p), [c2,h2] = polar(q);
  const c = (c1 + c2) / 2, l = (p.L + q.L) / 2;
  const suma = h1 + h2;
  let dh = h2 - h1, h = suma / 2;
  if (!c1 || !c2) { dh = 0; h = suma; }
  else if (Math.abs(dh) > 180) {
    dh += dh > 0 ? -360 : 360;
    h += suma < 360 ? 180 : -180;
  }
  const t = 1 - .17*cos(h-30) + .24*cos(2*h) + .32*cos(3*h+6) - .20*cos(4*h-63);
  const dl = (q.L-p.L) / (1 + .015*(l-50)**2 / Math.sqrt(20+(l-50)**2));
  const dc = (c2-c1) / (1 + .045*c);
  const dH = 2*Math.sqrt(c1*c2)*Math.sin(dh*rad/2) / (1 + .015*c*t);
  const rt = -2*factor(c)*Math.sin(60*rad*Math.exp(-(((h-275)/25)**2)));
  return Math.sqrt(dl*dl + dc*dc + dH*dH + rt*dc*dH);
}
