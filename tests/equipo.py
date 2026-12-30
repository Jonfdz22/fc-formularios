"""Desde la raíz, ejecutar python3 tests/equipo.py con Playwright y Chromium."""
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
      iniciarApariencia=()=>{};_aplicarPermisos();
      renderPanelUsuarios=()=>{};
      // Destino ficticio para probar el flujo sin depender de la base de la tienda.
      DB_EQUIVALENCIAS={SW9697:{codigo_snap:'SW1234'}};
      window.DATABASE_SW=[{codigo:'SW7001',nombre:'Ejemplo',marca:'SHERWIN WILLIAMS',base_color:'EXTRA WHITE',colorantes:[{tinta:'Ocre',oz_galon:1}]}];
      window.lecturas=0;
      fcDb={collection:col=>({doc:id=>({get:async()=>{if(col!=='catalogo'||id!=='equivalencias') return {exists:false};lecturas++;return {exists:true,data:()=>({d:JSON.stringify({
        '9501':{codigo_snap:'sw-7001',nombre_emerald:'Prueba'}
      })})}}})})};
    }""")
    page.set_default_timeout(3000)
    for tab in page.locator('.tab-btn[data-target]').all():
        if tab.is_visible():
            tab.click()
            assert page.is_visible('#'+tab.get_attribute('data-target'))
    page.click('[data-target="tab-emerald"]')
    page.fill('#emeraldBuscar','SW9501')
    page.click('#tab-emerald button')
    page.locator('#emeraldResultados .prep-item').wait_for()
    assert page.evaluate("lecturas===1 && !!DB_EQUIVALENCIAS.SW9697")
    page.fill('#emeraldBuscar','sw-9501')
    page.press('#emeraldBuscar','Enter')
    page.click('#emeraldResultados button:has-text("Galón")')
    assert '1 HOZ' in page.inner_text('#detalle-em-0')
    page.fill('#prod-em-0','Mate')
    page.evaluate("""async()=>{
      obtenerOperador=async()=>'Ana';
      siguienteFolio=async()=>'DEMO';
      etqAbrirVista=()=>{};
      await prepararEImprimir(0,'em-');
      if(etiquetaTemporal.codigo!=='SW9501'||etiquetaTemporal.codigoSnap!=='SW7001')throw Error('etiqueta');
      fcDb=null;
      DB_EQUIVALENCIAS={};
      await colaMezclas;
      await recuperarRespaldoLocal();
      if(!DB_EQUIVALENCIAS['9501'])throw Error('copia Emerald');
      window.dymo={label:{framework:{getPrinters:()=>[{name:'A',isConnected:false},{name:'B',isConnected:true}]}}};
      localStorage.setItem(claveSalida(),'dymo:A');
      let aviso='';
      try { salidaImpresion(); } catch(e) { aviso=e.message; }
      if (!aviso.includes('No se encontró A') || localStorage.getItem(claveSalida())!=='dymo:A' ||
          document.querySelector('#elegirSalida').open) throw Error('Cambio sin autorización');
      ajustarSalida();
    }""")
    assert page.is_visible('#elegirSalida')
    assert page.input_value('#listaSalida')==''
    page.select_option('#listaSalida','dymo:B')
    page.click('#usarSalida')
    page.wait_for_function("localStorage.getItem(claveSalida())==='dymo:B'")
    page.evaluate('''async ()=>{
      const enviados=[];
      window._imprimirEnDymoXml=async (etq,n,v,cfg,nombre)=>enviados.push(nombre);
      await _imprimirEnDymo({},1,{});
      await _imprimirEnDymo({},1,{});
      if(enviados.join()!=='B,B' || document.querySelector('dialog[open]') || document.querySelector('#otraSalida')) throw Error('Impresión directa');
      const imprimir=_imprimirEnDymo;
      let prueba;
      window._imprimirEnDymo=async (etq,n)=>{prueba=etq.contador+n;};
      await probarSalida(document.createElement('button'));
      window._imprimirEnDymo=imprimir;
      if(prueba!=='PRUEBA1') throw Error('Prueba de impresora');
      localStorage.removeItem(claveSalida());
      let aviso='';
      try { salidaImpresion(); } catch(e) { aviso=e.message; }
      if(!aviso.includes('Configuración')) throw Error('Ambigüedad');
      dymo.label.framework.getPrinters=()=>[{name:'C',isConnected:true}];
      if(salidaImpresion()!=='dymo:C' || localStorage.getItem(claveSalida())!=='dymo:C') throw Error('Detección');
      localStorage.setItem(claveSalida(),'sistema');
      if(salidaImpresion()!=='sistema') throw Error('Sistema');
    }''')
    page.evaluate("""async ()=>{
      await _estCargarScript('js/vendor/qz-tray.js?v=230');
      if(typeof qz.printers.find!=='function') throw Error('Conector');
      window.trabajos=[];
      qz.websocket.isActive=()=>true;
      qz.printers.find=async()=>['Brother Carta','Brother Rollo'];
      qz.configs.create=(nombre,op)=>({nombre,op});
      qz.print=async (config,datos)=>trabajos.push([config.nombre,config.op.copies,datos[0].format,datos[0].data.slice(0,5)]);
      ajustarSalida(true);
    }""")
    page.click('#elegirSalida button:has-text("Detectar con QZ")')
    page.select_option('#listaSalida','qz:Brother Carta')
    page.click('#usarSalida')
    page.wait_for_function("salidaReporte()==='qz:Brother Carta'")
    assert page.evaluate('salidaImpresion()')=='sistema'
    page.evaluate('()=>{ajustarSalida()}')
    page.click('#elegirSalida button:has-text("Detectar con QZ")')
    page.select_option('#listaSalida','qz:Brother Rollo')
    page.click('#usarSalida')
    page.wait_for_function("salidaImpresion()==='qz:Brother Rollo'")
    page.evaluate("""()=>{window.pruebaVista=(async()=>{
      await _imprimirEnDymo(ETQ_MUESTRA,2,null);
      await probarReporte(document.createElement('button'));
      const historial=window.HISTORIAL_PREP;
      window.HISTORIAL_PREP=[{tipo:'preparacion',timestamp:Date.now(),cantidad:1,tamano:'4 LT',codigo:'SW7001',producto:'Ejemplo'}];
      await descargarPDFEstadisticas(true);
      window.HISTORIAL_PREP=historial;
      if(trabajos.length!==3) throw Error(estEstado.textContent);
      qz.printers.find=async()=>['Brother Rollo'];
      let error='';
      try {await imprimirQZ(salidaReporte(),contextoSeguro(),'pdf','prueba')} catch(e) {error=e.message}
      if(!error.includes('Brother Carta')) throw Error('Falta de impresora');
    })()}""")
    for n in [1,2]:
        page.locator('dialog.vista-informe canvas').wait_for(timeout=10000)
        assert page.evaluate('trabajos.length')==n
        page.click('.vista-informe [data-aceptar]')
        page.wait_for_function(f'trabajos.length==={n+1}')
    page.evaluate('pruebaVista')
    assert page.evaluate('trabajos')==[['Brother Rollo',2,'image','iVBOR'],['Brother Carta',1,'pdf','JVBER'],['Brother Carta',1,'pdf','JVBER']]
    page.evaluate("""()=>{
      esMovil=()=>true;
      document.querySelector('#opTeclas input').click();
      document.querySelector('#opTeclas input[value=codigos]').click();
    }""")
    page.fill('#emeraldBuscar','')
    page.click('#emeraldBuscar')
    for key in ['SW','9','5','0','1']:
        page.locator('#teclasMovil').get_by_text(key,exact=True).click()
    assert page.input_value('#emeraldBuscar')=='SW9501'
    claves=page.evaluate("""async ()=>{
      const db=window.DATABASE_SW;
      let terminar;
      fcDb={collection:()=>({get:()=>new Promise(ok=>terminar=ok)})};
      const anterior=bajarCatalogo({version:'viejo',chunks:1,total:1});
      SYNC.ciclo++;
      terminar([{id:'c000',data:()=>({d:'[{"codigo":"ANTERIOR"}]'})}]);
      if(await anterior || window.DATABASE_SW!==db) throw Error('Descarga de otra sesión');
      return [claveSalida(),claveReporte(),claveTeclas()];
    }""")
    preferencias=page.evaluate('keys=>keys.map(k=>localStorage.getItem(k))',claves)
    assert all(preferencias)
    page.evaluate('()=>{void forzarActualizacion()}')
    page.wait_for_url('**/?u=*')
    assert page.evaluate('keys=>keys.map(k=>localStorage.getItem(k))',claves)==preferencias
    assert not errores, errores
    browser.close()
