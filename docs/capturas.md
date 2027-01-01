# Capturas asistidas (candidato de desarrollo)

La captura se procesa en el dispositivo mediante el worker local de Tesseract.js (SPA) y se muestra como vista previa. No se conserva la imagen ni el texto bruto; queda un SHA-256, un registro de la operación y un comprobante de los movimientos inscritos. El modelo reconoce etiquetas conservadoras y requiere que el usuario elija sólo campos no identificados inequívocamente; los datos reconocidos se pueden revisar/corregir. No pretende reconciliar automáticamente cualquier formato de banco.

- Turno concluido: fecha y horas explícitas, sin superponer un turno ni inferir ingreso. Si la fuente registra distancia, exige KM inicial y final.
- Ganancia recibida: exige fuente, cuenta explícita e importe percibido. No infiere recaudación desde un saldo ni contabiliza ganancias pendientes.
- Depósito: si pertenece al fondo empresarial registrado, modifica su libro de terceros, no el total personal. Para dinero personal exige confirmación de procedencia externa; transferencias propias se anotan en Cuentas.
- Saldo: sólo conciliación del día de una cuenta personal, con ajuste identificado Sistema/reconciliation, nunca un ingreso/gasto observado. La auditoría de siete días sigue prevaleciendo.
- Repetir una captura o una operación semánticamente equivalente se bloquea. Si una cuenta cambia entre vista previa y confirmación, obliga a revisar otra vez. La sincronización exige resolver interpretaciones concurrentes de la misma imagen.
- Revertir conserva la marca de captura, elimina únicamente sus registros identificados e intactos y bloquea casos con dependencias posteriores. No restablece saldos globales ni elimina historial ajeno.
- Construcción: `bash scripts/build-ocr.sh`, licencias y hashes en `vendor/ocr`. La pantalla de capturas y sus módulos forman parte del shell; los cuatro archivos OCR generados también deben precargarse. Sin ellos existe fallback manual.
- Casos sintéticos de imagen bajo `tests/fixtures/captures` (no datos reales) y pruebas de dominio en `tests/captures.test.js`.

Limitaciones: OCR imperfecto, no admite conciliación histórica de saldo ni turnos nocturnos que crucen medianoche, ni imagen superior a 12 MB. No valida la autenticidad de una captura ni sustituye auditoría. No hay despliegue ni auditoría externa desde este desarrollo.

Reproducción de navegador aislado: con Playwright y Chromium instalados, ejecutar el build OCR, servir el repositorio por HTTP en `127.0.0.1:8877` y ejecutar `node tests/browser/captures.cjs`. El harness intercepta exclusivamente el orquestador para cargar datos sintéticos y aborta solicitudes externas; prueba OCR real de cuatro PNG, vista previa y confirmación. El entorno de autenticación/sincronización y PWA real requiere otra prueba integrada. En la ejecución inicial del 1 de enero a 360 px, 4/4 campos reconocidos y 4/4 registros confirmados; 0 errores JS, 0 solicitudes a otros orígenes, sin desbordamiento.
