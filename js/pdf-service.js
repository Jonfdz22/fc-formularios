/* ==========================================================================
   FC FORMULARIOS V4 — LECTOR Y PARSER DE CATÁLOGOS PDF (PDF.JS)
   ========================================================================== */

const pdfjsLib = window['pdfjs-dist/build/pdf'] || window.pdfjsLib || null;
if (pdfjsLib && pdfjsLib.GlobalWorkerOptions) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.16.105/pdf.worker.min.js';
}

/**
 * Procesa un archivo PDF de catálogo de fórmulas mediante PDF.js.
 */
async function procesarPDF() {
  const status = document.getElementById("statusPDF");
  if (!pdfjsLib) {
    if (status) {
      status.textContent = "No se pudo cargar PDF.js. Comprueba la conexión a Internet y vuelve a intentarlo.";
      status.style.color = "var(--alerta)";
    }
    return;
  }

  const fileInput = document.getElementById("pdfFile");
  if (!fileInput || !fileInput.files.length) {
    if (status) {
      status.textContent = "Selecciona un archivo PDF.";
      status.style.color = "var(--alerta)";
    }
    return;
  }

  const nombreArchivo = fileInput.files[0].name.toUpperCase();
  const tipoPintura = nombreArchivo.includes("SOLVENTE") ? "BASE SOLVENTE" : "BASE AGUA";
  if (status) {
    status.textContent = "⏳ Leyendo y extrayendo fórmulas del PDF...";
    status.style.color = "var(--primario)";
  }

  const tintasAceptadas = [...TINTAS_VALIDAS, "Cafe", "Café"];

  try {
    const file = fileInput.files[0];
    const arrayBuffer = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument(arrayBuffer).promise;
    let nuevasFormulas = 0;

    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const textContent = await page.getTextContent();

      let rows = [];
      textContent.items.forEach(item => {
        if (!item.str.trim()) return;
        const y = item.transform[5];
        let row = rows.find(r => Math.abs(r.y - y) < 0.5);
        if (!row) { row = { y: y, items: [] }; rows.push(row); }
        row.items.push({ str: item.str, x: item.transform[4] });
      });
      rows.sort((a, b) => b.y - a.y);

      let cols = null;
      for (let r = 0; r < rows.length; r++) {
        const items = rows[r].items.sort((a, b) => a.x - b.x);
        let rowText = items.map(it => it.str).join(" ");

        if (!cols) {
          const headers = items.filter(it => /^(oz|32|64|128)\.?$/i.test(it.str.trim()));
          if (headers.length >= 10) {
            cols = headers.map(h => h.x).sort((a, b) => a - b);
          }
        }

        const matchSW = rowText.match(/(SW\d{4})/i);
        if (matchSW) {
          let textoContexto = rowText;
          if (rows[r + 1]) textoContexto += " " + rows[r + 1].items.map(it => it.str).join(" ");
          if (rows[r + 2]) textoContexto += " " + rows[r + 2].items.map(it => it.str).join(" ");

          let base = "EXTRA WHITE";
          if (textoContexto.match(/ULTRA\s*DEEP/i)) base = "ULTRA DEEP";
          else if (textoContexto.match(/REAL\s*RED/i)) base = "REAL RED";
          else if (textoContexto.match(/DEEP/i)) base = "DEEP";
          else if (textoContexto.match(/VIVID\s*YELLOW/i)) base = "VIVID YELLOW";
          else if (textoContexto.match(/LIGHT\s*YELLOW/i)) base = "LIGHT YELLOW";

          let pagina = "N/A";
          let textoParaPagina = rowText;
          if (rows[r - 1]) textoParaPagina += " " + rows[r - 1].items.map(it => it.str).join(" ");
          if (rows[r + 1]) textoParaPagina += " " + rows[r + 1].items.map(it => it.str).join(" ");

          const matchPagina = textoParaPagina.match(/\b(\d{3}(?:-[A-Z0-9]+)?)\b/i);
          if (matchPagina && matchPagina[1] !== "128") {
            pagina = matchPagina[1].toUpperCase();
          }

          let nombre = "Desconocido";
          let textoSinCodigo = rowText.replace(/SW\d{4}/i, '').trim();
          let stopIndex = textoSinCodigo.length;

          let patterns = [
            /\b\d{3}(?:-[A-Z0-9]+)?\b/i,
            /\b(EXTRA WHITE|ULTRADEEP|ULTRA DEEP|DEEP|REAL RED|VIVID YELLOW|LIGHT YELLOW)\b/i,
            /\bN\/A\b/i,
            new RegExp(`\\b(${tintasAceptadas.join('|')})\\b`, 'i')
          ];

          patterns.forEach(regex => {
            let match = textoSinCodigo.match(regex);
            if (match && match.index < stopIndex) {
              stopIndex = match.index;
            }
          });

          nombre = textoSinCodigo.substring(0, stopIndex).trim();
          nombre = nombre.replace(/[0-9]/g, '').trim();
          if (!nombre || nombre.length < 3) nombre = "Desconocido";

          let currentFormula = {
            codigo: matchSW[1].toUpperCase(),
            nombre: nombre,
            base_color: base,
            pagina: pagina,
            tipo_pintura: tipoPintura,
            marca: "SHERWIN WILLIAMS",
            colorantes: []
          };

          let tintasProcesadas = new Set();

          for (let k = 0; k < 8; k++) {
            if (r + k >= rows.length) break;
            let filaTinta = rows[r + k];
            if (k > 0 && filaTinta.items.map(it => it.str).join(" ").match(/(SW\d{4})/i)) break;

            let itemsTinta = filaTinta.items.sort((a, b) => a.x - b.x);
            let rowTextTinta = itemsTinta.map(it => it.str).join(" ");

            const regexGlobalTinta = /([A-Za-zÀ-ÿ\s]+)\s*\(([A-Z]\d)\)/gi;
            let matchTinta;

            while ((matchTinta = regexGlobalTinta.exec(rowTextTinta)) !== null) {
              let tintaLimpia = matchTinta[1].trim();
              let codigoTinta = matchTinta[2].toUpperCase();

              let tintaValida = null;
              for (let t of tintasAceptadas) {
                if (tintaLimpia.toLowerCase().includes(t.toLowerCase())) {
                  tintaValida = t;
                  break;
                }
              }

              if (tintaValida) {
                const tintaFinal = tintaValida + " (" + codigoTinta + ")";

                if (!tintasProcesadas.has(tintaFinal)) {
                  tintasProcesadas.add(tintaFinal);
                  const v = new Array(12).fill(0);
                  let tieneLitros = false;

                  if (cols && cols.length >= 10) {
                    itemsTinta.forEach(item => {
                      if (/^\d+$/.test(item.str.trim())) {
                        const num = parseInt(item.str.trim(), 10);
                        let minDist = Infinity, colIdx = -1;
                        for (let j = 0; j < cols.length; j++) {
                          const dist = Math.abs(cols[j] - item.x);
                          if (dist < minDist) { minDist = dist; colIdx = j; }
                        }
                        if (minDist < 50 && v[colIdx] === 0) {
                          v[colIdx] = num;
                          if (colIdx <= 3) tieneLitros = true;
                        }
                      }
                    });
                  }

                  currentFormula.colorantes.push({
                    tinta: tintaFinal,
                    oz_litro: tieneLitros ? ozDe(v[0], v[1], v[2], v[3]) : 0,
                    oz_galon: ozDe(v[4], v[5], v[6], v[7]),
                    oz_cubeta: ozDe(v[8], v[9], v[10], v[11])
                  });
                }
              }
            }
          }

          if (currentFormula.colorantes.length > 0) {
            const index = window.DATABASE_SW.findIndex(f =>
              f.codigo === currentFormula.codigo &&
              f.tipo_pintura === tipoPintura &&
              f.base_color === currentFormula.base_color
            );
            if (index !== -1) {
              window.DATABASE_SW[index] = currentFormula;
            } else {
              window.DATABASE_SW.push(currentFormula);
            }
            nuevasFormulas++;
          }
        }
      }
    }

    guardarEnStorage("fc_conv_db", window.DATABASE_SW);
    if (typeof actualizarResumenDB === 'function') actualizarResumenDB();
    if (typeof llenarDatalistComparar === 'function') llenarDatalistComparar();
    if (typeof actualizarDashboard === 'function') actualizarDashboard();

    if (status) {
      status.textContent = `✅ ¡Listo! Se procesaron ${nuevasFormulas} fórmulas exitosamente.`;
      status.style.color = "var(--exito)";
    }
    if (typeof mostrarToast === 'function') mostrarToast(`✅ Procesadas ${nuevasFormulas} fórmulas`);
  } catch (error) {
    console.error(error);
    if (status) {
      status.textContent = "❌ Error al procesar PDF: " + error.message;
      status.style.color = "var(--alerta)";
    }
  }
}
