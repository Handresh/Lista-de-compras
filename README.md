# Lista de compras

Aplicación web progresiva para organizar compras con soporte sin conexión y tema claro/oscuro.

- **Múltiples listas:** crea, renombra y elimina listas desde el selector superior.
- **Productos:** agrega nombre, cantidad/unidad y categoría opcionales; edita cualquier producto, márcalo como comprado o elimínalo desde **Por comprar**, **Comprados** o **Historial**.
- **Historial y deshacer:** consulta compras por fecha, archiva comprados, borra archivados y deshaz cambios (marcar/desmarcar, eliminar, archivar, importar y eliminar listas).
- **Respaldo y recuperación:** exporta o importa tus listas en JSON desde el botón de respaldo y restablece datos dañados si el almacenamiento se corrompe.

Los datos se guardan en el navegador o dispositivo que usas.

## Ejecutar localmente

Con Python 3, ejecuta `python -m http.server 8000` desde la carpeta del proyecto y abre [localhost:8000](http://localhost:8000/).

Para instalarla, usa **Instalar app** cuando aparezca o la opción de instalación del navegador. En Safari para iPhone, usa **Compartir → Añadir a pantalla de inicio**.

## Pruebas

Con Node.js 20+, ejecuta `npm test` (usa `node --test`, sin dependencias).

## Publicar en GitHub Pages

En **Settings → Pages**, selecciona **Deploy from a branch**, la rama **main** y la carpeta **/(root)**. El sitio se sirve directamente desde este repositorio sin un paso de compilación.

Al cambiar un archivo precargado, incrementa la versión de la caché en `sw.js` para que el navegador descargue el conjunto actualizado.
