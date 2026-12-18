from pathlib import Path
import tempfile,sys,shutil
sys.path.insert(0,"scripts")
from laboratorio import generar
from playwright.sync_api import sync_playwright
from urllib.parse import urlparse

with tempfile.TemporaryDirectory() as t, sync_playwright() as pw:
    root=Path(t)/'pruebas'
    generar(root)
    browser=pw.chromium.launch(executable_path=shutil.which('chromium'))
    page=browser.new_page(service_workers='block')
    errors=[]
    page.on("pageerror",lambda err:errors.append(str(err)))
    def local(route):
        u=urlparse(route.request.url)
        archivo=root/(u.path.lstrip('/') or 'index.html')
        if u.hostname=='localhost' and archivo.is_file() and root in archivo.resolve().parents:
            route.fulfill(path=archivo)
        else:
            route.abort()
    page.route("**/*",local)
    page.goto('http://localhost/')
    page.get_by_text('PRUEBAS LOCALES',exact=False).wait_for(timeout=4000)
    for width in (390,1280):
        page.set_viewport_size({"width":width,"height":844})
        page.evaluate("irATab('tab-config'); seguridadLocal.open=true; mostrarSeguridad()")
        assert page.locator('#seguridadLocal').is_visible()
        assert page.evaluate('document.documentElement.scrollWidth')<=width
        page.evaluate("irATab('tab-hist')")
        assert 'DEMO-1' in page.locator('#tbodyHistorial').inner_text()
    assert not errors,errors
    browser.close()
    print('OK · laboratorio aislado, PC y móvil')
