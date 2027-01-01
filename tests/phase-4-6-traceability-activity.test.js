import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';

const dom = new JSDOM(`<!doctype html><html><body>
  <div id="todayActivityZone"></div>
  <div id="activityPerformanceZone"></div>
  <input id="historySearch" />
  <select id="historyKind"><option value="all">Todos</option></select>
  <select id="historyDays"><option value="0">Todo</option></select>
  <button id="historyClear" type="button"></button>
  <small id="historyCount"></small>
  <table><tbody id="tablaBody"></tbody></table>
</body></html>`, { url: 'https://hecagus.test/historial.html' });

globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.localStorage = dom.window.localStorage;
globalThis.Option = dom.window.Option;
globalThis.confirm = () => true;

const Data = await import('../js/02_data.js');
const Render = await import('../js/03_render.js');
const Charts = await import('../js/04_charts.js');
const Accounts = await import('../js/15_accounts_engine.js');
const Home = await import('../js/23_home_semantics.js');
const Insights = await import('../js/25_activity_insights.js');
const History = await import('../js/ui/history-filters.js');

let historyChangeCalls = 0;
History.initHistoryFilters(() => { historyChangeCalls += 1; });

function resetState() {
  localStorage.clear();
  historyChangeCalls = 0;
  Data.restaurar(JSON.stringify(Data.createEmptyState()));
  Data.saldoInicial(10000);
}

test('Fase 6 · rendimiento por hora exige duración mínima y evita millones por hora', () => {
  resetState();
  Data.crearFuenteTrabajo({ name: 'Reparto', kind: 'gig', compensation: 'per_shift', trackTime: true, trackDistance: false });
  const source = Data.getState().workSources.at(-1);
  const now = new Date();
  // Jornada de 1 segundo con $500 de ingreso -> no debe extrapolar $1,800,000/h
  Data.getState().turnos.push({
    id: 'shift-1s', sourceId: source.id, fecha: now.toISOString(),
    inicio: now.getTime() - 1000, fin: now.getTime(), duracionMin: 1 / 60, duracionHoras: 1 / 3600, ganancia: 500, kmRecorrido: 0
  });
  Accounts.recordUniversalMovement({ type: 'income', description: 'Entrega rápida', amount: 500, accountId: 'acct-personal', sourceId: source.id, date: now });

  const shortMetrics = Charts.metricasFuente(Data.getState(), source.id, { days: 7, now });
  assert.equal(shortMetrics.hourlyValid, false);
  assert.equal(shortMetrics.ingresoHora, 0);
  assert.equal(shortMetrics.netoHora, 0);

  Insights.renderActivityInsights();
  assert.doesNotMatch(document.getElementById('activityPerformanceZone').textContent, /\/h/);

  // Con 2 horas reales acumuladas sí calcula rendimiento por hora ($250/h)
  Data.getState().turnos.push({
    id: 'shift-2h', sourceId: source.id, fecha: now.toISOString(),
    inicio: now.getTime() - 7200000, fin: now.getTime(), duracionMin: 120, duracionHoras: 2, ganancia: 0, kmRecorrido: 0
  });
  const validMetrics = Charts.metricasFuente(Data.getState(), source.id, { days: 7, now });
  assert.equal(validMetrics.hourlyValid, true);
  assert.ok(validMetrics.ingresoHora > 249 && validMetrics.ingresoHora < 251);

  Insights.renderActivityInsights();
  assert.match(document.getElementById('activityPerformanceZone').textContent, /\/h/);
});

test('Fase 6 · finalizar jornada sin campos no abre formulario vacío', async () => {
  const initSrc = await readFile(new URL('../js/05_init.js', import.meta.url), 'utf8');
  assert.match(initSrc, /if\(!fields\.length\)\{[\s\S]*Modal\.confirm\(`Finalizar · \$\{source\.name\}`/);
});

test('Fase 6 · #todayActivityZone refleja movimientos reales de hoy y excluye anulados', () => {
  resetState();
  Render.renderIndex();
  assert.match(document.getElementById('todayActivityZone').textContent, /Sin actividad registrada hoy/);

  const move = Accounts.recordUniversalMovement({ type: 'expense', description: 'Comida', amount: 250, accountId: 'acct-personal', category: 'Alimentación' });
  Render.renderIndex();
  const textWithExpense = document.getElementById('todayActivityZone').textContent;
  assert.doesNotMatch(textWithExpense, /Sin actividad registrada hoy/);
  assert.match(textWithExpense, /Comida/);
  assert.match(textWithExpense, /-\$250\.00/);

  Accounts.voidUniversalMovement(move.id, { reason: 'Error de captura' });
  Render.renderIndex();
  assert.match(document.getElementById('todayActivityZone').textContent, /Sin actividad registrada hoy/);
});

test('Fase 4 · edición, anulación y deshacer en Historial conservan trazabilidad y actualizan saldos y presupuestos', () => {
  resetState();
  const budget = Home.createHouseholdExpense({ name: 'Despensa', amount: 4000, category: 'Alimentación', kind: 'budget', frequency: 'monthly' });
  const move = Accounts.recordUniversalMovement({
    type: 'expense', description: 'Comida', amount: 1200, accountId: 'acct-personal',
    category: 'Alimentación', householdExpenseId: budget.id
  });

  History.renderHistory();
  const editBtn = document.querySelector(`[data-history-action="edit"][data-id="${move.id}"]`);
  assert.ok(editBtn, 'Debe mostrar botón Editar en Historial');
  editBtn.click();

  const dialog = document.querySelector('dialog.quick-entry-dialog');
  assert.ok(dialog, 'Debe abrir diálogo de edición');
  dialog.querySelector('#editMoveAmount').value = '1500';
  dialog.querySelector('#editMoveDesc').value = 'Supermercado';
  dialog.querySelector('form').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));

  assert.equal(document.querySelector('dialog.quick-entry-dialog'), null);
  assert.equal(Accounts.personalCashTotal(), 8500);
  assert.equal(Home.householdBudgetStatus().find(x => x.item.id === budget.id).spent, 1500);
  assert.equal(Home.householdBudgetStatus().find(x => x.item.id === budget.id).remaining, 2500);
  const storedAfterEdit = Data.getState().movimientos.find(m => m.id === move.id);
  assert.equal(storedAfterEdit.auditLog.length, 1);
  assert.equal(storedAfterEdit.auditLog[0].action, 'edit');
  assert.equal(storedAfterEdit.auditLog[0].before.monto, 1200);
  assert.equal(storedAfterEdit.auditLog[0].before.desc, 'Comida');
  assert.match(document.getElementById('tablaBody').textContent, /Editado/);

  // Anular desde Historial (diálogo DOM sin window.confirm) -> revierte saldo y presupuesto conservando el registro
  const voidBtn = document.querySelector(`[data-history-action="void"][data-id="${move.id}"]`);
  assert.ok(voidBtn);
  voidBtn.click();
  const voidDialog = document.querySelector('dialog.quick-entry-dialog');
  assert.ok(voidDialog, 'Debe abrir diálogo DOM de confirmación de anulación');
  voidDialog.querySelector('#voidMoveReason').value = 'Compra duplicada';
  voidDialog.querySelector('form').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
  assert.equal(document.querySelector('dialog.quick-entry-dialog'), null);

  assert.equal(Accounts.personalCashTotal(), 10000);
  assert.equal(Home.householdBudgetStatus().find(x => x.item.id === budget.id).spent, 0);
  assert.equal(Home.householdBudgetStatus().find(x => x.item.id === budget.id).remaining, 4000);
  const storedAfterVoid = Data.getState().movimientos.find(m => m.id === move.id);
  assert.equal(storedAfterVoid.voided, true);
  assert.equal(storedAfterVoid.auditLog.length, 2);
  assert.equal(storedAfterVoid.auditLog[1].action, 'void');
  assert.match(document.getElementById('tablaBody').textContent, /Anulado/);

  // Deshacer anulación desde Historial -> vuelve a aplicar monto editado y deja rastro
  const restoreBtn = document.querySelector(`[data-history-action="restore"][data-id="${move.id}"]`);
  assert.ok(restoreBtn);
  restoreBtn.click();

  assert.equal(Accounts.personalCashTotal(), 8500);
  assert.equal(Home.householdBudgetStatus().find(x => x.item.id === budget.id).spent, 1500);
  const storedAfterRestore = Data.getState().movimientos.find(m => m.id === move.id);
  assert.equal(storedAfterRestore.voided, false);
  assert.equal(storedAfterRestore.auditLog.length, 3);
  assert.equal(storedAfterRestore.auditLog[2].action, 'restore');
  assert.equal(historyChangeCalls, 3);

  // Movimientos protegidos (sistema/conciliación) no son editables ni anulables
  const sysMove = Data.getState().movimientos.find(m => m.categoria === 'Sistema');
  assert.throws(() => Accounts.editUniversalMovement(sysMove.id, { amount: 1 }), /MOVIMIENTO_NO_EDITABLE/);
  assert.throws(() => Accounts.voidUniversalMovement(sysMove.id), /MOVIMIENTO_NO_EDITABLE/);
});
