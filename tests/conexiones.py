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
      FC_AUTH.user = {uid:'demo'};
      FC_AUTH.perfil = {nombre:'Ana',estado:'activo',esAdmin:true,uid:'demo',sucursal:'shagun'};
      await cambiarSesionMezcla();
      _ocultarOverlay();
      const check=(ok,msg)=>{if(!ok)throw Error(msg)};
      const nube = new Map();
      let escrituras=0;
      fcDb={
        collection:n=>({doc:u=>({collection:c=>({doc:s=>[n,u,c,s].join('/')})})}),
        runTransaction:async ejecutar=>ejecutar({
          get:async ref=>({exists:nube.has(ref),data:()=>nube.get(ref)}),
          set:(ref,data)=>{escrituras++;nube.set(ref,data)}
        })
      };
      const ref='usuarios/demo/trabajos/shagun';
      const pausa={id:'uno',campos:{mezcladorProducto:'Mate'},tintas:{},pasos:[]};
      escribirLista('favoritas',['local']);
      nube.set(ref,{listas:JSON.stringify({favoritas:['remota'],pausas:[pausa]})});
      await sincronizarTrabajo();
      check(escrituras===1 && listaLocal('favoritas').length===2 && listaLocal('pausas').length===1,'migración');
      await sincronizarTrabajo();
      check(escrituras===1,'sin escritura redundante');
      escribirLista('favoritas',['remota']);
      nube.set(ref,{listas:JSON.stringify({favoritas:['local','remota','otra'],pausas:[]})});
      await sincronizarTrabajo();
      check(listaLocal('favoritas').join()==='remota,otra' && !listaLocal('pausas').length,'combinar bajas y altas');
      fcDb.runTransaction=async()=>{throw Error('sin red')};
      escribirLista('favoritas',['pendiente']);
      await sincronizarTrabajo();
      check(listaLocal('favoritas')[0]==='pendiente' && estadoTrabajo.textContent.includes('Pendiente'),'sin red');
      const sesion=contextoSeguro();
      let copia;
      window.fetch=async(url,opt)=>{
        check(opt.headers.Authorization==='Bearer temporal','token');
        if(opt.body){
          copia=await opt.body.get('file').text();
          return Response.json({id:'respaldo'});
        }
        return new Response(copia);
      };
      const nombre=await subirDriveWeb('temporal',sesion);
      check(nombre.endsWith('.json') && JSON.parse(copia).sucursalId==='shagun','copia verificada');
      window.fetch=async(url,opt)=>opt.body?Response.json({id:'otro'}):new Response('alterado');
      let fallo=false;
      try {await subirDriveWeb('temporal',sesion)} catch(e){fallo=e.message.includes('sin verificar')}
      check(fallo,'copia incompleta');
      prepararDrive();
      check(estadoDriveWeb.textContent.includes(nombre),'conservar última copia verificada');
    }""")
    assert not errores, errores
    browser.close()
