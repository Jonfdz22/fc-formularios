"""Desde la raíz, ejecutar python3 tests/temas.py con Playwright y Chromium."""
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
    page.evaluate("""async()=>{
      FC_AUTH.user={uid:'demo'};
      FC_AUTH.perfil={nombre:'Ana',estado:'activo',esAdmin:true,uid:'demo',sucursal:'shagun'};
      _ocultarOverlay(); await cambiarSesionMezcla();
      iniciarApariencia=()=>{}; renderPanelUsuarios=()=>{};
      _aplicarPermisos();
      window.CLIENTES=[{id:'c',nombre:'Mostrador',activo:true}];
      window.HISTORIAL_PREP=[{id:'h',cliente:'Mostrador',contador:'A-1',codigo:'SW7102',nombre:'White Flour',timestamp:Date.now(),formula:'Ocre = 1/64',tipo_pintura:'BASE AGUA'}];
      SYNC.listo=true;SYNC.sucursal='shagun';SYNC.primeraCarga.historial=true;
      const vacio={size:0,docs:[]};
      fcDb={collection:k=>({doc:id=>({get:async()=>({exists:false})}),where:()=>({get:async()=>vacio,limit:()=>({get:async()=>vacio})})})};
    }""")
    tabs=page.locator('#tabsContainer .tab-btn').evaluate_all('a=>a.map(b=>b.dataset.target)')
    assert len(tabs)==11,tabs
    for w in (375,1280):
        page.set_viewport_size({'width':w,'height':820})
        for modo in ('light','dark','medio','win98','xp','auto'):
            for estilo in ('clasico','moderno','win98','xp'):
                page.evaluate("([modo,estilo])=>aplicarVista({modo,estilo})",[modo,estilo])
                assert page.evaluate("modoColor.value")==modo
                assert page.evaluate("document.body.dataset.estilo")==estilo
                assert page.evaluate("document.body.dataset.paleta")==modo
                if estilo=='win98':
                    assert page.locator('#tabsContainer button').first.evaluate("b=>getComputedStyle(b).borderRadius")=='0px'
                page.evaluate("toggleTema()")
                assert page.evaluate("estiloVista.value")==estilo
                page.evaluate("([modo,estilo])=>aplicarVista({modo,estilo})",[modo,estilo])
                for tab in tabs:
                    page.evaluate("(id)=>irATab(id)",tab)
                    assert page.is_visible('#'+tab),tab
                    assert page.evaluate('document.documentElement.scrollWidth')<=w,(w,modo,estilo,tab)
    assert not errores,errores
    browser.close()
    print('OK · 11 pestañas, cinco colores y automático, cuatro estilos en móvil y PC')
