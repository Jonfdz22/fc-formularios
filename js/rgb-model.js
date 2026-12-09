/* Modelo de color calibrado con las fórmulas reales de Sherwin-Williams (3,699 con RGB oficial).
 * Estima el color de cualquier fórmula (Comex, Berel, propias, SW sin RGB) a partir de sus tintas y su base.
 * Error medio en pruebas: ~3.5 (ΔE); la base EXTRA WHITE lleva más blanco, DEEP menos y ULTRADEEP casi nada. */
(function () {
  const TINTAS = ["NEGRO", "OCRE", "ROJO OXIDO", "BLANCO", "VERDE", "AZUL", "MAGENTA", "ROJO NUEVO", "AMARILLO", "CAFE"];
  const K = [[0.39002, 0.34214, 0.26262], [0.00699, 0.0838, 0.46507], [0.10153, 0.85279, 0.96458], [5e-05, 0.00541, 0.00681], [0.48575, 0.03612, 0.06295], [0.80623, 0.07677, 0.00708], [0.01324, 0.22363, 0.04999], [0.00321, 0.21628, 0.12356], [5e-05, 0.00734, 0.47578], [0.06716, 0.11283, 0.17264]];      // absorción por tinta (R,G,B)
  const S = [0.01669, 0.04599, 0.07716, 0.09575, 0.00373, 0.00578, 0.00982, 0.01086, 0.01243, 0.02078];      // dispersión por tinta
  const BASES = ["EXTRA WHITE", "DEEP", "ULTRADEEP", "VIVID YELLOW", "LIGHT YELLOW", "REAL RED"];
  // Índice = (solvente ? 6 : 0) + posición en BASES
  const KB = [[0.00641, 0.01627, 0.02328], [5e-05, 0.03482, 0.01966], [5e-05, 5e-05, 0.06052], [5e-05, 0.0657, 5.09648], [5e-05, 0.00899, 0.53142], [0.10034, 4.03017, 2.8997], [0.00093, 0.01552, 0.0344], [5e-05, 0.04496, 0.06579], [5e-05, 5e-05, 0.05359], [5e-05, 0.05637, 5.03777], [5e-05, 0.00899, 0.53142], [0.10034, 4.03017, 2.8997]];
  const SB = [1.0, 0.4929, 0.02237, 0.2325, 1.6046, 0.19521, 1.17078, 0.70229, 5e-05, 0.18937, 1.6046, 0.19521];

  function _norm(t) { return String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/\s+/g, " ").trim(); }
  function _idxTinta(nombre) {
    const t = _norm(nombre);
    if (t.includes("OXIDO")) return 2;
    if (t.includes("ROJO")) return 7;
    for (let i = 0; i < TINTAS.length; i++) if (i !== 2 && i !== 7 && t.includes(TINTAS[i])) return i;
    return -1;
  }
  function _idxBase(base, tipo) {
    const b = _norm(base).replace(/\s/g, "");
    let i = 0;
    if (b.includes("ULTRADEEP")) i = 2;
    else if (b.includes("DEEP")) i = 1;
    else if (b.includes("VIVID")) i = 3;
    else if (b.includes("LIGHTYELLOW")) i = 4;
    else if (b.includes("REALRED")) i = 5;
    return (/SOLVENTE/.test(_norm(tipo)) ? 6 : 0) + i;
  }
  function _s2l(v) { return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }
  function _l2s(v) { v = Math.min(1, Math.max(0, v)); return v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055; }

  /** colorantes: [{tinta, oz_galon|oz_litro|oz_cubeta}] → "RRGGBB" o "" si no se puede. */
  window.estimarRGBModelo = function (colorantes, base, tipoPintura) {
    if (!Array.isArray(colorantes) || !colorantes.length) return "";
    const c = new Array(TINTAS.length).fill(0);
    let hay = false;
    colorantes.forEach(t => {
      if (!t) return;
      const i = _idxTinta(t.tinta);
      const oz = Number(t.oz_galon) || (Number(t.oz_litro) * 4) || (Number(t.oz_cubeta) / 5) || 0;
      if (i < 0 || !(oz > 0)) return;
      c[i] += oz; hay = true;
    });
    if (!hay) return "";
    const b = _idxBase(base, tipoPintura);
    let den = SB[b];
    for (let i = 0; i < c.length; i++) den += c[i] * S[i];
    let out = "";
    for (let ch = 0; ch < 3; ch++) {
      let num = KB[b][ch];
      for (let i = 0; i < c.length; i++) num += c[i] * K[i][ch];
      const ks = num / den;
      const R = 1 + ks - Math.sqrt(ks * ks + 2 * ks);
      out += ("0" + Math.round(_l2s(R) * 255).toString(16)).slice(-2);
    }
    return out.toUpperCase();
  };
})();
