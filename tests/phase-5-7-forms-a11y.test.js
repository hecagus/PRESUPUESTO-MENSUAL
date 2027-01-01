import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';

const dom = new JSDOM(`<!doctype html><html lang="es"><body data-page="wallet">
  <button id="triggerBtn" type="button">Abrir</button>
  <button data-platform-action="movement" type="button">Nuevo movimiento</button>
  <div id="appModal" class="modal-overlay" style="display:none">
    <div class="modal">
      <h3 id="modalTitle"></h3>
      <div id="modalBody"></div>
      <div class="modal-actions">
        <button id="modalCancel" type="button">Cancelar</button>
        <button id="modalConfirm" type="button">Guardar</button>
      </div>
    </div>
  </div>
</body></html>`, { url: 'https://hecagus.test/wallet.html' });

globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.localStorage = dom.window.localStorage;
globalThis.Option = dom.window.Option;
globalThis.CustomEvent = dom.window.CustomEvent;
globalThis.alert = msg => { throw new Error(`Unexpected alert: ${msg}`); };

const Data = await import('../js/02_data.js');
const { Modal } = await import('../js/03_render.js');
const PlatformUI = await import('../js/19_platform_ui.js');
const Home = await import('../js/23_home_semantics.js');

PlatformUI.initFinancialPlatformEvents(() => {});

function resetState() {
  localStorage.clear();
  Data.restaurar(JSON.stringify(Data.createEmptyState()));
  Data.saldoInicial(10000);
}

test('Fase 5 · nuevaDeuda valida rango de diaPago para mensual y semanal', () => {
  resetState();
  for (const bad of [0, -1, 32, 99, 1.5, 'abc']) {
    assert.throws(() => Data.nuevaDeuda('Deuda inválida', 1000, 200, 'Mensual', bad), /DIA_PAGO_INVALIDO/);
  }
  assert.throws(() => Data.nuevaDeuda('Semanal inválida', 1000, 200, 'Semanal', 8), /DIA_PAGO_INVALIDO/);
  assert.throws(() => Data.nuevaDeuda('Semanal texto', 1000, 200, 'Semanal', 'Lunes'), /DIA_PAGO_INVALIDO/);
  assert.equal(Data.getState().deudas.length, 0);

  Data.nuevaDeuda('Mensual válida', 1000, 200, 'Mensual', 15);
  Data.nuevaDeuda('Semanal válida', 1000, 200, 'Semanal', 7);
  assert.equal(Data.getState().deudas.length, 2);
});

test('Fase 5 · Wallet Nuevo movimiento unifica categorías y vincula presupuestos de Hogar', () => {
  resetState();
  const budget = Home.createHouseholdExpense({ name: 'Despensa', amount: 4000, category: 'Alimentación', kind: 'budget', frequency: 'monthly' });

  document.querySelector('[data-platform-action="movement"]').click();
  assert.equal(document.getElementById('appModal').style.display, 'flex');

  const descInput = document.querySelector('#modalBody [data-k="d"]');
  const amountInput = document.querySelector('#modalBody [data-k="m"]');
  const catSelect = document.querySelector('#modalBody [data-k="c"]');
  const homeSelect = document.querySelector('#modalBody [data-k="h"]');
  assert.equal(catSelect.tagName, 'SELECT');
  assert.ok(homeSelect, 'Wallet movement modal debe ofrecer selector de presupuesto de Hogar');

  descInput.value = 'Supermercado desde Wallet';
  amountInput.value = '900';
  catSelect.value = 'Alimentación';
  homeSelect.value = budget.id;
  document.getElementById('modalConfirm').click();

  assert.equal(document.getElementById('appModal').style.display, 'none');
  const status = Home.householdBudgetStatus().find(x => x.item.id === budget.id);
  assert.equal(status.spent, 900);
  assert.equal(status.remaining, 3100);
});

test('Fase 7 · Modal.show vincula labels, aplica ARIA, cierra con Escape y restaura foco', () => {
  const trigger = document.getElementById('triggerBtn');
  trigger.focus();

  Modal.show('Prueba accesible', [
    { label: 'Monto', key: 'm', type: 'number', min: 0.01, required: true }
  ], () => true);

  const modal = document.getElementById('appModal');
  assert.equal(modal.getAttribute('role'), 'dialog');
  assert.equal(modal.getAttribute('aria-modal'), 'true');
  assert.equal(modal.getAttribute('aria-labelledby'), 'modalTitle');

  const label = document.querySelector('#modalBody label');
  const input = document.querySelector('#modalBody input');
  assert.equal(label.htmlFor, input.id);
  assert.equal(input.inputMode, 'decimal');
  assert.equal(input.step, 'any');
  assert.equal(input.min, '0.01');
  assert.equal(document.activeElement, input);

  document.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.equal(modal.style.display, 'none');
  assert.equal(document.activeElement, trigger);
});

test('Fase 7 · todas las pantallas principales cumplen landmarks, idioma y ARIA de modales', async () => {
  const pages = ['index.html', 'home.html', 'wallet.html', 'admin.html', 'historial.html', 'calendar.html', 'stats.html', 'inteligencia.html'];
  for (const page of pages) {
    const html = await readFile(new URL(`../${page}`, import.meta.url), 'utf8');
    assert.match(html, /<html lang="es">/, `${page} debe declarar lang="es"`);
    assert.match(html, /<main\b/, `${page} debe contener landmark <main>`);
    assert.match(html, /<h1>/, `${page} debe contener encabezado <h1>`);
    assert.match(html, /<nav class="bottom-nav" aria-label="Navegación principal"><\/nav>/, `${page} debe contener nav principal accesible`);
    if (html.includes('id="appModal"')) {
      assert.match(html, /id="appModal"[^>]*role="dialog"/, `${page} #appModal debe tener role="dialog"`);
      assert.match(html, /id="appModal"[^>]*aria-modal="true"/, `${page} #appModal debe tener aria-modal="true"`);
      assert.match(html, /id="appModal"[^>]*aria-labelledby="modalTitle"/, `${page} #appModal debe tener aria-labelledby="modalTitle"`);
      assert.match(html, /id="modalCancel"[^>]*type="button"/, `${page} #modalCancel debe tener type="button"`);
      assert.match(html, /id="modalConfirm"[^>]*type="button"/, `${page} #modalConfirm debe tener type="button"`);
    }
  }
});

test('Auditoría en vivo · errores en modal no cierran el formulario ni borran lo escrito', () => {
  resetState();
  Modal.show('Nueva cuenta', [{ label: 'Nombre', key: 'n', value: '   ' }], () => 'Escribe un nombre válido.');
  const input = document.querySelector('#modalBody [data-k="n"]');
  input.value = '   ';
  document.getElementById('modalConfirm').click();
  assert.equal(document.getElementById('appModal').style.display, 'flex', 'El modal debe seguir abierto tras error');
  assert.equal(document.getElementById('modalError').textContent, 'Escribe un nombre válido.');
  assert.equal(document.querySelector('#modalBody [data-k="n"]').value, '   ');
  document.getElementById('modalCancel').click();
  assert.equal(document.getElementById('appModal').style.display, 'none');
});

test('Auditoría en vivo · tope MAX_MONEY, cuenta en pago de Hogar, período laboral cubierto y tema oscuro', async () => {
  resetState();
  const Accounts = await import('../js/15_accounts_engine.js');
  const Charts = await import('../js/04_charts.js');

  // Tope de montos ($999,999,999,999 rechazado)
  assert.throws(() => Accounts.recordUniversalMovement({ type: 'expense', description: 'Excesivo', amount: 999999999999, accountId: 'acct-personal' }), /MONTO_INVALIDO/);
  assert.throws(() => Data.nuevaDeuda('Excesiva', 999999999999, 1000, 'Mensual', 15), /TOTAL_INVALIDO/);
  assert.throws(() => Home.createHouseholdExpense({ name: 'Excesivo', amount: 999999999999, kind: 'budget', frequency: 'monthly' }), /MONTO_INVALIDO/);

  // Pago de Hogar permite elegir cuenta personal específica
  const bank = Accounts.createPersonalAccount({ name: 'BBVA', type: 'bank' });
  Accounts.transferBetweenAccounts({ fromAccountId: 'acct-personal', toAccountId: bank.id, amount: 3000 });
  const rent = Home.createHouseholdExpense({ name: 'Renta', amount: 2000, category: 'Vivienda', kind: 'obligation', frequency: 'monthly' });
  Home.recordHouseholdExpense(rent.id, 2000, Date.now(), { accountId: bank.id });
  assert.equal(Accounts.accountBalance(bank.id), 1000);
  assert.equal(Accounts.accountBalance('acct-personal'), 7000);

  // Ingreso vinculado a empleo de pago fijo marca el período como cubierto
  Data.crearFuenteTrabajo({ name: 'Oficina', kind: 'employment', compensation: 'monthly', trackTime: true });
  const job = Data.getState().workSources.at(-1);
  Accounts.recordUniversalMovement({ type: 'income', description: 'Nómina', amount: 12000, accountId: 'acct-personal', sourceId: job.id });
  assert.equal(Charts.resumenPeriodoFuente(Data.getState(), job.id).pagado, true);

  // Sin fondos blancos fijos #f8fafc en Cuentas (metas) ni Actividad
  const savingsUI = await readFile(new URL('../js/12_savings_ui.js', import.meta.url), 'utf8');
  const adminHtml = await readFile(new URL('../admin.html', import.meta.url), 'utf8');
  assert.doesNotMatch(savingsUI, /background:#f8fafc/i);
  assert.doesNotMatch(adminHtml, /background:#f8fafc/i);
});
