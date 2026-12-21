"""Desde la raíz, ejecutar python3 tests/edicion.py con Playwright y Chromium."""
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
      cambiarSesionMezcla();
      _ocultarOverlay();
      irATab('tab-prep');
      window.DATABASE_SW=[];
      window.FORMULAS_AGREGADAS=[];
      window.FORMULAS_PROPIAS=[];
      window.escritos={};
      guardarEnStorage=(k,v)=>escritos[k]=structuredClone(v);
      abrirAgregarFormulaCatalogo('764');
      fpNombre.value='CIELO';
      fpMarca.value='COMEX';
      fpTamano.value='1';
      document.querySelector('.fp-tinta-nombre').value='OCRE';
      document.querySelector('.fp-tinta-cant').value='3/64';
      guardarFormulaPropia();
      prepBuscar.value='764';
      buscarParaPreparar();
    }""")
    page.locator('#prepResultados').get_by_text('Editar fórmula').click(timeout=3000)
    assert page.input_value('#fpTamano') == '1'
    assert page.input_value('.fp-tinta-cant') == '3/64'
    page.fill('.fp-tinta-cant', '5/64')
    page.fill('#fpMotivo', 'Corrección de libro')
    page.click('#fpBtnGuardar')
    page.evaluate("""() => {
      function check(x,m) {if (!x) throw Error(m)}
      check(prepResultados.textContent.includes('Ver cambios'),'seguimiento');
      const f = escritos.fc_formulas_agregadas[0];
      check(f.cambios?.length===1 && f.colorantes[0].oz_litro===5/64,'edición');
      check(f.marca==='COMEX' && !f.esPropia && !FORMULAS_PROPIAS.length,'tipo');
      window.FORMULAS_AGREGADAS=[f];
      reconciliarAgregadas();
      check(DATABASE_SW.length===1 && DATABASE_SW[0].id===f.id,'sin duplicar');
      editarFormulaCatalogo(0);
      fpNombre.value='OTRO';
      fpMotivo.value='Prueba';
      FC_AUTH.perfil.esAdmin=false;
      FC_AUTH.perfil.pestanas=['tab-prep'];
      FC_AUTH.perfil.ajustes=['editar'];
      guardarFormulaPropia();
      check(f.nombre==='CIELO','permisos');
      cerrarModalPropia();
      buscarParaPreparar();
      check(!prepResultados.textContent.includes('Editar fórmula'),'ocultar');
      const propia={...f,id:'fp_test',agregadaAdmin:false,esPropia:true,marca:'BEREL'};
      FORMULAS_PROPIAS.push(propia);
      DATABASE_SW.push(propia);
      buscarParaPreparar();
      editarDesdePreparar(busquedaActual.indexOf(propia));
      fpNombre.value='NUBE';
      fpMotivo.value='Cambio de nombre';
      guardarFormulaPropia();
      check(escritos.fc_formulas_propias[0].nombre==='NUBE' && f.nombre==='CIELO','propia');
      propia.tipo='igualacion';
      propia.formula='OCRE = 5/64  (~2.4 mL)';
      abrirEditarFormulaPropia(propia);
      fpMotivo.value='Ajustar notas';
      fpNotas.value='Prueba';
      guardarFormulaPropia();
      check(propia.notas==='Prueba' && propia.colorantes[0].oz_cubeta===19*5/64,'igualación');
    }""")
    assert not errores, errores
    browser.close()
