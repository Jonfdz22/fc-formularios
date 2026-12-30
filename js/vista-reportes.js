// La vista y el archivo proceden de la misma generación. La salida exige una segunda acción.
let cerrarVistaInforme=null;
function vistaInforme({nombre,doc,blob,libro,filas,texto,imprimir=false,destino,sesion=contextoSeguro(),permiso='exportar',validar=()=>true}){
  const vigente=()=>sesion===contextoSeguro()&&puedeAjustar(permiso)&&validar();
  if(!vigente()) return Promise.resolve(false);
  cerrarVistaInforme?.();
  return new Promise(resolve=>{
    const modal=document.createElement('dialog');
    modal.className='vista-informe';
    modal.setAttribute('aria-label','Vista previa');
    modal.innerHTML=`<header><div><strong>Vista previa</strong><small></small></div><button class="btn secundario" data-cerrar>Cancelar</button></header>
      <section class="navegar-informe"><select aria-label="Hoja" hidden></select><button class="btn secundario" data-ant aria-label="Anterior">‹</button><span></span><button class="btn secundario" data-sig aria-label="Siguiente">›</button></section>
      <div class="hoja-informe"></div><footer><span role="status"></span><button class="btn" data-aceptar disabled></button></footer>`;
    const el=s=>modal.querySelector(s),hoja=el('.hoja-informe'),mensaje=el('footer span'),accion=el('[data-aceptar]');
    const ant=el('[data-ant]'),sig=el('[data-sig]'),selector=el('select');
    el('small').textContent=nombre;
    accion.textContent=imprimir?'Imprimir':'Descargar';
    let pdf,tarea,indice=0,cerrado=false,version=0,ocupado=false;
    function cerrar(resultado=false){
      if(cerrado) return;
      cerrado=true;
      clearInterval(reloj);
      cerrarVistaInforme=null;
      modal.close();modal.remove();
      tarea?.destroy().catch(()=>{});
      resolve(resultado);
    }
    const reloj=setInterval(()=>{if(!vigente()) cerrar();},500);
    cerrarVistaInforme=cerrar;
    modal.oncancel=e=>{e.preventDefault();if(!ocupado) cerrar();};
    el('[data-cerrar]').onclick=()=>cerrar();
    accion.onclick=async()=>{
      if(!vigente()) return cerrar();
      accion.disabled=true;ocupado=true;el('[data-cerrar]').disabled=true;
      try{
        if(imprimir) await imprimirReporte(doc,destino,sesion,permiso);
        else _estDescargar(blob||doc.output('blob'),nombre);
        cerrar(true);
      }catch(e){
        mensaje.textContent=e.message;ocupado=false;accion.disabled=false;el('[data-cerrar]').disabled=false;
      }
    };
    document.body.append(modal);modal.showModal();
    const pagina=40;
    async function mostrar(i){
      const marca=++version;
      indice=i;accion.disabled=true;ant.disabled=sig.disabled=true;
      const ws=libro?.worksheets[selector.selectedIndex];
      const n=pdf?pdf.numPages:Math.max(1,Math.ceil((ws?.rowCount||filas?.length||1)/pagina));
      el('.navegar-informe span').textContent=(i+1)+' / '+n;
      hoja.replaceChildren();hoja.scrollTop=hoja.scrollLeft=0;
      if(pdf){
        const p=await pdf.getPage(i+1);
        const canvas=document.createElement('canvas'),viewport=p.getViewport({scale:1.65});
        canvas.width=viewport.width;canvas.height=viewport.height;
        await p.render({canvasContext:canvas.getContext('2d'),viewport}).promise;
        if(marca!==version||cerrado) return;
        hoja.append(canvas);
      }else if(filas||ws){
        const tabla=document.createElement('table');
        const inicio=i*pagina;
        function agregar(celdas,cabecera){
          const tr=tabla.insertRow();
          for(const v of celdas){
            const td=document.createElement(cabecera?'th':'td');
            td.textContent=String(v??'');tr.append(td);
          }
        }
        if(ws){
          for(let j=inicio+1;j<=Math.min(inicio+pagina,ws.rowCount);j++){
            const row=ws.getRow(j);
            if(!row.hasValues) continue;
            const valores=[];
            row.eachCell({includeEmpty:true},c=>valores.push(c.isMerged&&c.master!==c?'':c.text));
            agregar(valores,j===1);
          }
          for(const img of ws.getImages()){
            const pos=Math.floor(img.range.tl.row);
            if(pos<inicio||pos>=inicio+pagina) continue;
            const data=libro.getImage(img.imageId)?.base64;
            if(data?.startsWith('data:image/')){
              const imagen=document.createElement('img');imagen.src=data;imagen.alt='Gráfica de '+ws.name;hoja.append(imagen);
            }
          }
        }else{
          if(inicio) agregar(filas[0],true);
          filas.slice(inicio,inicio+pagina).forEach((r,k)=>agregar(r,!inicio&&!k));
        }
        hoja.append(tabla);
      }else{
        const pre=document.createElement('pre');pre.textContent=texto;hoja.append(pre);
      }
      ant.disabled=i===0;sig.disabled=i>=n-1;
      mensaje.textContent=imprimir?nombreSalida(destino):ws?'Vista de datos por hoja':'';
      accion.disabled=false;
    }
    function error(e){mensaje.textContent='No se pudo mostrar el reporte. '+e.message;}
    ant.onclick=()=>mostrar(indice-1).catch(error);
    sig.onclick=()=>mostrar(indice+1).catch(error);
    selector.onchange=()=>mostrar(0).catch(error);
    async function iniciar(){
      mensaje.textContent='Preparando vista…';
      if(doc){
        const lib=await import('./vendor/pdf.4.10.38.js?v=1');
        if(cerrado) return;
        lib.GlobalWorkerOptions.workerSrc=new URL('js/vendor/pdf.worker.4.10.38.js?v=1',document.baseURI).href;
        tarea=lib.getDocument({data:doc.output('arraybuffer'),isEvalSupported:false,useSystemFonts:true});
        pdf=await tarea.promise;
      }
      if(libro){
        selector.hidden=false;
        libro.worksheets.forEach(ws=>selector.add(new Option(ws.name)));
      }
      if(!cerrado) await mostrar(0);
    }
    iniciar().catch(error);
  });
}
function vistaTexto(nombre,texto,mime='application/json;charset=utf-8',permiso='exportar'){
  const filas=nombre.endsWith('.csv')?_parsearCSV(texto,true):null;
  return vistaInforme({nombre,filas,texto,blob:new Blob([texto],{type:mime}),permiso});
}
