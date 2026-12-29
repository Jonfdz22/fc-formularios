"""Desde la raíz, ejecutar python3 tests/origen.py con Playwright y Chromium."""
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
      irATab('tab-igualar');
      const f={codigo:'SW7013',nombre:'Ivory Lace',base_color:'EXTRA WHITE',tipo_pintura:'BASE AGUA',
        colorantes:[{tinta:'Ocre (Y3)',oz_litro:1/256,oz_galon:5/128,oz_cubeta:24/128}]};
      window.DATABASE_SW=[f];
      window.FORMULAS_PROPIAS=[{...f,id:'fp_uno',tipo:'igualacion',esPropia:true,codigo:'764',nombre:'Ostión',marca:'COMEX'}];
      window.antes=JSON.stringify(f);
      window.confirm=()=>true;
    }""")
    page.fill('#buscarOrigen','7013')
    page.click('#resultadosOrigen button',timeout=4000)
    assert page.input_value('.dosis-origen input')=='1/256'
    page.select_option('#mezcladorTamano','GALON')
    assert page.input_value('.dosis-origen input')=='2/64 + 1/128'
    page.click('[aria-label="Aumentar Ocre (Y3)"]')
    assert page.input_value('.dosis-origen input')=='3/64'
    page.click('[aria-label="Quitar Ocre (Y3)"]')
    page.evaluate('deshacerUltimoAjusteMezclador()')
    assert page.input_value('.dosis-origen input')=='3/64'
    page.fill('.dosis-origen input','4/64')
    page.press('.dosis-origen input','Enter')
    page.evaluate("""async()=>{
      mezcladorTinta.value='OCRE';mezcladorCantidad.value='1/64';
      agregarAjusteMezclador();
      if(Object.keys(SESION_IGUALAR.tintas).length!==1) throw Error('alias');
      await colaMezclas;
      await pausarMezcla();
      await pausarMezcla(0);
    }""")
    assert page.input_value('.dosis-origen input')=='5/64'
    page.evaluate("""()=>{
      window.confirm=()=>false;
      guardarIgualacionComoFormula();
      const f=FORMULAS_PROPIAS[0];
      if(f.colorantes[0].oz_galon!==5/64||!f.origenIgualacion.includes('SW7013')||
        f.codigo==='SW7013'||JSON.stringify(DATABASE_SW[1])!==antes)throw Error('guardar copia');
      window.confirm=()=>true;
    }""")
    page.click('#referenciaOrigen button')
    assert page.input_value('.dosis-origen input')=='2/64 + 1/128'
    page.set_viewport_size({'width':390,'height':844})
    page.fill('#buscarOrigen','ostion')
    page.click('#resultadosOrigen button',timeout=4000)
    assert page.input_value('#marcaRescate')=='COMEX'
    page.select_option('#modoOrigen','dosificado')
    assert page.is_disabled('#mezcladorTamano')
    assert page.locator('.dosis-origen button').count()==1
    page.evaluate("""async()=>{
      await colaMezclas; await pausarMezcla(); await pausarMezcla(0);
      cambiarDosisOrigen('Ocre (Y3)',1);
      deshacerUltimoAjusteMezclador();
    }""")
    assert page.input_value('.dosis-origen input')=='2/64 + 1/128'
    assert page.evaluate("['.origen-mezcla','.dosis-origen'].every(s=>document.querySelector(s).getBoundingClientRect().right<=innerWidth)")
    assert not errores,errores
    browser.close()
print('OK · origen, edición, pausa, dosificación y copia independiente')
