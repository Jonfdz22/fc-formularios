# Ajustes de FC Formularios 1.37

## Antes de activar la versión

Comparar las reglas publicadas de Firestore con `docs/firestore.rules`. Conservar cualquier regla adicional de producción. Probar las reglas en un proyecto de prueba o emulador y publicar las reglas compatibles antes de actualizar las PC y celulares. Las versiones anteriores de empleados pueden mostrar un aviso al consultar el directorio completo. No se requiere migrar las etiquetas existentes.

- Una cuenta activa solo lee y escribe su documento de apariencia en `preferencias/{uid}`. La PC de tienda usa su propia cuenta, incluso al cambiar de operador por PIN. Las seis combinaciones se eligen en Configuración → Mis preferencias. El botón Tema fija claro u oscuro. Para volver al modo automático, elegir Automático.
- Usuarios y Permisos permite asignar independientemente etiquetas, impresora y reportes. Los tres permisos juntos corresponden al encargado. La antigua autorización de Configuración conserva el acceso al gestor del catálogo. Los ajustes personales están disponibles para toda cuenta activa.
- Reservar los permisos de gestión para cuentas individuales. Si se conceden a una PC compartida, cualquier persona con esa sesión puede usarlos. El margen de impresión se guarda en el navegador de esa PC.
- En etiquetas se conserva la prioridad de la sucursal sobre la general. El administrador gestiona ambas. El encargado solo puede modificar o quitar la de su tienda. Los diseños A–D admiten logo reducido. El diseño Actual conserva la plantilla local.
- Las reglas limitan la escritura de la configuración compartida y el acceso a perfiles. El documento general se sigue leyendo completo para imprimir. Los permisos de reportes y exportación controlan acciones de la aplicación. Quien ya tiene lectura del historial de tienda conserva esos datos. La PC de tienda necesita el directorio para identificar operadores.

## Respaldo con Drive para escritorio

1. Desde la PC, comprobar que Drive para escritorio esté sincronizando una carpeta privada. En Chrome o Edge entrar con cuenta administradora y seleccionar la sucursal correcta. Esperar que termine la carga.
2. En Configuración → Datos → Respaldo elegir Vincular carpeta y autorizar escritura. Vincular de nuevo si se usaba una versión anterior. La asociación se guarda por navegador, administrador y sucursal.
3. Pulsar Guardar respaldo en Drive ahora. El programa genera un JSON, lo vuelve a leer y compara su contenido. Verificar en Drive que el archivo aparezca sincronizado. El navegador no puede garantizar la subida.
4. Para revisar el contenido sin reemplazar datos, usar Restaurar un respaldo y revisar el resumen sin confirmar. Los archivos nuevos de Drive indican la sucursal de origen.

La copia es manual, contiene datos locales y puede incluir información de clientes. No copia el proyecto Firebase completo, usuarios, PIN ni fotos. No requiere credenciales OAuth en la aplicación. Si el navegador no admite carpetas, descargar el JSON y guardarlo directamente en Drive.
