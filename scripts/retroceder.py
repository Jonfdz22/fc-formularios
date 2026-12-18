"""Prepara una rama revisable con la versión conocida, sin modificar main ni los datos."""
import re, subprocess, sys
from pathlib import Path
def git(*args):
    return subprocess.check_output(['git',*args],text=True).strip()
if len(sys.argv)!=2 or not re.fullmatch(r'[0-9a-f]{7,40}',sys.argv[1]):
    sys.exit("Uso: python3 scripts/retroceder.py HASH_ESTABLE")
if git('status','--porcelain'):
    sys.exit("Guarda los cambios de trabajo primero.")
objetivo=git("rev-parse","--verify",sys.argv[1]+"^{commit}")
git("merge-base","--is-ancestor",objetivo,"HEAD")
cfg=Path("js/firebase-config.js")
actual=cfg.read_text()
version=re.search(r'FC_VERSION = "([\d.]+)"',actual)[1]
rev=int(re.search(r'FC_REV = (\d+)',actual)[1])+1
git("switch","-c","recuperacion-"+objetivo[:10]+"-r"+str(rev))
# Conservar las pruebas propias de la versión objetivo, y el verificador de publicación.
git("restore","--source="+objetivo,"--","js","tests","sw.js","index.html","app.css","manifest.webmanifest","icons")
texto=cfg.read_text()
texto=re.sub(r'FC_VERSION = "[\d.]+"',f'FC_VERSION = "{version}"',texto)
texto=re.sub(r'FC_REV = \d+',f'FC_REV = {rev}',texto)
texto=re.sub(r'^const FC_BUILD = .*$',f'const FC_BUILD = "Recuperación {objetivo[:10]} · {version} r{rev}";',texto,flags=re.M)
cfg.write_text(texto)
for nombre in ("sw.js","index.html"):
    p=Path(nombre)
    t=re.sub(r'\?v=\d+',f'?v={objetivo[:10]}-{rev}',p.read_text())
    t=re.sub(r"shell-[\w-]+",f"shell-rec-{objetivo[:10]}-{rev}",t)
    p.write_text(t)
subprocess.run(["sh","scripts/verificar.sh"],check=True)
print("Rama preparada. Revisa cambios y compatibilidad de permisos antes de publicar.")
