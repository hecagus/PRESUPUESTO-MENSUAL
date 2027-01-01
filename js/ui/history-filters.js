/* Fase B/4 · Historial filtrable con edición, anulación y deshacer con trazabilidad. */
import { fmtMoney, safeFloat } from '../01_consts_utils.js';
import { getState } from '../02_data.js';
import { getPersonalAccounts, isEditableUniversalMovement, editUniversalMovement, voidUniversalMovement, restoreVoidedMovement } from '../15_accounts_engine.js';
import { HOME_CATEGORIES, HOME_KINDS, householdItems } from '../23_home_semantics.js';

const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fold = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es-MX');
const nameOf = (items, id, fallback) => items.find(x => x.id === id)?.name || fallback;
const validDate = value => Number.isFinite(new Date(value).getTime());
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
const INCOME_CATEGORIES = ['Ingreso laboral', 'Ingreso extra', 'Reembolso', 'Trabajo', 'Ventas', 'Otro'];
const LINKABLE_HOME_KINDS = ['budget', 'reserve', 'optional'];

export function buildHistoryEvents(state) {
  const s = state || {}, events = [];
  const accounts = s.accounts || [], sources = s.workSources || [];
  for (const m of s.movimientos || []) {
    const reconcile = m.movementKind === 'reconciliation';
    const transfer = m.tipo === 'transferencia';
    const voided = m.voided === true;
    const kind = reconcile ? 'reconciliation' : transfer ? 'transfer' : m.tipo === 'ingreso' ? 'income' : 'expense';
    const title = transfer ? 'Transferencia' : m.desc || 'Movimiento';
    const meta = transfer
      ? nameOf(accounts, m.fromAccountId, 'Cuenta') + ' → ' + nameOf(accounts, m.toAccountId, 'Cuenta')
      : [m.categoria || '', m.accountId ? nameOf(accounts, m.accountId, 'Cuenta') : '', !voided && m.affectsPersonal === false ? 'No afecta patrimonio' : '', m.sourceId ? nameOf(sources, m.sourceId, '') : '', voided && m.voidReason ? 'Motivo: ' + m.voidReason : ''].filter(Boolean).join(' · ');
    events.push({
      id: m.id, fecha: m.fecha, title, meta, kind, amount: safeFloat(m.monto),
      editable: isEditableUniversalMovement(m), voided, edited: Boolean(m.editedAt),
      status: voided ? 'Anulado' : reconcile ? 'Ajuste de saldo' : transfer ? 'Entre cuentas' : m.categoria === 'Sistema' ? 'Registro de sistema' : m.editedAt ? 'Editado' : 'Registrado'
    });
  }
  for (const t of s.turnos || []) {
    events.push({ fecha:t.fecha, title:'Actividad · ' + nameOf(sources, t.sourceId, 'Trabajo'),
      meta:safeFloat(t.duracionHoras).toFixed(1) + ' h' + (safeFloat(t.kmRecorrido)>0 ? ' · ' + safeFloat(t.kmRecorrido).toFixed(0) + ' km' : ''),
      kind:'activity', amount:null, status:'Jornada registrada' });
  }
  for (const f of s.fondosCombustibleEmpresa || []) {
    events.push({fecha:f.fecha, title:f.desc || 'Fondo de empresa · ' + nameOf(sources, f.sourceId, 'Trabajo'),
      meta:'Fondos de terceros · no son patrimonio', kind:'thirdparty', amount:safeFloat(f.monto), status:'Fondo de empresa'});
  }
  for (const c of (s.cargasCombustible || []).filter(x => x.pagador === 'empresa')) {
    const account=nameOf(accounts,c.accountId,'');
    events.push({fecha:c.fecha,title:'Combustible' + (c.gasolinera ? ' · ' + c.gasolinera : ''),
      meta:[nameOf(sources,c.sourceId,'Uso personal'),account,safeFloat(c.litros).toFixed(2)+' L','fondo de tercero'].filter(Boolean).join(' · '),
      kind:'thirdparty',amount:-safeFloat(c.costo),status:'Pagado por empresa'});
  }
  return events.filter(e=>validDate(e.fecha)).sort((a,b)=>new Date(b.fecha)-new Date(a.fecha));
}

export function filterHistoryEvents(events, options={}, now=new Date()) {
  const query=fold(options.query).trim(), kind=options.kind || 'all', days=Number(options.days || 0);
  const cutoff=days>0 ? new Date(now.getTime()-days*86400000).getTime() : -Infinity;
  return events.filter(e =>
    (kind==='all'||e.kind===kind) &&
    new Date(e.fecha).getTime()>=cutoff &&
    (!query||fold([e.title,e.meta,e.status,e.amount == null?'':e.amount].join(' ')).includes(query))
  );
}

function openEditMovementDialog(movementId, onChanged) {
  const state = getState(), m = (state.movimientos || []).find(x => x.id === movementId);
  if (!m || !isEditableUniversalMovement(m) || m.voided) return;
  const accounts = getPersonalAccounts({ activeOnly: true });
  if (!accounts.length) return;
  const dialog = el('dialog', 'quick-entry-dialog');
  dialog.setAttribute('aria-label', 'Editar movimiento');
  const form = el('form', 'quick-entry-form');
  const heading = el('h2', '', m.tipo === 'ingreso' ? 'Editar ingreso' : 'Editar gasto');
  const help = el('p', 'quick-entry-help', 'El cambio queda registrado en la bitácora del movimiento y actualiza saldos y presupuestos.');
  const makeInput = (labelText, id, typeName, value, opts = {}) => {
    const label = el('label', 'quick-entry-label', labelText);
    const input = el('input', 'input-control');
    input.id = id; input.name = id; input.type = typeName; input.required = true; input.value = String(value ?? '');
    if (opts.step) input.step = opts.step;
    if (opts.min) input.min = opts.min;
    label.append(input);
    return { label, input };
  };
  const amount = makeInput('Monto (MXN)', 'editMoveAmount', 'number', m.monto, { step: '0.01', min: '0.01' });
  const description = makeInput('Concepto', 'editMoveDesc', 'text', m.desc);
  description.input.maxLength = 120;
  const accountLabel = el('label', 'quick-entry-label', 'Cuenta personal');
  const account = el('select', 'input-control'); account.id = 'editMoveAccount';
  for (const a of accounts) account.add(new Option(a.name, a.id));
  if (accounts.some(a => a.id === m.accountId)) account.value = m.accountId;
  accountLabel.append(account);

  const cats = m.tipo === 'gasto' ? [...HOME_CATEGORIES] : [...INCOME_CATEGORIES];
  if (m.categoria && !cats.includes(m.categoria)) cats.push(m.categoria);
  const categoryLabel = el('label', 'quick-entry-label', 'Categoría');
  const category = el('select', 'input-control'); category.id = 'editMoveCategory';
  for (const c of cats) category.add(new Option(c, c));
  category.value = m.categoria || (m.tipo === 'gasto' ? 'Otros' : 'Otro');
  categoryLabel.append(category);

  let householdSelect = null, householdLabel = null, sourceSelect = null, sourceLabel = null;
  if (m.tipo === 'gasto') {
    const items = householdItems({ activeOnly: true }).filter(x => LINKABLE_HOME_KINDS.includes(x.kind));
    if (items.length) {
      householdLabel = el('label', 'quick-entry-label', 'Presupuesto o concepto de Hogar (opcional)');
      householdSelect = el('select', 'input-control'); householdSelect.id = 'editMoveHousehold';
      householdSelect.add(new Option('Sin vincular (gasto general)', ''));
      for (const item of items) householdSelect.add(new Option(`${HOME_KINDS[item.kind]?.icon || '•'} ${item.name} (${item.category})`, item.id));
      householdSelect.value = m.householdExpenseId || '';
      householdLabel.append(householdSelect);
    }
  } else {
    const sources = (state.workSources || []).filter(s => s && s.active !== false && s.status !== 'paused' && s.status !== 'ended');
    if (sources.length) {
      sourceLabel = el('label', 'quick-entry-label', 'Fuente laboral (opcional)');
      sourceSelect = el('select', 'input-control'); sourceSelect.id = 'editMoveSource';
      sourceSelect.add(new Option('Sin fuente laboral (ingreso personal)', ''));
      for (const s of sources) sourceSelect.add(new Option(s.name, s.id));
      sourceSelect.value = m.sourceId || '';
      sourceLabel.append(sourceSelect);
    }
  }

  const error = el('p', 'quick-entry-error'); error.setAttribute('role', 'alert');
  const actions = el('div', 'quick-entry-actions');
  const cancel = el('button', 'btn btn-outline', 'Cancelar'); cancel.type = 'button';
  const confirmBtn = el('button', 'btn btn-primary', 'Guardar cambios'); confirmBtn.type = 'submit';
  actions.append(cancel, confirmBtn);
  form.append(heading, help, amount.label, description.label, accountLabel, categoryLabel, ...(householdLabel ? [householdLabel] : []), ...(sourceLabel ? [sourceLabel] : []), error, actions);
  dialog.append(form); document.body.append(dialog);
  const close = () => { if (dialog.open && typeof dialog.close === 'function') dialog.close(); else dialog.remove(); };
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  cancel.addEventListener('click', close);
  form.addEventListener('submit', event => {
    event.preventDefault();
    try {
      editUniversalMovement(movementId, {
        amount: Number(amount.input.value),
        description: description.input.value,
        accountId: account.value,
        category: category.value,
        ...(householdSelect ? { householdExpenseId: householdSelect.value || null } : {}),
        ...(sourceSelect ? { sourceId: sourceSelect.value || null } : {})
      });
      close();
      onChanged?.();
      renderHistory();
    } catch (err) {
      console.error('Editar movimiento:', err);
      error.textContent = 'No se pudieron guardar los cambios. Revisa los datos.';
    }
  });
  if (typeof dialog.showModal === 'function') dialog.showModal(); else { dialog.setAttribute('open', ''); dialog.classList.add('quick-entry-fallback'); }
  amount.input.focus();
}

function openVoidMovementDialog(movementId, onChanged) {
  const state = getState(), m = (state.movimientos || []).find(x => x.id === movementId);
  if (!m || !isEditableUniversalMovement(m) || m.voided) return;
  const dialog = el('dialog', 'quick-entry-dialog');
  dialog.setAttribute('aria-label', 'Anular movimiento');
  const form = el('form', 'quick-entry-form');
  const heading = el('h2', '', 'Anular movimiento');
  const help = el('p', 'quick-entry-help', `Se conservará «${m.desc || 'Movimiento'}» (${fmtMoney(m.monto)}) en el Historial como anulado y se revertirá su efecto en saldos y presupuestos. Podrás deshacer la anulación cuando quieras.`);
  const reasonLabel = el('label', 'quick-entry-label', 'Motivo (opcional)');
  const reasonInput = el('input', 'input-control');
  reasonInput.id = 'voidMoveReason'; reasonInput.type = 'text'; reasonInput.maxLength = 120; reasonInput.placeholder = 'Ej. Error de captura o duplicado';
  reasonLabel.append(reasonInput);
  const error = el('p', 'quick-entry-error'); error.setAttribute('role', 'alert');
  const actions = el('div', 'quick-entry-actions');
  const cancel = el('button', 'btn btn-outline', 'Cancelar'); cancel.type = 'button';
  const confirmBtn = el('button', 'btn btn-danger', 'Anular movimiento'); confirmBtn.type = 'submit';
  actions.append(cancel, confirmBtn);
  form.append(heading, help, reasonLabel, error, actions);
  dialog.append(form); document.body.append(dialog);
  const close = () => { if (dialog.open && typeof dialog.close === 'function') dialog.close(); else dialog.remove(); };
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  cancel.addEventListener('click', close);
  form.addEventListener('submit', event => {
    event.preventDefault();
    try {
      voidUniversalMovement(movementId, { reason: reasonInput.value });
      close();
      onChanged?.();
      renderHistory();
    } catch (err) {
      console.error('Anular movimiento:', err);
      error.textContent = 'No se pudo anular el movimiento.';
    }
  });
  if (typeof dialog.showModal === 'function') dialog.showModal(); else { dialog.setAttribute('open', ''); dialog.classList.add('quick-entry-fallback'); }
  confirmBtn.focus();
}

let bound = false;
let changeHandler = null;
export function initHistoryFilters(onChanged) {
  if (onChanged) changeHandler = onChanged;
  if (bound || !document.getElementById('historySearch')) return;
  bound = true;
  for (const id of ['historySearch', 'historyKind', 'historyDays']) {
    document.getElementById(id)?.addEventListener(id === 'historySearch' ? 'input' : 'change', renderHistory);
  }
  document.getElementById('historyClear')?.addEventListener('click', () => {
    document.getElementById('historySearch').value = '';
    document.getElementById('historyKind').value = 'all';
    document.getElementById('historyDays').value = '0';
    renderHistory();
    document.getElementById('historySearch').focus();
  });
  document.getElementById('tablaBody')?.addEventListener('click', event => {
    const btn = event.target.closest('[data-history-action]');
    if (!btn) return;
    const action = btn.dataset.historyAction, id = btn.dataset.id;
    if (!id) return;
    if (action === 'edit') return openEditMovementDialog(id, changeHandler);
    if (action === 'void') return openVoidMovementDialog(id, changeHandler);
    if (action === 'restore') {
      try { restoreVoidedMovement(id); changeHandler?.(); renderHistory(); } catch (err) { console.error(err); }
    }
  });
}

export function renderHistory() {
  const body = document.getElementById('tablaBody'); if (!body) return;
  const all = buildHistoryEvents(getState());
  const events = filterHistoryEvents(all, {
    query: document.getElementById('historySearch')?.value,
    kind: document.getElementById('historyKind')?.value,
    days: document.getElementById('historyDays')?.value
  });
  const shown = events.slice(0, 200);
  const count = document.getElementById('historyCount');
  if (count) count.textContent = events.length
    ? 'Mostrando ' + shown.length + ' de ' + events.length + ' coincidencias (total: ' + all.length + ').'
    : 'Sin coincidencias. Total de registros: ' + all.length + '.';
  body.innerHTML = shown.map(e => {
    const date = new Date(e.fecha);
    const day = date.toLocaleDateString('es-MX', { day: 'numeric', month: 'short' });
    const time = date.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });
    let value = '—';
    if (e.amount !== null) {
      const sign = e.kind === 'transfer' ? '⇄ ' : e.kind === 'reconciliation' ? '± ' : e.kind === 'income' || e.kind === 'thirdparty' && e.amount >= 0 ? '+' : e.kind === 'expense' || e.kind === 'thirdparty' && e.amount < 0 ? '-' : '';
      value = sign + fmtMoney(Math.abs(e.amount));
    }
    const actionBar = e.editable
      ? (e.voided
        ? '<div class="history-row-actions" style="margin-top:6px"><button type="button" class="btn btn-outline" style="width:auto;padding:3px 8px;font-size:.75rem" data-history-action="restore" data-id="' + escapeHTML(e.id) + '">Deshacer anulación</button></div>'
        : '<div class="history-row-actions" style="margin-top:6px;display:flex;gap:6px"><button type="button" class="btn btn-outline" style="width:auto;padding:3px 8px;font-size:.75rem" data-history-action="edit" data-id="' + escapeHTML(e.id) + '">Editar</button><button type="button" class="btn btn-outline" style="width:auto;padding:3px 8px;font-size:.75rem" data-history-action="void" data-id="' + escapeHTML(e.id) + '">Anular</button></div>')
      : '';
    const rowStyle = e.voided ? ' style="opacity:.62"' : '';
    const titleMarkup = e.voided ? '<s>' + escapeHTML(e.title) + '</s>' : escapeHTML(e.title);
    return '<tr class="history-row' + (e.voided ? ' history-row--voided' : '') + '" data-kind="' + e.kind + '"' + rowStyle + '><td><time datetime="' + escapeHTML(e.fecha) + '">' + escapeHTML(day) + '</time><small>' + escapeHTML(time) + '</small></td>' +
      '<td><strong>' + titleMarkup + '</strong><small>' + escapeHTML(e.meta) + '</small><span class="history-state history-state--' + e.kind + '">' + escapeHTML(e.status) + '</span>' + actionBar + '</td>' +
      '<td class="history-amount history-amount--' + e.kind + '">' + (e.voided ? '<s>' + escapeHTML(value) + '</s>' : escapeHTML(value)) + '</td></tr>';
  }).join('') || '<tr><td colspan="3" class="history-empty">No hay registros para estos filtros.</td></tr>';
}
