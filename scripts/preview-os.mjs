// Paquete local sin sincronización. Lista explícita tomada del shell de la PWA.
import {readFile, mkdir, writeFile, lstat, realpath} from 'node:fs/promises';
import {resolve, dirname} from 'node:path';
import assert from 'node:assert/strict';
const out = '.preview-os/site';
const sw = await readFile('sw.js', 'utf8');
const shell = sw.match(/const\s+APP_SHELL\s*=\s*\[([^\]]+)\]/)?.[1];
assert(shell, 'Revisar definición APP_SHELL');
const files = new Set(['sw.js']);
for (const raw of shell.split(',')) {
  if (!raw.trim()) continue;
  const path = raw.trim().match(/^['"]\/([\w./-]*)['"]$/)?.[1];
  assert(path !== undefined, 'Entrada inesperada en APP_SHELL');
  if (!path) continue;
  assert(/^(?:[\w-]+\.html|style\.css|manifest\.webmanifest|hecagus-finance-(?:192|512)\.png|js\/(?:[\w-]+\/)*[\w-]+\.js)$/.test(path), path);
  files.add(path);
}
for (const f of ['index.html','js/firebase-config.js','js/pwa-bootstrap.js','manifest.webmanifest']) assert(files.has(f), f);
await mkdir('.preview-os', {recursive:true});
assert.equal(await realpath('.preview-os'), resolve('.preview-os'));
await mkdir(out); // Rechazar una carpeta anterior para evitar residuos.
for (const f of files) {
  assert.equal(await realpath(f), resolve(f));
  assert((await lstat(f)).isFile());
  let data = await readFile(f);
  if (f === 'js/firebase-config.js') data = 'export const FIREBASE_SYNC = Object.freeze({enabled:false,config:{}});\n';
  if (f.endsWith('.html')) {
    const html = data.toString().replace(/<body\b[^>]*>/i, '$&<aside style="background:#ffe69c;color:#222;text-align:center;padding:8px">HecAgus OS · Prueba local sin sincronización. Usa datos ficticios.</aside>');
    assert(html.includes('Usa datos ficticios.'), f);
    data = html;
  }
  if (f.endsWith('.js') || f.endsWith('.html')) {
    const src = data.toString();
    assert(!src.includes('app-presupuesto-mensual'), f);
    for (const [, dep] of src.matchAll(/(?:from\s*|import\s*\(?\s*)['"](\.{1,2}\/[^'"]+|\/js\/[^'"]+)['"]/g)) {
      const target = new URL(dep, 'https://preview.invalid/'+f).pathname.slice(1);
      assert(files.has(target), f+' requiere '+target);
    }
  }
  await mkdir(dirname(out+'/'+f), {recursive:true});
  await writeFile(out+'/'+f, data, {flag:'wx'});
}
console.log('Recursos de prueba:', files.size);
