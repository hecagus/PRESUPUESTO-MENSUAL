// Isolated, local-only preview: no Firebase project identifiers or credentials,
// no real seed data, no backend. Deliberately separate from production artifacts.
import { cp, mkdir, readdir, readFile, writeFile, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
const root=fileURLToPath(new URL('../',import.meta.url));
const out=path.join(root,'dist-preview');
await rm(out,{recursive:true,force:true});
await mkdir(out,{recursive:true});
for(const name of await readdir(root)){
  if(/\.html$/.test(name)){
    let html=await readFile(path.join(root,name),'utf8');
    html=html.replace(/(<body\b[^>]*>)/i,'$1<div role="note" style="background:#fef3c7;color:#78350f;text-align:center;padding:8px;font-size:13px">PREVIEW · usa sólo datos ficticios · Sin conexión a producción</div>');
    await writeFile(path.join(out,name),html);
  }else if(['style.css','sw.js','hecagus-finance-192.png','hecagus-finance-512.png'].includes(name))await cp(path.join(root,name),path.join(out,name));
}
await cp(path.join(root,'js'),path.join(out,'js'),{recursive:true});
await cp(path.join(root,'vendor/ocr'),path.join(out,'vendor/ocr'),{recursive:true,filter:src=>!src.endsWith('.gitignore')});
for(const name of ['tesseract.min.js','worker.min.js','tesseract-core-lstm.wasm.js','spa.traineddata.gz'])await readFile(path.join(out,'vendor/ocr',name));
await writeFile(path.join(out,'js/firebase-config.js'),"export const FIREBASE_SYNC=Object.freeze({enabled:false,sdkVersion:'preview',config:Object.freeze({})});\n");
const manifest=JSON.parse(await readFile(path.join(root,'manifest.webmanifest'),'utf8'));
manifest.name='HecAgus OS · Preview';manifest.short_name='HecAgus Preview';
await writeFile(path.join(out,'manifest.webmanifest'),JSON.stringify(manifest,null,2));
await writeFile(path.join(out,'_headers'),'/sw.js\n  Cache-Control: no-cache, no-store, must-revalidate\n  Service-Worker-Allowed: /\n/manifest.webmanifest\n  Content-Type: application/manifest+json; charset=utf-8\n  Cache-Control: no-cache\n/js/pwa-bootstrap.js\n  Cache-Control: no-cache\n/*\n  X-Robots-Tag: noindex, nofollow\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: no-referrer\n  Content-Security-Policy: default-src \'self\'; script-src \'self\' \'unsafe-inline\' \'wasm-unsafe-eval\'; style-src \'self\' \'unsafe-inline\'; img-src \'self\' data: blob:; worker-src \'self\' blob:; connect-src \'self\' blob:; object-src \'none\'; base-uri \'self\'; form-action \'self\'; frame-ancestors \'none\'\n');
const files={};
async function inventory(dir,prefix=''){
  for(const entry of (await readdir(dir,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name))){
    const relative=prefix+entry.name;
    if(entry.isDirectory())await inventory(path.join(dir,entry.name),relative+'/');
    else files[relative]=createHash('sha256').update(await readFile(path.join(dir,entry.name))).digest('hex');
  }
}
await inventory(out);
const commit=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
const tree=execFileSync('git',['rev-parse','HEAD^{tree}'],{cwd:root,encoding:'utf8'}).trim();
await writeFile(path.join(out,'build-info.json'),JSON.stringify({kind:'isolated-preview',commit,tree,files},null,2)+'\n');
console.log('Preview aislado: dist-preview/; sin credenciales ni producción.');
