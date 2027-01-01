import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {plan} from '../js/domain/rumbo.js';
import {createNativeRumboNotifications} from '../js/ui/rumbo-native-notifications.js';
const create=()=>{
 let time=1000,scope='synthetic',permission='granted',status,changed=0,requests=0;
 const map=new Map(),delivered=new Map(),ledger=new Map(),scheduled=[],cancelled=[];
 const state={profile:{onboarded:true},rumbo:{items:[plan('future','study',5000)]},movimientos:[]};
 const plugin={
 checkPermissions:async()=>({display:permission}),requestPermissions:async()=>{requests++;return {display:permission}},
 getPending:async()=>({notifications:[...map.values()]}),getDeliveredNotifications:async()=>({notifications:[...delivered.values()]}),
 registerActionTypes:async()=>{},schedule:async({notifications})=>{notifications.forEach(n=>{scheduled.push(n);map.set(n.id,n)});return {notifications}},
 cancel:async({notifications})=>notifications.forEach(n=>{cancelled.push(n.id);map.delete(n.id)}),
 removeDeliveredNotificationsById:async({ids})=>ids.forEach(id=>delivered.delete(id))
 };
 const opts={plugin,getState:()=>state,getScope:()=>scope,now:()=>time,subtle:webcrypto.subtle,verifyState:()=>true,
 storage:{getItem:k=>ledger.get(k)??null,setItem:(k,v)=>ledger.set(k,v)},saveState:()=>changed++,onStatus:s=>status=s};
 return {api:createNativeRumboNotifications(opts),opts,state,scheduled,cancelled,map,delivered,
 set time(v){time=v},set scope(v){scope=v},set permission(v){permission=v},get status(){return status},get changed(){return changed},get requests(){return requests}};
};
const hash=(n,act)=>'#rumbo='+n.extra.rumbo+'&accion='+act;
test('Android | reserva alarma futura nativa una sola vez sin permiso exacto',async()=>{
 const f=create();await Promise.all([f.api.tick(),f.api.tick()]);
 assert.equal(f.scheduled.length,1);const n=f.scheduled[0];
 assert.equal(n.schedule.at.getTime(),5000);assert.equal(n.isExactNotification,false);assert.equal(n.schedule.allowWhileIdle,true);
 assert.equal(f.requests,0);assert.ok(!JSON.stringify(n).includes('synthetic'));
 await createNativeRumboNotifications(f.opts).tick();assert.equal(f.scheduled.length,1);
});
test('Android | permiso bloqueado no solicita ni programa automáticamente',async()=>{
 const f=create();f.permission='denied';await f.api.tick();
 assert.equal(f.status,'denied');assert.equal(f.scheduled.length,0);assert.equal(f.requests,0);
 await f.api.requestPermission();assert.equal(f.requests,1);assert.equal(f.scheduled.length,0);
});
test('Android | cancela futura al cambiar estado/cuenta y rechaza aviso anterior',async()=>{
 const f=create();await f.api.tick();const n=f.scheduled[0];f.scope='different';await f.api.tick();
 assert.equal(f.cancelled[0],n.id);assert.equal(f.scheduled.length,2);
 f.time=5000;assert.equal(await f.api.handleAction(hash(n,'skip')),false);
 assert.equal(f.changed,0);
});
test('Android | acción rápida sólo vigente, posposición programa nueva ocurrencia',async()=>{
 const f=create();await f.api.tick();const n=f.scheduled[0];
 assert.equal(await f.api.handleAction(hash(n,'skip')),false); // aún no corresponde
 f.time=5000;f.map.delete(n.id);f.delivered.set(n.id,n);
 assert.equal(await f.api.handleAction(hash(n,'snooze')),true);
 assert.equal(f.changed,1);assert.equal(f.scheduled.length,2);
 assert.equal(f.delivered.size,0);assert.equal(f.scheduled[1].schedule.at.getTime(),5000+900000);
 assert.equal(await f.api.handleAction(hash(n,'start')),false);assert.equal(f.changed,1);
 assert.deepEqual(f.state.movimientos,[]);
});
test('Android | una alarma futura cancelada puede volver a programarse al regresar al ámbito',async()=>{
 const f=create();await f.api.tick();const n=f.scheduled[0];f.scope=null;await f.api.tick();
 assert.equal(f.map.size,0);assert.equal(f.cancelled[0],n.id);
 f.scope='synthetic';await f.api.tick();assert.equal(f.scheduled.length,2);assert.equal(f.map.size,1);
});
