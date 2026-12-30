"""Desde la raíz, ejecutar python3 tests/control.py con Playwright y Chromium."""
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
      const h={id:'a',timestamp:Date.now(),tipo_pintura:'BASE AGUA',formula:'Café (N1) = 2/64 | Negro (B1) = 1/32'};
      const cfg={tintas:{N1:{desde:1,inicial:10,min:8,max:946,precio:946,movimientos:0}}};
      const r=resumenStock(cfg,[h,h,{...h,id:'b',tipo_pintura:'BASE SOLVENTE',cantidad:2},
        {...h,id:'c',linea:'Industrial'},{...h,id:'d',tipo_pintura:'INDUSTRIALES'},
        {...h,id:'e',esReimpresion:true}]);
      const t=r.filas.N1;
      if(r.avisos.length||r.tickets.length!==2||t.agua!==mlTinta(4)||t.solvente!==mlTinta(8)||t.pedido!==1||r.filas.B1.envase!==3780) throw Error(JSON.stringify(r));
      if(!dosisTicket({...h,formula:'Otra = 1/32'}).revisar.length) throw Error('Tinta desconocida');
      let f={codigo:'A',colorantes:[]};
      for(let i=0;i<8;i++) f.cambios=guardarVersion(f,'prueba',[]);
      if(f.cambios.filter(c=>c.anterior).length!==5) throw Error('Versiones');
      const now=Date.now();
      ajustarPedidos(r,'shagun',[{pendiente:true,id:'N1',destino:'shagun',piezas:1,recibidas:0,envase:946}]);
      if(t.cajas!==0||t.entrante!==946) throw Error('Pedido duplicado');
      FC_AUTH.config.skuGlobal={L1:'GLOBAL-01'};
      if(resumenStock(cfg,[],'shagun').filas.L1.sku!=='GLOBAL-01') throw Error('Global');
      const formulas=[{...h,id:'x',tipo_pintura:'INDUSTRIAL',formula:'Negro (LB) = 1/32'},
          {...h,id:'y',tipo_pintura:'INDUSTRIAL ACCURATE',formula:'LB = 2/32'}];
      const industrial=resumenStock({tintas:{},accurate:{LB:'Negro'}},formulas,'shagun');
      if(industrial.filas['M-LB'].industrial!==mlTinta(4)||industrial.filas['A-LB'].industrial!==mlTinta(8)||industrial.filas.B1.consumo) throw Error('Familias');
      if(catalogoTintas('chapala',{}).length!==10) throw Error('Otra sucursal');
      if(precioStock({'*/L1':[{fecha:2,precio:12}],'shagun/L1':[{fecha:4,precio:15}]},'shagun','L1',3)!==12) throw Error('Tarifa histórica');
      const docs=new Map();
      const ref=key=>({key,id:key.split('/').pop(),get:async()=>({exists:docs.has(key),data:()=>docs.get(key)})});
      const tx={get:r=>r.get(),set:(r,d)=>docs.set(r.key,structuredClone(d))};
      let bajas=[];
      fcDb={runTransaction:async fn=>fn(tx),collection:c=>({doc:id=>ref(c+'/'+id),where:()=>({limit:()=>({get:async()=>({size:bajas.length,docs:bajas})}),get:async()=>({docs:[...docs].filter(([k,v])=>k.startsWith('traspasos/')&&v.pendiente).map(([k,v])=>({id:k.split('/')[1],data:()=>structuredClone(v)}))})})})};
      SYNC.listo=true;SYNC.sucursal='shagun';SYNC.primeraCarga.historial=true;
      window.HISTORIAL_PREP=[];
      limpiarControl();
      await abrirStock();
      if(!estadoInventario.resumen) throw Error(campoProd('estadoStock').textContent);
      editarStock(estadoInventario,estadoInventario.resumen.filas.L1);
      const sku=document.querySelector('#editarStock [name=sku]');
      sku.value='001-AZ';
      await sku.form.onsubmit({preventDefault(){}});
      editarStock(estadoInventario,estadoInventario.resumen.filas.L1);
      const form=document.querySelector('#editarStock form:last-of-type');
      for(const [k,v] of Object.entries({cajas:4,suelto:2300,min:946,max:20000,motivo:'Conteo inicial'})) form.elements[k].value=v;
      await form.onsubmit({preventDefault(){}});
      const saldo=()=>estadoInventario.resumen.filas.L1.saldo;
      if(estadoInventario.resumen.filas.L1.sku!=='001-AZ') throw Error('SKU');
      if(saldo()!==25004) throw Error('Conteo '+saldo());
      window.HISTORIAL_PREP=[{...h,timestamp:Date.now(),formula:'Azul = 2000 mL'}];
      await abrirStock();
      if(saldo()!==23004) throw Error('Consumo '+saldo());
      const original=window.HISTORIAL_PREP[0];
      bajas=[{id:original.id,data:()=>({borrado:true,dosis:JSON.stringify(original)})}];
      window.HISTORIAL_PREP=[];await abrirStock();
      if(saldo()!==23004) throw Error("Baja repuso tinta");
      window.HISTORIAL_PREP=[original];await abrirStock();
      if(saldo()!==23004) throw Error("Consumo duplicado");
      bajas=[];
      docs.set('config/tintas_chapala',{registro:JSON.stringify({tintas:{L1:{inicial:0,movimientos:0,desde:1,min:1,max:10000}},revision:0,bitacora:[]})});
      calcularStock=async(sid,d,p)=>({resumen:resumenStock(d,sid==='shagun'?window.HISTORIAL_PREP:[],sid,p),incompleto:false});
      window.prompt=()=>6;
      await enviarStock(estadoInventario,estadoInventario.resumen.filas.L1,'chapala');
      if(saldo()!==17328) throw Error('Envío');
      SYNC.sucursal='chapala';await abrirStock();
      if(divisionTinta({})!==32||saldo()!==0) throw Error('Destino');
      const v=estadoInventario.viajes[0];
      window.prompt=()=>2;
      await resolverStock(estadoInventario,v,false);
      if(saldo()!==1892) throw Error('Recepción');
      let rechazado=false;
      try{await resolverStock(estadoInventario,v,false);}catch{rechazado=true;}
      if(!rechazado) throw Error('Recepción duplicada');
      SYNC.sucursal='shagun';await abrirStock();window.prompt=()=>'Devolución';
      await resolverStock(estadoInventario,estadoInventario.viajes[0],true);
      if(saldo()!==21112||estadoInventario.viajes.length) throw Error('Cancelación');
    }""")
    page.evaluate("() => { _ocultarOverlay(); irATab('tab-stock'); }")
    page.locator(".stock-item").first.wait_for(timeout=4000)
    for width in [390,1280]:
        page.set_viewport_size({"width":width,"height":840})
        assert page.locator("#panelStock").evaluate("p=>p.scrollWidth<=p.clientWidth+1")
    page.get_by_role('button',name='Imprimir inventario').click()
    page.wait_for_selector('.vista-informe canvas',timeout=10000)
    page.click('.vista-informe [data-cerrar]')
    page.get_by_role('button',name='Exportar CSV').click()
    assert '001-AZ' in page.inner_text('.vista-informe table')
    page.click('.vista-informe [data-cerrar]')
    assert not errores, errores
    browser.close()
