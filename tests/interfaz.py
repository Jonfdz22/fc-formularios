"""Desde la raíz, ejecutar python3 tests/interfaz.py con Playwright y Chromium."""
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
    page = browser.new_page(is_mobile=True, has_touch=True, viewport={"width":375,"height":812}, service_workers="block")
    errores = []
    page.on("pageerror", lambda error: errores.append(str(error)))
    page.on("dialog", lambda dialog: dialog.accept())
    page.route("**/*", servir)
    page.goto("http://localhost/")
    page.evaluate('vistaLogin()')
    page.wait_for_timeout(150)
    assert not page.locator('input:focus').count()
    page.tap('#accCorreo')
    assert page.locator('#accCorreo:focus').count()
    page.evaluate("""() => {
      FC_AUTH.user = {uid:'demo'};
      FC_AUTH.perfil = {nombre:'Ana',estado:'activo',esAdmin:true,uid:'demo',sucursal:'shagun'};
      _ocultarOverlay();
      cambiarSesionMezcla();
      document.body.classList.add('moderno');
      irATab('tab-inicio');
    }""")
    for light in (False, True):
        page.evaluate("light => document.body.classList.toggle('light-mode',light)", light)
        assert not page.locator('input:focus').count()
        assert page.locator('#consultaGeneral').is_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert page.locator(".busqueda-cristal").evaluate("el => getComputedStyle(el).flexDirection === 'row'")
        page.tap('#consultaGeneral')
        page.keyboard.type('SW')
        page.keyboard.press('Enter')
        assert not page.locator('input:focus').count()
        page.evaluate('limpiarBusquedaGeneral()')
    assert not errores, errores
    browser.close()
