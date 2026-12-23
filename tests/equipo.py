"""Desde la raíz, ejecutar python3 tests/equipo.py con Playwright y Chromium."""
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
      iniciarApariencia=()=>{};_aplicarPermisos();
      renderPanelUsuarios=()=>{};
      // Destino ficticio para probar el flujo sin depender de la base de la tienda.
      DB_EQUIVALENCIAS={SW9697:{codigo_snap:'SW1234'}};
      window.DATABASE_SW=[{codigo:'SW7001',nombre:'Ejemplo',marca:'SHERWIN WILLIAMS',base_color:'EXTRA WHITE',colorantes:[{tinta:'Ocre',oz_galon:1}]}];
      window.lecturas=0;
      fcDb={collection:()=>({doc:()=>({get:async()=>{lecturas++;return {exists:true,data:()=>({d:JSON.stringify({
        '9501':{codigo_snap:'sw-7001',nombre_emerald:'Prueba'}
      })})}}})})};
    }""")
    page.set_default_timeout(3000)
    for tab in page.locator('.tab-btn[data-target]').all():
        if tab.is_visible():
            tab.click()
            assert page.is_visible('#'+tab.get_attribute('data-target'))
    page.click('[data-target="tab-emerald"]')
    page.fill('#emeraldBuscar','SW9501')
    page.click('#tab-emerald button')
    page.locator('#emeraldResultados .prep-item').wait_for()
    assert page.evaluate("lecturas===1 && !!DB_EQUIVALENCIAS.SW9697")
    page.fill('#emeraldBuscar','sw-9501')
    page.press('#emeraldBuscar','Enter')
    page.click('#emeraldResultados button:has-text("Galón")')
    assert '1 HOZ' in page.inner_text('#detalle-em-0')
    page.fill('#prod-em-0','Mate')
    page.evaluate("""async()=>{
      obtenerOperador=async()=>'Ana';
      siguienteFolio=async()=>'DEMO';
      etqAbrirVista=()=>{};
      await prepararEImprimir(0,'em-');
      if(etiquetaTemporal.codigo!=='SW9501'||etiquetaTemporal.codigoSnap!=='SW7001')throw Error('etiqueta');
      fcDb=null;
      DB_EQUIVALENCIAS={};
      await colaMezclas;
      await recuperarRespaldoLocal();
      if(!DB_EQUIVALENCIAS['9501'])throw Error('copia Emerald');
      window.dymo={label:{framework:{getPrinters:()=>[{name:'A',isConnected:false},{name:'B',isConnected:true}]}}};
      localStorage.setItem(claveSalida(),'dymo:A');
      window.destinoTest=elegirSalida();
    }""")
    assert page.is_visible('#elegirSalida')
    assert page.input_value('#listaSalida')==''
    page.select_option('#listaSalida','dymo:B')
    page.click('#usarSalida')
    assert page.evaluate('destinoTest')=='dymo:B'
    assert page.evaluate("localStorage.getItem(claveSalida())")== 'dymo:A'
    page.evaluate("""()=>{
      esMovil=()=>true;
      document.querySelector('#opTeclas input').click();
      document.querySelector('#opTeclas input[value=codigos]').click();
    }""")
    page.fill('#emeraldBuscar','')
    page.click('#emeraldBuscar')
    for key in ['SW','9','5','0','1']:
        page.locator('#teclasMovil').get_by_text(key,exact=True).click()
    assert page.input_value('#emeraldBuscar')=='SW9501'
    assert not errores, errores
    browser.close()
