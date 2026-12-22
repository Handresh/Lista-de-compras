# Lista de compras

Aplicación web progresiva para organizar compras. Usa **Nueva lista** para crear listas con nombre. Cada una tiene sus propios productos pendientes, comprados e historial por fecha. Puedes devolver un producto a pendientes o archivar los comprados para despejar la lista activa.

La lista y el historial se guardan en el navegador o dispositivo que usas. La aplicación funciona sin conexión una vez que el navegador termina de guardar los archivos de la primera visita.

## Ejecutar localmente

Con Python 3, ejecuta `python -m http.server 8000` desde la carpeta del proyecto y abre [localhost:8000](http://localhost:8000/).

Para instalarla, usa **Instalar app** cuando aparezca o la opción de instalación del navegador. En Safari para iPhone, usa **Compartir → Añadir a pantalla de inicio**.

## Publicar en GitHub Pages

En **Settings → Pages**, selecciona **Deploy from a branch**, la rama **main** y la carpeta **/(root)**. El sitio se sirve directamente desde este repositorio sin un paso de compilación.

Al cambiar un archivo precargado, incrementa la versión de la caché en `sw.js` para que el navegador descargue el conjunto actualizado.
