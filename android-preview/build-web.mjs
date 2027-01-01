import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { build } from 'esbuild';
const here=path.dirname(fileURLToPath(import.meta.url)),source=path.join(here,'..','.preview-os','site'),out=path.join(here,'www');
const firebase=await readFile(path.join(source,'js/firebase-config.js'),'utf8');
if(!/enabled\s*:\s*false/.test(firebase)||!/config\s*:\s*(?:Object\.freeze\()?\{\s*\}/.test(firebase))throw Error('Preview no tiene Firebase deshabilitado');
await rm(out,{recursive:true,force:true});
await cp(source,out,{recursive:true});
await mkdir(path.join(out,'native'),{recursive:true});
await build({entryPoints:[path.join(here,'runtime.js')],outfile:path.join(out,'native/runtime.js'),bundle:true,format:'iife',platform:'browser',target:'chrome100'});
for(const name of await readdir(out)){
  if(!name.endsWith('.html'))continue;
  const file=path.join(out,name),html=await readFile(file,'utf8');
  // Carga síncrona antes de los módulos; el runtime identifica la APK, no la PWA.
  await writeFile(file,html.replace('</head>','<script src="/native/runtime.js"></script></head>'));
}
console.log('Android Preview: recursos aislados empaquetados.');
