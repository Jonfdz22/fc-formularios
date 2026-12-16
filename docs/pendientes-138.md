# RELMA · Revisión de mejoras al publicar 1.38

Los números identifican las propuestas del informe original. El estado describe lo que ofrece el código. Las comprobaciones en equipos de tienda se indican por separado.

## Prioridad 1 · Protección de datos

| N.º | Disponible | Pendiente |
|---|---|---|
| 01 | Estado de sincronización, pendientes en el inicio móvil moderno y sucursal visible en Historial | Detalle por registro y reintento individual |
| 02 | JSON por sucursal y copia manual en carpeta de Drive para escritorio | Automatizar, conservar versiones y probar restauración aislada |
| 03 | Eliminación de registros | Papelera con recuperación |
| 04 | Bitácora de cambios de fórmulas y seguimiento de ajustes de tinte | Registrar también eliminaciones, restauraciones y cambios de permisos |
| 06 | Caché y datos locales tras el primer acceso | Validar desconexión y reconexión en cada teléfono y PC |
| 31 | Acceso por pestaña y permisos de configuración | Separar edición, eliminación y exportación en interfaz y reglas |

## Prioridad 2 · Mostrador e impresión

| N.º | Disponible | Pendiente |
|---|---|---|
| 07 | Ajustes dentro del ticket original | Unificar con los pasos de Igualar. No se pueden confirmar operadores antiguos sin evidencia |
| 08 | Reanudar una igualación y una preparación abierta | Guardar varias mezclas independientes al cerrar la aplicación |
| 09 | Precarga desde Clientes y reimpresión | Repetir cualquier ticket como preparación nueva con folio propio |
| 10 y 11 | Ajuste manual | Corrección calculada y alertas de capacidad con límites validados por base |
| 12 | Búsqueda de color | Favoritos personales |
| 16 | Diseños, campos, alcance por sucursal y diseño global | Editor de posición libre |
| 17 | QR abre el ticket desde la cámara externa | Lector dentro de la aplicación |
| 18 y 19 | Estado de pedidos remotos y comprobación al imprimir | Bitácora de intentos e indicador de conexión DYMO |
| 20 | Varias etiquetas del mismo color | Cola de distintos colores para impresión por lote |

## Prioridad 3 · Clientes y operación

| N.º | Disponible | Pendiente |
|---|---|---|
| 14 y 21 | Captura RGB local, historial y fórmulas por cliente | Fotos vinculadas al expediente con almacenamiento y privacidad definidos |
| 22 y 23 | Contacto por WhatsApp | Obra, habitación y ficha de color para compartir |
| 25 a 27 | Consumo estimado | Inventario, mínimos y costos de mezcla con precios por sucursal |
| 32 | Reportes comparativos | Panel de actividad simultánea de sucursales |
| 35 a 37 | Buscadores por sección, avisos temporales y control de versión | Buscador universal, bandeja de avisos y novedades en la aplicación |

## Funciones ya disponibles

05 · Detección de posibles duplicados. 13 · Comparación de fórmulas. 15 · Escalado de igualaciones. 24 · Clientes frecuentes. 28 a 30 · Reportes por empleado y sucursal, Excel y PDF. 33 y 34 · Temas, orden de pestañas, inicio móvil y envío a PC.

## Comprobaciones de tienda

- Comparar las reglas activas de Firestore con las del repositorio antes de modificar permisos.
- Probar un ticket de celular a PC, dos etiquetas y una reimpresión. Comprobar el folio, el diseño de la sucursal y dos envases en total.
- Verificar que el respaldo manual llegue a Drive y restaurar una copia en un entorno aislado.
- En cada teléfono fotografiar fichas físicas de código conocido con referencias neutras. Usar tres puntos, repetir bajo la misma luz y registrar si el código esperado aparece primero o entre los cinco. No usar la misma ficha como referencia de calibración y prueba. La uniformidad no mide exactitud.
