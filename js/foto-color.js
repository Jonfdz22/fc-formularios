/* ==========================================================================
   BUSCAR RGB CON FOTO
   - Toma una foto (cámara) o elige una imagen de la galería.
   - Toca o arrastra sobre la foto: aparece una lupa; al soltar, toma el color de ese punto
     (promedio de una zona pequeña para evitar granos o brillos) y busca los más parecidos.
   - En PC con Chrome/Edge también hay "Gotero de pantalla" para tomar un color de cualquier parte de la pantalla.
   ========================================================================== */
(function () {
  const MAX_LADO = 1400;       // se reduce la foto para no gastar memoria del celular
  const ZOOM_LUPA = 9;
  const BLANCO_PAPEL = 250;   // un papel o franja blanca de muestrario no es 255: se toma como 250
  let lienzo, ctx, lupa, lupaCtx, imagenLista = false, ultimoPunto = null;
  let calib = { blanco: null, muestra: null }, modoCalibrar = false, ultimoCrudo = null;

  const $ = id => document.getElementById(id);
  const aHex = (r, g, b) => "#" + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");

  async function cargarImagen(archivo) {
    if (!archivo) return;
    let fuente;
    try { fuente = await createImageBitmap(archivo, { imageOrientation: "from-image" }); }
    catch (e) {
      fuente = await new Promise((ok, mal) => {
        const img = new Image();
        img.onload = () => ok(img); img.onerror = mal;
        img.src = URL.createObjectURL(archivo);
      }).catch(() => null);
    }
    if (!fuente) return alert("No pude abrir esa imagen. Prueba con otra foto.");
    const w0 = fuente.width || fuente.naturalWidth, h0 = fuente.height || fuente.naturalHeight;
    const k = Math.min(1, MAX_LADO / Math.max(w0, h0));
    lienzo.width = Math.round(w0 * k); lienzo.height = Math.round(h0 * k);
    ctx.drawImage(fuente, 0, 0, lienzo.width, lienzo.height);
    if (fuente.close) try { fuente.close(); } catch (e) {}
    imagenLista = true; ultimoPunto = null; ultimoCrudo = null;
    calib = { blanco: null, muestra: null }; modoCalibrar = false; pintarCalibracion();
    $("fotoZona").hidden = false;
    $("fotoMuestra").hidden = true;
    $("fotoZona").scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function puntoEnImagen(ev) {
    const r = lienzo.getBoundingClientRect();
    const x = (ev.clientX - r.left) * (lienzo.width / r.width);
    const y = (ev.clientY - r.top) * (lienzo.height / r.height);
    return { x: Math.max(0, Math.min(lienzo.width - 1, x)), y: Math.max(0, Math.min(lienzo.height - 1, y)), cx: ev.clientX - r.left, cy: ev.clientY - r.top, w: r.width };
  }

  // Promedio de una zona pequeña alrededor del punto
  function colorEn(x, y) {
    const rad = Math.max(2, Math.round(Math.min(lienzo.width, lienzo.height) * 0.008));
    const x0 = Math.max(0, Math.round(x) - rad), y0 = Math.max(0, Math.round(y) - rad);
    const w = Math.min(lienzo.width - x0, rad * 2 + 1), h = Math.min(lienzo.height - y0, rad * 2 + 1);
    const d = ctx.getImageData(x0, y0, w, h).data;
    let r = 0, g = 0, b = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
    return aHex(r / n, g / n, b / n);
  }

  function dibujarLupa(p) {
    const T = lupa.width, zona = T / ZOOM_LUPA;
    lupaCtx.imageSmoothingEnabled = false;
    lupaCtx.clearRect(0, 0, T, T);
    lupaCtx.drawImage(lienzo, p.x - zona / 2, p.y - zona / 2, zona, zona, 0, 0, T, T);
    // cuadrito central
    lupaCtx.strokeStyle = "#fff"; lupaCtx.lineWidth = 2; lupaCtx.strokeRect(T / 2 - 7, T / 2 - 7, 14, 14);
    lupaCtx.strokeStyle = "#000"; lupaCtx.lineWidth = 1; lupaCtx.strokeRect(T / 2 - 8, T / 2 - 8, 16, 16);
    // posición: arriba del dedo (o abajo si no cabe)
    const caja = lienzo.parentElement.getBoundingClientRect();
    const r = lienzo.getBoundingClientRect();
    let left = p.cx + (r.left - caja.left) - T / 2;
    let top = p.cy + (r.top - caja.top) - T - 28;
    if (top < -T - 60) top = p.cy + (r.top - caja.top) + 28;   // casi nunca: solo si no hay espacio arriba en pantalla
    left = Math.max(0, Math.min(caja.width - T, left));
    lupa.style.left = left + "px"; lupa.style.top = top + "px";
    lupa.hidden = false;
  }

  const aRGB = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  const aLineal = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  const deLineal = l => { l = Math.max(0, Math.min(1, l)); return 255 * (l <= 0.0031308 ? l * 12.92 : 1.055 * Math.pow(l, 1 / 2.4) - 0.055); };

  // La corrección se hace en luz lineal (como la física de la cámara), no sobre el valor de pantalla.
  //  - Solo blanco  → ganancia por canal (el blanco debe quedar en 250)
  //  - Solo un cuadro conocido → ganancia por canal (ese cuadro debe quedar con su color oficial)
  //  - Blanco + cuadro conocido → recta por canal (corrige a la vez luz y contraste)
  function parametrosCalibracion() {
    const { blanco, muestra } = calib;
    const lim = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const objB = aLineal(BLANCO_PAPEL);
    if (blanco && muestra) {
      const xw = blanco.map(aLineal), xr = muestra.raw.map(aLineal), yr = muestra.verdad.map(aLineal);
      const A = [0, 1, 2].map(i => Math.abs(xr[i] - xw[i]) < 0.03 ? null : lim((yr[i] - objB) / (xr[i] - xw[i]), 0.3, 5));
      if (A.every(v => v !== null)) return { a: A, b: [0, 1, 2].map(i => objB - A[i] * xw[i]) };
    }
    if (muestra) return { a: muestra.raw.map((v, i) => lim(aLineal(muestra.verdad[i]) / Math.max(aLineal(v), 0.002), 0.3, 4)), b: [0, 0, 0] };
    if (blanco) return { a: blanco.map(v => lim(objB / Math.max(aLineal(v), 0.002), 0.5, 3)), b: [0, 0, 0] };
    return null;
  }

  function corregir(hex) {
    const p = parametrosCalibracion();
    if (!p) return hex;
    const c = aRGB(hex).map((v, i) => deLineal(aLineal(v) * p.a[i] + p.b[i]));
    return aHex(c[0], c[1], c[2]);
  }

  /** Busca un código con color REAL de fábrica (Sherwin-Williams) y devuelve su hex, o null */
  function hexRealDeCodigo(texto) {
    const q = String(texto || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (!q) return null;
    const lista = window.DATABASE_SW || [];
    const f = lista.find(x => {
      const c = String(x.codigo || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
      return (c === q || c === "SW" + q) && (x.marca || "SHERWIN WILLIAMS") === "SHERWIN WILLIAMS";
    });
    if (!f) return null;
    const t = obtenerTonoEstimado(f);
    return t && t.esReal ? "#" + String(t.hex).replace("#", "") : null;
  }

  function pintarCalibracion() {
    const est = $("fotoCalibEstado"), btn = $("btnCalibrarBlanco"), btn2 = $("btnCalibrarMuestra");
    if (btn) { btn.classList.toggle("activo", modoCalibrar === "blanco"); btn.textContent = modoCalibrar === "blanco" ? "👆 Toca una zona BLANCA…" : "⚪ Calibrar con blanco"; }
    if (btn2) { btn2.classList.toggle("activo", modoCalibrar === "muestra"); btn2.textContent = modoCalibrar === "muestra" ? "👆 Toca un cuadro que conozcas…" : "🎯 Calibrar con un código"; }
    if (est) {
      const partes = [];
      if (calib.blanco) partes.push("blanco");
      if (calib.muestra) partes.push("cuadro " + calib.muestra.codigo);
      est.hidden = !partes.length;
      est.textContent = partes.length ? "✅ Corregido con: " + partes.join(" + ") : "";
    }
  }

  window.calibrarBlancoFoto = () => {
    if (!imagenLista) return;
    modoCalibrar = modoCalibrar === "blanco" ? false : "blanco";
    pintarCalibracion();
  };
  window.calibrarMuestraFoto = () => {
    if (!imagenLista) return;
    modoCalibrar = modoCalibrar === "muestra" ? false : "muestra";
    pintarCalibracion();
  };
  window.quitarCalibracionFoto = () => {
    calib = { blanco: null, muestra: null }; modoCalibrar = false; pintarCalibracion();
    if (ultimoCrudo) aplicarColor(ultimoCrudo);
  };

  function aplicarColor(hexCrudo) {
    ultimoCrudo = hexCrudo;
    const hex = corregir(hexCrudo);
    const campo = $("inputRGBColor");
    if (campo) campo.value = hex;
    const m = $("fotoMuestra");
    if (m) {
      m.hidden = false;
      m.querySelector(".foto-muestra-color").style.background = hex;
      m.querySelector(".foto-muestra-hex").textContent = hex.toUpperCase();
    }
    if (typeof buscarPorRGB === "function") buscarPorRGB();
  }

  function iniciar() {
    lienzo = $("fotoLienzo"); lupa = $("fotoLupa");
    if (!lienzo || !lupa) return;
    ctx = lienzo.getContext("2d", { willReadFrequently: true });
    lupaCtx = lupa.getContext("2d");

    $("fotoArchivoCamara")?.addEventListener("change", e => { cargarImagen(e.target.files[0]); e.target.value = ""; });
    $("fotoArchivoGaleria")?.addEventListener("change", e => { cargarImagen(e.target.files[0]); e.target.value = ""; });

    // En iPhone/Android, mantener pulsado selecciona la imagen "como texto" o abre el menú de copiar/guardar:
    // se bloquea para que mantener pulsado solo sirva para recorrer el color con la lupa.
    ["contextmenu", "selectstart", "dragstart", "gesturestart"].forEach(ev => lienzo.addEventListener(ev, e => e.preventDefault()));
    lienzo.addEventListener("touchstart", e => e.preventDefault(), { passive: false });
    lienzo.addEventListener("touchmove", e => e.preventDefault(), { passive: false });
    lienzo.parentElement.addEventListener("contextmenu", e => e.preventDefault());

    let tocando = false;
    lienzo.addEventListener("pointerdown", ev => {
      if (!imagenLista) return;
      tocando = true; lienzo.setPointerCapture(ev.pointerId);
      ultimoPunto = puntoEnImagen(ev); dibujarLupa(ultimoPunto);
    });
    lienzo.addEventListener("pointermove", ev => {
      if (!tocando) return;
      ultimoPunto = puntoEnImagen(ev); dibujarLupa(ultimoPunto);
    });
    const soltar = ev => {
      if (!tocando) return;
      tocando = false; lupa.hidden = true;
      if (ev.type === "pointercancel" || !ultimoPunto) return;
      const crudo = colorEn(ultimoPunto.x, ultimoPunto.y);
      if (modoCalibrar === "blanco") {
        const [r, g, b] = aRGB(crudo);
        if (Math.max(r, g, b) < 90 || Math.min(r, g, b) < 60) {
          alert("Esa zona no parece blanca (es muy oscura o de color). Toca una franja o papel blanco de la foto.");
          return;
        }
        calib.blanco = [r, g, b];
        modoCalibrar = false; pintarCalibracion();
        if (ultimoCrudo) aplicarColor(ultimoCrudo);   // corrige también el último color que ya habías tomado
        return;
      }
      if (modoCalibrar === "muestra") {
        const cod = prompt("Escribe el código de ESE cuadro (ejemplo: SW6794).\nDebe ser un color de Sherwin-Williams del catálogo.");
        if (cod === null) { modoCalibrar = false; pintarCalibracion(); return; }
        const real = hexRealDeCodigo(cod);
        if (!real) { alert("No encontré ese código con color oficial de Sherwin-Williams. Revisa que esté bien escrito."); return; }
        calib.muestra = { raw: aRGB(crudo), verdad: aRGB(real), codigo: String(cod).toUpperCase().trim() };
        modoCalibrar = false; pintarCalibracion();
        if (ultimoCrudo) aplicarColor(ultimoCrudo);
        return;
      }
      aplicarColor(crudo);
    };
    lienzo.addEventListener("pointerup", soltar);
    lienzo.addEventListener("pointercancel", soltar);

    if (window.EyeDropper) {
      const b = $("btnGoteroPantalla");
      if (b) b.hidden = false;
    }
  }

  window.abrirCamaraColor = () => $("fotoArchivoCamara")?.click();
  window.abrirGaleriaColor = () => $("fotoArchivoGaleria")?.click();
  window.cerrarFotoColor = () => { $("fotoZona").hidden = true; imagenLista = false; calib = { blanco: null, muestra: null }; modoCalibrar = false; ultimoCrudo = null; };
  window.usarGoteroPantalla = async () => {
    try {
      const r = await new EyeDropper().open();
      aplicarColor(r.sRGBHex);
    } catch (e) { /* canceló con Esc */ }
  };

  window.addEventListener("load", iniciar);
})();
