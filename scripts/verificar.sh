#!/bin/sh
set -eu
for archivo in js/*.js sw.js; do node --check "$archivo"; done
python3 - <<'PY'
import re
from pathlib import Path
html=Path("index.html").read_text()
sw=Path("sw.js").read_text()
core=set(re.findall(r"'\./([^']*)'",sw))
for ruta in core:
    assert Path(ruta.split("?")[0] or ".").exists(),ruta
for ruta in re.findall(r'(?:src|href)="((?:js/|app\.css)[^"]+)"',html):
    assert ruta in core, "Falta actualizar la caché de "+ruta
PY
node tests/central.mjs
for caso in tests/*.py; do python3 "$caso"; done
