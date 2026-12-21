# Activación de RELMA 1.41

## Favoritos y mezclas pausadas

1. En Firebase Console, abre Firestore Database → Reglas. Guarda una copia de las reglas actuales. Compara con [firestore.rules](firestore.rules) y añade el bloque de trabajos dentro de documents. Requiere la función escribeSuc del mismo archivo. Conserva las demás reglas de producción.
2. En el simulador, comprueba que una cuenta activa puede leer y escribir su documento en usuarios/UID/trabajos/SUCURSAL y que otra cuenta no puede leerlo. Revisa si existen permisos generales que concedan acceso adicional. Publica el cambio.
3. En una misma cuenta y sucursal, marca un favorito y pausa una mezcla en la PC. Abre Configuración → Mis preferencias → Sincronizar favoritos y pausas. Repite en el teléfono y comprueba ambas listas. Retoma la pausa en un solo dispositivo. No se sincroniza la mezcla activa.
4. Las cuentas compartidas comparten ambas listas. No se suben fotos. Los datos locales existentes se combinan la primera vez. Si falla la conexión, vuelve a sincronizar al recuperar la red. El límite de la aplicación es 850 000 bytes por documento. Se lee un documento al iniciar, volver al primer plano, recuperar conexión, modificar listas o solicitar sincronización. Solo se escribe cuando cambia el contenido. Las transacciones pueden reintentarse.

## Copia manual directa en Drive

1. En Google Cloud selecciona el proyecto de la tienda y habilita Google Drive API. En Google Auth Platform configura la pantalla de consentimiento y el alcance drive.file. Añade a los administradores como usuarios de prueba si la aplicación está en pruebas.
2. Crea un cliente OAuth de tipo Aplicación web. Registra el origen JavaScript exacto del sitio. Para GitHub Pages usa https://jonfdz22.github.io sin ruta si es donde está la app. Para otro dominio usa el origen correspondiente.
3. Entra como administrador en Configuración → Seguridad y sincronización. Pega solo el ID público que termina en .apps.googleusercontent.com. Se conserva en este navegador por cuenta y sucursal. Nunca pegues un secreto.
4. Pulsa Conectar y respaldar. Cuando Google esté listo, pulsa otra vez y autoriza la cuenta privada correcta. Cada copia genera un JSON nuevo en Mi unidad. Se vuelve a descargar y se compara antes de confirmar. El token no se guarda en disco por la aplicación.
5. Verifica el archivo en Drive. Contiene datos sensibles de la copia local de la sucursal, no una exportación completa de Firebase. No incluye las listas personales. Para copias diarias sigue usando [Drive para escritorio](seguridad-139.md). Controla el espacio disponible.

## Verificación de color

Fotografía la pintura seca, el blanco, el gris neutro y una referencia independiente bajo la misma luz difusa, sin flash. En Buscar RGB marca el blanco y después el gris. Usa 128 para la tarjeta de la app o el valor sRGB conocido del gris de tu tarjeta (80 a 180). Si cambias el valor, vuelve a marcar el gris. No introduzcas porcentajes de reflectancia.

Escribe un código SW con RGB conocido o un valor como #A89878 de la referencia independiente. Pulsa Comprobar calibración y toca esa referencia. El primer ΔE00 mide el error original y el segundo el corregido. Si empeora, repite la foto o quita la corrección. Mide la pintura en tres puntos uniformes. La cámara y la impresión de la tarjeta afectan el resultado. Confirma el color físicamente.

## Activación asistida desde Google Cloud Shell

[Abre el repositorio en Cloud Shell](https://shell.cloud.google.com/cloudshell/editor?cloudshell_git_repo=https%3A%2F%2Fgithub.com%2FJonfdz22%2Ffc-formularios&project=fc-formularios-relma) con una cuenta administradora del proyecto. En la terminal, desde la raíz del repositorio, ejecuta lo siguiente.

```sh
python3 scripts/activar-141.py
```

El asistente consulta las reglas de producción, guarda una copia en la carpeta personal de Cloud Shell y muestra las líneas que añadiría. Si detecta un formato inesperado o fallan las pruebas del emulador, se detiene. Para aplicar el cambio revisado, escribe PUBLICAR al solicitártelo. Si las reglas activas son más antiguas y fallan las pruebas de permisos, revisa las diferencias antes de seguir. Conserva el archivo de respaldo.

Para habilitar Google Drive API escribe DRIVE cuando se solicite. El registro del cliente OAuth web y la selección de la cuenta de Drive requieren la intervención del administrador. Sigue la sección de Drive de esta guía.

Para probar únicamente las reglas del repositorio sin acceder a producción, usa Node 22, Java 21 y `bash scripts/probar-reglas.sh`. Las pruebas usan un proyecto ficticio.
