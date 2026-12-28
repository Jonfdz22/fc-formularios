"""Desde la raíz, ejecutar python3 tests/cuota.py con Playwright y Chromium."""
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
    page.evaluate("""async ()=>{
      FC_AUTH.user={uid:'prueba'};
      FC_AUTH.perfil={uid:'prueba',estado:'activo',esPC:true,sucursal:'shagun'};
      SYNC.sucursal='shagun';
      window.envios=[];
      window.dymo={label:{framework:{
        getPrinters:()=>[{name:'DYMO LabelWriter 450',isConnected:true}],
        openLabelXml:()=>({getObjectNames:()=>[],print:(nombre,copias)=>envios.push([nombre,copias])}),
        createLabelWriterPrintParamsXml:({copies})=>copies
      }}};
      const pedido={estado:'pendiente',t:Date.now(),cantidad:2,d:JSON.stringify({...ETQ_MUESTRA,esReimpresion:true})};
      const ref={update:async v=>Object.assign(pedido,v)};
      fcDb={collection:()=>({doc:()=>ref}),runTransaction:fn=>fn({
        get:async()=>({exists:true,data:()=>({...pedido,valor:123})}),
        set:()=>{},update:(_,v)=>Object.assign(pedido,v)
      })};
      // Agotar la cuota real del perfil temporal de Chromium.
      for(let n=1024*1024;n>=1;n=Math.floor(n/2)){
        const valor='x'.repeat(n);
        try { while(true) localStorage.setItem('relleno'+localStorage.length,valor); } catch(e) {
          if(e.name!=='QuotaExceededError') throw e;
        }
      }
      let lleno=false;
      try {localStorage.setItem(claveSalida(),'dymo:DYMO LabelWriter 450')} catch(e){lleno=e.name==='QuotaExceededError'}
      if(!lleno || claveSalida()!=='salida:shagun') throw Error('Cuota');
      if(!(await siguienteFolio()).endsWith('0124')) throw Error('Folio de Firebase');
      await _imprimirPedido('desdeCelular');
      if(pedido.estado!=='impreso') throw Error(pedido.error||pedido.estado);
      await _imprimirPedido('desdeCelular');
      await _imprimirEnDymo(ETQ_MUESTRA,1,null);
      if(await idbGet('impresora:'+claveSalida())!=='dymo:DYMO LabelWriter 450') throw Error('Respaldo de preferencia');
      destinosAlternos.clear();
      lecturasDestino.clear();
      await recuperarDestino(claveSalida());
      if(leerDestino(claveSalida())!=='dymo:DYMO LabelWriter 450') throw Error('Recuperación');
      fcDb=null;
      if(await siguienteFolio()===await siguienteFolio()) throw Error('Folio repetido');
    }""")
    assert page.evaluate('envios')==[['DYMO LabelWriter 450',2],['DYMO LabelWriter 450',1]]
    assert not errores, errores
    browser.close()
    print('OK · DYMO local y cola móvil con localStorage lleno')
