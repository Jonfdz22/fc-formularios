"""Desde la raíz, ejecutar python3 tests/produccion.py con Playwright y Chromium."""
import shutil
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright


def servir(ruta):
    url = urlparse(ruta.request.url)
    archivo = Path(url.path.lstrip("/") or "index.html")
    if url.hostname == "localhost" and archivo.is_file() and Path.cwd() in archivo.resolve().parents:
        ruta.fulfill(path=archivo)
    else:
        ruta.abort()


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
    page = browser.new_page(service_workers="block")
    errores = []
    page.on("pageerror", lambda error: errores.append(str(error)))
    page.on("dialog", lambda dialog: dialog.accept())
    page.route("**/*", servir)
    page.goto("http://localhost/")
    page.evaluate("""async () => {
      FC_AUTH.user = {uid:'demo'};
      FC_AUTH.perfil = {nombre:'Ana',estado:'activo',esAdmin:true,uid:'demo',sucursal:'shagun'};
      await cambiarSesionMezcla();
      _ocultarOverlay();
      irATab('tab-prep');
      window.DATABASE_SW = [{codigo:'SW7102',nombre:'WHITE FLOUR',base_color:'EXTRA WHITE',
        marca:'SHERWIN WILLIAMS',tipo_pintura:'BASE AGUA',colorantes:[{tinta:'Ocre',oz_galon:1}]}];
    }""")
    page.fill('#prepBuscar', '7102')
    color = page.locator('#prepResultados .prep-titulo')
    color.wait_for(state='visible', timeout=3000)
    assert 'WHITE FLOUR' in color.inner_text()
    page.click('#prepFiltrosToggle')
    page.select_option('#prepFiltroOrigen', 'FAVORITAS')
    assert color.count() == 0
    page.get_by_text('Quitar filtros').first.click()
    assert 'SW7102' in color.inner_text()
    page.evaluate("""async () => {
      function check(x,m) {if (!x) throw Error(m)}
      mezcladorNombreColor.value = 'Lima';
      SESION_IGUALAR.tintas = {Rojo:128};
      mezcladorProducto.value = 'Mate';
      localStorage.setItem(claveLimite(),'20');
      actualizarProduccion();
      check(capacidad.textContent.includes('superado'),'límite');
      await pausarMezcla();
      check(!mezcladorNombreColor.value && pausadas.children.length===1,'pausa');
      mezcladorNombreColor.value = 'Azul';
      await pausarMezcla(0);
      check(mezcladorNombreColor.value==='Lima' && SESION_IGUALAR.tintas.Rojo===128 && pausadas.textContent.includes('Azul'),'retomar');
      const h = {contador:'001',codigo:'SW01',nombre:'Lima',formula:'Ocre = 2/64 |',tipo:'preparacion'};
      check(resumenAcumulado(h,[{formula:'Ocre = 1/64'}]).includes('3/64'),'suma');
      check(resumenAcumulado(h,[{formula:'Ocre extra'}]).includes('revisión'),'ambiguo');
      window.HISTORIAL_PREP=[h];
      window.DATABASE_SW=[h];
      consultaGeneral.value='Lima';
      buscarGeneral();
      check(hallazgos.children.length===2,'buscador');
      window.busquedaActual=[h];
      await alternarFavorita(0,document.createElement('button'));
      check(listaLocal('favoritas').length===1,'favorita');
      obtenerOperador=async ()=>'Ana';
      siguienteFolio=async ()=>'002';
      etqAbrirVista=()=>{};
      await repetirTicket(0, document.createElement('button'));
      check(etiquetaTemporal.contador==='002' && !etiquetaTemporal.esReimpresion && h.contador==='001','folio nuevo');
      reimprimirDesdeHistorial(0);
      check(etiquetaTemporal.contador==='001' && etiquetaTemporal.esReimpresion,'reimpresión');
      FC_AUTH.user.uid='otra';
      await cambiarSesionMezcla();
      check(!listaLocal('favoritas').length && !pausadas.children.length && !hallazgos.children.length,'aislamiento');
    }""")
    assert not errores, errores
    browser.close()
