import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'https://hecagus.test/index.html' });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.localStorage = dom.window.localStorage;
globalThis.CustomEvent = dom.window.CustomEvent;

const Data = await import('../js/02_data.js');
const Accounts = await import('../js/15_accounts_engine.js');
const Home = await import('../js/23_home_semantics.js');
const Rules = await import('../js/domain/financial-rules.js');
const Health = await import('../js/18_health_goals.js');
const { STORAGE_KEY } = await import('../js/01_consts_utils.js');

function resetState(initialCash = 1000) {
  localStorage.clear();
  Data.restaurar(JSON.stringify(Data.createEmptyState()));
  if (initialCash > 0) Data.saldoInicial(initialCash);
}

test('Decisión 1 · sobregiros: efectivo bloquea, débito exige confirmación, crédito respeta límite y transferencias exigen saldo', () => {
  resetState(1000);
  const debit = Accounts.createPersonalAccount({ name: 'BBVA Débito', type: 'bank' });
  const credit = Accounts.createPersonalAccount({ name: 'Nu Crédito', type: 'credit', creditLimit: 3000 });
  Accounts.transferBetweenAccounts({ fromAccountId: 'acct-personal', toAccountId: debit.id, amount: 400 });
  // Efectivo = 600, Débito = 400, Crédito = 0 (límite 3000)

  // Efectivo bloquea saldo negativo en gasto universal, Hogar y abono de deuda
  assert.throws(() => Accounts.recordUniversalMovement({
    type: 'expense', description: 'Gasto efectivo excedido', amount: 700, accountId: 'acct-personal', enforceOverdraft: true
  }), /SALDO_EFECTIVO_INSUFICIENTE/);

  const rent = Home.createHouseholdExpense({ name: 'Renta', amount: 800, category: 'Vivienda', kind: 'obligation', frequency: 'monthly' });
  assert.throws(() => Home.recordHouseholdExpense(rent.id, 800, Date.now(), { accountId: 'acct-personal', enforceOverdraft: true }), /SALDO_EFECTIVO_INSUFICIENTE/);

  Data.nuevaDeuda('Préstamo', 2000, 700, 'Mensual', 15);
  const debt = Data.getState().deudas[0];
  assert.throws(() => Data.abonarDeuda(debt.id, Date.now(), { accountId: 'acct-personal', enforceOverdraft: true }), /SALDO_EFECTIVO_INSUFICIENTE/);

  // Débito exige confirmación explícita; con allowOverdraft:true sí permite
  assert.throws(() => Accounts.recordUniversalMovement({
    type: 'expense', description: 'Compra débito', amount: 500, accountId: debit.id, enforceOverdraft: true
  }), /CONFIRMAR_SOBREGIRO/);
  Accounts.recordUniversalMovement({
    type: 'expense', description: 'Compra débito confirmada', amount: 500, accountId: debit.id, enforceOverdraft: true, allowOverdraft: true
  });
  assert.equal(Accounts.accountBalance(debit.id), -100);

  // Crédito permite dentro del límite ($3,000) y bloquea al excederlo
  Accounts.recordUniversalMovement({
    type: 'expense', description: 'Compra TC', amount: 2500, accountId: credit.id, enforceOverdraft: true
  });
  assert.equal(Accounts.accountBalance(credit.id), -2500);
  assert.throws(() => Accounts.recordUniversalMovement({
    type: 'expense', description: 'Excede TC', amount: 600, accountId: credit.id, enforceOverdraft: true
  }), /LIMITE_CREDITO_EXCEDIDO/);

  // Transferencia exige saldo suficiente
  assert.throws(() => Accounts.transferBetweenAccounts({
    fromAccountId: 'acct-personal', toAccountId: debit.id, amount: 700
  }), /SALDO_CUENTA_INSUFICIENTE/);
});

test('Decisión 2 · editar, eliminar y archivar deudas con trazabilidad e integridad contable', () => {
  resetState(5000);
  Data.nuevaDeuda('Sin abonos', 2000, 500, 'Mensual', 10);
  const d1 = Data.getState().deudas[0];
  Data.editarDeuda(d1.id, { desc: 'Sin abonos editada', total: 2500, cuota: 500, frecuencia: 'Mensual', diaPago: 12 });
  const d1After = Data.getState().deudas.find(x => x.id === d1.id);
  assert.equal(d1After.saldo, 2500);
  assert.equal(d1After.auditLog.length, 1);
  assert.equal(d1After.auditLog[0].action, 'edit');
  Data.eliminarDeuda(d1.id);
  assert.equal(Data.getState().deudas.length, 0);

  // Deuda con abonos: no se puede eliminar ni bajar total debajo de lo pagado; sí editar respetando pagos y archivar conservando historial
  Data.nuevaDeuda('Con abonos', 2000, 500, 'Mensual', 10);
  const d2 = Data.getState().deudas[0];
  Data.abonarDeuda(d2.id); // pagado = 500, saldo = 1500
  assert.throws(() => Data.eliminarDeuda(d2.id), /DEUDA_CON_ABONOS/);
  assert.throws(() => Data.editarDeuda(d2.id, { total: 400, cuota: 400 }), /TOTAL_MENOR_PAGADO/);

  Data.editarDeuda(d2.id, { total: 1800, cuota: 600 });
  const d2Edited = Data.getState().deudas.find(x => x.id === d2.id);
  assert.equal(d2Edited.saldo, 1300); // 1800 - 500 pagados

  Data.archivarDeuda(d2.id, { reason: 'Renegociada' });
  const d2Archived = Data.getState().deudas.find(x => x.id === d2.id);
  assert.equal(d2Archived.archived, true);
  assert.equal(Rules.debtOutstanding(Data.getState(), d2Archived), 0);
  assert.equal(Data.pagosDeuda(d2.id).paid, 500, 'Historial de abonos debe conservarse intacto');
});

test('Decisión 3 · sincronización entre pestañas detecta cambios y evita sobrescrituras ciegas', () => {
  resetState(2000);
  let externalUpdates = 0;
  let conflicts = 0;
  document.addEventListener('budget:tab-conflict', () => { conflicts += 1; });
  Data.initCrossTabSync(() => { externalUpdates += 1; });

  // Simular escritura desde otra pestaña con revisión más reciente
  const disk = JSON.parse(localStorage.getItem(STORAGE_KEY));
  disk.profile.displayName = 'Actualizado en otra pestaña';
  const newRaw = JSON.stringify(disk);
  localStorage.setItem(STORAGE_KEY, newRaw);
  const currentRev = Number(localStorage.getItem(`${STORAGE_KEY}__tab_rev`)) || 0;
  localStorage.setItem(`${STORAGE_KEY}__tab_rev`, String(currentRev + 5));

  // Intentar guardar desde esta pestaña desactualizada debe bloquear sobrescritura
  assert.throws(() => Data.saveData(), /CONFLICTO_PESTANA/);
  assert.equal(conflicts, 1);

  // Evento storage sincroniza esta pestaña y dispara actualización de vistas
  const storageEvent = new dom.window.Event('storage');
  Object.defineProperty(storageEvent, 'key', { value: STORAGE_KEY });
  Object.defineProperty(storageEvent, 'newValue', { value: newRaw });
  window.dispatchEvent(storageEvent);

  assert.equal(externalUpdates, 1);
  assert.equal(Data.getState().profile.displayName, 'Actualizado en otra pestaña');
});

test('Decisión 4 · salario esperado por fuente distingue esperado vs recibido y evita distorsión por un cobro parcial', () => {
  resetState(2000);
  Data.crearFuenteTrabajo({
    name: 'Empleo base',
    kind: 'employment',
    compensation: 'monthly',
    incomeExpectationMode: 'fixed',
    expectedMonthlyIncome: 15000
  });
  Data.crearFuenteTrabajo({
    name: 'Comisiones',
    kind: 'freelance',
    compensation: 'variable',
    incomeExpectationMode: 'commission',
    expectedMonthlyIncome: 4000
  });
  Data.crearFuenteTrabajo({
    name: 'Sin definir',
    kind: 'other',
    compensation: 'variable',
    incomeExpectationMode: 'unknown',
    expectedMonthlyIncome: 9999
  });

  const [job, comm, unknown] = Data.getState().workSources;
  assert.equal(unknown.expectedMonthlyIncome, null);

  // Un solo cobro parcial de $500 no debe desplomar el ingreso proyectado de $15,000 a $500
  Accounts.recordUniversalMovement({ type: 'income', description: 'Anticipo', amount: 500, accountId: 'acct-personal', sourceId: job.id });
  const est = Rules.fixedIncomeEstimate(Data.getState(), job);
  assert.equal(est.basis, 'declared_with_partial_history');
  assert.equal(est.monthly, 15000);
  assert.equal(est.expectedMonthly, 15000);
  assert.equal(est.observedMonthly, 500);

  const proj = Rules.monthlyIncomeProjection(Data.getState(), new Date(), { includeVariable: true });
  assert.equal(proj.fixed, 15000);
  assert.equal(proj.declaredExpected, 19000);
  assert.equal(proj.total, 19000);

  // Salud financiera con gasto esencial de $4,000 no da 800% ni 0/100
  Home.createHouseholdExpense({ name: 'Renta', amount: 4000, category: 'Vivienda', kind: 'obligation', frequency: 'monthly' });
  const health = Health.financialHealth();
  assert.equal(health.monthlyIncome, 15000);
  assert.ok(health.ingresoRealPeriodo === 500);
  assert.ok(health.score > 0);
});
