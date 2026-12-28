"""Desde la raíz, ejecutar python3 tests/seguridad.py con Playwright y Chromium."""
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
      const prueba=(valor,caso)=>{if(!valor)throw Error(caso);};
      await window._respaldoListo;
      _ocultarOverlay();
      FC_AUTH.user={uid:'admin'};
      FC_AUTH.perfil={nombre:'Admin',uid:'admin',estado:'activo',esAdmin:true,sucursal:'shagun'};
      fcDb={collection:()=>({doc:()=>({onSnapshot:()=>()=>{}})})};
      actualizarAjustes();
      irATab('tab-config');
      renderPanelUsuarios();
      const antes = listaSucursales().map(s=>({...s}));
      const pedir = window.prompt;
      let guardado, operaciones=0;
      fcDb.runTransaction = async fn => fn({
        get:async()=>({data:()=>({sucursales:guardado || antes})}),
        set:(ref,datos,opts)=>{
          prueba(opts.merge && Object.keys(datos).length===1,'no tocar etiquetas');
          guardado=datos.sucursales; operaciones++;
        }
      });
      window.prompt = ()=>'  Sahagún   Centro ';
      prueba(document.querySelector('[data-sucursal="shagun"]').textContent==='Renombrar','botón');
      await renombrarSucursal('shagun');
      prueba(JSON.stringify(guardado)===JSON.stringify(antes.map(s=>s.id==='shagun'?{...s,nombre:'Sahagún Centro'}:s)), 'cambio solo de nombre');
      await guardarSucursal('Otra tienda',antes.find(s=>s.id==='shagun'));
      await guardarSucursal('SAHAGUN CENTRO',antes.find(s=>s.id==='chapala'));
      FC_AUTH.perfil.esAdmin=false;
      await renombrarSucursal('chapala');
      prueba(operaciones===1,'conflicto, duplicado o usuario sin permisos');
      FC_AUTH.perfil.esAdmin=true;
      window.prompt=pedir;
      seguridadLocal.open=true;
      window.CLIENTES=[{id:'cli1',nombre:'Prueba'}];
      window.HISTORIAL_PREP=[{id:'h1',contador:'SHA-1234',codigo:'ABC',timestamp:Date.now()}];
      const f={id:'fp_1',codigo:'SW101',nombre:'Rojo',esPropia:true,tipo_pintura:'BASE AGUA',base_color:'EXTRA WHITE',formula:'Rojo = 1',colorantes:[]};
      window.FORMULAS_PROPIAS=[f]; window.DATABASE_SW=[f];
      await eliminarCliente('cli1');
      await eliminarRegistroHistorial(0);
      await eliminarFormulaCatalogo(0);
      prueba(!CLIENTES.length && !HISTORIAL_PREP.length && !FORMULAS_PROPIAS.length && !DATABASE_SW.length,'eliminar');
      const diario=await idbGet('diario139:shagun');
      prueba(diario.papelera.length===3,'papelera');
      prueba(!await idbGet('diario139:otra'),'aislamiento');
      for(const e of diario.papelera) await restaurarEntrada(e.clave);
      prueba(CLIENTES.length===1 && HISTORIAL_PREP.length===1 && FORMULAS_PROPIAS.length===1 && DATABASE_SW.length===1,'restaurar');
      prueba((await idbGet('diario139:shagun')).eventos.length>=6,'bitácora');
      insertarTicketUnico({...HISTORIAL_PREP[0]});
      prueba(HISTORIAL_PREP.length===1 && formulaRepetida(f),'duplicados');
      FC_AUTH.perfil.esAdmin=false;
      actualizarAjustes();
      await eliminarCliente('cli1');
      prueba(CLIENTES.length===1 && seguridadLocal.hidden && !autorizarAccion('editar') && !autorizarAccion('exportar'),'sin permisos');
      FC_AUTH.perfil.ajustes=['editar'];
      prueba(autorizarAccion('editar') && !autorizarAccion('eliminar'),'permisos individuales');
      FC_AUTH.perfil.esAdmin=true;
      const dir=await navigator.storage.getDirectory();
      await carpetaDrive(dir);
      SYNC.activo=SYNC.listo=true; SYNC.sucursal='shagun';
      SYNC.primeraCarga={historial:true,propias:true,clientes:true};
      localStorage.setItem('autoDrive:'+contextoSeguro(),'1');
      await revisarCopia(); await revisarCopia();
      let archivos=0;
      const principal=await dir.getDirectoryHandle('fc-formularios');
      const tienda=await principal.getDirectoryHandle('suc-shagun');
      prueba(await tienda.isSameEntry(await destinoLocalRespaldo(principal,'shagun')),'sin raíz duplicada');
      prueba(await tienda.isSameEntry(await destinoLocalRespaldo(tienda,'shagun')),'sin tienda duplicada');
      const segunda=await destinoLocalRespaldo(dir,'chapala');
      prueba(segunda.name==='suc-chapala' && !await segunda.isSameEntry(tienda),'carpetas separadas');
      for await (const [,entry] of tienda.entries()) {
        const copia=JSON.parse(await (await entry.getFile()).text());
        prueba(copia.sucursalId==='shagun' && copia.seguridadLocal.eventos.length>=6,'contenido respaldo');
        archivos++;
      }
      prueba(archivos===1,'una copia diaria');
      let veces=0;
      const otra=await dir.getDirectoryHandle('Copias',{create:true});
      window.showDirectoryPicker=async()=>{veces++;return otra};
      await configurarCarpeta(true);
      prueba(veces===1 && rutaDrive.textContent.includes('Copias') && estadoAuto.textContent.includes('RELMA_'),'cambiar carpeta activa');
      autoDrive.checked=false;
      await activarAutoDrive();
      window.showDirectoryPicker=async()=>{throw new DOMException('Cancelar','AbortError')};
      autoDrive.checked=true;
      await activarAutoDrive();
      prueba(!autoDrive.checked && rutaDrive.textContent.includes('Copias'),'cancelar conserva la carpeta');
      const set=Storage.prototype.setItem;
      Storage.prototype.setItem=()=>{throw new DOMException('Lleno','QuotaExceededError')};
      try {
        await revisarCopia(true);
        prueba(estadoAuto.textContent.includes('verificada') && !autoDrive.checked,'manual sin cuota');
      } finally { Storage.prototype.setItem=set; }
      window.firebase={firestore:{FieldValue:{serverTimestamp:()=>1}}};
      let falla=true, escrituras=[];
      fcDb.batch=()=>({set:(_,d)=>escrituras.push(d),commit:async()=>{if(falla)throw Error('fallo simulado')}});
      SYNC.known.clientes={ausente:'hash'};
      try { await empujar('clientes'); } catch {}
      prueba(erroresSync.has('clientes') && escrituras.length===1 && !escrituras[0].borrado,'falla y protección de ausencias');
      falla=false;
      await empujar('clientes');
      prueba(!erroresSync.has('clientes') && usoSync.enviados===1,'reintento');
      await eliminarCliente('cli1');
      await empujar('clientes');
      prueba(escrituras.at(-1).borrado===true,'baja explícita');
      detenerSync();
      const restaurada={sucursalId:"shagun", fc_clientes:'[{"id":"otro","nombre":"Demo"}]',fc_data_sucursal:"otra"};
      await restaurarCopiaNativa(restaurada);
      prueba(JSON.parse(await idbGet("fc_clientes"))[0].id==="otro","restauración local");
      prueba(localStorage.getItem("fc_data_sucursal")!=="otra","protección de configuración");
      let bloqueado=false;
      try { await restaurarCopiaNativa({...restaurada,sucursalId:"otra"}); } catch {bloqueado=true;}
      prueba(bloqueado,"respaldo de otra sucursal");
    }""")
    assert not errores, errores
    browser.close()
    print('OK · respaldo diario, papelera, auditoría, permisos, duplicados y reintentos')
