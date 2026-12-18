# RELMA 1.39 · Guía de operación

## Activación

1. En una PC de confianza, con cuenta administradora, comprobar el nombre de la sucursal. Abrir Configuración → Seguridad y sincronización.
2. Elegir una carpeta privada sincronizada por Drive para escritorio. Usar Chrome o Edge. Activar la casilla diaria en una PC por sucursal. La asociación depende del navegador, el administrador y la sucursal. No se guardan contraseñas de Google.
3. Mantener la aplicación abierta con esa sesión, o abrirla diariamente. Tras la primera carga de clientes, fórmulas propias e historial desde el servidor se comprueba si han pasado 24 horas. También al recuperar el foco y cada 15 minutos. Si el navegador pide renovar permisos, hacer una copia manual. No hay tarea del sistema operativo con la aplicación cerrada.
4. Revisar la fecha de verificación y confirmar la subida en Drive. Cada JSON es independiente. Controlar el espacio en Drive y eliminar versiones antiguas solo tras verificar las copias recientes. Es una copia de los datos locales, no de todo Firestore. La nube de historial descarga 30 días más lo que ya tenga el dispositivo.
5. En Usuarios, revisar los permisos de cada cuenta, incluidas las PC compartidas. La consulta se controla mediante las pestañas existentes. Editar, eliminar y exportar se habilitan por separado. Los administradores conservan el acceso. Para retirar una fórmula que también se comparte se requiere edición además de eliminación. Las altas e impresiones siguen disponibles según la pestaña. Un PIN de operador no eleva permisos.

## Alcance y recuperación

- La papelera local cubre clientes, tickets, bajas directas de fórmulas y el vaciado del historial. Solo un administrador puede restaurar en la sucursal y navegador de origen. Si la fórmula era compartida, volver a compartirla explícitamente. Reemplazar por importación y vaciar el catálogo completo requieren copia antes de continuar. No se recuperan eliminaciones anteriores a 1.39.
- La bitácora local retiene los últimos 1,000 movimientos registrados y no es un registro inmutable. No borrar los datos del navegador. El respaldo incluye el diario. Al reemplazar desde JSON se combinan las entradas recuperables de papelera, sin sobrescribir la bitácora actual. Una restauración no revierte las reglas ni recupera cuentas.
- El centro indica errores y cambios por colección, hasta doce ejemplos por tipo y posibles duplicados. Al reintentar se procesan las diferencias pendientes. Solo se envían bajas marcadas explícitamente. Un reemplazo local no borra en la nube los documentos ausentes del archivo.
- La aplicación bloquea repeticiones identificables de tickets y fórmulas y conserva el control de nombres de clientes. Dos altas diferentes sin conexión pueden identificarse como posibles duplicados. Revisar antes de eliminar. Nunca fusionar clientes por nombre sin confirmar su identidad.
- Las cifras de actividad son contadores de cambios y escrituras observadas en esta sesión. Consultar Uso en la consola de Firestore para conocer el consumo completo. El indicador no hace consultas adicionales de facturación.

## Reglas en servidor

Comparar docs/firestore.rules con las reglas desplegadas antes de publicar por separado. Usar primero el emulador. El cliente no puede impedir que alguien con permiso de lectura copie los datos descargados. Las pestañas y la exportación limitan acciones dentro del programa. Las reglas propuestas controlan escrituras y bajas, permiten lectura operativa de la sucursal y reservan la recuperación de bajas a administración. Revisar las cuentas de los equipos y compatibilidad con versiones anteriores.

En una copia de desarrollo con Node 22+, Java 21 y el emulador disponible, ejecutar

```sh
npm install --no-save --no-package-lock firebase-tools@14 firebase@12 @firebase/rules-unit-testing@5
npx firebase emulators:exec --only firestore --config firebase.pruebas.json --project demo-relma "node tests/reglas.mjs"
```

## Pruebas y regreso de versión

- Con Python, Playwright, Chromium y Node disponibles, ejecutar `sh scripts/verificar.sh`. Activar el control local en cada clon con `git config --local core.hooksPath .githooks`. El hook revisa el commit exacto antes de enviarlo a main o pruebas. No protege cambios hechos directamente en GitHub. La prueba del emulador es independiente.
- Crear un laboratorio con `python3 scripts/laboratorio.py /tmp/relma-pruebas` en una ruta nueva. Servir con `python3 -m http.server 8913 --bind 127.0.0.1 --directory /tmp/relma-pruebas`. Abrir http://127.0.0.1:8913 en otro perfil de navegador. Usar exclusivamente datos ficticios y una carpeta de ensayo. No alojarlo bajo el mismo origen de producción.
- Para recuperar 1.38 r1, realizar una copia verificada y usar un clon limpio de la rama actual. Ejecutar `python3 scripts/retroceder.py 3b4ae55`. Prepara una rama con los archivos anteriores, una revisión detectable por las PC y pruebas de la versión elegida. Revisar cambios antes de confirmar y publicar, sin forzar la rama. No modifica Firebase ni elimina datos del navegador. La versión antigua no presenta la papelera y sus controles de permisos difieren. Verificar compatibilidad con reglas actuales en un entorno de prueba.
