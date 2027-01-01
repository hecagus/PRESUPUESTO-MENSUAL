import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';
import * as Data from '../js/02_data.js';
import {mergeStates} from '../js/26_sync_merge.js';
import {STORAGE_KEY} from '../js/01_consts_utils.js';
import {planOccurrence,transitionOccurrence} from '../js/domain/rumbo-state.js';

const ownerKey='presupuesto_state_owner_v1';
const t=Date.parse('2027-01-01T15:00:00Z');
const fresh=()=>({...Data.createEmptyState(),profile:{...Data.createEmptyState().profile,onboarded:true},movimientos:[{id:'initial',tipo:'ingreso',monto:200,fecha:'2026-12-31T00:00:00Z',categoria:'Sistema',accountId:'acct-personal',affectsPersonal:true}]});
function setup(){
  const map=new Map();
  globalThis.localStorage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,String(v)),removeItem:k=>map.delete(k)};
  localStorage.setItem(ownerKey,'alice');
  Data.restaurar(JSON.stringify(fresh()));
}
const financial=()=>JSON.stringify([Data.getState().movimientos,Data.getState().turnos,Data.getState().wallet,Data.getState().activeActivity,Data.getState().financialPlan]);
test('Rumbo hoy: 7 días sintéticos, recarga offline, duración y sin movimientos nuevos',()=>{
  setup();const before=financial();
  for(let i=0;i<7;i++){
    const day=t+i*86400000,id='study'+i;
    Data.programarRumbo({id,kind:'study'},'alice',day);
    Data.loadData();
    const item=Data.getState().rumbo.items.find(x=>x.id===id);
    Data.actuarRumbo(id,'finish',day+30*60000,null,item,'alice');
    Data.loadData();
    assert.equal(Data.getState().rumbo.items.find(x=>x.id===id).durationMs,1800000);
  }
  assert.equal(financial(),before);assert.equal(Data.getState().rumbo.items.length,7);assert.equal(Data.getState().rumbo.pilotDays.length,7);
});
test('Rumbo hoy: posponer, omitir y rechazar clic repetido sin escribir',()=>{
  setup();
  Data.programarRumbo({id:'x',kind:'exercise',remindAt:t},'alice');
  const old=Data.getState().rumbo.items[0];
  Data.actuarRumbo('x','snooze',t,t+900000,old,'alice');
  const saved=localStorage.getItem(STORAGE_KEY);
  assert.throws(()=>Data.actuarRumbo('x','skip',t,null,old,'alice'),/RUMBO_OCURRENCIA_CAMBIO/);
  assert.equal(localStorage.getItem(STORAGE_KEY),saved);
  const pending=Data.getState().rumbo.items[0];
  Data.actuarRumbo('x','skip',t+1000,null,pending,'alice');
  assert.equal(Data.getState().rumbo.items[0].state,'skipped');assert.throws(()=>Data.programarRumbo({id:'x',kind:'exercise'},'alice'));
});
test('Rumbo hoy: otro dispositivo y cambio de usuario no pisan registros',()=>{
  setup();Data.programarRumbo({id:'alice1',kind:'study'},'alice');
  const alice=localStorage.getItem(STORAGE_KEY),updated=JSON.parse(alice);
  updated.rumbo.items.push({id:'remote',kind:'exercise',state:'pending',remindAt:null,changedAt:null});
  localStorage.setItem(STORAGE_KEY,JSON.stringify(updated));
  assert.throws(()=>Data.programarRumbo({id:'stale',kind:'study'},'alice'),/RUMBO_ESTADO_CAMBIO/);
  Data.loadData();assert.equal(Data.getState().rumbo.items.length,2);
  localStorage.setItem(ownerKey,'bob');Data.restaurar(JSON.stringify(fresh()));
  assert.throws(()=>Data.programarRumbo({id:'old',kind:'study'},'alice'),/RUMBO_CUENTA_CAMBIO/);
  assert.equal(Data.getState().rumbo.items.length,0);
  Data.programarRumbo({id:'bob1',kind:'study'},'bob');
  localStorage.setItem(ownerKey,'alice');Data.restaurar(alice);
  assert.deepEqual(Data.getState().rumbo.items.map(i=>i.id),['alice1']);
});
test('Rumbo hoy: respaldo legado no genera actividad, respaldo moderno restaura sin duplicar',()=>{
  setup();const legacy=fresh();delete legacy.rumbo;Data.restaurar(JSON.stringify(legacy));
  assert.deepEqual(Data.getState().rumbo.items,[]);
  Data.programarRumbo({id:'x',kind:'study'},'alice',t);
  const backup=JSON.stringify(Data.getState());Data.restaurar(backup);Data.restaurar(backup);
  assert.equal(Data.getState().rumbo.items.length,1);assert.equal(Data.getState().rumbo.items[0].inicio,t);
});
test('Rumbo hoy: fusiones independientes por id, transición incompatible atómica',()=>{
  const base=fresh();base.rumbo.items=planOccurrence(base,{id:'a',kind:'study'});
  const l=structuredClone(base),r=structuredClone(base);
  l.rumbo.items=planOccurrence(l,{id:'l',kind:'study'});
  r.rumbo.items=planOccurrence(r,{id:'r',kind:'exercise'});
  assert.deepEqual(mergeStates(l,r,base).state.rumbo.items.map(i=>i.id).sort(),['a','l','r']);
  l.rumbo.items=transitionOccurrence(l,'a','start',t);
  r.rumbo.items=transitionOccurrence(r,'a','skip',t+1);
  const conflict=mergeStates(l,r,base);assert.equal(conflict.conflicts.length,1);
  assert.equal(conflict.conflicts[0].kind,'rumbo_occurrence');
  const resolved=mergeStates(l,r,base,{[conflict.conflicts[0].path]:'remote'});
  const item=resolved.state.rumbo.items[0];assert.equal(item.state,'skipped');assert.equal(item.inicio,undefined);
});
test('Rumbo hoy: UI crea, inicia, termina y muestra el turno sin modificarlo',async()=>{
  setup();const html=await readFile(new URL('../hoy.html',import.meta.url),'utf8');
  const dom=new JSDOM(html,{url:'https://synthetic.example/hoy.html'});
  globalThis.window=dom.window;globalThis.document=dom.window.document;
  const {initRumboToday,renderRumboToday}=await import('../js/ui/rumbo-today.js');
  const cleanup=initRumboToday(()=>{});
  try{
    document.getElementById('rumboStartNow').click();
    assert.equal(Data.getState().rumbo.items[0].state,'active');
    let finish=[...document.querySelectorAll('#rumboItems button')].find(b=>b.textContent==='Finalizar');
    finish.click();finish.click();
    assert.equal(Data.getState().rumbo.items[0].state,'done');
    assert.equal(Data.getState().rumbo.items.length,1);
    assert.match(document.getElementById('rumboHistory').textContent,/Terminada/);
    assert.equal(Data.getState().movimientos.length,1);
    Data.crearFuenteTrabajo({name:'Trabajo sintético',kind:'employment',id:'source',trackTime:true,trackDistance:false});
    Data.iniciarActividad('source');const shift=structuredClone(Data.getState().activeActivity);
    renderRumboToday();assert.match(document.getElementById('rumboShift').textContent,/Trabajo sintético en curso/);
    assert.deepEqual(Data.getState().activeActivity,shift);assert.equal(Data.getState().turnos.length,0);
  }finally{cleanup?.();dom.window.close();}
});
