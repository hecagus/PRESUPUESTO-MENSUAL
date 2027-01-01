import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {OS_NAV,osNavSection} from '../js/ui/os-navigation.js';
import {buildHistoryEvents,filterHistoryEvents} from '../js/ui/history-filters.js';
const read=path=>readFile(new URL('../'+path,import.meta.url),'utf8');
test('cinco destinos de navegación, todas las vistas financieras identificadas',()=>{
  assert.deepEqual(OS_NAV.map(e=>e.page),['hoy','finanzas','home','wallet','admin']);
  assert.equal(osNavSection('hoy'),'hoy');
  for(const page of ['index','ingresos','gastos','deudas','historial','calendar','stats','inteligencia'])assert.equal(osNavSection(page),'finanzas');
});
test('seis secciones separadas y navegación hacia panel e historial',async()=>{
  const hub=await read('finanzas.html');
  for(const path of ['index','ingresos','gastos','home','wallet','deudas','admin','historial'])assert.match(hub,new RegExp('href="'+path+'\\.html"'));
  const debt=await read('deudas.html'),work=await read('admin.html');
  for(const id of ['btnDeudaNueva','btnAbonoCuota','listaDeudasAdmin']){assert.ok(debt.includes('id="'+id+'"'));assert.ok(!work.includes('id="'+id+'"'));}
  assert.ok(work.includes('id="btnRestoreBackup"'));
  assert.ok(work.includes('id="btnExportJSON"'));
  assert.ok(work.includes('id="activitySourceZone"'));
});
test('ingresos y gastos usan proyección filtrada de la misma fuente, no contabilizan transferencias o ajustes',async()=>{
  for(const [path,kind] of [['ingresos.html','income'],['gastos.html','expense']]){
    const html=await read(path);
    assert.match(html,new RegExp('id="historyKind" type="hidden" value="'+kind+'"'));
    assert.match(html,new RegExp('data-quick-action="'+kind+'"'));
    assert.match(html,/id="tablaBody"/);
  }
  const state={movimientos:[{fecha:'2026-12-30T12:00:00Z',tipo:'ingreso',monto:100},{fecha:'2026-12-30T12:00:01Z',tipo:'gasto',monto:20},{fecha:'2026-12-30T12:00:02Z',tipo:'transferencia',monto:50},{fecha:'2026-12-30T12:00:03Z',tipo:'ingreso',movementKind:'reconciliation',monto:40}]};
  const before=JSON.stringify(state),events=buildHistoryEvents(state);
  assert.equal(filterHistoryEvents(events,{kind:'income'}).length,1);
  assert.equal(filterHistoryEvents(events,{kind:'expense'}).length,1);
  assert.equal(JSON.stringify(state),before);
});
