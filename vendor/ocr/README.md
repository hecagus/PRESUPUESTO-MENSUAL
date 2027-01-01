# OCR local, sin envío de imágenes

Artefactos de distribución fijados a Tesseract.js 7.0.0 y Tesseract.js-core 7.0.0 (Apache-2.0), y @tesseract.js-data/spa 1.0.0 (paquete MIT, modelo Tesseract tessdata Apache-2.0). Véanse las licencias adjuntas y los avisos de dependencias de los bundles; las fuentes originales están en https://github.com/naptha/tesseract.js , https://github.com/naptha/tesseract.js-core y https://github.com/tesseract-ocr/tessdata_best . 

Ejecutar `bash scripts/build-ocr.sh` durante el build antes de servir el candidato. El script valida SHA-256 de cada paquete y cada recurso extraído. Los recursos generados (~6 MB) son ignorados por Git; se sirven desde este mismo origen y pueden almacenarse en el service worker. Sin CDN runtime, credenciales ni API externa. Si falta el OCR o no interpreta un campo, el formulario muestra el caso y permite confirmación manual explícita.
