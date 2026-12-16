# Requisitos de alojamiento

El repositorio no exige un proveedor de despliegue.
- Directorio publicado: `.`.
- Compilación o validación: `usar el procedimiento del proyecto`.
- No publicar secretos ni archivos internos.

## Cabeceras HTTP requeridas

Ruta: `/sw.js`

- `Cache-Control: no-cache, no-store, must-revalidate`
- `Service-Worker-Allowed: /`

Ruta: `/manifest.webmanifest`

- `Content-Type: application/manifest+json; charset=utf-8`
- `Cache-Control: no-cache`

Ruta: `/js/pwa-bootstrap.js`

- `Cache-Control: no-cache`

El alojamiento elegido debe aplicar y comprobar estas cabeceras antes de publicar. No se crea un despliegue nuevo.
