"""Ejecutar en Google Cloud Shell con la cuenta administradora de RELMA."""
from pathlib import Path
import difflib
import json
import re
import subprocess
import tempfile
import urllib.request
from datetime import datetime, timezone

ROOT = Path(__file__).resolve().parents[1]
PROJECT = 'fc-formularios-relma'
BASE = 'projects/' + PROJECT
RELEASE = BASE + '/releases/cloud.firestore'


def api(path, method='GET', data=None):
    token = subprocess.check_output(['gcloud', 'auth', 'print-access-token'], text=True).strip()
    req = urllib.request.Request('https://firebaserules.googleapis.com/v1/' + path,
        data=None if data is None else json.dumps(data).encode(), method=method,
        headers={'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json'})
    with urllib.request.urlopen(req, timeout=45) as r:
        return json.load(r)


def combinar(actual):
    modelo = (ROOT / 'docs/firestore.rules').read_text()
    bloque = modelo[modelo.index('    // Solo la propia cuenta'):modelo.index('    // Perfiles de usuario')]
    if bloque.strip() in actual:
        return actual
    if '/trabajos/' in actual or 'function escribeSuc(sid)' not in actual:
        raise ValueError('Las reglas actuales requieren revisión manual.')
    patron = r'(?m)^\s*match /databases/\{database\}/documents\s*\{'
    puntos = list(re.finditer(patron, actual))
    if len(puntos) != 1:
        raise ValueError('No se identificó un único bloque de documentos.')
    i = puntos[0].end()
    return actual[:i] + '\n' + bloque + actual[i:]


def main():
    anterior = api(RELEASE)['rulesetName']
    if not anterior.startswith(BASE + '/rulesets/'):
        raise ValueError('Proyecto inesperado.')
    fuente = api(anterior)['source']
    if len(fuente['files']) != 1:
        raise ValueError('Se requiere revisión de varios archivos.')
    archivo = fuente['files'][0]
    original = archivo['content']
    nuevo = combinar(original)
    if nuevo != original:
        copia = Path.home() / ('relma-' + datetime.now(timezone.utc).strftime('%Y%m%d-%H%M%S') + '.rules')
        with copia.open('x') as f:
            f.write(original)
        print('Copia previa en', copia)
        print(''.join(difflib.unified_diff(original.splitlines(True), nuevo.splitlines(True))))
    with tempfile.TemporaryDirectory() as tmp:
        candidato = Path(tmp) / 'candidato.rules'
        candidato.write_text(nuevo)
        subprocess.run(['bash', str(ROOT / 'scripts/probar-reglas.sh'), str(candidato)], check=True)
    if nuevo != original:
        if input('Para publicar este cambio en ' + PROJECT + ' escribe PUBLICAR > ') != 'PUBLICAR':
            return
        creado = api(BASE + '/rulesets', 'POST', {'source':{'files':[
            {'name':archivo['name'], 'content':nuevo}]}})['name']
        if api(RELEASE)['rulesetName'] != anterior:
            raise RuntimeError('Las reglas cambiaron durante la prueba. Vuelve a iniciar.')
        api(RELEASE, 'PATCH', {'release':{'name':RELEASE,'rulesetName':creado},
                              'updateMask':'rulesetName'})
        if api(RELEASE)['rulesetName'] != creado:
            raise RuntimeError('No se confirmó la publicación.')
    print('Regla de trabajos verificada.')
    if input('Para habilitar Google Drive API en este proyecto escribe DRIVE > ') == 'DRIVE':
        subprocess.run(['gcloud','services','enable','drive.googleapis.com','--project',PROJECT],check=True)
        print('Configura el cliente web en https://console.cloud.google.com/auth/clients?project='+PROJECT)


if __name__ == '__main__':
    main()
