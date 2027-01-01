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
