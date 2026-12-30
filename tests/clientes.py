"""Desde la raíz, ejecutar python3 tests/clientes.py con Playwright y Chromium."""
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
    page.set_default_timeout(4000)
    page.evaluate("""()=>{
      FC_AUTH.user={uid:'demo'};
      FC_AUTH.perfil={uid:'demo',nombre:'Ana',estado:'activo',esAdmin:true,sucursal:'shagun'};
      _ocultarOverlay();
      window.CLIENTES=[{id:'uno',nombre:'GHD',activo:true},
        {id:'dos',nombre:'cherwin',activo:false,notas:'colores de nosotros'}];
      irATab('tab-clientes');
      renderizarListaClientes();
    }""")
    assert page.locator('.tarjeta-cliente').count()==1
    page.fill('#buscarClienteInput','CHERWIN')
    assert page.locator('.tarjeta-cliente').count()==0
    page.click('#verClientesInactivos')
    assert page.locator('.cliente-inactivo .cliente-nombre').inner_text()=='cherwin'
    page.check('#chkSoloClientesActivos')
    page.fill('#buscarClienteInput','GHD')
    page.evaluate('abrirModalNuevoCliente()')
    page.fill('#clienteNombre','Cherwin')
    page.click('#modalCliente button[onclick="guardarModalCliente()"]')
    assert 'Está inactivo' in page.inner_text('#duplicadoCliente')
    page.click('#duplicadoCliente button')
    assert page.input_value('#clienteNotas')=='colores de nosotros'
    assert not page.is_checked('#clienteActivo')
    page.check('#clienteActivo')
    page.click('#modalCliente button[onclick="guardarModalCliente()"]')
    assert page.locator('.cliente-nombre').inner_text()=='cherwin'
    assert page.evaluate("CLIENTES.length===2 && obtenerClientePorId('dos').activo")
    assert not errores, errores
    browser.close()
    print('OK · cliente oculto, duplicado y reactivación sin perder datos')
