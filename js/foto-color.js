/* ==========================================================================
   BUSCAR RGB CON FOTO
   - Toma una foto (cámara) o elige una imagen de la galería.
   - Toca o arrastra sobre la foto: aparece una lupa; al soltar, toma el color de ese punto
     (mediana de una zona para evitar granos o brillos) y busca los más parecidos.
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
    const turno = ++solicitud;
    let fuente;
    try { fuente = await createImageBitmap(archivo, { imageOrientation: "from-image" }); }
    catch (e) {
      fuente = await new Promise((ok, mal) => {
        const img = new Image();
        const url = URL.createObjectURL(archivo);
        img.onload = () => { URL.revokeObjectURL(url); ok(img); };
        img.onerror = e => { URL.revokeObjectURL(url); mal(e); };
        img.src = url;
      }).catch(() => null);
    }
    if (turno !== solicitud) { fuente?.close?.(); return; }
    if (!fuente) return alert("No pude abrir esa imagen. Prueba con otra foto.");
    const w0 = fuente.width || fuente.naturalWidth, h0 = fuente.height || fuente.naturalHeight;
    const k = Math.min(1, MAX_LADO / Math.max(w0, h0));
    lienzo.width = Math.round(w0 * k); lienzo.height = Math.round(h0 * k);
    ctx.drawImage(fuente, 0, 0, lienzo.width, lienzo.height);
    if (fuente.close) try { fuente.close(); } catch (e) {}
    mostrarFoto();
  }

  function mostrarFoto() {
    reiniciarPuntos();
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

  // La mediana evita que unos cuantos píxeles de reflejo cambien el tono.
  const mediana = valores => valores.sort((a,b) => a-b)[Math.floor(valores.length/2)];
  function analizarZona(contexto, x, y, radio) {
    const {width, height} = contexto.canvas;
    const x0 = Math.max(0,Math.round(x)-radio), y0 = Math.max(0,Math.round(y)-radio);
    const d = contexto.getImageData(x0,y0,Math.min(width,Math.round(x)+radio+1)-x0,Math.min(height,Math.round(y)+radio+1)-y0).data;
    const canales = [[],[],[]];
    let blancos = 0, negros = 0;
    for (let i=0; i<d.length; i+=4) {
      if (d[i+3]<245) continue;
      if (Math.min(d[i],d[i+1],d[i+2]) >= 250) blancos++;
      if (Math.max(d[i],d[i+1],d[i+2]) <= 6) negros++;
      for (let j=0;j<3;j++) canales[j].push(d[i+j]);
    }
    const n = canales[0].length;
    if (!n) return {aviso:"Zona transparente. Elige otra."};
    // Rechazar reflejos y sombras conservando juntos los canales de cada píxel.
    const luz=canales[0].map((r,i)=>.2126*r+.7152*canales[1][i]+.0722*canales[2][i]);
    const centro=mediana(luz.slice());
    const margen=Math.max(6,3*mediana(luz.map(l=>Math.abs(l-centro))));
    const muestra=canales.map(c=>c.filter((_,i)=>Math.abs(luz[i]-centro)<=margen));
    const hex=aHex(...muestra.map(mediana));
    canales.forEach(c=>c.sort((a,b)=>a-b));
    const recorte = canales.some(c => c[Math.floor(n*.88)] === 255);
    const dispersion = Math.max(...canales.map(c => c[Math.floor(n*.9)]-c[Math.floor(n*.1)]));
    const aviso = recorte ? "Canal saturado. Reduce la exposición" : blancos/n > .12 ? "Posible reflejo o sobreexposición" :
      negros/n > .12 ? "Posible sombra o falta de luz" :
      dispersion > 32 ? "Zona irregular. Evita bordes y sombras" : "";
    return {hex,aviso};
  }

  let puntos = [], avisos = [];
  function reiniciarPuntos() {
    puntos = []; avisos = []; ultimoCrudo = null;
    $("fotoMuestra").hidden = true;
    $("resultadosRGB").replaceChildren();
    $("calidadRGB").textContent = $("tripleRGB").checked ? "Toca tres puntos del mismo color." : "Toca el color que buscas.";
  }
  function medir({hex,aviso}) {
    const triple = $("tripleRGB").checked;
    if (!triple || puntos.length === 3) reiniciarPuntos();
    puntos.push(aRGB(hex));
    if (aviso) avisos.push(aviso);
    const listo = !triple || puntos.length === 3;
    const centro = aHex(...[0,1,2].map(i => mediana(puntos.map(p => p[i]))));
    if (triple && listo && puntos.some(p => deltaE00(rgbLab(corregir(aHex(...p))),rgbLab(corregir(centro))) > 5))
      avisos.push("Los puntos difieren. Repite con luz uniforme");
    $("calidadRGB").textContent = puntos.length + (triple ? "/3 · " : "/1 · ") +
      (avisos.length ? "⚠ " + [...new Set(avisos)].join(" · ") : "Zona uniforme") +
      (listo ? "" : " · Toca otro punto");
    if (listo) aplicarColor(centro);
  }

  let flujo, intervalo, solicitud = 0;
  function pararCamara() {
    solicitud++;
    clearInterval(intervalo);
    flujo?.getTracks().forEach(t => t.stop());
    flujo = null;
    $("videoRGB").srcObject = null;
    $("camaraRGB").hidden = true;
  }
  async function iniciarCamara() {
    pararCamara();
    const turno = solicitud;
    const video = $("videoRGB");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:"environment"}}});
      if (turno !== solicitud) { stream.getTracks().forEach(t=>t.stop()); return; }
      flujo = stream;
      video.srcObject = flujo;
      $("camaraRGB").hidden = false;
      await video.play();
      if (turno !== solicitud) return;
      const mini = document.createElement("canvas");
      mini.width = mini.height = 31;
      const c = mini.getContext("2d",{willReadFrequently:true});
      const recientes=[];
      intervalo = setInterval(() => {
        const w = video.videoWidth, h = video.videoHeight, lado = w*.1;
        if (!w || video.readyState < 2) return;
        c.drawImage(video,(w-lado)/2,(h-lado)/2,lado,lado,0,0,31,31);
        const {hex,aviso} = analizarZona(c,15,15,15);
        if (!hex) return;
        recientes.push(hex);
        if (recientes.length>5) recientes.shift();
        const estable=recientes.length===5 && recientes.every(h=>deltaE00(rgbLab(h),rgbLab(hex))<2);
        $("lecturaRGB").textContent = hex + " · " + (aviso || (estable ? "Lectura estable" : "Mantén fija la cámara y la luz"));
        $("lecturaRGB").style.borderLeft = "28px solid " + hex;
      },250);
    } catch {
      if (turno !== solicitud) return;
      pararCamara();
      alert("No se pudo abrir la cámara en vivo. Revisa los permisos o usa Tomar foto o Elegir imagen.");
    }
  }
  function capturar() {
    const v = $("videoRGB");
    if (!v.videoWidth || v.readyState < 2) return;
    const k = Math.min(1,MAX_LADO/Math.max(v.videoWidth,v.videoHeight));
    lienzo.width = Math.round(v.videoWidth*k); lienzo.height = Math.round(v.videoHeight*k);
    ctx.drawImage(v,0,0,lienzo.width,lienzo.height);
    pararCamara();
    mostrarFoto();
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
    if (muestra?.gris && blanco) {
      const potencia = blanco.map((v,i) => Math.log(muestra.objetivo/BLANCO_PAPEL)/Math.log(muestra.raw[i]/v));
      return {potencia};
    }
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
    if (p.potencia) return aHex(...aRGB(hex).map((v,i) => BLANCO_PAPEL * (v/calib.blanco[i])**p.potencia[i]));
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
    $("probarControl").textContent = modoCalibrar === "control" ? "Toca el color de control…" : "Comprobar calibración";
    $("resultadoControl").textContent = "";
    const est = $("fotoCalibEstado"), btn = $("btnCalibrarBlanco"), btn2 = $("btnCalibrarMuestra");
    if (btn) { btn.classList.toggle("activo", modoCalibrar === "blanco"); btn.textContent = modoCalibrar === "blanco" ? "👆 Toca una zona BLANCA…" : "⚪ Calibrar con blanco"; }
    if (btn2) { btn2.classList.toggle("activo", modoCalibrar === "muestra"); btn2.textContent = modoCalibrar === "muestra" ? "👆 Toca un cuadro que conozcas…" : "🎯 Calibrar con un código"; }
    $("btnGris").textContent = modoCalibrar === "gris" ? "Toca el gris de referencia" : "2 · Gris neutro";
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
    $("btnVivo").onclick = iniciarCamara;
    $("capturarRGB").onclick = capturar;
    $("pararRGB").onclick = pararCamara;
    new MutationObserver(() => {
      if ($("pantallaAcceso").style.display === "flex") {
        pararCamara();
        window.cerrarFotoColor();
        reiniciarPuntos();
      }
    }).observe($("pantallaAcceso"),{attributes:true,attributeFilter:["style"]});
    $("probarControl").onclick = () => {
      if (!parametrosCalibracion()) return alert("Primero calibra la foto.");
      modoCalibrar = modoCalibrar === "control" ? false : "control";
      pintarCalibracion();
    };
    $("codigoControl").oninput = () => { $("resultadoControl").textContent = ""; };
    $("tripleRGB").onchange = reiniciarPuntos;
    $("repetirRGB").onclick = reiniciarPuntos;
    $("btnGris").onclick = () => {
      if (!calib.blanco) return alert("Primero calibra el blanco de la misma foto.");
      modoCalibrar = modoCalibrar === "gris" ? false : "gris";
      pintarCalibracion();
    };
    window.addEventListener("pagehide",pararCamara);
    document.addEventListener("visibilitychange",()=>{ if(document.hidden) pararCamara(); });
    new MutationObserver(()=>{ if (!$("tab-rgb").classList.contains("activo")) pararCamara(); })
      .observe($("tab-rgb"),{attributes:true,attributeFilter:["class"]});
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
      const zona = analizarZona(ctx,ultimoPunto.x,ultimoPunto.y,Math.max(2,Math.round(Math.min(lienzo.width,lienzo.height)*.014)));
      const crudo = zona.hex;
      if (!crudo) return alert(zona.aviso);
      if (modoCalibrar && zona.aviso) return alert(zona.aviso + ". Elige otra zona para calibrar.");
      if (modoCalibrar === "control") {
        const codigo = $("codigoControl").value.trim();
        const real = /^#[a-f0-9]{6}$/i.test(codigo) ? codigo : hexRealDeCodigo(codigo);
        if (!real) return alert("Escribe el código SW de un color con RGB conocido o su valor #RRGGBB.");
        const error = hex => deltaE00(rgbLab(hex),rgbLab(real));
        const antes = error(crudo), despues = error(corregir(crudo));
        modoCalibrar = false;
        pintarCalibracion();
        $("resultadoControl").textContent = "ΔE00 de control · " + antes.toFixed(1) + " → " + despues.toFixed(1) +
          (despues > antes + 0.1 ? " · Empeoró. Repite la calibración o quítala." :
           despues < antes - 0.1 ? " · Mejoró en esta referencia." : " · Sin mejora apreciable.");
        return;
      }
      if (modoCalibrar === "gris") {
        const raw = aRGB(crudo);
        if (zona.aviso || raw.some((v,i)=> v/calib.blanco[i] < .27 || v/calib.blanco[i] > .78) ||
            Math.max(...raw)-Math.min(...raw)>60) return alert("Elige el centro del gris neutro sin reflejos.");
        const objetivo = Number($("grisObjetivo").value);
        if (!Number.isInteger(objetivo) || objetivo < 80 || objetivo > 180) return alert("Usa un gris neutro conocido entre 80 y 180.");
        calib.muestra = {gris:true, raw, objetivo, codigo:"gris " + objetivo};
        modoCalibrar = false; pintarCalibracion();
        if (ultimoCrudo) aplicarColor(ultimoCrudo);
        return;
      }
      if (modoCalibrar === "blanco") {
        const [r, g, b] = aRGB(crudo);
        if (Math.min(r,g,b) < 135 || Math.max(r,g,b)-Math.min(r,g,b)>65 || Math.max(r,g,b) === 255) {
          alert("Blanco oscuro, teñido o sobreexpuesto. Toca una franja o papel blanco de la foto.");
          return;
        }
        if (calib.muestra?.gris) calib.muestra = null;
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
      medir(zona);
    };
    lienzo.addEventListener("pointerup", soltar);
    lienzo.addEventListener("pointercancel", soltar);

    if (window.EyeDropper) {
      const b = $("btnGoteroPantalla");
      if (b) b.hidden = false;
    }
  }

  window.abrirCamaraColor = () => { pararCamara(); $("fotoArchivoCamara").click(); };
  window.abrirGaleriaColor = () => { pararCamara(); $("fotoArchivoGaleria").click(); };
  window.cerrarFotoColor = () => { lienzo.width = 1; lupaCtx.clearRect(0,0,lupa.width,lupa.height); $("fotoZona").hidden = true; imagenLista = false; calib = { blanco: null, muestra: null }; modoCalibrar = false; ultimoCrudo = null; };
  window.usarGoteroPantalla = async () => {
    try {
      const r = await new EyeDropper().open();
      window.cerrarFotoColor(); aplicarColor(r.sRGBHex);
    } catch (e) { /* canceló con Esc */ }
  };

  window.addEventListener("load", iniciar);
})();
