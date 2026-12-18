"""Crea una copia estática para probar en un origen distinto, sin servicios de tienda."""
from pathlib import Path
from shutil import copytree, copyfile
import re
import sys

def generar(destino):
    destino.mkdir(parents=True,exist_ok=False)
    for nombre in ("icons","js"):
        copytree(nombre,destino/nombre)
    (destino/"docs").mkdir()
    for nombre in ("app.css","docs/tarjeta-rgb.pdf"):
        copyfile(nombre,destino/nombre)
    html=Path("index.html").read_text()
    html=re.sub(r' *<script src="(?:https://|dymo\.|js/(?:actualizar-service|cola-impresion))[^"]*"></script>',"",html)
    politica="""<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'none'; img-src 'self' data: blob:; media-src blob:; worker-src 'none'; form-action 'none'">"""
    html=html.replace("<head>","<head>"+politica).replace("</body>",'<script src="demo.js"></script></body>')
    (destino/"index.html").write_text(html)
    cfg=destino/"js/firebase-config.js"
    cfg.write_text("\n".join(cfg.read_text().splitlines()[:3])+"\nlet fcAuth=null, fcDb=null;")
    app=destino/"js/app.js"
    app.write_text(app.read_text().replace("navigator.serviceWorker.register('./sw.js')","Promise.resolve()"))
    (destino/"demo.js").write_text("""
document.addEventListener("DOMContentLoaded",async()=>{
  await window._respaldoListo;
  window.print=()=>alert("Impresión desactivada en pruebas");
  window.dispararDYMO=window.enviarAImprimirEnPC=window.print;
  window.actualizarColaImpresion=()=>{};
  fcDb={collection:()=>({doc:()=>({
    onSnapshot:()=>()=>{},set:async()=>{},update:async()=>{}
  })})};
  FC_AUTH.user={uid:"demo"};
  FC_AUTH.perfil={uid:"demo",nombre:"Laboratorio",estado:"activo",esAdmin:true,sucursal:"shagun"};
  if(!localStorage.getItem("demo139")){
    window.CLIENTES=[{nombre:"Cliente de muestra",id:"cli_demo",activo:true}];
    window.HISTORIAL_PREP=[{id:"demo1",contador:"DEMO-1",nombre:"Verde de muestra",codigo:"PR-01",
      usuario:"Demo",timestamp:Date.now(),tipo:"preparacion",tamano:"4 LT",formula:"Verde = 1/64"}];
    persistirClientes();guardarEnStorage("fc_hist_prep",HISTORIAL_PREP);
    localStorage.setItem("demo139","1");
  }
  _ocultarOverlay();_aplicarPermisos();irATab("tab-inicio");
  const aviso=document.createElement("div");
  aviso.style="position:sticky;top:0;z-index:120;background:#ffce68;color:#182941;padding:9px;text-align:center;font-weight:bold";
  aviso.textContent="PRUEBAS LOCALES · Sin Firebase ni DYMO · Usa datos ficticios";
  document.querySelector(".contenedor").prepend(aviso);
  document.getElementById("chipVersion").disabled=true;
  document.getElementById("autoDrive").disabled=true;
});
""")

if __name__=="__main__":
    generar(Path(sys.argv[1]))
