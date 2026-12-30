"""Desde la raíz, ejecutar python3 tests/rgb.py con Playwright y Chromium."""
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
    browser = pw.chromium.launch(args=["--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream"],executable_path=shutil.which("chromium"))
    page = browser.new_page(service_workers="block")
    errores = []
    page.on("pageerror", lambda error: errores.append(str(error)))
    page.on("dialog", lambda dialog: dialog.dismiss())
    page.route("**/*", servir)
    page.goto("http://localhost/")
    page.set_viewport_size({"width":390,"height":844})
    img = page.evaluate("""() => {
      _ocultarOverlay();
      FC_AUTH.user={uid:'demo'};
      FC_AUTH.perfil={estado:'activo',esAdmin:true, sucursal:'shagun'};
      irATab('tab-rgb');
      for(const [a,b,x,y,ref] of [[2.6772,-79.7751,0,-82.7485,2.0425],
        [3.1571,-77.2803,0,-82.7485,2.8615],[0,0,-1,2,2.3669]]) {
        const p={L:50,a,b},q={L:50,a:x,b:y};
        for(const d of [deltaE00(p,q),deltaE00(q,p)])
          if(Math.abs(d-ref)>.0001) throw Error('CIEDE2000 '+d);
      }
      window.DATABASE_SW=['808080','111111','222222','333333','444444','555555'].map(rgb=>({
        nombre:'Demo',codigo:rgb,rgb,rgb_manual:true,marca:'SHERWIN WILLIAMS'}));
      const c=document.createElement('canvas'); c.width=600;c.height=200;
      const ctx=c.getContext('2d');
      ['#e6e6e6','#707070','#707070'].forEach((s,i)=>{ctx.fillStyle=s;ctx.fillRect(i*200,0,200,200)});
      return c.toDataURL().split(',')[1];
    }""")
    import base64
    page.set_default_timeout(5000)
    page.locator('#fotoArchivoGaleria').set_input_files(dict(name='carta.png',mimeType='image/png',buffer=base64.b64decode(img)))
    lienzo = page.locator('#fotoLienzo')
    lienzo.wait_for()
    def medir(fraccion):
        caja = lienzo.bounding_box()
        lienzo.click(position=dict(x=caja['width']*fraccion,y=caja['height']/2))
    page.click('#btnCalibrarBlanco')
    medir(.16)
    page.fill("#grisObjetivo","118")
    page.click("#btnGris")
    medir(.5)
    for f in [.74,.82,.9]:
        medir(f)
    assert page.input_value("#inputRGBColor")=="#767676"
    page.fill("#grisObjetivo","128")
    page.click('#btnGris')
    medir(.5)
    page.fill('#codigoControl','#808080')
    page.click('#probarControl')
    medir(.84)
    assert '→ 0.0' in page.inner_text('#resultadoControl')
    for f in [.74,.82,.9]:
        medir(f)
    assert page.input_value('#inputRGBColor')=='#808080'
    assert page.locator('.comparacionRGB').count()==5
    assert 'ΔE00 0.0' in page.locator('.comparacionRGB').first.inner_text()
    page.locator('.comparacionRGB button').first.click()
    assert page.evaluate("JSON.parse(localStorage.fc_rgb_revision_demo_shagun)[0].puesto")==1
    assert page.evaluate("document.documentElement.scrollWidth")<=390
    page.evaluate('''()=>{
      window.DATABASE_SW=['SW9094','SW9095','072-02','SW6099','SW6092'].map((codigo,i)=>({
        codigo,nombre:'Demo',rgb:'808080',rgb_manual:true,marca:i===2?'COMEX':'SHERWIN WILLIAMS'
      }));
      buscarPorRGB();
    }''')
    for selector in ['.comparacionRGB','.rgb-card']:
        assert page.locator(selector+' .pagina-rgb').all_text_contents()==['Pág. 202-C1','Pág. 202-C2','Pág. 201-C1','Pág. 200-C1']
    page.evaluate("DATABASE_SW[2].pagina='42';buscarPorRGB()")
    assert page.locator('.comparacionRGB').nth(2).locator('.pagina-rgb').inner_text()=='Pág. 42'
    assert page.evaluate("document.documentElement.scrollWidth")<=390
    page.click('#btnVivo')
    page.wait_for_function("videoRGB.readyState>=2")
    page.click('#capturarRGB')
    assert page.evaluate("!videoRGB.srcObject && fotoZona.hidden===false")
    page.click("#btnVivo")
    page.wait_for_function("videoRGB.readyState>=2")
    page.evaluate("irATab('tab-inicio')")
    page.wait_for_function("!videoRGB.srcObject")
    assert not errores, errores
    print('OK · CIEDE2000, calibración, tres muestras, resultados y cámara simulada')
    browser.close()
