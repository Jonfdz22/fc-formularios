# Respaldos de FC Formularios 1.45

## Si vienes de 1.44

1. En [Firestore → Reglas](https://console.firebase.google.com/project/fc-formularios-relma/firestore/rules) conserva una copia de las reglas actuales. Compara con [las reglas 1.45](firestore.rules), integra los cambios de config y respaldosSucursal conservando cualquier personalización y publica. GitHub Pages no despliega reglas. Comprueba que ningún otro permiso general amplíe el acceso.
2. En el mismo proyecto privado de Apps Script sustituye Código.gs desde Configuración → Seguridad y sincronización → Activar el servicio central una sola vez. Guarda y ejecuta instalar. Reutiliza el horario existente. Si nunca lo configuraste, sigue la sección de activación.
3. Con una cuenta de tienda activa abre Configuración → Respaldos de mi sucursal. Se muestran las fechas y tamaños de hasta 14 copias automáticas y las fechas manuales disponibles. Las cuentas con acceso de consulta a otras tiendas solo ven su propio índice. Una PC con permisos de administrador conserva acceso de administrador.
4. Para recuperar registros como administrador selecciona la sucursal, abre Configuración → Seguridad y sincronización → Restaurar respaldo → Desde Google Drive y elige la cuenta propietaria. Si aparece Google listo vuelve a pulsar. Se consultan las copias automáticas del índice y hasta 50 archivos JSON recientes de la carpeta visibles con drive.file. Elige Revisar copia. Para archivos sincronizados por Drive de escritorio usa Desde este equipo. No compartas las carpetas ni el correo de administración.

Cada ejecución añade una escritura de metadatos por tienda. Abrir o actualizar la lista consulta un documento y las reglas pueden requerir lecturas de perfil. Mantén el plan Spark, vigila las cuotas y el espacio disponible en Drive. El servicio no compra almacenamiento.

## Activación única por Jonathan

1. Usa la cuenta de Google administradora de Firebase, desde tu PC personal. En FC Formularios abre **Configuración → Seguridad y sincronización → Activar el servicio central una sola vez**.
2. Crea un [proyecto de Apps Script](https://script.google.com/home/projects/create) privado en Mi unidad. No lo compartas, ni lo implementes como web. En configuración del proyecto activa mostrar el manifiesto y cambia el proyecto de Google Cloud al número **710047841215** (fc-formularios-relma). Deben estar habilitadas Google Drive API y Cloud Firestore API. Si OAuth está en pruebas, incluye tu correo como usuario de prueba. En ese modo Google puede pedir autorización nuevamente a los siete días.
3. En el editor reemplaza todo el contenido de appsscript.json y Código.gs usando los dos botones de copia de FC Formularios. Guarda. Revisa el código antes de autorizar. Se ejecuta con los permisos de tu cuenta sobre Firestore mediante IAM, que pueden incluir escritura en toda la base. Lee las colecciones indicadas abajo y escribe únicamente config/respaldoCentral. Usa drive.file para gestionar archivos creados por la aplicación, solicitudes HTTPS a Google y un temporizador.
4. Elige **instalar → Ejecutar**, autoriza y revisa el registro de ejecución. Si falla, revisa permisos y APIs en ese mismo proyecto. Conserva el proyecto original, pues su identificador privado evita que otra instalación cambie el índice.
5. Pulsa **Consultar respaldos**. Comprueba fecha y estado de cada sucursal y descarga una copia de prueba para verificarla sin recuperar registros. Al día siguiente confirma que la fecha avanzó. El horario es entre las 2 y 3 de la mañana de Ciudad de México. Para pausar ejecuta **detener**. Para reanudar usa **instalar**.

## Qué queda guardado

- Cada carpeta privada usa el identificador estable de sucursal, por ejemplo `fc-formularios/suc-shagun`. Puede crearse otra carpeta del mismo nombre si una anterior pertenece a otra aplicación. No compartas la carpeta. El índice contiene fechas, identificadores de archivos, tamaños, huellas y estado. Aplica las reglas 1.45 para restringir el índice completo a los administradores. Descargar requiere permiso de Drive.
- Incluye clientes, fórmulas propias, catálogo agregado e historial que sigan en Firestore. Excluye registros marcados como borrados, credenciales y datos pendientes o exclusivos de cada equipo. Conserva una copia local para el historial antiguo que ya salió de la nube.
- La carpeta general guarda el catálogo sincronizado, equivalencias, fórmulas compartidas, etiquetas y sucursales para recuperación técnica.
- El panel presenta hasta 14 copias verificadas por grupo. Revisa el espacio de Drive y archiva o elimina manualmente versiones antiguas fuera de ese conjunto. El servicio nunca las borra. Un aviso indica errores o más de 36 horas sin copia reciente.

## Recuperación

Como administrador cambia a la sucursal correcta y espera la sincronización. Consulta respaldos, selecciona fecha, descarga el archivo privado y selecciónalo sin descomprimir. Se validan tamaño, SHA-256, sucursal y fecha. Elige hasta 100 registros ausentes, descarga la copia preventiva y confirma. Se conservan los documentos activos de Firebase con el mismo identificador. Es posible recuperar bajas. Las fórmulas propias se recuperan privadas. El historial antiguo podría quedar fuera de la ventana local de 30 días. No se reemplaza una sucursal completa.

## Costos y alternativas

Mantén Firebase en Spark y no habilites facturación. Las cuotas se comparten con la actividad de las sucursales. El servicio estima un máximo de 5,000 lecturas diarias propias, prioriza copias más antiguas y limita cada archivo a 4.5 MB comprimido y 18 millones de caracteres antes de comprimir. Si una colección supera el presupuesto puede quedar sin copia indefinidamente. Revisa también Ejecuciones en Apps Script si no avanza el índice.

El respaldo de navegador requiere una sesión o PC abierta. GitHub Actions requeriría gestionar acceso externo a datos privados. La exportación administrada de Firestore requiere facturación. Apps Script permite mantener la autorización bajo la cuenta de Google del administrador con los equipos apagados. Las impresoras siguen necesitando la PC encendida.

[Cuotas de Apps Script](https://developers.google.com/apps-script/guides/services/quotas) · [Cuotas de Firestore](https://firebase.google.com/docs/firestore/quotas) · [Exportación administrada](https://firebase.google.com/docs/firestore/manage-data/export-import)
