import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
if(!globalThis.crypto)globalThis.crypto=webcrypto;
globalThis.localStorage={m:new Map(),getItem(k){return this.m.get(k)??null;},setItem(k,v){this.m.set(k,String(v));},removeItem(k){this.m.delete(k);}};
const Data=await import('../js/02_data.js'), C=await import('../js/domain/captures.js'), R=await import('../js/domain/financial-rules.js'), F=await import('../js/29_financial_freshness.js');
const date=new Date(Date.now()-86400000),today=new Date(),fmt=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const yesterday=fmt(date),nowDay=fmt(today),hash=n=>n.toString(16).padStart(64,'0');
function state(){localStorage.setItem('presupuesto_state_owner_v1','owner-test');Data.restaurar(JSON.stringify({profile:{onboarded:true,displayName:'Prueba'},accounts:[{id:'bank',name:'Banco ficticio',type:'bank',ownership:'personal',active:true},{id:'fund',name:'Fondo ficticio',ownership:'third_party',type:'third_party',active:true}],workSources:[{id:'job',name:'Trabajo ficticio',kind:'gig',compensation:'per_shift',active:true,trackDistance:false,fuelPayer:'company',fundAccountId:'fund'}],movimientos:[],turnos:[],deudas:[],parametros:{},wallet:{sobres:[]}}));return Data.getState();}
const make=(kind,extra={})=>({kind,date:yesterday,sourceId:'job',accountId:'bank',received:true,external:true,amount:'100',...extra});
const submit=async(input,i)=>C.commitCapture(await C.prepareCapture(input,hash(i)));
test.beforeEach(state);
test('OCR estricto: fecha, horas, fuente, cuenta y ambigüedad',()=>{
 const p=C.matchCaptureLabels(C.parseCaptureText('Tipo: Turno\nFecha: 30/12/2026\nInicio: 08:00\nSalida: 12:00\nFuente: Trabajo ficticio'));
 assert.equal(p.values.kind,'shift');assert.equal(p.values.date,'2026-12-30');assert.equal(p.values.sourceId,'job');assert.equal(p.values.end,'12:00');
 const a=C.parseCaptureText('Saldo: $100.00\nGanancia: $200.00\nFecha: 31/02/2026');assert.deepEqual(new Set(a.ambiguous),new Set(['kind','amount','date']));
});
test('turno histórico sin duplicar ingreso; reabrir y deshacer',async()=>{
 const r=await submit(make('shift',{start:'08:00',end:'10:00'}),1);
 assert.equal(Data.getState().turnos[0].duracionMin,120);assert.equal(Data.getState().movimientos.length,0);
 Data.loadData();assert.equal(Data.getState().turnos.length,1);
 await assert.rejects(C.prepareCapture(make('shift',{start:'08:00',end:'10:00'}),hash(2)),/coincide/);
 C.undoCapture(r.id);assert.equal(Data.getState().turnos.length,0);await assert.rejects(C.prepareCapture(make('shift',{start:'08:00',end:'10:00'}),hash(1)),/ya registrada/);
});
test('ganancia no recibida rechazada; explícita a banco; repetición y recorte no duplican',async()=>{
 await assert.rejects(C.prepareCapture(make('earning',{received:false}),hash(1)),/realmente|efectivamente/);
 let r=await submit(make('earning'),1);assert.equal(R.accountLedgerBalance(Data.getState(),'bank'),100);
 await assert.rejects(C.prepareCapture(make('earning'),hash(2)),/duplicado/);
 C.undoCapture(r.id);assert.equal(R.accountLedgerBalance(Data.getState(),'bank'),0);
});
test('depósito empresarial no es efectivo; transferencia propia se rechaza',async()=>{
 await assert.rejects(C.prepareCapture(make('deposit',{external:false}),hash(1)),/externo/);
 const r=await submit(make('deposit',{accountId:'fund'}),2);assert.equal(R.personalCash(Data.getState()),0);assert.equal(R.accountLedgerBalance(Data.getState(),'fund'),100);
 C.undoCapture(r.id);assert.equal(R.accountLedgerBalance(Data.getState(),'fund'),0);
});
test('saldo conciliado aumenta saldo pero no ingresos observados; no renueva vigencia',async()=>{
 const r=await submit(make('balance',{date:nowDay,amount:'25'}),1);let s=Data.getState();
 assert.equal(R.accountLedgerBalance(s,'bank'),25);assert.equal(R.observedTotals(s).income,0);assert.equal(s.movimientos[0].movementKind,'reconciliation');
 C.undoCapture(r.id);assert.equal(R.accountLedgerBalance(s,'bank'),0);
});
test('saldo histórico, fecha futura, cuenta ausente y fuente ausente se rechazan',async()=>{
 await assert.rejects(C.prepareCapture(make('balance'),hash(1)),/hoy/);
 await assert.rejects(C.prepareCapture(make('earning',{date:'2999-01-01'}),hash(1)),/Fecha/);
 await assert.rejects(C.prepareCapture(make('earning',{accountId:''}),hash(1)),/cuenta/);
 await assert.rejects(C.prepareCapture(make('earning',{sourceId:''}),hash(1)),/fuente/);
});
test('pendiente de auditoría siete días no se puede saltar con captura',async()=>{
 Data.getState().financialPlan={freshness:{lastConfirmedAt:new Date(Date.now()-10*86400000).toISOString()}};Data.saveData();
 assert.equal(F.financialFreshness().stale,true);
 await assert.rejects(C.prepareCapture(make('balance',{date:nowDay}),hash(1)),/siete días/);
});
test('vista previa obsoleta ante cambio de cuenta/usuario o movimiento',async()=>{
 const p=await C.prepareCapture(make('earning'),hash(1));state();assert.throws(()=>C.commitCapture(p),/cambiaron/);
 const q=await C.prepareCapture(make('earning'),hash(2));Data.getState().accounts[0].name='Cambio';assert.throws(()=>C.commitCapture(q),/cambiaron/);
});
test('registro editado no se borra automáticamente',async()=>{
 const r=await submit(make('earning'),1);Data.getState().movimientos[0].monto=101;Data.saveData();
 assert.throws(()=>C.undoCapture(r.id),/cambió/);
});
test('misma imagen interpretada distinto en dos dispositivos exige resolver y conserva sólo una operación',async()=>{
 const {mergeStates}=await import('../js/26_sync_merge.js');const base=structuredClone(Data.getState());
 await submit(make('earning'),1);const local=structuredClone(Data.getState());
 Data.restaurar(JSON.stringify(base));await submit(make('earning',{amount:'200'}),1);const remote=structuredClone(Data.getState());
 const preview=mergeStates(local,remote,base);const conflict=preview.conflicts.find(x=>x.kind==='capture_duplicate');assert.ok(conflict);
 const result=mergeStates(local,remote,base,{[conflict.path]:'remote'});assert.equal(result.state.movimientos.length,1);assert.equal(result.state.movimientos[0].monto,200);assert.equal(result.state.captureRegistry.length,1);
});

test('escritura externa en otra pestaña impide confirmar sin recarga',async()=>{
 const p=await C.prepareCapture(make('earning'),hash(1));const raw=JSON.parse(localStorage.getItem('moto_finanzas_vFinal'));raw.profile.displayName='otra pestaña';localStorage.setItem('moto_finanzas_vFinal',JSON.stringify(raw));
 assert.throws(()=>C.commitCapture(p),/otra pestaña/);assert.equal(JSON.parse(localStorage.getItem('moto_finanzas_vFinal')).profile.displayName,'otra pestaña');
});
test('cambio de propietario sin restauración bloquea preparar, confirmar y revertir',async()=>{
 const r=await submit(make('earning'),1);const p=await C.prepareCapture(make('earning',{amount:'110'}),hash(2));
 localStorage.setItem('presupuesto_state_owner_v1','other-owner');
 assert.throws(()=>C.commitCapture(p),/cuenta cambió|otra pestaña/);
 await assert.rejects(C.prepareCapture(make('earning',{amount:'120'}),hash(3)),/cuenta cambió/);
 assert.throws(()=>C.undoCapture(r.id),/cuenta cambió/);assert.equal(Data.getState().movimientos.length,1);
});
test('reversión de fondo con consumo posterior se bloquea',async()=>{
 const r=await submit(make('deposit',{accountId:'fund'}),1);
 Data.getState().cargasCombustible.push({id:'fuel-test',fecha:new Date().toISOString(),costo:40,pagador:'empresa',accountId:'fund',sourceId:'job'});Data.sanearDatos();
 assert.throws(()=>C.undoCapture(r.id),/consumo/);assert.equal(R.accountLedgerBalance(Data.getState(),'fund'),60);
});
test('misma operación semántica de dos imágenes se resuelve como captura y libro atómicos',async()=>{
 const {mergeStates}=await import('../js/26_sync_merge.js');const base=structuredClone(Data.getState());
 const first=await submit(make('earning'),1);const local=structuredClone(Data.getState());
 Data.restaurar(JSON.stringify(base));const second=await submit(make('earning'),2);const remote=structuredClone(Data.getState());
 // Reproduce distinct freshness stamps; they still require independent resolution.
 local.financialPlan.freshness.lastConfirmedAt='2026-12-31T00:00:00.000Z';remote.financialPlan.freshness.lastConfirmedAt='2026-12-31T00:00:00.001Z';
 assert.equal(first.id,second.id);const unresolved=mergeStates(local,remote,base);const conflict=unresolved.conflicts.find(x=>x.kind==='capture_operation');assert.ok(conflict);
 const result=mergeStates(local,remote,base,{[conflict.path]:'remote','/financialPlan/freshness/lastConfirmedAt':'remote'});assert.equal(result.conflicts.length,0);
 assert.equal(result.state.captureRegistry[0].imageHash,hash(2));assert.equal(result.state.movimientos.length,1);
 Data.restaurar(JSON.stringify(result.state));C.undoCapture(second.id);assert.equal(R.accountLedgerBalance(Data.getState(),'bank'),0);
});
