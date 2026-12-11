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
  let lienzo, ctx, lupa, lupaCtx, imagenLista = false, ultimoPunto = null;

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
    imagenLista = true; ultimoPunto = null;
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

  function aplicarColor(hex) {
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
      aplicarColor(colorEn(ultimoPunto.x, ultimoPunto.y));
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
  window.cerrarFotoColor = () => { $("fotoZona").hidden = true; imagenLista = false; };
  window.usarGoteroPantalla = async () => {
    try {
      const r = await new EyeDropper().open();
      aplicarColor(r.sRGBHex);
    } catch (e) { /* canceló con Esc */ }
  };

  window.addEventListener("load", iniciar);
})();
