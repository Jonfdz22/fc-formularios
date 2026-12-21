"""Desde la raíz, ejecutar python3 tests/comparar.py con Playwright y Chromium."""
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
      cambiarSesionMezcla();
      _ocultarOverlay();
      irATab('tab-comp');
      const tinta = (tinta,n) => ({tinta,oz_galon:n/128,oz_litro:n/512,oz_cubeta:n*5/128});
      const base = {base_color:'EXTRA WHITE',tipo_pintura:'BASE AGUA'};
      window.DATABASE_SW = [
        {...base,codigo:'764',nombre:'BLANCO OSTION',marca:'COMEX',colorantes:[tinta('OCRE',8),tinta('CAFE',20)]},
        {...base,codigo:'SW7013',nombre:'IVORY LACE',marca:'SHERWIN WILLIAMS',colorantes:[tinta('Café (N1)',20),tinta('Ocre (Y3)',5)]}
      ];
      document.querySelectorAll('.comp-codigo').forEach((el,i)=>el.value=DATABASE_SW[i].codigo);
      hacerComparacion();
      const agrupadas=dosisComparacion({colorantes:[tinta('Y3',2),tinta('ocre(Y3)',6),
        tinta('Ocre (X9)',3),tinta('ROJO NUEVO',1),tinta('Rojo Nuevo (R4)',2)]},4);
      if (agrupadas.size!==3 || agrupadas.get('Ocre (Y3)')!==8 || agrupadas.get('Rojo Nuevo (R4)')!==3)
        throw Error('Agrupación incorrecta');
    }""")
    filas = page.locator('#diferenciasResultado tbody tr')
    assert filas.count()==2, page.inner_text('#diferenciasResultado')
    assert filas.nth(0).locator('td').all_text_contents()==['Ocre (Y3)','4/64','2/64 + 1/128','SW7013: -(1/64 + 1/128)']
    assert filas.nth(1).locator('td').all_text_contents()==['Café (N1)','10/64','10/64','Igual']
    assert page.evaluate("DATABASE_SW[0].colorantes[0].tinta")=='OCRE'
    assert not errores, errores
    browser.close()
