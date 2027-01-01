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

## Preview de HecAgus OS

Construir `npm ci && npm run build:preview`. Publicar **únicamente** el directorio `dist-preview/` en un origen separado, nunca sobre el dominio productivo. El archivo de configuración Firebase se reemplaza en la copia por un módulo deshabilitado y sin identificadores; mostrar banner y manifest Preview. Las cabeceras `_headers` restringen conexión externa y evitan indexación. No subir la carpeta del repositorio ni datos personales.

El runtime OCR requiere los cuatro artefactos fijados y verificados por SHA-256 con `scripts/build-ocr.sh`; forman parte indispensable del shell offline. Para una futura publicación aprobada, generar estos assets y verificar todas las cabeceras con el proveedor. El proyecto no cambia ningún proveedor ni plan de pago.

**Reversión:** antes de la aprobación final, simplemente descartar el candidato sin afectar producción. Si se autoriza una publicación futura, conservar el despliegue previo, exportar respaldos de la versión actual y probar ida/vuelta de versiones con datos sintéticos. Ante regresión, restaurar el despliegue anterior, invalidar la caché de shell según su versión y comprobar acceso/guardado/avisos. No restaurar bases sobre datos más nuevos automáticamente ni resetear registros.
