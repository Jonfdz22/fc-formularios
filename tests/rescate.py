"""Desde la raíz, ejecutar python3 tests/rescate.py con Playwright y Chromium."""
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
      const tinta=(tinta,n)=>({tinta,oz_galon:n/128,oz_litro:n/512,oz_cubeta:5*n/128});
      const f={codigo:'A1',nombre:'Arena',marca:'SHERWIN WILLIAMS',base_color:'EXTRA WHITE',tipo_pintura:'BASE AGUA',colorantes:[tinta('Ocre (Y3)',16),tinta('Negro (B1)',14),tinta('Café (N1)',6)]};
      window.DATABASE_SW=[
        {...f,codigo:'FALTA',colorantes:[tinta('OCRE',18)]},
        {...f,codigo:'RETIRAR',colorantes:[...f.colorantes.slice(0,2),tinta('CAFE',5)]},
        {...f,codigo:'OTRA',base_color:'DEEP'},
        {...f,codigo:'OTRA',tipo_pintura:'BASE SOLVENTE'},
        {...f,codigo:'OTRA',marca:'COMEX'},
        {...f,codigo:'B2',colorantes:[...f.colorantes,tinta('Y3',501)]},f
      ];
      SESION_IGUALAR.tintas={NEGRO:10,OCRE:16,CAFE:6};
      mezcladorProducto.value='PROCRAFT';
      mezcladorTamano.value='GALON';
      marcaRescate.value='SHERWIN WILLIAMS';
      renderizarSesionMezclador();
    }""")
    page.click('#btnRescate')
    filas=page.locator('#opcionesRescate article')
    assert filas.count()==2, page.inner_text('#opcionesRescate')
    assert 'A1' in filas.first.inner_text() and '+ 2/64' in filas.first.inner_text()
    assert 'Supera' in filas.last.inner_text() and 'no dosifica' in filas.last.inner_text()
    assert page.evaluate('SESION_IGUALAR.tintas.NEGRO===10 && !barraTinta.hidden')
    page.fill('#buscarRescate','B2')
    assert filas.count()==0
    page.click('#btnRescate')
    assert filas.count()==1
    page.select_option('#lineaRescate','BASE SOLVENTE')
    page.click('#btnRescate')
    assert filas.count()==0
    page.evaluate("""async () => {
      await pausarMezcla();
      await pausarMezcla(0);
      if(marcaRescate.value!=='SHERWIN WILLIAMS' || lineaRescate.value!=='BASE SOLVENTE')throw Error('pausa');
    }""")
    page.select_option('#lineaRescate','BASE AGUA')
    page.fill('#buscarRescate','B2')
    page.fill('#origenRescate','a1')
    page.press('#origenRescate','Enter')
    assert page.evaluate("SESION_IGUALAR.pasos.length===3 && Object.values(SESION_IGUALAR.tintas).includes(14)"), page.inner_text('#estadoCargaRescate')
    assert page.input_value('#buscarRescate')=='B2'
    page.click('#rescate summary')
    page.fill('#textoRescate','Café (N1) = 2/64\nOcre (Y3) = 14/64\nRojo Nuevo (R4) = 2/64')
    page.click('#rescate details button')
    assert page.evaluate("Object.values(SESION_IGUALAR.tintas)")==[4,28,4]
    page.fill('#textoRescate','Ocre = 1/64\nError')
    page.click('#rescate details button')
    assert 'línea 2' in page.inner_text('#estadoCargaRescate')
    assert page.evaluate("Object.values(SESION_IGUALAR.tintas)")==[4,28,4]
    assert page.evaluate("buscarRescate instanceof Function && getComputedStyle(document.querySelector('#buscarRescate')).height===getComputedStyle(origenRescate).height")
    page.evaluate("""async ()=>{
      const f=DATABASE_SW.at(-1);
      const actual=dosisComparacion(f,4);
      for (const [k,n] of actual) actual.set(k,n*1.5);
      const args=[datosRescate(),actual,'A1',64];
      if(candidatosRescate(...args).length) throw Error('Dilución sin activar');
      const [op]=candidatosRescate(...args,true);
      if(op.baseMl!==2000 || op.extra) throw Error('Dilución incorrecta');
      const h={id:'t',codigo:'A1',tipo:'preparacion',contador:'T1',producto:'PROCRAFT',base:'EXTRA WHITE',
        marca:'SHERWIN WILLIAMS',tipo_pintura:'BASE AGUA',tamano:'4 LT',formula:'Ocre (Y3) = 2/64'};
      window.HISTORIAL_PREP=[h,{tipo:'ajuste',origenId:'t',formula:'Ocre (Y3) = 1/64'}];
      rescatarTicket(0);
      if(SESION_IGUALAR.tintas['OCRE (Y3)']!==6 || !tonoEstimado.querySelector('span')) throw Error('Historial y RGB '+tonoEstimado.textContent);
      accesosPreparar();
      if(!accesosPrep.textContent.includes('A1')) throw Error('Accesos');
      await _estLibExcel();
      const libro=new ExcelJS.Workbook();
      const hoja=libro.addWorksheet('Datos');
      hoja.addRow(columnasPropias);
      hoja.addRow(['776','Ejemplo','COMEX','BASE AGUA','PROCRAFT','EXTRA WHITE','Cliente','Ocre = 2/64; Café = 1/64']);
      const archivo=new File([await libro.xlsx.writeBuffer()],'propias.xlsx');
      const datos=await leerPropiasExcel(archivo);
      if(datos.nuevos!==1) throw Error('Excel');
      datos.aplicar('agregar');
      if(FORMULAS_PROPIAS[0].colorantes[0].oz_galon!==2/64 || (await leerPropiasExcel(archivo)).nuevos!==0) throw Error('Dosis y duplicados');
    }""")
    assert not errores, errores
    browser.close()
