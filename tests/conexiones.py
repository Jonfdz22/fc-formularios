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
      await escribirLista('favoritas',['local']);
      nube.set(ref,{listas:JSON.stringify({favoritas:['remota'],pausas:[pausa]})});
      await sincronizarTrabajo();
      check(escrituras===1 && listaLocal('favoritas').length===2 && listaLocal('pausas').length===1,'migración');
      await sincronizarTrabajo();
      check(escrituras===1,'sin escritura redundante');
      await escribirLista('favoritas',['remota']);
      nube.set(ref,{listas:JSON.stringify({favoritas:['local','remota','otra'],pausas:[]})});
      await sincronizarTrabajo();
      check(listaLocal('favoritas').join()==='remota,otra' && !listaLocal('pausas').length,'combinar bajas y altas');
      fcDb.runTransaction=async()=>{throw Error('sin red')};
      await escribirLista('favoritas',['pendiente']);
      await sincronizarTrabajo();
      check(listaLocal('favoritas')[0]==='pendiente' && estadoTrabajo.textContent.includes('Pendiente'),'sin red');
      const sesion=contextoSeguro();
      let copia,alterar=false;
      const carpetas=[];
      window.fetch=async(url,opt)=>{
        check(opt.headers.Authorization==='Bearer temporal','token');
        if (url.includes('/drive/v3/files?') && !url.includes('/upload/')) {
          if(opt.body){
            const datos=JSON.parse(opt.body);
            const id='carpeta'+carpetas.length;
            carpetas.push({id,nombre:datos.name,padre:datos.parents[0]});
            return Response.json({id});
          }
          const q=new URL(url).searchParams.get('q');
          return Response.json({files:carpetas.filter(c=>q.includes("'"+c.nombre+"'") && q.includes("'"+c.padre+"' in parents"))});
        }
        if(opt.body){
          const tipo=opt.headers['Content-Type'];
          check(tipo.startsWith('multipart/related; boundary='),'tipo de carga');
          const partes=(await opt.body.text()).split('--'+tipo.split('boundary=')[1]);
          check(partes.length===4 && partes[1].includes('RELMA_shagun_') && partes[1].includes('carpeta1'),'metadatos');
          copia=partes[2].split('\\r\\n\\r\\n')[1].trimEnd();
          return Response.json({id:'respaldo'});
        }
        return new Response(alterar?'alterado':copia);
      };
      const nombre=await subirDriveWeb('temporal',sesion);
      check(nombre.endsWith('.json') && JSON.parse(copia).sucursalId==='shagun','copia verificada');
      const guardar=Storage.prototype.setItem;
      Storage.prototype.setItem=()=>{throw new DOMException('Lleno','QuotaExceededError')};
      let oauth;
      window.google={accounts:{oauth2:{initTokenClient:config=>{
        oauth=config;
        return {requestAccessToken:()=>config.callback({access_token:'temporal'})};
      }}}};
      try { await conectarDriveWeb(document.createElement('button')); }
      finally { Storage.prototype.setItem=guardar; }
      check(oauth.client_id===CLIENTE_DRIVE && oauth.scope==='https://www.googleapis.com/auth/drive.file','OAuth Drive');
      check(estadoDriveWeb.textContent.includes('Copia verificada'),'respaldo con almacenamiento lleno');
      check(carpetas.length===2 && carpetas[0].nombre==='fc-formularios' && carpetas[1].nombre==='suc-shagun','reutilizar carpetas');
      check(abrirCarpetaWeb.href.endsWith('/carpeta1'),'enlace de la sucursal');
      alterar=true;
      let fallo=false;
      try {await subirDriveWeb('temporal',sesion)} catch(e){fallo=e.message.includes('sin verificar')}
      check(fallo,'copia incompleta');
      await prepararDrive();
      check(ultimaDriveWeb.textContent.includes('RELMA_shagun_') && abrirDriveWeb.href.endsWith('id=respaldo'),'conservar última copia verificada');
      google.accounts.oauth2.initTokenClient=c=>({requestAccessToken:()=>c.error_callback({type:'popup_failed_to_open'})});
      await conectarDriveWeb(document.createElement('button'));
      check(estadoDriveWeb.textContent.includes('Ventana bloqueada') && !abrirDriveWeb.hidden,'aviso del navegador');
    }""")
    assert not errores, errores
    browser.close()
