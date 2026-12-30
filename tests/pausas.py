"""Desde la raíz, ejecutar python3 tests/pausas.py con Playwright y Chromium."""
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
      const clave = 'fc_igualar_sesion:'+JSON.stringify([sucursalDestino(),'demo']);
      localStorage.setItem(clave+":favoritas",JSON.stringify(["anterior"]));
      localStorage.setItem(clave,JSON.stringify({campos:{mezcladorNombreColor:'Lima'},tintas:{Rojo:128},pasos:[]}));
      localStorage.setItem(clave+':pausas',JSON.stringify([{campos:{mezcladorNombreColor:'Anterior'},pasos:[],tintas:{}}]));
      await cambiarSesionMezcla();
      _ocultarOverlay();
      irATab('tab-igualar');
      if (!pausadas.textContent.includes('Anterior') || mezcladorNombreColor.value!=='Lima') throw Error('Migración');
      for(let n=65536;n>=1;n=Math.floor(n/2)){
        try { while(true) localStorage.setItem('relleno'+localStorage.length,'x'.repeat(n)); }
        catch(e){if(e.name!=='QuotaExceededError')throw e}
      }
      if(listaLocal("favoritas")[0]!=="anterior"||localStorage.getItem(clave+":favoritas")!==null) throw Error("Migración de favoritas");
      if(!await escribirLista("favoritas",["anterior","nueva"])) throw Error("Favoritas sin espacio");
      mezcladorNotas.value='Prueba de almacenamiento lleno';
      await pausarMezcla();
      if (listaLocal('pausas').length!==2 || mezcladorNombreColor.value) throw Error('Pausa');
      mezcladorNombreColor.value='Nueva';
      guardarSesionIgualar();
      await colaMezclas;
    }""")
    page.reload()
    page.evaluate("""async () => {
      FC_AUTH.user={uid:'demo'};
      FC_AUTH.perfil={estado:'activo',esAdmin:true,uid:'demo',sucursal:'shagun'};
      await cambiarSesionMezcla();
      if (mezcladorNombreColor.value!=='Nueva') throw Error('Recargar');
      await pausarMezcla(1);
      if (mezcladorNombreColor.value!=='Lima' || SESION_IGUALAR.tintas.Rojo!==128 ||
          !mezcladorNotas.value.includes('lleno') || !pausadas.textContent.includes('Nueva')) throw Error('Retomar');
      await colaMezclas;
      const antes=JSON.stringify(listaLocal('pausas'));
      abrirIDB=async()=>{throw Error('Sin espacio')};
      await pausarMezcla();
      if (mezcladorNombreColor.value!=='Lima' || antes!==JSON.stringify(listaLocal('pausas')) ||
          !avisoMezcla.textContent.includes('No se pudo')) throw Error('Fallo de escritura');
    }""")
    assert not errores, errores
    browser.close()
