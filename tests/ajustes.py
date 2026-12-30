"""Desde la raíz, ejecutar python3 tests/ajustes.py con Playwright y Chromium."""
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
    page.on("dialog", lambda dialog: dialog.dismiss())
    page.route("**/*", servir)
    page.goto("http://localhost/")
    page.evaluate("""async () => {
      const verificar = (v, caso) => { if (!v) throw Error(caso); };
      window.firebase = {firestore: {
        FieldPath: class { constructor(...path) { this.path = path; } },
        FieldValue: {delete: () => null}
      }};
      const prefs = {}, writes = [];
      let recibirVista;
      fcDb = {collection: name => ({doc: id => ({
        onSnapshot(opts, fn) {
          if(name==='preferencias') recibirVista=fn;
          fn({data: () => prefs[id], metadata: {}});
          return () => {};
        },
        async set(v, opts) {
          if (name === 'preferencias') prefs[id] = v;
          else writes.push(opts.mergeFields[0].path.join('.'));
        }
      })})};
      window.actualizarColaImpresion = () => {};
      function login(uid, opts={}) {
        FC_AUTH.user = {uid};
        FC_AUTH.perfil = {uid, nombre:uid, estado:'activo', sucursal:'shagun', pestanas:['tab-prep'], ...opts};
        _ocultarOverlay();
        _aplicarPermisos();
        irATab('tab-config');
      }
      const visibles = () => Array.from(document.querySelectorAll('.config-group')).filter(d => d.offsetWidth);
      login('uno');
      verificar(visibles().length === 3 && visibles().includes(carpetaTienda) && seguridadLocal.hidden, 'ajustes personales');
      const ejemplo = Object.freeze({codigo:'SW7102', nombre:'WHITE FLOUR ** Interiores', comentarios:'Interior de sala'});
      verificar(etqDatos(ejemplo).nombre === 'WHITE FLOUR', 'diseños A a D');
      verificar(etqNombreImpreso('WHITE FLOUR (Solo para interior)') === 'WHITE FLOUR', 'aviso entre paréntesis');
      verificar(etqNombreImpreso('PAZ INTERIOR') === 'PAZ INTERIOR', 'nombre legítimo');
      window.etiquetaTemporal = ejemplo;
      lblCodigoColor.textContent = ejemplo.codigo + ' ' + ejemplo.nombre;
      await etqVistaImpresion(ejemplo);
      verificar(lblCodigoColor.textContent === 'SW7102 WHITE FLOUR', 'vista de impresión');
      const previo = window.dymo, campos = {};
      window.dymo = {label:{framework:{
        openLabelXml:()=>({getObjectNames:()=>['COLOR','COMENTARIOS'],
          setObjectText:(k,v)=>campos[k]=v, print:()=>{}}),
        getPrinters:()=>[{name:'LabelWriter'}],createLabelWriterPrintParamsXml:()=>''
      }}};
      await _imprimirEnDymoXml(ejemplo,1,null,null,'LabelWriter',contextoSeguro());
      window.dymo = previo;
      verificar(campos.COLOR === 'SW7102 WHITE FLOUR' && campos.COMENTARIOS.includes('Interior de sala'), 'DYMO clásica');
      verificar(ejemplo.nombre.endsWith('** Interiores'), 'registro original intacto');
      for (const estilo of ['clasico', 'moderno']) {
        for (const modo of ['light','dark','auto']) {
          estiloVista.value = estilo;
          modoColor.value = modo;
          guardarVista();
          verificar(prefs.uno.estilo === estilo && prefs.uno.modo === modo, 'apariencia');
        }
      }
      login('dos', {ajustes:['etiquetas','reportes','impresora']});
      verificar(!document.body.classList.contains('moderno'), 'cuentas separadas');
      verificar(visibles().length === 6 && visibles().includes(carpetaTienda) && seguridadLocal.hidden, 'encargado');
      etqRenderPanel();
      etqElegirDiseno('B');
      await etqGuardar();
      verificar(writes.join() === 'etiquetas.suc.shagun', 'etiqueta de sucursal');
      for (const id of ['pred','otra']) {
        try { await _etqSubir(id, {}); } catch {}
      }
      verificar(writes.length === 1, 'bloqueo de otras tiendas');
      estLlenarSucursales();
      verificar(estSucursal.options.length === 1, 'reportes locales');
      login('admin', {esAdmin:true});
      verificar(visibles().length === 10 && carpetaTienda.hidden, 'administrador');
      const base = {pred:{diseno:'A'}, suc:{shagun:{diseno:'B',logo:'local'}}};
      etqConfigDeNube(base);
      etqElegirAmbito('pred');
      etqElegirDiseno('C');
      const confirmar = window.confirm;
      window.confirm = () => true;
      let cambio;
      fcDb.runTransaction = fn => fn({
        get: async () => ({data: () => ({etiquetas:base})}),
        set: (_,data,opts) => { if (opts.merge) cambio = data.etiquetas; }
      });
      await etqAplicarDisenoGlobal();
      window.confirm = confirmar;
      verificar(cambio.pred.diseno === 'C' && cambio.suc.shagun.diseno === 'C' &&
        !('logo' in cambio.suc.shagun), 'diseño global conserva el logo');
      login('pc', {esPC:true});
      verificar(!puedeAjustar('etiquetas'), 'PC sin permisos de edición');
      const db = fcDb, xml = window._imprimirEnDymoXml;
      let recibir, impreso;
      fcDb = {collection: () => ({doc: () => ({onSnapshot: (_,fn) => { recibir=fn; }})})};
      _escucharConfig();
      recibir({exists:true, metadata:{fromCache:true}, data:()=>({etiquetas:base})});
      window._imprimirEnDymoXml = async (_,n,v,cfg) => { impreso = cfg; };
      window.dymo={label:{framework:{getPrinters:()=>[{name:'LabelWriter',isConnected:true}]}}};
      localStorage.setItem(claveSalida(),'dymo:LabelWriter');
      const impresion = _imprimirEnDymo({},1);
      await new Promise(resolve=>setTimeout(resolve,20));
      verificar(!impreso, 'no imprimir con configuración anterior');
      Object.assign(base.suc.shagun, cambio.suc.shagun);
      recibir({exists:true,metadata:{fromCache:false},data:()=>({etiquetas:base})});
      await impresion;
      window.dymo = previo;
      verificar(impreso.diseno === 'C' && impreso.logo === 'local','PC usa el nuevo diseño');
      fcDb = db;
      window._imprimirEnDymoXml = xml;
      login('admin', {esAdmin:true});
      const antigua = {tipo:'igualacion', tamano:'CUBETA (19 LT)'};
      const tinta = {oz_litro:1, oz_cubeta:20};
      verificar(ozCubeta(antigua, tinta) === 19, 'cubeta antigua');
      verificar(ozCubeta({}, tinta) === 20, 'conservar catálogo');
      verificar(ozCubeta(antigua, {...tinta, oz_cubeta:19}) === 19, 'cubeta actual');
      localStorage.removeItem('fc_conv_db');
      await idbSet('fc_conv_db', JSON.stringify([{codigo:'DEMO'}]));
      const copia = await crearRespaldoLocal('shagun');
      verificar(JSON.parse(copia.fc_conv_db)[0].codigo === 'DEMO' &&
                copia.sucursalId === 'shagun', 'catálogo en IndexedDB');
      // Sistema de archivos temporal del contexto aislado de Chromium.
      const dir = await navigator.storage.getDirectory();
      await carpetaDrive(dir);
      verificar((await obtenerHandleDrive()).kind === 'directory', 'persistencia de carpeta');
      window.CLIENTES = [{nombre:'Demo'}];
      await respaldarEnGoogleDrive();
      let n = 0;
      const carpetaSucursal=await (await dir.getDirectoryHandle('fc-formularios')).getDirectoryHandle('suc-shagun');
      for await (const [key, entry] of carpetaSucursal.entries()) {
        if (!key.endsWith('.json')) continue;
        const d = JSON.parse(await (await entry.getFile()).text());
        if (JSON.parse(d.fc_clientes)[0].nombre === 'Demo' && d.sucursalId === 'shagun') n++;
      }
      verificar(n === 1, 'respaldo verificado');
      login('uno');
      verificar(document.body.classList.contains('moderno'), 'recuperar tema');
      const guardar=cuentaVista.ref.set;
      cuentaVista.ref.set=async v=>{
        recibirVista({data:()=>v,metadata:{hasPendingWrites:true}});
        recibirVista({data:()=>({...v,modo:'dark'}),metadata:{}});
        throw Object.assign(Error('rechazo'),{code:'permission-denied'});
      };
      for(const estilo of ['win98','xp']){
        estiloVista.value=estilo;
        estiloVista.dispatchEvent(new Event('change'));
        await new Promise(r=>setTimeout(r,30));
        verificar(modoColor.value===estilo && document.body.classList.contains('vintage'),'reversión de color');
        verificar(!reintentarVista.hidden && estadoVista.textContent.includes('rechazó'),'aviso de rechazo');
      }
      cuentaVista.ref.set=guardar;
      login('dos');
      login('uno');
      await new Promise(r=>setTimeout(r,80));
      verificar(modoColor.value==='xp' && estiloVista.value==='xp','recuperar XP local');
      await guardarVista();
      verificar(prefs.uno.modo==='xp' && reintentarVista.hidden,'reintentar');
      recibirVista({data:()=>({...prefs.uno,modo:'win98'}),metadata:{}});
      verificar(modoColor.value==='win98' && estiloVista.value==='xp','combinación remota');
      recibirVista({data:()=>({...prefs.uno,estilo:'moderno',modo:'auto'}),metadata:{}});
    }""")
    page.evaluate('''() => {
      window.HISTORIAL_PREP = [{contador:'001', usuario:'Ana', cliente:'Demo',
        marca:'COMEX', tamano:'1 LT', tipo:'preparacion', timestamp:Date.now()}];
      limpiarFiltrosHistorial();
    }''')
    tabla = page.locator('#tablaHistorial')
    headers = tabla.locator('thead th').all_text_contents()
    row = tabla.locator('tbody tr').first.locator('td').all_text_contents()
    assert len(headers) == len(row) == 10
    registro = dict(zip(headers, row))
    assert [registro[k] for k in ('Operador', 'Cliente', 'Marca', 'Tipo', 'Tamaño')] == [
        'Ana', 'Demo', 'COMEX', 'PREP', '1 LT']
    for width in (390, 1280):
        page.set_viewport_size({"width": width, "height": 844})
        for scheme in ("light", "dark"):
            page.emulate_media(color_scheme=scheme)
            page.wait_for_function("light => document.body.classList.contains('light-mode') === light",
                                   arg=scheme == "light", timeout=2000)
            assert page.evaluate("document.documentElement.scrollWidth") <= width
            assert page.locator("#barraMovil").is_visible() == (width == 390)
    page.set_viewport_size({"width":390, "height":844})
    page.evaluate("""async () => {
      irATab('tab-inicio');
      const fetchReal = window.fetch;
      for (const [v, rev, nueva] of [['1.36',99,false],[FC_VERSION,FC_REV+1,true],[FC_VERSION,FC_REV,false]]) {
        window.fetch = async () => new Response('const FC_VERSION="'+v+'"; const FC_REV='+rev);
        await revisarActualizacion();
        if (chipVersion.classList.contains('hay-nueva') !== nueva) throw Error('versión '+v);
      }
      window.fetch = fetchReal;
      window.HISTORIAL_PREP = [];
      window._esperarDymo = async () => true;
      let impresas = 0;
      window._imprimirEnDymo = async (etq,n) => {impresas += n};
      window.etiquetaTemporal = {tipo:'preparacion', timestamp:Date.now(), contador:'DEMO'};
      cantEtiquetas.value = 2;
      await dispararDYMOOriginal();
      window.etiquetaTemporal = {...HISTORIAL_PREP[0], esReimpresion:true};
      cantEtiquetas.value = 1;
      await dispararDYMOOriginal();
      if (impresas !== 3 || HISTORIAL_PREP.length !== 1 || HISTORIAL_PREP[0].cantidad !== 2)
        throw Error('cantidad de etiquetas o reimpresión');
      actualizarDashboard();
    }""")
    assert page.locator("#inicioMovil").is_visible()
    assert page.locator("#hoyMovil").inner_text() == "1"
    assert page.locator("#envasesPrep").count() == 0
    page.locator("#nuevaMovil").click()
    assert page.locator("#tab-prep").is_visible()
    page.evaluate("""async () => {
      FC_AUTH.perfil.esAdmin = true;
      _aplicarPermisos();
      irATab('tab-hist');
      const original = {id:'h1',contador:'No. 0086',tipo:'preparacion',usuario:'YESI',codigo:'SW6457',
        nombre:'KIND GREEN',formula:'Negro = 20/64',tamano:'4 LT',base:'EXTRA WHITE',timestamp:10};
      window.HISTORIAL_PREP = [original];
      abrirModalAjuste(0);
      ajusteTintes.value = 'Rojo = 1/64';
      ajusteComentario.value = 'Más cálido';
      const vista = window.etqAbrirVista;
      window.etqAbrirVista = () => {};
      await confirmarAjuste();
      window.etqAbrirVista = vista;
      if (etiquetaTemporal.origenId !== 'h1' || etiquetaTemporal.operadorAjuste !== 'uno')
        throw Error('Referencia u operador incorrecto');
      HISTORIAL_PREP.unshift(etiquetaTemporal,
        {tipo:'ajuste',comentarios:'Origen: No. 00860 | Motivo: No. 0086',formula:'AJENO'},
        {tipo:'ajuste',timestamp:20,comentarios:'Origen: No. 0086 | Motivo: Prueba',formula:'Ocre = 2/64'});
      histFiltroTipo.value = 'PREPARACION';
      aplicarFiltrosHistorial();
    }""")
    page.locator('.hist-fila .badge-modificado').click(timeout=2500)
    detalle = page.locator('.hist-detalle .seguimiento-tintes')
    assert detalle.is_visible()
    assert detalle.locator('pre').all_text_contents() == ['Ocre = 2/64', 'ROJO = 1/64']
    assert 'Más cálido' in detalle.inner_text() and 'sin confirmar' in detalle.inner_text()
    page.set_viewport_size({"width":1280,"height":844})
    assert detalle.is_visible()
    assert not errores, errores
    browser.close()
    print("OK · permisos, etiquetas, respaldo, historial, actualización e inicio móvil")
