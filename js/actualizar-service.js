/* ==========================================================================
   VERSIÓN Y ACTUALIZACIÓN DE LA APP
   - El chip de arriba ("RELMA · v1.25") muestra la versión que tiene ESTE aparato.
   - Al tocarlo, revisa si hay una versión nueva y, si la hay, pregunta y actualiza.
   - Al abrir la app (y al volver a ella) revisa solo, y si hay versión nueva el chip avisa.
   - No borra datos: solo limpia los archivos guardados de la app y recarga.
   ========================================================================== */
(function () {
  let versionNueva = null;
  let ultimaRevision = 0;

  function versionLocal() { try { return FC_VERSION; } catch (e) { return "?"; } }
  function revLocal() { try { return typeof FC_REV === "number" ? FC_REV : 0; } catch (e) { return 0; } }
  function numeros(v) { return String(v).split(".").map(n => parseInt(n, 10) || 0); }
  function esMasNueva(a, b) {            // ¿a es más nueva que b?
    const x = numeros(a), y = numeros(b);
    for (let i = 0; i < Math.max(x.length, y.length); i++) {
      if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
    }
    return false;
  }

  // Hay versión nueva si el número publicado es distinto, o es el mismo número pero con arreglos más recientes
  function hayNueva(pub) {
    if (!pub) return false;
    if (pub.v !== versionLocal()) return esMasNueva(pub.v, versionLocal());
    return pub.rev > revLocal();
  }

  function etiquetaVersion(v, rev) { return v + (rev ? " r" + rev : ""); }
  function pintarChip() {
    const chip = document.getElementById("chipVersion");
    if (!chip) return;
    if (versionNueva) {
      chip.textContent = "⬆️ Actualizar a v" + versionNueva;
      chip.classList.add("hay-nueva");
    } else {
      chip.textContent = "RELMA · v" + etiquetaVersion(versionLocal(), revLocal());
      chip.classList.remove("hay-nueva");
    }
  }

  /** Pregunta al servidor cuál es la última versión publicada. Devuelve el texto de versión o null. */
  async function versionPublicada() {
    const r = await fetch("js/firebase-config.js?nc=" + Date.now(), { cache: "no-store" });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const txt = await r.text();
    const m = txt.match(/FC_VERSION\s*=\s*["']([\d.]+)["']/);
    const rv = txt.match(/FC_REV\s*=\s*(\d+)/);
    return m ? { v: m[1], rev: rv ? parseInt(rv[1], 10) : 0 } : null;
  }

  async function revisarSilencioso(forzar) {
    if (!navigator.onLine) return;
    if (!forzar && Date.now() - ultimaRevision < 10 * 60 * 1000) return;
    ultimaRevision = Date.now();
    try {
      const v = await versionPublicada();
      versionNueva = hayNueva(v) ? etiquetaVersion(v.v, v.rev) : null;
      pintarChip();
    } catch (e) { /* sin internet o sin acceso: no pasa nada */ }
  }

  /** Limpia los archivos guardados de la app y recarga. NO toca fórmulas, clientes ni historial. */
  window.forzarActualizacion = async function () {
    try {
      if ("serviceWorker" in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.filter(r => r.scope === new URL("./",location.href).href).map(r => r.unregister()));
      }
      if (window.caches) {
        const claves = await caches.keys();
        await Promise.all(claves.filter(k => k.startsWith("fc-formularios-")).map(k => caches.delete(k)));
      }
    } catch (e) { console.warn("No se pudo limpiar todo:", e); }
    const url = new URL(location.href);
    url.searchParams.set("u", Date.now());
    location.replace(url.toString());
  };

  /** Lo que hace el chip de versión al tocarlo */
  window.revisarActualizacion = async function () {
    const chip = document.getElementById("chipVersion");
    if (!navigator.onLine) { alert("📡 Sin internet. Conéctate para buscar actualizaciones.\n\nVersión en este aparato: v" + versionLocal()); return; }
    if (chip) chip.textContent = "Buscando…";
    let v = null;
    try { v = await versionPublicada(); }
    catch (e) { pintarChip(); alert("No pude revisar si hay una versión nueva. Intenta de nuevo en un momento."); return; }
    versionNueva = hayNueva(v) ? etiquetaVersion(v.v, v.rev) : null;
    pintarChip();
    if (versionNueva) {
      if (confirm("🆕 Hay una versión nueva: v" + versionNueva + "\n(Tú tienes la v" + etiquetaVersion(versionLocal(), revLocal()) + ")\n\n¿Actualizar ahora? No se borra ningún dato.")) window.forzarActualizacion();
    } else if (confirm("✅ Ya tienes la última versión (v" + etiquetaVersion(versionLocal(), revLocal()) + ").\n\n¿Quieres recargar la app de todos modos?")) {
      window.forzarActualizacion();
    }
  };

  window.addEventListener("load", () => { pintarChip(); setTimeout(() => revisarSilencioso(true), 3000); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) revisarSilencioso(false); });
})();
