#!/usr/bin/env bash
# Download pinned, open-source release artifacts at build time only. No image is sent.
set -euo pipefail
cd "$(dirname "$0")/.."
root="$PWD"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
cd "$tmp"
npm pack --ignore-scripts --silent tesseract.js@7.0.0 tesseract.js-core@7.0.0 @tesseract.js-data/spa@1.0.0
sha256sum -c <<'SUM'
9a93bf51c3387f945d10a24bf8b3a4bf2e45c7c7161b8242aafbaf9d3c4b606a  tesseract.js-7.0.0.tgz
ba584355515eaff877552022853c0e71f2cb70466e759d1d6940484929718ee0  tesseract.js-core-7.0.0.tgz
b6814aa0f4f672c6772b9a5323b85c19887d030ffcf571e5c41a8b066fbb9d16  tesseract.js-data-spa-1.0.0.tgz
SUM
mkdir -p "$root/vendor/ocr"
extract(){ tar xOf "$1" "$2" > "$root/vendor/ocr/$3"; }
extract tesseract.js-7.0.0.tgz package/dist/tesseract.min.js tesseract.min.js
extract tesseract.js-7.0.0.tgz package/dist/worker.min.js worker.min.js
extract tesseract.js-core-7.0.0.tgz package/tesseract-core-lstm.wasm.js tesseract-core-lstm.wasm.js
extract tesseract.js-data-spa-1.0.0.tgz package/4.0.0_best_int/spa.traineddata.gz spa.traineddata.gz
cd "$root/vendor/ocr"; sha256sum -c SHA256SUMS
