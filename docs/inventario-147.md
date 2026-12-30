# FC Formularios 1.47

## Activación

1. Conserva una copia de las reglas instaladas en Firebase. Compara con [las reglas de esta versión](firestore.rules) y publica los cambios en Firestore → Reglas. El administrador ya puede gestionar los documentos de configuración. Las reglas nuevas habilitan los traspasos y los permisos delegados.
2. En el proyecto privado de Apps Script existente, actualiza Código.gs con [el archivo central](../central/Codigo.js). Guarda y ejecuta respaldar una vez con la misma cuenta. Mantén el activador diario que ya existe. No hace falta desplegar una aplicación web. Comprueba la ejecución y consulta la fecha en Seguridad y sincronización.
3. En cada sucursal abre Inventario como administrador. Registra el conteo de cada tinta a una hora en que la sucursal no esté preparando. Suma cajas, piezas adicionales y los mililitros en envases abiertos y depósito. Si no queda tinta captura cero. Define límites en mL con máximo superior al mínimo.
4. Captura el precio por envase en MXN. Una tarifa local prevalece sobre la global hasta que dejes vacío el precio local. Las tarifas aplican a partir de su captura. Un ticket sin precio vigente queda pendiente. Los costos excluyen base y mano de obra.
5. En Usuarios puedes conceder gestión de existencias de la propia sucursal. El acceso a precios y traspasos corresponde al administrador. Exportar requiere también permiso de exportación. Para recuperar registros faltantes desde un archivo de confianza existe un permiso separado.

## Operación

El saldo se calcula al consultar la pestaña o pulsar Actualizar existencias. Incluye el conteo, entradas, salidas, mermas y traspasos, menos preparaciones y ajustes registrados desde el conteo. Si se elimina o corrige un ticket, el saldo cambia. Comprueba la sincronización de los equipos antes de hacer pedidos. Se conservan los últimos 500 movimientos manuales por tienda.

- Sahagún usa 1/64 en Blend-A-Color y 1/32 en las máquinas industriales. Las demás tiendas empiezan en 1/32. Se puede cambiar la división al preparar.
- Agua y solvente comparten Blend-A-Color. Industrial corresponde a Maxitoner y tiene inventario separado, sin sugerencias de compra. Para Accurate da de alta códigos y nombres en Sahagún y elige Industrial · Accurate. Los códigos sin identificar quedan pendientes de revisión.
- La conversión de dosificación existente usa 964 mL por 32 onzas de máquina. Las piezas comerciales cuentan como 946 o 3780 mL. El nivel opcional del depósito solo estima el consumo desde la última actualización de nivel. Una recarga no cambia la existencia total.
- Los pedidos redondean a cajas de 6 o 2 piezas según presentación. El promedio usa 30 días, incluidos los días sin datos. El botón de sugerencias propone límites de 10 y 30 días. Con pocos días registrados conviene definirlos manualmente.
- Para enviar un traspaso, confirma primero el conteo inicial en destino. En origen elige una tinta Blend-A-Color y el destino. Verifica las piezas cerradas. Se descuentan al enviar. En destino confirma las piezas recibidas. El saldo pendiente solo se cancela en origen cuando regresa el producto. Antes de contar físicamente mercancía recién llegada confirma la recepción para evitar duplicarla.
- Las lecturas adicionales del historial se limitan a 1001 documentos por consulta fuera de la ventana local. Si se supera el límite se ocultan los saldos calculados hasta actualizar los conteos. La comparación entre tiendas consume lecturas de Firestore. No se habilitan servicios de pago.

## Recuperación y conservación

El respaldo central por sucursal incluye inventario. El administrador puede recuperarlo si falta el documento completo, desde la copia central verificada. Comprueba después traspasos y conteos. Las tarifas y los traspasos se incluyen en la copia general para revisión manual. Las copias locales anteriores no incluyen estos datos.

La limpieza es opcional. Ejecuta activarLimpieza una sola vez en Apps Script para enviar a la papelera copias privadas marcadas por esta versión de más de 30 días tras una ejecución completa. Se conservan las 14 más recientes y las referenciadas en el índice. Las antiguas sin marca no se tocan. Ejecuta desactivarLimpieza para detenerla.

En el historial de cambios de una fórmula se pueden abrir hasta cinco versiones nuevas como copias independientes. Los cambios antiguos sin instantánea conservan su descripción.
