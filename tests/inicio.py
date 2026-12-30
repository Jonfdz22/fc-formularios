"""Prueba la pantalla de espera y la actualización real de la caché con Firebase simulado."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from pathlib import Path
from urllib.parse import urlsplit
import shutil, re
from playwright.sync_api import sync_playwright

peticiones = []
version = 1
shell=re.search(rb"fc-formularios-v4-shell-[0-9]+",Path('sw.js').read_bytes()).group()
constantes=re.search(rb"constants.js[?]v=[0-9]+",Path('sw.js').read_bytes()).group()
sdk = b"""window.firebase={
 initializeApp(){},
 auth(){return {onAuthStateChanged(ok){window.responder=ok}}},
 firestore(){return {settings(){},enablePersistence(){return Promise.resolve()}}}
};"""

class Servidor(SimpleHTTPRequestHandler):
    def log_message(self,*args):
        pass

    def do_GET(self):
        ruta = urlsplit(self.path).path
        peticiones.append(self.path)
        if ruta in ('/', '/index.html','/sw.js'):
            datos=Path(ruta.strip('/') or 'index.html').read_bytes()
            datos=datos.replace(b'https://www.gstatic.com/firebasejs/', b'/simulado/')
            if version==2:
                datos=datos.replace(shell,b'fc-formularios-v4-shell-prueba').replace(constantes,b'constants.js?v=prueba')
        elif ruta.startswith('/simulado/'):
            datos=sdk
        else:
            return super().do_GET()
        self.send_response(200)
        self.send_header('Content-Type','text/javascript' if ruta.endswith('js') else 'text/html')
        self.send_header('Cache-Control','no-store')
        self.end_headers()
        self.wfile.write(datos)

server=ThreadingHTTPServer(('127.0.0.1',0),Servidor)
Thread(target=server.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{server.server_port}/'
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=shutil.which('chromium'))
    page=browser.new_page(is_mobile=True,has_touch=True,viewport={'width':390,'height':844})
    page.set_default_timeout(16000)
    page.goto(url)
    page.get_by_text('Verificando tu sesión…').wait_for()
    page.get_by_text('Reintentar inicio').wait_for()
    assert not any('pdf.min.js' in p for p in peticiones)
    page.evaluate("responder(null)")
    page.locator('#pantallaAcceso form').wait_for()
    page.evaluate("localStorage.setItem('pruebaLocal','ok')")
    page.wait_for_function('navigator.serviceWorker.controller !== null')
    page.evaluate("caches.open('ajena').then(()=>true)")
    peticiones.clear()
    version=2
    page.evaluate("""async()=>{
      const reg=await navigator.serviceWorker.getRegistration();
      const cambio=new Promise((resolve,reject)=>{
        const t=setTimeout(()=>reject(Error("No se activó")),15000);
        navigator.serviceWorker.addEventListener("controllerchange",()=>{clearTimeout(t);resolve()},{once:true});
      });
      await reg.update();
      await cambio;
      if(reg.active.state!=="activated") await new Promise(resolve=>{
        reg.active.addEventListener("statechange",()=>{if(reg.active.state==="activated") resolve()});
      });
    }""")
    assert not page.evaluate("k=>caches.has(k)",shell.decode())
    assert '/js/constants.js?v=prueba' in peticiones and not any('clients-service.js' in p for p in peticiones)
    assert page.evaluate("caches.has('ajena')")
    page.context.set_offline(True)
    page.reload()
    page.wait_for_function('typeof responder==="function"')
    page.evaluate("responder(null)")
    page.locator('#pantallaAcceso form').wait_for()
    assert page.evaluate("localStorage.pruebaLocal")=='ok'
    browser.close()
server.shutdown()
print('OK · inicio lento, actualización incremental y reapertura sin red con sesión simulada')
