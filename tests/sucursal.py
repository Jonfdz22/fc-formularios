"""Desde la raíz, ejecutar python3 tests/conexiones.py con Playwright y Chromium."""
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
      FC_AUTH.user={uid:'pc'};
      FC_AUTH.perfil={uid:'pc',esPC:true,esAdmin:true,estado:'activo',sucursal:'shagun'};
      SYNC.sucursal='shagun';
      const check=(ok,msg)=>{if(!ok)throw Error(msg)};
      const docs={},listeners={};
      let escucha=false, enviado=false;
      iniciarColaImpresion=()=>escucha=true;
      detenerColaImpresion=()=>escucha=false;
      enviarAImprimirEnPC=()=>enviado=true;
      fcDb={collection:n=>({doc:key=>({
        key,onSnapshot(opt,cb){listeners[key]=()=>cb({exists:!!docs[key],metadata:{},data:()=>docs[key]});listeners[key]();return ()=>delete listeners[key]},
        set(o){docs[key]={...docs[key],...o};listeners[key]()}
      })}),runTransaction:fn=>fn({get:r=>({data:()=>docs[r.key]}),set:(r,o)=>r.set(o)})};
      await abrirEstacion();
      guardarSalida('sistema');
      await asignarEstacion();
      check(escucha && equipoReceptor(),'receptor');
      await publicarCopias(contextoSeguro(),{activo:true,fecha:400},{fecha:500},true);
      check(docs.equipo_shagun.web===500 && docs.equipo_shagun.disco===400,'estado');
      cerrarEstacion();
      await idbSet('estacion145','otra-PC');
      FC_AUTH.user.uid='admin';
      FC_AUTH.perfil.esPC=false;
      await abrirEstacion();
      dispararDYMO();
      check(!escucha && enviado && estacion.datos.web===500,'PC remota');
      const input={files:[new File([JSON.stringify({sucursalId:'shagun',fc_clientes:JSON.stringify([{id:'cli1',nombre:'Ana'}])})],'copia.json')]};
      await restaurarArchivoSucursal(input);
      check(document.querySelector('#revisionArchivo input'),'revisión');
      SYNC.sucursal='chapala';
      await abrirEstacion();
      check(!estacion.datos.host && !estacion.datos.web && !listeners.equipo_shagun,'aislamiento');
      await restaurarArchivoSucursal(input);
      check(!document.querySelector('#revisionArchivo input'),'archivo ajeno');
    }""")
    assert not errores, errores
    browser.close()
print('OK · estación y respaldos compartidos por sucursal')
