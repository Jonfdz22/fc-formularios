/* ==========================================================================
   FC FORMULARIOS V4 — SERVICIO DE IMPRESIÓN DYMO CONNECT
   ========================================================================== */

const mobileQuery = window.matchMedia('(max-width: 768px), (pointer: coarse)');

/**
 * Detecta si el dispositivo actual es un teléfono o tablet.
 */
function esMovil() {
  return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile/i.test(navigator.userAgent) ||
    (mobileQuery.matches && navigator.maxTouchPoints > 0);
}

/**
 * Ajusta la interfaz según si es móvil (oculta botones de impresión física DYMO).
 */
function actualizarVistaMovil() {
  const movil = esMovil();
  document.body.classList.toggle('dispositivo-movil', movil);
  const note = document.getElementById('avisoSoloConsulta');
  if (note) {
    note.hidden = !movil;
    if (movil && !note.textContent.trim()) {
      note.textContent = '📱 Impresión solo disponible en PC';
    }
  }
  const btn = document.getElementById('btnImprimirDYMO');
  if (btn) btn.disabled = movil;
}

window.addEventListener('resize', actualizarVistaMovil);
mobileQuery.addEventListener?.('change', actualizarVistaMovil);

/**
 * Genera el XML compatible con DYMO LabelWriter 450 (Etiqueta 4in x 2.31in).
 */
/** Logo RELMA de fábrica (PNG en base64); se usa en la etiqueta si no subes otro. */
const FC_LOGO_DEFECTO = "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";

function generarDymoXml(etiqueta) {
  const customTemplate = localStorage.getItem("fc_custom_template");
  if (customTemplate) return customTemplate;

  const szContador = localStorage.getItem("fc_size_contador") || "10";
  const szProducto = localStorage.getItem("fc_size_producto") || "16";
  const szColor = localStorage.getItem("fc_size_color") || "13";

  const logoGuardado = (localStorage.getItem("fc_logo_base64") || "").replace(/^data:image\/[^;]+;base64,/i, "");
  const defaultLogo = FC_LOGO_DEFECTO;
  const logoLimpio = (logoGuardado || defaultLogo).replace(/[\n\r\s]+/g, "");

  return `<?xml version="1.0" encoding="utf-8"?>
<DieCutLabel Version="8.0" Units="twips">
  <PaperOrientation>Landscape</PaperOrientation>
  <Id>Address</Id>
  <PaperName>30256 Shipping</PaperName>
  <DrawCommands>
      <RoundRectangle X="0" Y="0" Width="3331" Height="5760" Rx="270" Ry="270" />
  </DrawCommands>
  <ObjectInfo>
      <ImageObject>
          <Name>LOGO</Name>
          <ForeColor Alpha="255" Red="0" Green="0" Blue="0" />
          <BackColor Alpha="0" Red="255" Green="255" Blue="255" />
          <LinkedObjectName />
          <Rotation>Rotation0</Rotation>
          <IsMirrored>False</IsMirrored>
          <IsVariable>False</IsVariable>
          <GroupID>-1</GroupID>
          <IsOutlined>False</IsOutlined>
          <Image>${logoLimpio}</Image>
          <ScaleMode>Uniform</ScaleMode>
          <BorderWidth>0</BorderWidth>
          <BorderColor Alpha="255" Red="0" Green="0" Blue="0" />
          <HorizontalAlignment>Center</HorizontalAlignment>
          <VerticalAlignment>Center</VerticalAlignment>
      </ImageObject>
      <Bounds X="300" Y="200" Width="1000" Height="500" />
  </ObjectInfo>
  <ObjectInfo>
      <TextObject>
          <Name>LINEA1</Name>
          <ForeColor Alpha="255" Red="0" Green="0" Blue="0" />
          <BackColor Alpha="0" Red="255" Green="255" Blue="255" />
          <LinkedObjectName />
          <Rotation>Rotation0</Rotation>
          <IsMirrored>False</IsMirrored>
          <IsVariable>False</IsVariable>
          <GroupID>-1</GroupID>
          <IsOutlined>False</IsOutlined>
          <HorizontalAlignment>Center</HorizontalAlignment>
          <VerticalAlignment>Middle</VerticalAlignment>
          <TextFitMode>ShrinkToFit</TextFitMode>
          <UseFullFontHeightForHeadline>False</UseFullFontHeightForHeadline>
          <StyledText><Element><String>SHERWIN-WILLIAMS</String><Attributes><Font Family="Arial" Size="14" Bold="True" Italic="False" Underline="False" Strikeout="False" /><ForeColor Alpha="255" Red="0" Green="0" Blue="0" /></Attributes></Element></StyledText>
      </TextObject>
      <Bounds X="1400" Y="200" Width="4000" Height="250" />
  </ObjectInfo>
  <ObjectInfo>
      <TextObject>
          <Name>PRODUCTO</Name>
          <ForeColor Alpha="255" Red="0" Green="0" Blue="0" />
          <BackColor Alpha="0" Red="255" Green="255" Blue="255" />
          <LinkedObjectName />
          <Rotation>Rotation0</Rotation>
          <IsMirrored>False</IsMirrored>
          <IsVariable>False</IsVariable>
          <GroupID>-1</GroupID>
          <IsOutlined>False</IsOutlined>
          <HorizontalAlignment>Center</HorizontalAlignment>
          <VerticalAlignment>Middle</VerticalAlignment>
          <TextFitMode>ShrinkToFit</TextFitMode>
          <UseFullFontHeightForHeadline>False</UseFullFontHeightForHeadline>
          <StyledText><Element><String> </String><Attributes><Font Family="Arial" Size="${szProducto}" Bold="True" Italic="False" Underline="False" Strikeout="False" /><ForeColor Alpha="255" Red="0" Green="0" Blue="0" /></Attributes></Element></StyledText>
      </TextObject>
      <Bounds X="1400" Y="450" Width="4000" Height="300" />
  </ObjectInfo>
  <ObjectInfo>
      <TextObject>
          <Name>LINEASEP</Name>
          <ForeColor Alpha="255" Red="0" Green="0" Blue="0" />
          <BackColor Alpha="0" Red="255" Green="255" Blue="255" />
          <LinkedObjectName />
          <Rotation>Rotation0</Rotation>
          <IsMirrored>False</IsMirrored>
          <IsVariable>False</IsVariable>
          <GroupID>-1</GroupID>
          <IsOutlined>False</IsOutlined>
          <HorizontalAlignment>Center</HorizontalAlignment>
          <VerticalAlignment>Middle</VerticalAlignment>
          <TextFitMode>None</TextFitMode>
          <UseFullFontHeightForHeadline>False</UseFullFontHeightForHeadline>
          <StyledText><Element><String>--------------------------------------------------------------------------------------------------------------------------------</String><Attributes><Font Family="Arial" Size="5" Bold="True" Italic="False" Underline="False" Strikeout="False" /><ForeColor Alpha="255" Red="0" Green="0" Blue="0" /></Attributes></Element></StyledText>
      </TextObject>
      <Bounds X="300" Y="730" Width="5100" Height="80" />
  </ObjectInfo>
  <ObjectInfo>
      <TextObject>
          <Name>FECHA</Name>
          <ForeColor Alpha="255" Red="0" Green="0" Blue="0" />
          <BackColor Alpha="0" Red="255" Green="255" Blue="255" />
          <LinkedObjectName />
          <Rotation>Rotation0</Rotation>
          <IsMirrored>False</IsMirrored>
          <IsVariable>False</IsVariable>
          <GroupID>-1</GroupID>
          <IsOutlined>False</IsOutlined>
          <HorizontalAlignment>Center</HorizontalAlignment>
          <VerticalAlignment>Middle</VerticalAlignment>
          <TextFitMode>ShrinkToFit</TextFitMode>
          <UseFullFontHeightForHeadline>False</UseFullFontHeightForHeadline>
          <StyledText><Element><String> </String><Attributes><Font Family="Arial" Size="9" Bold="False" Italic="False" Underline="False" Strikeout="False" /><ForeColor Alpha="255" Red="0" Green="0" Blue="0" /></Attributes></Element></StyledText>
      </TextObject>
      <Bounds X="300" Y="820" Width="5100" Height="180" />
  </ObjectInfo>
  <ObjectInfo>
      <TextObject>
          <Name>COLOR</Name>
          <ForeColor Alpha="255" Red="0" Green="0" Blue="0" />
          <BackColor Alpha="0" Red="255" Green="255" Blue="255" />
          <LinkedObjectName />
          <Rotation>Rotation0</Rotation>
          <IsMirrored>False</IsMirrored>
          <IsVariable>False</IsVariable>
          <GroupID>-1</GroupID>
          <IsOutlined>False</IsOutlined>
          <HorizontalAlignment>Center</HorizontalAlignment>
          <VerticalAlignment>Middle</VerticalAlignment>
          <TextFitMode>ShrinkToFit</TextFitMode>
          <UseFullFontHeightForHeadline>False</UseFullFontHeightForHeadline>
          <StyledText><Element><String> </String><Attributes><Font Family="Arial" Size="${szColor}" Bold="True" Italic="False" Underline="False" Strikeout="False" /><ForeColor Alpha="255" Red="0" Green="0" Blue="0" /></Attributes></Element></StyledText>
      </TextObject>
      <Bounds X="300" Y="1010" Width="5100" Height="270" />
  </ObjectInfo>
  <ObjectInfo>
      <TextObject>
          <Name>TAMANO</Name>
          <ForeColor Alpha="255" Red="0" Green="0" Blue="0" />
          <BackColor Alpha="0" Red="255" Green="255" Blue="255" />
          <LinkedObjectName />
          <Rotation>Rotation0</Rotation>
          <IsMirrored>False</IsMirrored>
          <IsVariable>False</IsVariable>
          <GroupID>-1</GroupID>
          <IsOutlined>False</IsOutlined>
          <HorizontalAlignment>Center</HorizontalAlignment>
          <VerticalAlignment>Middle</VerticalAlignment>
          <TextFitMode>ShrinkToFit</TextFitMode>
          <UseFullFontHeightForHeadline>False</UseFullFontHeightForHeadline>
          <StyledText><Element><String> </String><Attributes><Font Family="Arial" Size="14" Bold="True" Italic="False" Underline="False" Strikeout="False" /><ForeColor Alpha="255" Red="0" Green="0" Blue="0" /></Attributes></Element></StyledText>
      </TextObject>
      <Bounds X="300" Y="1290" Width="5100" Height="250" />
  </ObjectInfo>
  <ObjectInfo>
      <TextObject>
          <Name>BASE</Name>
          <ForeColor Alpha="255" Red="0" Green="0" Blue="0" />
          <BackColor Alpha="0" Red="255" Green="255" Blue="255" />
          <LinkedObjectName />
          <Rotation>Rotation0</Rotation>
          <IsMirrored>False</IsMirrored>
          <IsVariable>False</IsVariable>
          <GroupID>-1</GroupID>
          <IsOutlined>False</IsOutlined>
          <HorizontalAlignment>Center</HorizontalAlignment>
          <VerticalAlignment>Middle</VerticalAlignment>
          <TextFitMode>ShrinkToFit</TextFitMode>
          <UseFullFontHeightForHeadline>False</UseFullFontHeightForHeadline>
          <StyledText><Element><String> </String><Attributes><Font Family="Arial" Size="12" Bold="True" Italic="False" Underline="False" Strikeout="False" /><ForeColor Alpha="255" Red="0" Green="0" Blue="0" /></Attributes></Element></StyledText>
      </TextObject>
      <Bounds X="300" Y="1550" Width="5100" Height="230" />
  </ObjectInfo>
  <ObjectInfo>
      <TextObject>
          <Name>FORMULA</Name>
          <ForeColor Alpha="255" Red="0" Green="0" Blue="0" />
          <BackColor Alpha="0" Red="255" Green="255" Blue="255" />
          <LinkedObjectName />
          <Rotation>Rotation0</Rotation>
          <IsMirrored>False</IsMirrored>
          <IsVariable>False</IsVariable>
          <GroupID>-1</GroupID>
          <IsOutlined>False</IsOutlined>
          <HorizontalAlignment>Center</HorizontalAlignment>
          <VerticalAlignment>Middle</VerticalAlignment>
          <TextFitMode>ShrinkToFit</TextFitMode>
          <UseFullFontHeightForHeadline>False</UseFullFontHeightForHeadline>
          <StyledText><Element><String> </String><Attributes><Font Family="Arial" Size="9" Bold="False" Italic="False" Underline="False" Strikeout="False" /><ForeColor Alpha="255" Red="0" Green="0" Blue="0" /></Attributes></Element></StyledText>
      </TextObject>
      <Bounds X="300" Y="1790" Width="5100" Height="220" />
  </ObjectInfo>
  <ObjectInfo>
      <TextObject>
          <Name>COMENTARIOS</Name>
          <ForeColor Alpha="255" Red="0" Green="0" Blue="0" />
          <BackColor Alpha="0" Red="255" Green="255" Blue="255" />
          <LinkedObjectName />
          <Rotation>Rotation0</Rotation>
          <IsMirrored>False</IsMirrored>
          <IsVariable>False</IsVariable>
          <GroupID>-1</GroupID>
          <IsOutlined>False</IsOutlined>
          <HorizontalAlignment>Center</HorizontalAlignment>
          <VerticalAlignment>Middle</VerticalAlignment>
          <TextFitMode>ShrinkToFit</TextFitMode>
          <UseFullFontHeightForHeadline>False</UseFullFontHeightForHeadline>
          <StyledText><Element><String> </String><Attributes><Font Family="Arial" Size="12" Bold="False" Italic="False" Underline="False" Strikeout="False" /><ForeColor Alpha="255" Red="0" Green="0" Blue="0" /></Attributes></Element></StyledText>
      </TextObject>
      <Bounds X="300" Y="2020" Width="5100" Height="240" />
  </ObjectInfo>
  <ObjectInfo>
      <TextObject>
          <Name>LINEA2</Name>
          <ForeColor Alpha="255" Red="0" Green="0" Blue="0" />
          <BackColor Alpha="0" Red="255" Green="255" Blue="255" />
          <LinkedObjectName />
          <Rotation>Rotation0</Rotation>
          <IsMirrored>False</IsMirrored>
          <IsVariable>False</IsVariable>
          <GroupID>-1</GroupID>
          <IsOutlined>False</IsOutlined>
          <HorizontalAlignment>Center</HorizontalAlignment>
          <VerticalAlignment>Middle</VerticalAlignment>
          <TextFitMode>None</TextFitMode>
          <UseFullFontHeightForHeadline>False</UseFullFontHeightForHeadline>
          <StyledText><Element><String>SERVICIO A DOMICILIO</String><Attributes><Font Family="Arial" Size="8" Bold="True" Italic="False" Underline="False" Strikeout="False" /><ForeColor Alpha="255" Red="0" Green="0" Blue="0" /></Attributes></Element></StyledText>
      </TextObject>
      <Bounds X="300" Y="2270" Width="5100" Height="150" />
  </ObjectInfo>
  <ObjectInfo>
      <TextObject>
          <Name>CONTADOR</Name>
          <ForeColor Alpha="255" Red="0" Green="0" Blue="0" />
          <BackColor Alpha="0" Red="255" Green="255" Blue="255" />
          <LinkedObjectName />
          <Rotation>Rotation0</Rotation>
          <IsMirrored>False</IsMirrored>
          <IsVariable>False</IsVariable>
          <GroupID>-1</GroupID>
          <IsOutlined>False</IsOutlined>
          <HorizontalAlignment>Left</HorizontalAlignment>
          <VerticalAlignment>Middle</VerticalAlignment>
          <TextFitMode>ShrinkToFit</TextFitMode>
          <UseFullFontHeightForHeadline>False</UseFullFontHeightForHeadline>
          <StyledText><Element><String> </String><Attributes><Font Family="Arial" Size="${szContador}" Bold="True" Italic="False" Underline="False" Strikeout="False" /><ForeColor Alpha="255" Red="0" Green="0" Blue="0" /></Attributes></Element></StyledText>
      </TextObject>
      <Bounds X="300" Y="2430" Width="2000" Height="400" />
  </ObjectInfo>
  <ObjectInfo>
      <TextObject>
          <Name>LINEA3</Name>
          <ForeColor Alpha="255" Red="0" Green="0" Blue="0" />
          <BackColor Alpha="0" Red="255" Green="255" Blue="255" />
          <LinkedObjectName />
          <Rotation>Rotation0</Rotation>
          <IsMirrored>False</IsMirrored>
          <IsVariable>False</IsVariable>
          <GroupID>-1</GroupID>
          <IsOutlined>False</IsOutlined>
          <HorizontalAlignment>Right</HorizontalAlignment>
          <VerticalAlignment>Middle</VerticalAlignment>
          <TextFitMode>None</TextFitMode>
          <UseFullFontHeightForHeadline>False</UseFullFontHeightForHeadline>
          <StyledText><Element><String>📞 7915961197  7713923110\nAv. Hidalgo 170 Col. Centro</String><Attributes><Font Family="Arial" Size="7" Bold="False" Italic="False" Underline="False" Strikeout="False" /><ForeColor Alpha="255" Red="0" Green="0" Blue="0" /></Attributes></Element></StyledText>
      </TextObject>
      <Bounds X="2400" Y="2430" Width="3000" Height="250" />
  </ObjectInfo>
  <ObjectInfo>
      <TextObject>
          <Name>LINEA4</Name>
          <ForeColor Alpha="255" Red="0" Green="0" Blue="0" />
          <BackColor Alpha="0" Red="255" Green="255" Blue="255" />
          <LinkedObjectName />
          <Rotation>Rotation0</Rotation>
          <IsMirrored>False</IsMirrored>
          <IsVariable>False</IsVariable>
          <GroupID>-1</GroupID>
          <IsOutlined>False</IsOutlined>
          <HorizontalAlignment>Right</HorizontalAlignment>
          <VerticalAlignment>Middle</VerticalAlignment>
          <TextFitMode>ShrinkToFit</TextFitMode>
          <UseFullFontHeightForHeadline>False</UseFullFontHeightForHeadline>
          <StyledText><Element><String> </String><Attributes><Font Family="Arial" Size="10" Bold="False" Italic="True" Underline="False" Strikeout="False" /><ForeColor Alpha="255" Red="0" Green="0" Blue="0" /></Attributes></Element></StyledText>
      </TextObject>
      <Bounds X="2400" Y="2690" Width="3000" Height="150" />
  </ObjectInfo>
</DieCutLabel>`;
}

/**
 * Dispara la impresión de etiqueta: valida móvil, luego conecta a DYMO o usa fallback.
 */
function dispararDYMO() {
  if(estacion && !estacion.lista) return alert('Espera a que se confirme la impresora de la sucursal.');
  if(estacion?.datos.host && !equipoReceptor()) return enviarAImprimirEnPC();
  if (esMovil()) {
    alert('La impresión de etiquetas está habilitada únicamente desde una computadora con DYMO Connect instalado. En el celular puedes consultar la fórmula y la vista previa.');
    return;
  }
  if (!window.etiquetaTemporal) return;
  const cantInput = document.getElementById('cantEtiquetas');
  const n = Math.max(1, Math.min(10, parseInt(cantInput?.value, 10) || 1));
  if (cantInput) cantInput.value = n;
  dispararDYMOOriginal();
}

/**
 * Espera a que cargue el framework de DYMO. Devuelve true si está disponible.
 */
async function _esperarDymo() {
  let intentos = 0;
  while (typeof dymo === 'undefined' && intentos < 50) {
    await new Promise(r => setTimeout(r, 100));
    intentos++;
  }
  return !(typeof dymo === 'undefined' || !dymo.label || !dymo.label.framework);
}

/**
 * Arma la etiqueta y la manda a la DYMO. Lanza un error si no se puede.
 * No toca pantallas ni historial (lo usan la impresión local y la cola remota).
 */
async function _imprimirEnDymo(etq, cantidad, cfg) {
  const sesion=contextoSeguro();
  if (cfg === undefined) {
    await etqEsperarConfig();
    cfg = etqDisenoNuevo();
  }
  await recuperarDestino(claveSalida());
  if (sesion!==contextoSeguro()) throw Error("Cambió la cuenta o sucursal.");
  const destino=salidaImpresion();
  if(estacion?.datos.host && (!equipoReceptor() || destino!==estacion.datos.salida))
    throw Error('Comprueba la asignación de la impresora en Configuración → Impresoras.');
  if (sesion!==contextoSeguro()) throw Error("Cambió la cuenta o sucursal.");
  if (destino.startsWith('qz:')) {
    const canvas=document.createElement('canvas');
    await etqDibujar(canvas,etqDatos(etq),cfg || _etqCompletar({diseno:'A'}));
    return imprimirQZ(destino,sesion,'image',canvas.toDataURL('image/png').split(',')[1],cantidad);
  }
  if (destino===sistema) {
    if (!cfg && !confirm('La impresión del sistema usa el diseño A en lugar del XML clásico de DYMO. ¿Continuar?')) throw Error('Cancelado');
    return salidaSistema(etq,cantidad,cfg);
  }
  const nombre=destino.slice(5);
  if (cfg) return _imprimirEnDymoXml(etq,cantidad,null,cfg,nombre,sesion);
  return _imprimirEnDymoVariantes(etq,cantidad,null,nombre,sesion);
}

async function _imprimirEnDymoVariantes(etq, cantidad, disenoCfg, nombre, sesion) {
  // Cada versión del software DYMO instalada en la PC acepta una forma distinta de la etiqueta
  // (A = estándar de DYMO, B = corta, C = la original). Se prueban en orden, se recuerda la que
  // funcionó en este aparato y, si ninguna sirve, se muestran todos los errores juntos.
  const orden = ["A", "B", "C"];
  let guardada = "";
  try { guardada = localStorage.getItem("fc_dymo_xml2") || ""; } catch (err) {}
  if (orden.includes(guardada)) orden.splice(orden.indexOf(guardada), 1), orden.unshift(guardada);

  const errores = [];
  for (const variante of orden) {
    try {
      await _imprimirEnDymoXml(etq, cantidad, variante, disenoCfg, nombre, sesion);
      try { localStorage.setItem("fc_dymo_xml2", variante); } catch (err) {}
      return;
    } catch (e) {
      const msg = String((e && e.message) || e);
      // Errores que no tienen que ver con la forma de la etiqueta: no tiene caso reintentar
      if (e.sinReintento || /No hay impresoras/i.test(msg)) throw e;
      errores.push("[" + variante + "] " + msg);
    }
  }
  console.error("DYMO: ninguna variante de etiqueta funcionó", errores);
  throw new Error(errores.join("\n\n"));
}

async function _imprimirEnDymoXml(etq, cantidad, variante, disenoCfg, nombre, sesion) {
  let labelXml = disenoCfg ? await etqGenerarXml(etq, disenoCfg) : generarDymoXml(etq);
  const tagOriginal = "<UseFullFontHeightForHeadline>False</UseFullFontHeightForHeadline>";
  if (variante === "A") {
    labelXml = labelXml.split(tagOriginal).join("<UseFullFontHeight>True</UseFullFontHeight><Verticalized>False</Verticalized>");
  } else if (variante === "B") {
    labelXml = labelXml.split(tagOriginal).join("<UseFullFontHeight>True</UseFullFontHeight>");
  }
  const label = dymo.label.framework.openLabelXml(labelXml);

  const setTextIfExists = (nombreObjeto, texto) => {
    try {
      const names = label.getObjectNames();
      let found = false;
      for (let i = 0; i < names.length; i++) {
        if (names[i] === nombreObjeto) { found = true; break; }
      }
      if (found) label.setObjectText(nombreObjeto, texto || "");
    } catch (err) {
      console.warn(`No se pudo asignar texto a "${nombreObjeto}":`, err);
    }
  };

  setTextIfExists("PRODUCTO", etq.producto);
  setTextIfExists("TAMANO", "TAMAÑO: " + etq.tamano);
  setTextIfExists("BASE", "BASE: " + etq.base);
  setTextIfExists("FECHA", etq.fecha);
  setTextIfExists("FORMULA", etq.imprimirFormula ? etq.formula : "");
  setTextIfExists("CONTADOR", etq.contador);

  const obsPartes = [];
  if (etq.imprimirCliente && etq.cliente) {
    obsPartes.push("CLI: " + etq.cliente);
  }
  if (etq.comentarios) {
    obsPartes.push(etq.comentarios);
  }
  const textoObsDymo = obsPartes.join(" | ");

  if (etq.esEmerald) {
    setTextIfExists("COLOR", etq.codigo + " (EMERALD) → " + etq.codigoSnap + " " + etqNombreImpreso(etq.nombreSnap));
    setTextIfExists("COMENTARIOS", "PEDIDO: " + etqNombreImpreso(etq.nombre) + (textoObsDymo ? " | " + textoObsDymo : ""));
  } else {
    setTextIfExists("COLOR", etq.codigo + " " + etqNombreImpreso(etq.nombre));
    setTextIfExists("COMENTARIOS", textoObsDymo ? 'Obs: ' + textoObsDymo : "");
  }

  if (sesion!==contextoSeguro()) throw Error("No hay impresoras de esta sesión.");
  const params = dymo.label.framework.createLabelWriterPrintParamsXml({ copies: cantidad });
  try { await label.print(nombre, params); }
  catch(e) { throw Object.assign(new Error(e.message || String(e)),{sinReintento:true}); }
}

/**
 * Rutina nativa de conexión con DYMO Label Framework.
 */
async function dispararDYMOOriginal() {
  if (!window.etiquetaTemporal) return;

  const cantidad = parseInt(document.getElementById("cantEtiquetas")?.value, 10) || 1;
  window.etiquetaTemporal.copias = cantidad;
  window.etiquetaTemporal.cantidad = cantidad;

  const botonImprimir = document.querySelector('#modalEtiqueta .btn.exito');
  if (botonImprimir) {
    botonImprimir.disabled = true;
    botonImprimir.textContent = "⏳ Preparando impresión...";
  }

  const etiqueta=window.etiquetaTemporal;
  try {
    await _imprimirEnDymo(etiqueta, cantidad);
    if (window.etiquetaTemporal!==etiqueta) return;
    if (!window.etiquetaTemporal.esReimpresion) {
      if (window.etiquetaTemporal.tipo === "ajuste") {
        if (typeof guardarAjusteEnHistorial === 'function') guardarAjusteEnHistorial(window.etiquetaTemporal);
      } else {
        insertarTicketUnico(window.etiquetaTemporal);
        guardarEnStorage("fc_hist_prep", window.HISTORIAL_PREP);
      }
    }

    if (typeof aplicarFiltrosHistorial === 'function') aplicarFiltrosHistorial();
    if (typeof limpiarProductoTrasPreparar === 'function') limpiarProductoTrasPreparar();
    cerrarModalEtiqueta();
    if (typeof mostrarToast === 'function') mostrarToast(`✅ ${cantidad} etiqueta(s) enviada(s)`);

  } catch (e) {
    alert(e.message);
  } finally {
    if (botonImprimir) {
      botonImprimir.disabled = false;
      botonImprimir.textContent = "🖨️ Imprimir (PC)";
    }
  }
}

/**
 * Fallback a ventana de impresión estándar del navegador.
 */
async function usarImpresionNormal() {
  cambiarCantEtiquetas(0);
  window.etiquetaTemporal.cantidad = window.etiquetaTemporal.copias = Number(document.getElementById("cantEtiquetas").value);
  try {
    await etqVistaImpresion(window.etiquetaTemporal);
  } catch (e) {
    alert("No se pudo preparar el diseño elegido: " + e.message);
    return;
  }
  if (!window.etiquetaTemporal.esReimpresion) {
    if (window.etiquetaTemporal.tipo === "ajuste") {
      if (typeof guardarAjusteEnHistorial === 'function') guardarAjusteEnHistorial(window.etiquetaTemporal);
    } else {
      insertarTicketUnico(window.etiquetaTemporal);
      guardarEnStorage("fc_hist_prep", window.HISTORIAL_PREP);
    }
  }
  if (typeof aplicarFiltrosHistorial === 'function') aplicarFiltrosHistorial();
  setTimeout(() => {
    window.print();
    if (typeof limpiarProductoTrasPreparar === 'function') limpiarProductoTrasPreparar();
    cerrarModalEtiqueta();
  }, 250);
}


function cerrarModalEtiqueta() {
  const modal = document.getElementById("modalEtiqueta");
  if (modal) modal.style.display = "none";
  // La cantidad de etiquetas siempre vuelve a 1 para el siguiente color
  const cant = document.getElementById("cantEtiquetas");
  if (cant) cant.value = 1;
  if (typeof reiniciarEstadoEnvioPC === "function") reiniciarEstadoEnvioPC();
}

function reimprimirDesdeHistorial(index, nueva = null) {
  const h = window.HISTORIAL_PREP[index];
  if (!h) return;

  window.etiquetaTemporal = {
    contador: h.contador,
    fecha: h.fecha,
    codigo: h.codigo,
    nombre: h.nombre,
    producto: h.producto,
    base: h.base,
    tamano: h.tamano,
    comentarios: h.comentarios || "",
    formula: h.formula || "",
    tipo: h.tipo || "preparacion",
    marca: h.marca || "SHERWIN WILLIAMS",
    cantidad: 1,
    esReimpresion: true,
    usuario: h.usuario || "",
    cliente: h.cliente || "",
    imprimirCliente: !!h.cliente && h.imprimirCliente !== false,
    imprimirFormula: h.imprimirFormula !== false,
    esEmerald: h.esEmerald || false,
    codigoSnap: h.codigoSnap || null,
    nombreSnap: h.nombreSnap || null,
    ...nueva
  };

  const elProd = document.getElementById("lblProducto");
  const elFecha = document.getElementById("lblFecha");
  const elCodigo = document.getElementById("lblCodigoColor");
  const elObs = document.getElementById("lblComentarios");
  const elCont = document.getElementById("lblContador");
  const elFormula = document.getElementById("lblFormula");

  if (elProd) elProd.textContent = window.etiquetaTemporal.producto;
  if (elFecha) elFecha.textContent = window.etiquetaTemporal.fecha;
  if (elCont) elCont.textContent = window.etiquetaTemporal.contador;

  const obsPartes = [];
  if (window.etiquetaTemporal.imprimirCliente && window.etiquetaTemporal.cliente) obsPartes.push("CLI: " + window.etiquetaTemporal.cliente);
  if (window.etiquetaTemporal.comentarios) obsPartes.push(window.etiquetaTemporal.comentarios);
  const textoObsReimp = obsPartes.join(" | ");

  if (window.etiquetaTemporal.esEmerald) {
    if (elCodigo) elCodigo.textContent = window.etiquetaTemporal.codigo + " (EMERALD) → " + window.etiquetaTemporal.codigoSnap + " " + (window.etiquetaTemporal.nombreSnap || "").toUpperCase();
    if (elObs) elObs.textContent = "EMERALD: " + window.etiquetaTemporal.nombre + (textoObsReimp ? " | " + textoObsReimp : "");
  } else {
    if (elCodigo) elCodigo.textContent = window.etiquetaTemporal.codigo + " " + (window.etiquetaTemporal.nombre || "").toUpperCase();
    if (elObs) elObs.textContent = textoObsReimp ? "Obs: " + textoObsReimp : "";
  }

  if (elFormula) {
    if (window.etiquetaTemporal.imprimirFormula && window.etiquetaTemporal.formula) {
      elFormula.textContent = window.etiquetaTemporal.formula;
      elFormula.style.display = "block";
    } else {
      elFormula.style.display = "none";
    }
  }

  const cantInput = document.getElementById("cantEtiquetas");
  if (cantInput) cantInput.value = 1;
  etqAbrirVista();
}

/* ==================== CONFIGURACIÓN DE PLANTILLA Y LOGO ==================== */

function guardarLogo(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = function(e) {
    localStorage.setItem("fc_logo_base64", e.target.result);
    alert("✅ Logo guardado correctamente.");
  };
  reader.readAsDataURL(file);
}

function borrarLogo() {
  if (confirm("¿Quitar el logo personalizado?")) {
    localStorage.removeItem("fc_logo_base64");
    const inLogo = document.getElementById("inputLogo");
    if (inLogo) inLogo.value = "";
    alert("Logo eliminado.");
  }
}

function guardarTamanos() {
  localStorage.setItem("fc_size_contador", document.getElementById("sizeContador")?.value || "10");
  localStorage.setItem("fc_size_producto", document.getElementById("sizeProducto")?.value || "16");
  localStorage.setItem("fc_size_color", document.getElementById("sizeColor")?.value || "13");
  if (typeof mostrarToast === 'function') mostrarToast("Tamaños guardados");
}

function guardarTemplate(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = function(e) {
    localStorage.setItem("fc_custom_template", e.target.result);
    alert("✅ Plantilla guardada. Se usará con el diseño Actual. Los diseños A, B, C y D tienen prioridad.");
  };
  reader.readAsText(file);
}

function borrarTemplate() {
  if (confirm("¿Restaurar la plantilla original del sistema? Se perderá la plantilla personalizada.")) {
    localStorage.removeItem("fc_custom_template");
    const inTpl = document.getElementById("inputTemplate");
    if (inTpl) inTpl.value = "";
    alert("Plantilla original restaurada.");
  }
}


/* Botones − / + de la cantidad de etiquetas (1 a 10). delta 0 = solo corrige el valor (campo vacío → 1) */
function cambiarCantEtiquetas(delta) {
  const el = document.getElementById("cantEtiquetas");
  if (!el) return;
  const actual = parseInt(el.value, 10) || 1;
  el.value = Math.max(1, Math.min(10, actual + (delta || 0)));
}
