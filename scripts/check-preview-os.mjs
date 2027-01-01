import {relative, join} from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFile,readdir} from 'node:fs/promises';
const base = 'http://127.0.0.1:5087/';
const folder = '.preview-os/site/';
const config = JSON.parse(await readFile('firebase.preview.json','utf8'));
const files = await readdir(folder,{recursive:true,withFileTypes:true});
const info=JSON.parse(await readFile(folder+'build-info.json','utf8'));assert.equal(info.commit,execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim());assert.equal(info.kind,'isolated-preview');
for (const file of files.filter(f=>f.isFile())) {
  const path = relative(folder, join(file.parentPath, file.name));
  const res = await fetch(base+path);
  assert.equal(res.status,200,path);
  const bytes=Buffer.from(await res.arrayBuffer());assert.deepEqual(bytes,await readFile(folder+path),path);
  if(path!=='build-info.json')assert.equal(createHash('sha256').update(bytes).digest('hex'),info.files[path],path);
}
for (const {source,headers} of config.hosting.headers) {
  const res = await fetch(new URL(source==='**' ? '/' : source, base));
  for (const {key,value} of headers) assert.equal(res.headers.get(key),value,source+' '+key);
}
for (const f of ['firebase.json','firebase.preview.json','firestore.rules','package.json','.git/config','tests/domain.test.js','AGENTS.md','android-preview/package.json','scripts/preview-os.mjs','.preview-os/site/index.html']) {
  assert.equal((await fetch(base+f)).status,404,f);
}
assert.match(await (await fetch(base+'js/firebase-config.js')).text(),/enabled:false/);
console.log('Preview local verificado:',Object.keys(info.files).length+1,'recursos, SHA',info.commit,'cabeceras, aislamiento y exclusiones.');
