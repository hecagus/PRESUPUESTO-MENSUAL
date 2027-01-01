// Aislado de producción: lista explícita de recursos del shell PWA + avisos
// de licencia OCR. Nunca copia datos, credenciales privadas ni documentación interna.
import {readFile,mkdir,writeFile,lstat,realpath,rm} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
const out='.preview-os/site';
const sw=await readFile('sw.js','utf8');
const shell=sw.match(/const\s+APP_SHELL\s*=\s*\[([^\]]+)\]/)?.[1];assert(shell,'Revisar definición APP_SHELL');
const files=new Set(['sw.js','vendor/ocr/CORE-LICENSE.txt','vendor/ocr/TESSERACT-LICENSE.md','vendor/ocr/tesseract.min.js.LICENSE.txt','vendor/ocr/worker.min.js.LICENSE.txt','vendor/ocr/SHA256SUMS','vendor/ocr/README.md']);
for(const raw of shell.split(',')){
 if(!raw.trim())continue;
 const path=raw.trim().match(/^['"]\/([\w./-]*)['"]$/)?.[1];assert(path!==undefined,'Entrada inesperada en APP_SHELL');if(!path)continue;
 assert(/^(?:[\w-]+\.html|style\.css|manifest\.webmanifest|hecagus-finance-(?:192|512)\.png|js\/(?:[\w-]+\/)*[\w-]+\.js|vendor\/ocr\/(?:tesseract\.min\.js|worker\.min\.js|tesseract-core-lstm\.wasm\.js|spa\.traineddata\.gz))$/.test(path),path);
 files.add(path);
}
for(const f of ['index.html','js/firebase-config.js','js/pwa-bootstrap.js','manifest.webmanifest','vendor/ocr/tesseract.min.js','vendor/ocr/worker.min.js','vendor/ocr/tesseract-core-lstm.wasm.js','vendor/ocr/spa.traineddata.gz'])assert(files.has(f),f);
await mkdir('.preview-os',{recursive:true});assert.equal(await realpath('.preview-os'),resolve('.preview-os'));
try{
 const previous=await lstat(out);assert(previous.isDirectory()&&!previous.isSymbolicLink());assert.equal(await realpath(out),resolve(out));
 const marker=JSON.parse(await readFile(out+'/build-info.json','utf8'));assert.equal(marker.kind,'isolated-preview','No eliminar carpeta sin marca Preview');
 await rm(out,{recursive:true});
}catch(e){if(e.code!=='ENOENT')throw e;try{await lstat(out);throw Error('Directorio Preview existe sin marca; no se elimina.');}catch(inner){if(inner.code!=='ENOENT')throw inner;}}
await mkdir(out);
const hashes={};
for(const f of [...files].sort()){
 assert.equal(await realpath(f),resolve(f));assert((await lstat(f)).isFile());
 let data=await readFile(f);
 if(f==='js/firebase-config.js')data='export const FIREBASE_SYNC=Object.freeze({enabled:false,sdkVersion:"preview",config:Object.freeze({})});\n';
 if(f.endsWith('.html')){
   data=data.toString().replace(/<body\b[^>]*>/i,'$&<aside role="note" style="background:#ffe69c;color:#222;text-align:center;padding:8px">HecAgus OS · Preview sin sincronización. Usa datos ficticios.</aside>');
   assert(data.includes('Usa datos ficticios.'),f);
 }
 if(f==='manifest.webmanifest'){
   const manifest=JSON.parse(data);manifest.name='HecAgus OS · Preview';manifest.short_name='HecAgus Preview';data=JSON.stringify(manifest,null,2);
 }
 if((f.startsWith('js/')&&f.endsWith('.js'))||f.endsWith('.html')){
   const src=data.toString();assert(!src.includes('app-presupuesto-mensual'),f);
   for(const [,dep] of src.matchAll(/(?:from\s*|import\s*\(?\s*)['"](\.{1,2}\/[^'"]+|\/js\/[^'"]+)['"]/g)){
     const target=new URL(dep,'https://preview.invalid/'+f).pathname.slice(1);assert(files.has(target),f+' requiere '+target);
   }
 }
 await mkdir(dirname(out+'/'+f),{recursive:true});await writeFile(out+'/'+f,data,{flag:'wx'});
 hashes[f]=createHash('sha256').update(data).digest('hex');
}
const commit=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),tree=execFileSync('git',['rev-parse','HEAD^{tree}'],{encoding:'utf8'}).trim();
await writeFile(out+'/build-info.json',JSON.stringify({kind:'isolated-preview',commit,tree,files:hashes},null,2)+'\n',{flag:'wx'});
console.log('Recursos de prueba:',files.size+1,'SHA:',commit,'salida:',out);
