/* ==========================================================================
   Pantalla encendida mientras preparas
   - Mientras la app está a la vista y hay una fórmula desplegada (Preparar, Convertidor,
     Igualar Color, Comparar, Emerald o la etiqueta abierta), el celular NO se bloquea.
   - Al minimizar o cerrar la app, el celular vuelve a funcionar normal (se bloquea solo).
   - Si pasan 15 minutos sin tocar la pantalla, se suelta para no gastar batería.
   - Se puede apagar en Configuración → Mantenimiento ("Mantener pantalla encendida").
   Funciona en Android (Chrome) y iPhone (iOS 16.4 o más nuevo).
   ========================================================================== */
(function () {
  const CLAVE = "fc_wakelock";
  const INACTIVIDAD_MS = 15 * 60 * 1000;
  let candado = null;
  let ultimoToque = Date.now();
  let pidiendo = false;

  function activadoPorUsuario() {
    try { return localStorage.getItem(CLAVE) !== "0"; } catch (e) { return true; }
  }

  function hayFormulaALaVista() {
    if (document.hidden) return false;
    const modal = document.getElementById("modalEtiqueta");
    if (modal && modal.style.display && modal.style.display !== "none") return true;
    const tab = document.querySelector(".tab-content.activo");
    if (!tab) return false;
    switch (tab.id) {
      case "tab-prep": return !!tab.querySelector("#prepResultados .prep-item");
      case "tab-conv": {
        const r = document.getElementById("resultadoBusqueda");
        const f = document.getElementById("panelFormulaConversor");
        return !!((r && r.style.display !== "none" && r.children.length) || (f && f.style.display !== "none" && f.children.length));
      }
      case "tab-igualar":
      case "tab-comp":
      case "tab-emerald": return true;
      default: return false;
    }
  }

  async function tomar() {
    if (candado || pidiendo || !("wakeLock" in navigator)) return;
    pidiendo = true;
    try {
      candado = await navigator.wakeLock.request("screen");
      candado.addEventListener("release", () => { candado = null; });
    } catch (e) { candado = null; }   // el navegador puede negarlo (batería baja, sin gesto del usuario…)
    pidiendo = false;
  }

  async function soltar() {
    if (!candado) return;
    try { await candado.release(); } catch (e) {}
    candado = null;
  }

  function evaluar() {
    const inactivo = Date.now() - ultimoToque > INACTIVIDAD_MS;
    if (activadoPorUsuario() && !inactivo && hayFormulaALaVista()) tomar(); else soltar();
  }

  const tocado = () => {
    const estabaInactivo = Date.now() - ultimoToque > INACTIVIDAD_MS;
    ultimoToque = Date.now();
    if (estabaInactivo || !candado) evaluar();
  };
  ["touchstart", "pointerdown", "keydown", "click", "scroll"].forEach(ev =>
    window.addEventListener(ev, tocado, { passive: true, capture: true }));

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) soltar(); else { ultimoToque = Date.now(); evaluar(); }
  });
  window.addEventListener("pagehide", soltar);
  setInterval(evaluar, 4000);
  window.addEventListener("load", evaluar);

  /* Casilla de Configuración */
  window.alternarPantallaEncendida = function (activo) {
    try { localStorage.setItem(CLAVE, activo ? "1" : "0"); } catch (e) {}
    evaluar();
  };
  window.addEventListener("load", () => {
    const chk = document.getElementById("chkPantallaEncendida");
    if (chk) chk.checked = activadoPorUsuario();
    const nota = document.getElementById("notaPantallaEncendida");
    if (nota && !("wakeLock" in navigator)) nota.textContent = "Este celular o navegador no permite mantener la pantalla encendida (en iPhone necesitas iOS 16.4 o más nuevo).";
  });
  window.FC_WAKELOCK = { evaluar, activo: () => !!candado };
})();
