# HecAgus OS · Metas y hábitos (tarea 06)

## Comportamiento

- Metas personales no monetarias: estudio/ejercicio (sesiones terminadas o minutos del motor de agenda) y otras metas (unidades **confirmadas** manualmente). Las metas de dinero siguen en Cuentas.
- Frecuencia diaria, semanal (lunes a domingo), mensual o total, con zona horaria fijada al crear la meta. No se exige actividad en días predeterminados. El progreso cuenta únicamente dentro del periodo correspondiente y desde la fecha de configuración.
- Una sesión debe estar terminada, con inicio/fin y duración válidos; se deduplica por ID. No se transforma una actividad prevista, pospuesta, omitida o aún activa en una actividad realizada. Cada meta es una proyección, no crea un segundo registro financiero ni una segunda sesión.
- En metas manuales el total confirmado hoy reemplaza el total previo del día, no se suma otra vez. Una confirmación explícita de cero es distinta de no tener datos. El valor puede corregirse y no se autoacreditan materias, cursos ni proyectos.
- Cambiar únicamente nombre u objetivo preserva registros aplicables (incluyendo las metas totales). Cambiar tipo, métrica o frecuencia inicia la regla nueva sin reinterpretar la anterior. Se conservan versiones y registros de la regla anterior; la vista histórica muestra el último periodo de cada versión, no una auditoría transaccional inmutable. Archivar conserva la meta y registros, sin aceptar nuevos.
- Las sugerencias son aritmética basada en observaciones confirmadas, sin inferencias por días no registrados; falta de registros significa evidencia insuficiente. No usa IA ni servicios pagos.
- Bitácora local accesible offline: últimos 100 eventos de metas con fecha/hora y códigos permitidos. No guarda nombres, texto libre, credenciales, errores crudos ni imágenes. No es una bitácora global de toda la aplicación. La fusión por identificador conserva adiciones independientes, aunque tras una fusión puede haber más de 100 hasta la siguiente mutación; la vista siempre limita a 100.

## Persistencia e integración

Usa exclusivamente `Data.getState().rumbo.goals`, `rumbo.log` y lecturas de `rumbo.items`. Conserva las propiedades desconocidas. `Data.saveData()` escribe bajo la clave histórica del presupuesto; emite `budget:data-changed` para sincronización canónica. Una falla de persistencia restaura el estado anterior en memoria. No modifica saldos ni movimientos, ni el reloj de vigencia financiera. No introduce una cuenta nueva, tokens, conexiones ni almacenamiento externo.

El orquestador debe importar `initRumboGoals()` y `renderRumboGoals()` de `js/ui/rumbo-goals.js`; llamar la inicialización tras cargar/validar los datos en páginas `goals`, renderizar en `refresh` y al aplicar cambios de cuenta/nube, enlazar `goals.html` desde la navegación, y agregar `/goals.html`, `/js/domain/rumbo-goals.js` y `/js/ui/rumbo-goals.js` al shell PWA. No se modifica directamente el orquestador ni el SW en este punto de control.

## Verificación de este punto de control

- `node --test tests/rumbo-goals.test.js`: 9/9.
- `TZ=America/Mexico_City node --test tests/rumbo-goals.test.js`: 9/9.
- `npm test`: 306/306.
- Los casos incluyen flujo jsdom de creación, confirmación, recarga del almacenamiento canónico y sustitución de cuenta con un botón obsoleto; XSS escapado mediante textContent; mezcla sintética, cambios de objetivo y deduplicación.
- No se ha probado todavía inicialización integral del candidato, service worker real, Android, emulador Firestore tras la integración, ni Preview. No se declara prueba en dispositivo físico. Integrar y ejecutar regresión antes de entregar a auditoría externa.

Infraestructura adicional: $0 MXN. Reversión previa a integración: descartar o revertir el commit local; tras integración, revertir el cambio UI sin borrar registros de metas de usuarios, verificando restauración.
