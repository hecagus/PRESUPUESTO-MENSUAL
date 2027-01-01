import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';
import {createGoal,updateGoal,archiveGoal,confirmDailyCount,goalProgress,goalSuggestion,readTechnicalLog,dayKey} from '../js/domain/rumbo-goals.js';
import {mergeStates} from '../js/26_sync_merge.js';
import {plan,applyAction} from '../js/domain/rumbo.js';
const T=Date.parse('2027-01-04T13:00:00Z');
const day=86400000;
const options={title:'Aprender',kind:'study',metric:'count',period:'weekly',target:3,timeZone:'America/Mexico_City'};
const make=(patch={})=>createGoal({items:[]},{...options,...patch},T,'g1');
const first=r=>r.goals[0];
const completed=(id,kind,start,duration=3600000)=>applyAction(applyAction(plan(id,kind),'start',start),'finish',start+duration);
test('solo sesiones terminadas válidas y del periodo; no duplica agenda',()=>{
  const r=make(), rows=[completed('a','study',T),completed('b','exercise',T),plan('p','study'),completed('old','study',T-day),completed('future','study',T+day),{...completed('bad','study',T),durationMs:0}];rows.push(rows[0]);
  const before=JSON.stringify(r);
  const p=goalProgress(first(r),rows,T+3600000);
  assert.equal(p.count,1);assert.equal(p.observations,1);assert.match(goalSuggestion(p),/faltan 2/);assert.equal(JSON.stringify(r),before);
});
test('minutos sumados antes de redondear; ningún registro no es cero confirmado',()=>{
  const r=make({metric:'minutes',target:1});
  const p=goalProgress(first(r),[],T);assert.equal(p.status,'insufficient');assert.match(goalSuggestion(p),/No hay datos suficientes/);
  assert.equal(goalProgress(first(r),[completed('a','study',T,30000),completed('b','study',T+60000,30000)],T+100000).count,1);
});
test('frecuencia semanal flexible cruza lunes Puebla, no depende del TZ del servidor',()=>{
  const start=Date.parse('2027-01-04T04:00:00Z'), end=Date.parse('2027-01-04T06:01:00Z');
  const r=createGoal({},options,start,'g');
  assert.equal(dayKey(start,options.timeZone),'2027-01-03');
  assert.equal(goalProgress(first(r),[completed('a','study',start,1000)],end).status,'insufficient');
  assert.equal(goalProgress(first(r),[completed('b','study',end,1000)],end+1000).count,1);
});
test('frecuencias diario mensual total cambian con calendario establecido',()=>{
  for(const period of ['daily','monthly','total']){
    const r=make({period});const p=goalProgress(first(r),[completed('a','study',T)],T+40*day);
    assert.equal(p.count,period==='total'?1:0);
  }
});
test('editar objetivo preserva registros válidos sin volver a contabilizar',()=>{
  let r=make({kind:'manual',period:'total'});
  r=confirmDailyCount(r,'g1',2,T+100,'e1');
  r=updateGoal(r,'g1',{...options,kind:'manual',period:'total',target:24},T+200,'rev1');
  assert.equal(first(r).revisions.length,2);
  assert.equal(goalProgress(first(r),[],T+201).count,2);
  r=confirmDailyCount(r,'g1',3,T+300,'e2');
  assert.equal(first(r).records.length,1);assert.equal(goalProgress(first(r),[],T+301).count,3);
  r=updateGoal(r,'g1',{...options,kind:'exercise'},T+500,'rev2');
  assert.equal(goalProgress(first(r),[],T+600).status,'insufficient');
  assert.equal(first(r).records.length,1);
});
test('confirmación manual explícita: cero, corrección, duplicado, validación y archivo',()=>{
  let r=make({kind:'manual'});
  r=confirmDailyCount(r,'g1',0,T+50,'a');assert.equal(goalProgress(first(r),[],T+100).status,'open');
  assert.equal(confirmDailyCount(r,'g1',0,T+60,'b'),r);
  r=confirmDailyCount(r,'g1',3,T+70,'c');assert.equal(first(r).records.length,1);assert.equal(goalProgress(first(r),[],T+100).status,'met');
  assert.throws(()=>confirmDailyCount(r,'g1',-1,T+100,'d'),/GOAL_RECORD/);
  assert.throws(()=>confirmDailyCount(r,'g1',1,T+60,'e'),/GOAL_DATE/);
  r=archiveGoal(r,'g1',T+100,'f');assert.equal(first(r).records.length,1);
  assert.throws(()=>confirmDailyCount(r,'g1',3,T+100,'z'),/GOAL_NOT_FOUND/);
});
test('bitácora filtra campos arbitrarios y no almacena descripción ni credencial',()=>{
  let r=make({title:'dato privado'});
  r.log.push({id:'x',event:'goal-created',at:T,credential:'x',title:'secreto'},{event:'password',at:T});
  const log=readTechnicalLog(r);assert.equal(log.length,2);assert.deepEqual(log[0],{event:'goal-created',at:T});
  assert.equal(JSON.stringify(log).includes('secreto'),false);
});
test('ediciones separadas en fusión preservan agenda, metas y finanzas sin doble contabilización',()=>{
  const base={rumbo:{items:[],goals:[],log:[]},movimientos:[],wallet:{saldo:0,sobres:[]}},local=structuredClone(base),remote=structuredClone(base);
  local.rumbo=createGoal(local.rumbo,options,T,'local');
  remote.rumbo.items.push(completed('remote','study',T));
  const {state,conflicts}=mergeStates(local,remote,base);assert.deepEqual(conflicts,[]);
  assert.equal(state.rumbo.goals.length,1);assert.equal(state.rumbo.items.length,1);assert.deepEqual(state.movimientos,[]);
});
test('interfaz real: registro y nueva carga offline conservan sólo la cuenta y no cambian finanzas',async()=>{
  const dom=new JSDOM(await readFile(new URL('../goals.html',import.meta.url),'utf8'),{url:'https://local.example/goals.html'});
  globalThis.document=dom.window.document;globalThis.localStorage=dom.window.localStorage;globalThis.CustomEvent=dom.window.CustomEvent;
  const Data=await import('../js/02_data.js'),UI=await import('../js/ui/rumbo-goals.js');
  Data.restaurar(JSON.stringify({profile:{onboarded:true},parametros:{},movimientos:[],wallet:{saldo:0,sobres:[]}}));
  UI.initRumboGoals();const $=id=>document.getElementById(id);
  $('goalTitle').value='<script>dato</script>';$('goalKind').value='manual';$('goalKind').dispatchEvent(new dom.window.Event('change'));$('goalTarget').value='4';$('goalForm').dispatchEvent(new dom.window.Event('submit',{cancelable:true}));
  assert.equal(Data.getState().rumbo.goals.length,1);assert.equal($('rumboGoals').querySelector('script'),null);
  const count=$('rumboGoals').querySelector('input');count.value='2';Array.from($('rumboGoals').querySelectorAll('button')).find(b=>b.textContent==='Confirmar registro').click();
  const storage=JSON.parse(localStorage.getItem('moto_finanzas_vFinal'));assert.equal(storage.rumbo.goals[0].records[0].count,2);assert.deepEqual(storage.movimientos,[]);
  Data.loadData();UI.renderRumboGoals();assert.match($('rumboGoals').textContent,/2 de 4/);
  const stale=Array.from($('rumboGoals').querySelectorAll('button')).find(b=>b.textContent==='Confirmar registro');Data.restaurar(JSON.stringify({profile:{onboarded:true},parametros:{},movimientos:[],wallet:{saldo:0,sobres:[]}}));
  stale.click();assert.deepEqual(Data.getState().rumbo,{items:[]});UI.renderRumboGoals();assert.match($('rumboGoals').textContent,/Todavía no hay metas/);
  delete globalThis.document;delete globalThis.localStorage;delete globalThis.CustomEvent;dom.window.close();
});
