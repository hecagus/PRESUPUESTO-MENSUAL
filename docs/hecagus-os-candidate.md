# HecAgus OS v3.2.0 — candidato de desarrollo
Issue #47 · base PR #46, `a6369719efe11507991f80b73fff582c72377480` + `052fdbb2f688227e368c58c746ec44a2bcc34d7f` (Firebase Preview).

El responsable de desarrollo comprueba, no aprueba. **No GO para producción sin auditoría externa favorable, piloto físico/real y VoBo explícito sobre el SHA exacto.** Sólo datos sintéticos en repositorio, pruebas y Preview. Sin servicios nuevos de pago.

## Matriz de aceptación
| # | Estado técnico / evidencia reproducible | Límite |
|---|---|---|
| 01 | PR #46 preservado; repetir Rumbo, Tests y emulador en candidato. | CI final en PR. |
| 02 | Hoy conectado a estado canónico, estudio/ejercicio, duración, posponer, omitir; turno existente consultado, sin movimiento añadido; recarga offline, restauración, conflictos por ocurrencia y prueba de dos usuarios/interrupción. | La prueba cliente de cambio de usuario usa SDK simulado; reglas reales en emulador demo-. |
| 03 | PWA: permiso explícito, deduplicación por ámbito y clave, cancelación y acción rápida. APK Preview independiente `com.hecagus.os.preview`, con alarmas locales mediante plugin Capacitor. Pruebas del worker, controlador y adaptador nativo. | Recepción real en Android, permisos del SO y app cerrada pendientes. No se garantiza alarma exacta ni entrega tras forzar detención. |
| 04 | Navegación separada, ingreso/gasto/cuenta/deuda y libro único, doble envío rechazado; recuperación de shell, restauración, 320/360/412 px en Chromium. | Emulación de viewport, no teléfono físico. |
| 05 | Cuatro PNG sintéticos y OCR local de los 4; vista previa/confirmación, fecha, cuenta, fuente, dedup, protección de owner, reversión sólo si íntegro y sin dependencias; ajustes no son ingresos reales; auditoría de siete días intacta. | OCR no autentica la imagen, no infiere efectivos; turnos nocturnos/saldo histórico quedan para revisión manual. |
| 06 | Meta/hábito diario/semanal/mensual/total; reglas con vigencia, registros confirmados; falta de datos → sin sugerencia; bitácora offline de eventos técnicos sin credenciales. | No inventa registros. |
| 07 | Build Firebase Hosting Preview Spark reproducible con sincronización Firebase deshabilitada, hashes de recursos, PWA offline y copia aislada; suite local, CI, prueba móvil emulada y emulador. Contador por fechas distintas del piloto. | El piloto **requiere siete días de uso real**, no una simulación de siete días. El APK y el ensayo físico quedan por comprobar. Autenticación Firebase Hosting y canal remoto pendientes; Cloudflare reservado para Aula. |
| 08 | PR único desde base exacta, SHA/tree, matriz, evidencias, límites, documentos y plan de reversión. | El informe del desarrollador no es dictamen. |
| 09 | Pendiente auditoría de otra persona sobre SHA exacto. | No autoaprobación. |
| 10 | Pendiente autorización de Héctor y dictamen independiente favorable. | Producción intacta. |

## Reproducir
`npm ci`; `bash scripts/build-ocr.sh` (3 tarballs fijados y cuatro archivos por SHA-256); `TZ=UTC npm test`; `TZ=America/Mexico_City npm test`; `TZ=UTC node --test tests/rumbo*.test.js`; `TZ=America/Mexico_City node --test tests/rumbo*.test.js`; `npm run test:rules` (Java 21, sólo Firestore demo-hecagus-audit). `npm run build:preview` y `npx playwright install chromium`; `npm run test:browser` en servidor local con header, CSP y Service Worker reales. El test de navegador no realiza login real ni peticiones de producción. Puede dirigirse exclusivamente a un Preview verificado con `ISOLATED_PREVIEW_URL`; el test exige config deshabilitada y manifest Preview antes de abrir perfil sintético. Prueba oficial de Hosting:
`npx --no-install firebase emulators:exec --project demo-hecagus-os --config firebase.preview.json --only hosting "node scripts/check-preview-os.mjs"`. También ejecutar el flujo Chromium contra puerto 5087.

En Android Preview, CI construye el APK de aplicación independiente con `android-preview/`, sin credenciales. La prueba física debe instalar sólo esa APK de pruebas, no reemplazar la app existente, y registrar pasos reales (fecha/hora, versión, permisos, app abierta/cerrada, recepción, cancelación, reconexión y acción desde aviso). No subir imágenes o datos personales.

## Incidencias durante desarrollo
- npm ci inicial falló por caché no escribible; caché temporal y reinstalación completada.
- Integración SW: los mocks estaban diseñados sin importScripts; reproducido, harness ejecuta el módulo real en el mismo contexto. Prueba de respaldo sin agenda ajustada a nuevo contrato inicial `{items:[]}`, sin perder datos.
- Chromium del sistema ausente y descarga Playwright bloqueada en cloud; Chromium de paquete npm ejecutado local, sin alterar proveedor ni gasto.
- Primera expectativa E2E de meta incorrecta: una meta nueva no cuenta sesiones anteriores a su vigencia. Se creó antes de la sesión, como especifica el modelo.
- Capturas concurrentes misma imagen/operación: elegir un registro y sus filas de evidencia como unidad; nunca fusionar un recibo con el libro de otra interpretación.
- CI Android 53172531805 falló antes de compilar: sdkmanager no estaba instalado. Se añade setup-android@v4, compatible con el flujo anterior de APK, y verificación de firma/hash.
- La primera prueba concurrente de captura no contempló el conflicto independiente de vigencia cuando ambos timestamps diferían; se reproduce determinísticamente y exige elegir tanto la unidad captura/libro como su conflicto de vigencia.
- El emulador primario requirió ruta temporal de caché del JAR. Reglas verificadas exclusivamente en el proyecto demo.

## Conservación y reversión
Se conserva schemaVersion 30, clave `moto_finanzas_vFinal`, documento por UID y todas las fórmulas existentes. El estado Rumbo está dentro del respaldo canónico; transición de actividad y marcas de piloto no generan ingresos ni gastos. Capturas guardan sólo evidencia mínima de operación y hash, nunca la imagen. Las alertas son genéricas. Las notificaciones PWA no pueden prometer entrega futura con WebView cerrada; el APK de pruebas usa alarmas locales no exactas y requiere verificación independiente. Los cambios de código mantienen la revisión de conflicto explícita y no aprueban una escritura de otra cuenta.

El candidato no ha tocado producción. El Preview temporal de OS en Cloudflare fue retirado al indicarlo el titular, antes de la migración a la configuración Firebase. No quedan despliegues OS en Cloudflare; Aula Virtual intacta. Revertir antes de integración equivale a descartar la rama y retirar el Preview aislado. Tras una eventual publicación autorizada, volver al despliegue anterior, preservar respaldos y probar migración en ambas direcciones, verificar shell, acceso, eventos, pagos y avisos. No recuperar copias antiguas sobre progreso nuevo ni borrar datos reales sin autorización.

### Dependencias de construcción
El primer CI reveló cuatro avisos npm de la CLI Android (tar, uuid, xcode y la CLI). Se actualiza únicamente CLI de Capacitor a 8.7.2 y se separan CLI/esbuild como herramientas de desarrollo. `npm audit` del paquete Android, tras el lock actualizado: 0 avisos. `npm audit --omit=dev` del paquete raíz: 0. El primer CI también mostró alertas de herramientas de desarrollo heredadas del paquete raíz (31); no se incluye node_modules en la entrega estática y no se aplica actualización masiva ni `--force`. Revisión de dependencias de construcción queda expresamente en alcance de auditoría independiente.
