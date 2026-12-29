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
      const check=(x,m)=>{if(!x)throw Error(m)};
      FC_AUTH.user={uid:'ana'};
      FC_AUTH.perfil={uid:'ana',estado:'activo',esAdmin:false,sucursal:'shagun'};
      SYNC.sucursal='shagun';
      let consultas=0;
      fcDb={collection:n=>({doc:id=>({get:async()=>{
        consultas++;
        if(n==='config') return {exists:false};
        check(n==='respaldosSucursal'&&id==='shagun','ruta');
        return {exists:true,data:()=>({resumen:JSON.stringify({copias:[{fecha:'2026-01-01',bytes:2048,id:'privado'}]})})};
      }})})};
      await consultarCarpetaTienda();
      check(listaTienda.textContent.includes('2.0 KB')&&!listaTienda.innerHTML.includes('privado'),'solo datos públicos de tienda');
      SYNC.sucursal='otra';
      await consultarCarpetaTienda();
      check(consultas===1&&!listaTienda.textContent,'aislamiento');
      SYNC.sucursal='shagun';
      FC_AUTH.perfil.esAdmin=true;
      autorizarDrive=async()=> 'temporal';
      carpetaWeb=async(t,s,p,n,crear)=>{check(!crear,'no crear');return 'directorio'};
      const blob=new Blob([JSON.stringify({sucursalId:'shagun',fc_clientes:[{id:'c1',nombre:'Ana'}]})]);
      window.fetch=async(u,o)=>{
        check(o.headers.Authorization==='Bearer temporal','autorización');
        if(u.includes('alt=media'))return new Response(blob);
        return new Response(JSON.stringify({files:['shagun','otra'].map(id=>({id,name:'RELMA_'+id+'_dia.json',modifiedTime:'2026-01-01',size:blob.size}))}));
      };
      await buscarCopiasDrive(document.createElement('button'));
      check(archivosDrive.querySelectorAll('option').length===1,'filtrar');
      await archivosDrive.querySelector('button').onclick();
      check(revisionArchivo.textContent.includes('Ana'),'revisar archivo');
      FC_AUTH.perfil.esAdmin=false;
      actualizarSeguridad();
      check(!revisionArchivo.textContent&&!archivosDrive.textContent,'limpiar al cambiar permisos');
    }""")
    assert not errores, errores
    browser.close()
print('OK · carpeta de tienda y revisión de Drive')
