import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { plan } from '../js/domain/rumbo.js';
import { createRumboNotifications, parseNotificationHash, PREFIX, SNOOZE_MS } from '../js/ui/rumbo-notifications.js';
function fixture({permission='granted',scope='synth-A', time=1000}={}) {
 let currentScope=scope, currentTime=time, state={profile:{onboarded:true},rumbo:{items:[plan('x','study',1000)]},movimientos:[],activeActivity:null}, saves=0, changed=0, available=true, status, current=true;
 const reports=[], seen=new Map(), ledger=new Map();
 let queue=Promise.resolve();
 const lockManager={request:(name,fn)=>{const result=queue.then(fn);queue=result.catch(()=>{});return result;}};
 const reg={getNotifications:async ({tag}={})=>[...seen.values()].filter(n=>!tag||tag===n.tag), showNotification:async(title,opts)=>{if(!available)throw Error('network/browser');reports.push({title,...opts});seen.set(opts.tag,{tag:opts.tag,close(){seen.delete(opts.tag)}})}};
 const notification={permission,requestPermission:async()=>{notification.permission='granted';return 'granted'}};
 const opts={getState:()=>state,getScope:()=>currentScope,verifyState:()=>current,saveState:()=>saves++,onChange:()=>changed++,onStatus:s=>status=s,now:()=>currentTime,threshold:()=>500,
 notification,serviceWorker:{getRegistration:async()=>reg},lockManager,storage:{getItem:k=>ledger.get(k)??null,setItem:(k,v)=>ledger.set(k,v)},subtle:webcrypto.subtle,secure:true};
 const api=createRumboNotifications(opts);
 return {api,opts,reg,notification,reports,seen,ledger,get state(){return state},set state(s){state=s},get saves(){return saves},get changed(){return changed},get status(){return status},set scope(s){currentScope=s},set time(t){currentTime=t},set available(v){available=v},set current(v){current=v}};
}
const hash=(token,action='view')=>'#rumbo='+token+'&accion='+action;
test('Avisos | permisos denegados, solicitud sólo explícita',async()=>{
 const f=fixture({permission:'denied'});
 await f.api.tick();assert.equal(f.reports.length,0);assert.equal(f.status,'denied');
 await f.api.requestPermission();assert.equal(f.notification.permission,'denied');
 f.notification.permission='default';await f.api.tick();assert.equal(f.reports.length,0);
 await f.api.requestPermission();assert.equal(f.reports.length,1);assert.equal(f.status,'granted');
});
test('Avisos | concurrencia, reconexión, reapertura y ledger persistente',async()=>{
 const f=fixture(),second=createRumboNotifications(f.opts);
 await Promise.all([f.api.tick(),second.tick(),f.api.tick()]);
 assert.equal(f.reports.length,1);assert.equal(f.ledger.size,1);
 await createRumboNotifications(f.opts).tick();assert.equal(f.reports.length,1);
 assert.match(f.reports[0].tag,new RegExp('^'+PREFIX+'[0-9a-f]{64}$'));
 assert.deepEqual(f.reports[0].data,{rumbo:f.reports[0].tag});
 assert.ok(!JSON.stringify(f.reports).includes('synth-A'));
});
test('Avisos | omitir y cancelar, doble acción es inofensiva',async()=>{
 const f=fixture();await f.api.tick();const token=f.reports[0].tag;
 const responses=await Promise.all([f.api.handleAction(hash(token,'skip')),f.api.handleAction(hash(token,'skip'))]);
 assert.deepEqual(responses,[true,false]);assert.equal(f.saves,1);assert.equal(f.changed,1);
 assert.equal(f.state.rumbo.items[0].state,'skipped');assert.equal(f.seen.size,0);
 assert.deepEqual(f.state.movimientos,[]);
});
test('Avisos | posponer nueva ocurrencia sin duplicar anteriores',async()=>{
 const f=fixture();await f.api.tick();const token=f.reports[0].tag;
 assert.ok(await f.api.handleAction(hash(token,'snooze')));
 assert.equal(f.state.rumbo.items[0].remindAt,1000+SNOOZE_MS);
 assert.ok(!(await f.api.handleAction(hash(token,'start'))));
 f.time=1000+SNOOZE_MS;await f.api.tick();assert.equal(f.reports.length,2);assert.notEqual(f.reports[1].tag,token);
 assert.ok(await f.api.handleAction(hash(f.reports[1].tag,'start')));
 assert.equal(f.state.rumbo.items[0].state,'active');assert.equal(f.seen.size,0);
});
test('Avisos | cambio de usuario cierra aviso y rechaza acción vieja',async()=>{
 const f=fixture();await f.api.tick();const token=f.reports[0].tag;
 f.scope='synth-B';await f.api.tick();assert.equal(f.reports.length,2);assert.ok(!f.seen.has(token));
 assert.ok(!(await f.api.handleAction(hash(token,'skip'))));assert.equal(f.saves,0);
 f.scope=null;await f.api.tick();assert.equal(f.seen.size,0);assert.equal(f.reports.length,2);
});
test('Avisos | turno sólo ver, sin cierre ni ingreso automáticos',async()=>{
 const f=fixture();f.state.rumbo.items=[];f.state.activeActivity={id:'w',inicio:500,sourceId:'s'};
 await f.api.tick();assert.deepEqual(f.reports[0].actions,[{action:'view',title:'Ver turno'}]);
 const token=f.reports[0].tag;assert.ok(!(await f.api.handleAction(hash(token,'skip'))));
 assert.deepEqual(f.state.activeActivity,{id:'w',inicio:500,sourceId:'s'});assert.equal(f.saves,0);
});
test('Avisos | fallo con respuesta incierta no repite envío',async()=>{
 const f=fixture();f.available=false;await f.api.tick();assert.equal(f.status,'unavailable');
 f.available=true;await f.api.tick();assert.equal(f.reports.length,0);assert.equal(f.ledger.size,1);
});
test('Avisos | estado no vigente bloquea la acción',async()=>{
 const f=fixture();await f.api.tick();f.current=false;
 assert.ok(!(await f.api.handleAction(hash(f.reports[0].tag,'start'))));assert.equal(f.saves,0);assert.equal(f.seen.size,0);
});
test('Avisos | hash manipulado e interfaz sin soporte',async()=>{
 const f=fixture();assert.equal(parseNotificationHash('#rumbo=uid&accion=skip'),null);
 const api=createRumboNotifications({...f.opts,lockManager:null});
 await api.tick();assert.equal(api.status(),'unsupported');assert.equal(f.reports.length,0);
});

test('Avisos | delega transición al guardián del presupuesto, no a saveState',async()=>{
 const f=fixture();
 let calls=0;
 const api=createRumboNotifications({...f.opts,applyOccurrence(old,action,time,until,scope){
   calls++;assert.equal(old.id,'x');assert.equal(action,'start');assert.equal(time,1000);assert.equal(scope,'synth-A');
   throw new Error('snapshot cambió');
 }});
 await api.tick();
 assert.equal(await api.handleAction(hash(f.reports[0].tag,'start')),false);
 assert.equal(calls,1);assert.equal(f.saves,0);assert.equal(f.state.rumbo.items[0].state,'pending');
});
