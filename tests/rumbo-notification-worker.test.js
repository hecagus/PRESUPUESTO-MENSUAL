import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const src=readFileSync(new URL('../js/rumbo-notification-worker.js',import.meta.url),'utf8');
const token='hecagus-rumbo-v1-'+'a'.repeat(64);
function setup(windows=[]) {
 let handler, closed=0;
 const opened=[],messages=[];
 const self={
  location:{origin:'https://example.test'},
  clients:{matchAll:async()=>windows.map(url=>({url,focus:async()=>{},postMessage:m=>messages.push(m)})),
   openWindow:async url=>opened.push(url)},
  addEventListener:(name,fn)=>{assert.equal(name,'notificationclick');handler=fn}
 };
 vm.runInNewContext(src,{self,URL,URLSearchParams});
 return {opened,messages,get closed(){return closed},async click(value=token,action=''){
   let lifetime;
   handler({notification:{data:{rumbo:value},close:()=>closed++},action,waitUntil:p=>lifetime=p});
   await lifetime;
 }};
}
test('worker | sin ventana previa abre Hoy con token opaco y acción',async()=>{
 const f=setup();await f.click(token,'snooze');
 assert.equal(f.closed,1);
 assert.equal(f.opened[0],'https://example.test/hoy.html#rumbo='+token+'&accion=snooze');
 assert.equal(f.messages.length,0);
});
test('worker | reutiliza Hoy sin navegar, otras rutas no se alteran',async()=>{
 const f=setup(['https://example.test/home.html','https://example.test/hoy.html']);
 await f.click(token,'skip');assert.equal(f.opened.length,0);
 assert.equal(f.messages[0].type,'hecagus-rumbo-action');assert.equal(f.messages[0].token,token);assert.equal(f.messages[0].action,'skip');
});
test('worker | ignora datos y acciones ajenos',async()=>{
 const f=setup();await f.click('uid');await f.click(token,'delete');
 assert.equal(f.closed,0);assert.equal(f.opened.length+f.messages.length,0);
});
