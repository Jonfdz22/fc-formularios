"""Desde la raíz, ejecutar python3 tests/sync_movil.py con Playwright y Chromium."""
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
    page.on("dialog", lambda dialog: dialog.dismiss())
    page.route("**/*", servir)
    page.goto("http://localhost/")
    page.set_viewport_size({"width":390,"height":844})
    page.evaluate("""async () => {
      await window._respaldoListo;
      const callbacks = window.callbacks = {};
      const ref = path => ({
        collection: k=>ref(path+'/'+k), doc: k=>ref(path+'/'+k), where:()=>ref(path),
        onSnapshot(...args) {
          callbacks[path]=args.at(-2);
          return ()=>delete callbacks[path];
        }
      });
      fcDb = ref('');
      FC_AUTH.user={uid:'movil'};
      _procesarPerfil({uid:'movil',nombre:'Ana',estado:'activo',sucursal:'shagun',pestanas:['tab-hist','tab-prep','tab-clientes']});
      callbacks['/preferencias/movil']({metadata:{},data:()=>({estilo:'moderno'})});
      irATab('tab-hist');
      window.recibir = (col,id,it) => callbacks['/'+col]({
        metadata:{fromCache:false},
        docChanges:()=>[{type:'added',doc:{id,metadata:{},data:()=>({d:JSON.stringify(it)})}}]
      });
    }""")
    page.wait_for_function("!!callbacks['/historial']",timeout=6500)
    page.evaluate("""() => {
      recibir('historial','h1',{contador:'SHA-001',tipo:'preparacion',timestamp:Date.now(),nombre:'Prueba'});
      recibir('clientes','c1',{nombre:'Demo'});
    }""")
    page.wait_for_function("tbodyHistorial.innerText.includes('SHA-001')",timeout=3000)
    assert page.locator('#histCambiarSucursal').is_hidden()
    assert page.evaluate("histSucursal.textContent.includes(nombreSucursal('shagun'))")
    page.context.set_offline(True)
    page.context.set_offline(False)
    page.evaluate("""() => {
      recibir('clientes','c2',{nombre:'Otro'});
      recibir('historial','h2',{contador:'SHA-002',tipo:'preparacion',timestamp:Date.now()});
    }""")
    page.wait_for_function("tbodyHistorial.innerText.includes('SHA-002') && histClienteFiltro.innerText.includes('Otro')",timeout=3000)
    assert page.locator('.hist-fila').count() == 2
    page.evaluate("""() => {
      FC_AUTH.perfil.esAdmin=true;
      FC_AUTH.perfil.sucursal='otra';
      mostrarSucursalHistorial();
    }""")
    assert "distinta" in page.locator('#histSucursal').inner_text()
    page.locator('#histCambiarSucursal').click(timeout=2000)
    assert page.locator('#modalMiCuenta select').input_value() == 'shagun'
    assert not errores, errores
    browser.close()
    print("OK · historial y clientes en móvil, sucursal activa y selector de administrador")
