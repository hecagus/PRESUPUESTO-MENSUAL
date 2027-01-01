# HecAgus OS · candidato v3.2.0

**Presupuesto Mensual** permanece como módulo financiero canónico. La agenda personal, las metas/hábitos y las capturas amplían el sistema sin duplicar el libro de movimientos. El candidato no autoriza publicación.

**La app del HecAgus** es un sistema financiero personal configurable, offline-first y sincronizable. Modela dinero, hogar, trabajo, cuentas, fondos de terceros, deudas, metas y negocio sin depender de nombres concretos de empresas o plataformas.

## Principio del producto

```text
Quién eres
→ cómo generas dinero
→ cuánto cuesta generarlo
→ cuánto cuesta vivir
→ qué ya está comprometido o reservado
→ cuánto dinero está realmente libre
```

## v3.0 · Auditoría y núcleo canónico

v3 elimina varias capas duplicadas acumuladas durante v2.x sin borrar la información histórica.

### Una fuente de verdad por dominio

- **Panel**: situación general, dinero realmente libre, calendario resumido y alertas.
- **Hogar**: obligaciones, presupuestos necesarios, reservas concretas, opcionales y gastos realizados.
- **Wallet**: cuentas, transferencias y metas de ahorro.
- **Actividad**: jornadas, pagos laborales, costos operativos, combustible y rendimiento.
- **Historial**: única línea de tiempo de dinero, actividades, fondos de tercero y combustible.
- **Calendario**: vista/proyección de eventos; ya no crea una segunda copia de los gastos de Hogar.

### Dinero realmente libre

El cálculo canónico es:

```text
efectivo personal
- metas reservadas
- pagos/deudas próximos
- presupuesto necesario aún no gastado
- reservas concretas pendientes
- transporte laboral comprometido
= dinero realmente libre
```

Los antiguos `livingBudgets`, compromisos de vivienda/servicios y gastos fijos legacy se conservan sólo para migración/compatibilidad; no pueden volver a contarse como un segundo motor financiero.

### Hogar

Hogar diferencia semánticamente:

- 🔴 **Obligación**: renta, luz, agua o cualquier pago que debe ocurrir.
- 🟡 **Presupuesto necesario**: dinero que sabes que necesitarás, aunque las compras exactas varíen.
- 🟠 **Reserva / necesidad**: compra concreta pendiente.
- 🔵 **Opcional**: suscripción o gusto que no compromete dinero hasta pagarse.
- 💸 **Gasto realizado**: salida real que queda en Historial sin crear un presupuesto futuro.

La migración v3 mueve compromisos manuales antiguos hacia Hogar y desactiva la copia anterior. También incluye una reparación conservadora de dobles capturas directas idénticas: mismo concepto, monto y fecha, registradas dentro de una ventana de cinco minutos.

### PWA

La instalación fue reconstruida para no depender de que el motor completo termine de arrancar:

- `pwa-bootstrap.js` se ejecuta desde `<head>`;
- registra el service worker con scope raíz;
- captura `beforeinstallprompt` lo antes posible;
- el botón **Instalar app** sólo aparece cuando el navegador entrega un prompt real;
- el service worker precarga el shell con `Promise.allSettled`, de modo que un recurso fallido no aborta toda la instalación;
- Vercel entrega `sw.js` y `manifest.webmanifest` con headers explícitos para evitar caches obsoletos.

El navegador conserva la decisión final sobre cuándo permite mostrar su diálogo nativo.

## Arquitectura

```text
01_consts_utils.js       versión, constantes y utilidades
02_data.js               persistencia, migración base y operaciones de dominio
03_render.js             render base
04_charts.js             métricas de fuentes, combustible y operación
05_init.js               orquestador general
07_sync.js               Firebase y resolución de conflictos
08_pwa.js                estado/instalación PWA
10_onboarding.js         configuración y recuperación inicial
11–12                    metas de ahorro
13_financial_life.js     compatibilidad financiera histórica
14_calendar_ui.js        presentación del calendario
15_accounts_engine.js    cuentas y transferencias
16_forecast_engine.js    proyección de flujo
17_automation_engine.js  reglas y alertas
18_health_goals.js       salud financiera y metas inteligentes
19_platform_ui.js        integración visual avanzada
20_home_engine.js        motor base de Hogar
21_financial_life_v27.js núcleo financiero canónico v3
22_home_ui.js            entrada estable de UI Hogar
23_home_semantics.js     semántica, migración y reparación de Hogar
24_home_ui_v28.js        UI actual de Hogar
25_activity_insights.js  rendimiento de actividad/combustible
pwa-bootstrap.js         arranque PWA temprano
```

## Persistencia y sincronización

Se mantiene la clave local histórica para no perder instalaciones existentes:

```text
moto_finanzas_vFinal
```

v3 utiliza `schemaVersion: 30` y migra datos v1/v2 en lugar de reiniciarlos.

Firebase sincroniza el estado por usuario en:

```text
/users/{uid}/budget/state
```

Los conflictos pueden usar nube, conservar local o fusionar. La fusión v3 preserva también la semántica de Hogar (`householdKinds`) además de sus registros.

## Desarrollo y pruebas

```bash
npm test
```

La suite cubre dominio financiero, onboarding, cuentas, metas, calendario, Hogar, deuda única, PWA, costos operativos, rendimiento de combustible y regresiones de v3 como doble conteo, migración de compromisos y reparación de duplicados.

## Regla de arquitectura

> Un dato se captura una sola vez. Las demás pantallas lo interpretan; no crean una segunda copia del mismo concepto.

## v3.1.1 — integridad y auditoría

- Sincronización con base común por usuario: combina cambios independientes, propaga eliminaciones y requiere elegir local/nube para cada campo incompatible. La primera sincronización desde una versión anterior puede pedir reconciliación al no tener una base común.
- Los cambios capturados durante una subida permanecen pendientes; una edición durante una descarga genera conflicto. Una confirmación local no autoriza sobrescribir revisiones posteriores.
- Cambiar de cuenta Google conserva un respaldo local separado y cambia al presupuesto de la cuenta seleccionada.
- La proyección puede incluir flujos variables **netos estimados**, usando hasta 56 días de ingresos y costos de la fuente, con días sin actividad incluidos. Requiere al menos 14 días de historial y 3 ingresos. Las fuentes pausadas/finalizadas y movimientos futuros se excluyen. La opción está desactivada inicialmente.
- Las migraciones de respaldos históricos viven en `js/27_legacy_migrations.js`. Se mantienen los datos y APIs de compatibilidad; retirar las funciones legacy restantes requiere una migración posterior.
- La sincronización conserva el formato de un documento Firestore y rechaza respaldos cuyo tamaño conservador excede 900,000 bytes antes de subirlos. Los datos permanecen locales. Esta protección no sustituye una futura migración a documentos separados si crece el historial.

### Validación

```bash
npm ci
npm test
npm run test:rules
```

`test:rules` requiere Java 21 y ejecuta exclusivamente un proyecto `demo-` en el emulador. Comprueba acceso del propietario, rechazo entre usuarios, rechazo sin autenticación y bloqueo fuera del espacio de presupuestos. CI ejecuta ambas suites.

## v3.1.8 — Suspensión por falta de registros y auditoría de regreso

Si transcurren siete días sin movimientos reales, turnos confirmados o cambios de deuda, se suspende la presentación financiera hasta realizar una auditoría. El usuario confirma saldos por cuenta, principal de deudas y situación laboral. Las diferencias de dinero se anotan como ajustes identificados de sistema, no como salarios o gastos observados. La información histórica permanece intacta; los pagos programados que no se han registrado continúan pendientes de verificar.

La lógica y las limitaciones se documentan en [Vigencia financiera y auditoría](docs/financial-freshness.md). No cambia el esquema 30 ni la ruta de Firestore; el nuevo shell PWA incorpora ambos módulos offline.


## v3.2.0 candidato (Issue #47)

- **Hoy:** inicia o finaliza estudio/ejercicio, programa recordatorios, pospone u omite ocurrencias, consulta duración y el turno existente sin crear otra jornada. La agenda queda dentro del respaldo del usuario y no convierte sesiones personales en movimientos de dinero.
- **Finanzas:** rutas independientes para ingresos, gastos, hogar, cuentas, deudas y trabajo; preserva la auditoría de siete días y la fuente canónica.
- **Capturas:** OCR español local, confirmación explícita, ajustes de conciliación identificados, deduplicación y reversión condicionada a integridad de registros.
- **Metas y hábitos:** calendario flexible, registro confirmado, sugerencias sólo cuando hay evidencia, bitácora técnica offline.
- **Avisos:** PWA con deduplicación local y acciones rápidas; APK de prueba separada con alarmas locales Android no exactas, pendiente de recepción física. Ningún envío con IA ni servicio de pago.
- **Piloto:** contador de fechas de uso guardadas; siete fechas simuladas no constituyen siete días de piloto humano.

Ver [matriz de entrega](docs/hecagus-os-candidate.md), [avisos](docs/rumbo-notifications.md), [capturas](docs/capturas.md) y [metas](docs/rumbo-goals.md). La persistencia histórica, Firestore y schemaVersion 30 se mantienen.

```bash
npm ci
npm run build:preview  # sólo .preview-os/site/, Firebase deshabilitado y sin identificadores
npm test
npm run test:rules     # exclusivamente emulador demo-
npx playwright install chromium
npm run test:browser   # Preview local aislado y datos sintéticos
```

No fusionar ni desplegar producción sin dictamen independiente favorable y VoBo del titular sobre el SHA exacto.
