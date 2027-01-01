import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

const dom = new JSDOM(`<!doctype html><html><body>
  <div id="mainSummaryValue"></div>
  <div id="mainSummarySub"></div>
  <div id="financialPositionZone"></div>
  <div id="activitySourceZone"></div>
  <select id="abonoDeudaSelect"></select>
</body></html>`, { url: 'https://hecagus.test/index.html' });

globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.localStorage = dom.window.localStorage;
globalThis.Option = dom.window.Option;

const Data = await import('../js/02_data.js');
const Render = await import('../js/03_render.js');
const CalendarUI = await import('../js/14_calendar_ui.js');
const Life = await import('../js/21_financial_life_v27.js');
const Home = await import('../js/23_home_semantics.js');
const Goals = await import('../js/11_savings_goals.js');

function resetState() {
  localStorage.clear();
  Data.restaurar(JSON.stringify(Data.createEmptyState()));
  Data.saldoInicial(10000);
}

test('Fase 3 · nuevaDeuda rechaza cuota superior al total de la deuda sin mutar estado', () => {
  resetState();
  assert.throws(
    () => Data.nuevaDeuda('Préstamo inválido', 1000, 1500, 'Mensual', 15),
    /CUOTA_MAYOR_TOTAL/
  );
  assert.equal(Data.getState().deudas.length, 0);

  // Cuota igual al total sí es válida (pago único o liquidación en una exhibición)
  Data.nuevaDeuda('Pago único', 1000, 1000, 'Unico', 15);
  assert.equal(Data.getState().deudas.length, 1);
  assert.equal(Data.getState().deudas[0].montoCuota, 1000);

  // Cuota menor al total es válida y al quedar saldo menor a la cuota se muestra acotada
  Data.nuevaDeuda('Tarjeta', 1000, 400, 'Mensual', 15);
  const card = Data.getState().deudas[1];
  Data.abonarDeuda(card.id); // saldo 600
  Data.abonarDeuda(card.id); // saldo 200 (< cuota 400)
  Render.renderAdmin();
  const optionText = [...document.getElementById('abonoDeudaSelect').options].find(o => o.value === card.id)?.textContent || '';
  assert.match(optionText, /\$200\.00/);
});

test('Fase 3 · Panel separa Dinero comprometido, Dinero que debes reservar, Dinero disponible para ahorrar y Dinero realmente libre', () => {
  resetState();
  const now = new Date();
  const futureDay = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 10);
  const futureIso = `${futureDay.getFullYear()}-${String(futureDay.getMonth() + 1).padStart(2, '0')}-${String(futureDay.getDate()).padStart(2, '0')}`;

  // Obligación futura ($3,000), presupuesto necesario ($2,000), meta reservada ($1,000)
  Home.createHouseholdExpense({ name: 'Renta', amount: 3000, category: 'Vivienda', kind: 'obligation', frequency: 'monthly', nextDueDate: futureIso });
  Home.createHouseholdExpense({ name: 'Despensa', amount: 2000, category: 'Alimentación', kind: 'budget', frequency: 'monthly' });
  const goal = Goals.createSavingsGoal({ name: 'Emergencias', targetAmount: 5000 });
  Goals.contributeToSavingsGoal(goal.id, 1000);

  const pos = Life.financialPosition();
  // cash = 10000, reserved = 1000, dueNow = 0, availableToday = 9000
  // planningReserve = 2000, savingsAvailableNow = 7000
  // committed = 3000 (obligación dentro de 45 días) + 2000 (presupuesto) = 5000 (o 8000 si hay 2 ocurrencias en 45 días)
  CalendarUI.renderFinancialPositionPanel();
  const text = document.getElementById('financialPositionZone').textContent;

  assert.doesNotMatch(text, /Para apartar hoy/i);
  assert.match(text, /Dinero comprometido/);
  assert.match(text, /Dinero que debes reservar/);
  assert.match(text, /Dinero disponible para ahorrar/);
  assert.match(text, /Dinero realmente libre/);
  assert.ok(text.includes(`$${pos.planningReserve.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`));
  assert.ok(text.includes(`$${pos.savingsAvailableNow.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`));
});
