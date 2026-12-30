"""Desde la raíz, ejecutar python3 tests/reportes.py con Playwright y Chromium."""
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
      _ocultarOverlay();
      window.CLIENTES=[{id:'c',nombre:'GHD'}];
      window.DATABASE_SW=window.FORMULAS_PROPIAS=[{id:'f1',cliente:'GHD',clienteId:'c',codigo:'IG-2279',nombre:'RAL 9002',esPropia:true,formula:'Negro = 1/64'}];
      window.HISTORIAL_PREP=[{id:'t',cliente:'GHD',clienteId:'c',timestamp:Date.now(),tipo:'preparacion',cantidad:1,tamano:'4 LT',producto:'Ejemplo',codigo:'IGUALACION',nombre:'RAL 9002',formula:'Negro = 1/64'}];
      const hash=await _huellaPIN('A1234');
      fcDb={collection:k=>({doc:id=>({get:async()=>({exists:k!=='pinIndex'||id===hash,data:()=>({uid:'ana',nombre:'Ana',esAdmin:true,estado:'activo',indice:hash})})})})};
      HISTORIAL_PREP.push({...HISTORIAL_PREP[0],id:'t2',contador:'2'});
      renderizarListaClientes();
      verFormulasCliente('c');
    }""")
    page.set_default_timeout(8000)
    assert page.locator('[data-baja]').count()==2
    assert page.locator('#gridClientes .cliente-stats b').text_content()=='2'
    assert 'Fórmulas (2)' in page.locator('#gridClientes').text_content()
    page.click('[data-baja="1"]')
    page.fill('.autorizar-ficha input','A1111')
    page.click('.autorizar-ficha [type=submit]')
    page.wait_for_function("document.querySelector('.autorizar-ficha [role=status]').textContent.includes('vigente')")
    assert page.evaluate('CLIENTES[0].ticketsOcultos===undefined')
    page.fill('.autorizar-ficha input','A1234')
    page.click('.autorizar-ficha [type=submit]')
    page.wait_for_function("document.querySelectorAll('[data-baja]').length===1")
    assert page.evaluate("HISTORIAL_PREP.length===2 && FORMULAS_PROPIAS.length===1 && CLIENTES[0].ticketsOcultos[0]==='t'")
    assert page.locator('#gridClientes .cliente-stats b').text_content()=='1'
    assert 'Fórmulas (1)' in page.locator('#gridClientes').text_content()
    assert page.locator('#modalFormulasClienteConteo').text_content()=='1 fórmula encontrada'
    page.click('.recuperar-ficha summary')
    page.click('.recuperar-ficha button')
    page.fill('.autorizar-ficha input','A1234')
    page.click('.autorizar-ficha [type=submit]')
    page.wait_for_function('CLIENTES[0].ticketsOcultos.length===0')
    assert page.locator('#gridClientes .cliente-stats b').text_content()=='2'
    page.click('[data-baja="1"]')
    page.fill('.autorizar-ficha input','A1234')
    page.click('.autorizar-ficha [type=submit]')
    page.wait_for_function('CLIENTES[0].ticketsOcultos.length===2')
    page.click('[data-baja="0"]')
    page.fill('.autorizar-ficha input','A1234')
    page.click('.autorizar-ficha [type=submit]')
    page.wait_for_function('FORMULAS_PROPIAS.length===0')
    assert page.evaluate("HISTORIAL_PREP.length===2")
    assert page.locator('#gridClientes .cliente-stats b').text_content()=='0'
    page.evaluate("()=>{cerrarModalFormulasCliente();exportarExcel()}")
    page.wait_for_selector('.vista-informe td')
    assert 'IGUALACION' in page.inner_text('.vista-informe')
    page.click('.vista-informe [data-cerrar]')
    page.evaluate("()=>{exportarExcel()}")
    with page.expect_download() as descarga:
        page.click('.vista-informe [data-aceptar]')
    assert descarga.value.suggested_filename.endswith('.csv')
    page.evaluate('()=>{descargarExcelEstadisticas()}')
    page.wait_for_selector('.vista-informe select')
    assert page.locator('.vista-informe select option').count()>=9
    page.select_option('.vista-informe select',index=2)
    page.click('.vista-informe [data-cerrar]')
    page.evaluate('()=>{descargarPDFEstadisticas()}')
    page.wait_for_selector('.vista-informe canvas')
    page.click('.vista-informe [data-cerrar]')
    assert not errores, errores
    browser.close()
