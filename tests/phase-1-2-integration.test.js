import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body><header class="header"></header><button data-quick-action="expense">+ Gasto</button><button data-quick-action="income">+ Ingreso</button></body></html>', {
  url: 'https://hecagus.test/index.html'
});
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.localStorage = dom.window.localStorage;
globalThis.Option = dom.window.Option;
globalThis.alert = msg => { throw new Error(`Unexpected alert: ${msg}`); };

const Data = await import('../js/02_data.js');
const Charts = await import('../js/04_charts.js');
const Accounts = await import('../js/15_accounts_engine.js');
const Life = await import('../js/21_financial_life_v27.js');
const Home = await import('../js/23_home_semantics.js');
const Living = await import('../js/28_onboarding_living.js');
const History = await import('../js/ui/history-filters.js');
const QuickEntry = await import('../js/ui/quick-entry.js');

let recordedCalls = 0;
QuickEntry.initExperienceUI(() => { recordedCalls += 1; });

function resetState() {
  localStorage.clear();
  recordedCalls = 0;
  Data.restaurar(JSON.stringify(Data.createEmptyState()));
  Data.saldoInicial(10000);
}

function submitQuickEntry(type, { amount, description, category, householdId, sourceId }) {
  document.querySelector(`[data-quick-action="${type}"]`).click();
  const dialog = document.querySelector('dialog.quick-entry-dialog');
  assert.ok(dialog, `dialog for ${type} should open`);
  const amountEl = dialog.querySelector('#quickAmount');
  const descEl = dialog.querySelector('#quickDescription');
  const catEl = dialog.querySelector('#quickCategory');
  const homeEl = dialog.querySelector('#quickHousehold');
  const srcEl = dialog.querySelector('#quickSource');

  amountEl.value = String(amount);
  descEl.value = description;
  if (category !== undefined) {
    catEl.value = category;
    catEl.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
  }
  if (householdId !== undefined && homeEl) {
    homeEl.value = householdId;
    homeEl.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
  }
  if (sourceId !== undefined && srcEl) {
    srcEl.value = sourceId;
    srcEl.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
  }

  const snapshot = {
    selectedCategory: catEl.value,
    selectedHousehold: homeEl?.value ?? null,
    selectedSource: srcEl?.value ?? null
  };
  dialog.querySelector('form').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));
  assert.equal(document.querySelector('dialog.quick-entry-dialog'), null, 'dialog should close after saving');
  return snapshot;
}

test('flujo integral Fase 1: gastos rápidos descuentan Despensa y editar importe prevalece sobre initialBudget', () => {
  resetState();
  const now = new Date();
  Living.saveLivingSetup({
    housingMode: 'none',
    foodMode: 'budget',
    foodAmount: 4000,
    foodMonthlyAmount: 4000,
    foodFrequency: 'monthly'
  }, now);

  const status0 = Home.householdBudgetStatus(now).find(x => x.item.id === 'home-groceries');
  assert.equal(status0.budget, 4000);
  assert.equal(status0.spent, 0);
  assert.equal(status0.remaining, 4000);
  assert.equal(Life.financialPosition(now).free, 6000);

  // 1) Comida $1,250 seleccionando categoría Alimentación -> sugiere/vincula Despensa automáticamente
  const s1 = submitQuickEntry('expense', { amount: 1250, description: 'Comida', category: 'Alimentación' });
  assert.equal(s1.selectedHousehold, 'home-groceries');
  const status1 = Home.householdBudgetStatus().find(x => x.item.id === 'home-groceries');
  assert.equal(status1.spent, 1250);
  assert.equal(status1.remaining, 2750);
  assert.equal(Accounts.personalCashTotal(), 8750);
  assert.equal(Life.financialPosition().free, 6000);

  // 2) Comida $1,500
  submitQuickEntry('expense', { amount: 1500, description: 'Comida', category: 'Alimentación' });
  const status2 = Home.householdBudgetStatus().find(x => x.item.id === 'home-groceries');
  assert.equal(status2.spent, 2750);
  assert.equal(status2.remaining, 1250);

  // 3) Compra $700 vinculada explícitamente por concepto de Hogar
  const s3 = submitQuickEntry('expense', { amount: 700, description: 'Compra', householdId: 'home-groceries' });
  assert.equal(s3.selectedCategory, 'Alimentación');
  const status3 = Home.householdBudgetStatus().find(x => x.item.id === 'home-groceries');
  assert.equal(status3.spent, 3450);
  assert.equal(status3.remaining, 550);
  assert.equal(Accounts.personalCashTotal(), 6550);
  assert.equal(Life.financialPosition().free, 6000);

  // 4) Actualizar presupuesto de Despensa a $4,500 -> debe reflejarse de inmediato
  Home.updateHouseholdExpense('home-groceries', { amount: 4500 });
  const status4 = Home.householdBudgetStatus().find(x => x.item.id === 'home-groceries');
  assert.equal(status4.budget, 4500);
  assert.equal(status4.spent, 3450);
  assert.equal(status4.remaining, 1050);
  assert.equal(Life.financialPosition().free, 5500);

  // Historial conserva los 3 gastos sin duplicados
  const expensesInHistory = History.buildHistoryEvents(Data.getState()).filter(e => e.kind === 'expense');
  assert.equal(expensesInHistory.length, 3);
  assert.equal(recordedCalls, 3);
});

test('gasto rápido sin vincular no descuenta Despensa y obligaciones no se liquidan por captura rápida', () => {
  resetState();
  const now = new Date();
  Living.saveLivingSetup({
    housingMode: 'rent',
    housingAmount: 5000,
    housingDate: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-28`,
    foodMode: 'budget',
    foodAmount: 4000,
    foodMonthlyAmount: 4000,
    foodFrequency: 'monthly'
  }, now);

  submitQuickEntry('expense', { amount: 300, description: 'Café con amigos', category: 'Alimentación', householdId: '' });
  const status = Home.householdBudgetStatus(now).find(x => x.item.id === 'home-groceries');
  assert.equal(status.spent, 0);
  assert.equal(status.remaining, 4000);

  assert.throws(() => Accounts.recordUniversalMovement({
    type: 'expense',
    description: 'Renta directa',
    amount: 5000,
    accountId: 'acct-personal',
    category: 'Vivienda',
    householdExpenseId: 'home-housing'
  }), /GASTO_HOGAR_NO_ENCONTRADO/);
});

test('editar solo nombre conserva initialBudget; editar importe lo actualiza de inmediato', () => {
  resetState();
  const now = new Date(2026, 8, 25);
  Living.saveLivingSetup({
    housingMode: 'none',
    foodMode: 'budget',
    foodAmount: 200,
    foodMonthlyAmount: 6000,
    foodFrequency: 'monthly'
  }, now);

  Home.updateHouseholdExpense('home-groceries', { name: 'Despensa hogar' });
  assert.equal(Home.householdBudgetStatus(now).find(x => x.item.id === 'home-groceries').budget, 200);

  Home.updateHouseholdExpense('home-groceries', { amount: 6000 });
  assert.equal(Home.householdBudgetStatus(now).find(x => x.item.id === 'home-groceries').budget, 6000);
});

test('flujo integral Fase 2: ingreso rápido con fuente laboral se refleja en Trabajo, estadísticas e Historial', () => {
  resetState();
  Data.crearFuenteTrabajo({
    name: 'Reparto moto',
    kind: 'gig',
    compensation: 'per_shift',
    trackTime: true,
    trackDistance: true
  });
  const source = Data.getState().workSources.at(-1);

  const snap = submitQuickEntry('income', {
    amount: 850,
    description: 'Propina y bonos',
    sourceId: source.id
  });
  assert.equal(snap.selectedSource, source.id);
  assert.equal(snap.selectedCategory, 'Ingreso laboral');

  const state = Data.getState();
  const metrics = Charts.metricasFuente(state, source.id, { days: 7 });
  assert.equal(metrics.ingresos, 850);
  assert.equal(Accounts.personalCashTotal(), 10850);

  const incomeEvents = History.buildHistoryEvents(state).filter(e => e.kind === 'income' && e.title === 'Propina y bonos');
  assert.equal(incomeEvents.length, 1);
  assert.match(incomeEvents[0].meta, /Reparto moto/);

  assert.throws(() => Accounts.recordUniversalMovement({
    type: 'income',
    description: 'Fuente inexistente',
    amount: 100,
    accountId: 'acct-personal',
    sourceId: 'src-inexistente'
  }), /FUENTE_NO_ENCONTRADA/);
});
