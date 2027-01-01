// Una instancia por actividad prevista. Los turnos pertenecen a 02_data.js.
function timestamp(value) {
  if (!Number.isSafeInteger(value) || value < 0 || value > 8640000000000000)
    throw new RangeError('Fecha inválida');
  return value;
}

export function plan(id, kind, remindAt = null) {
  if (typeof id !== 'string' || !id.trim() || !['study', 'exercise'].includes(kind))
    throw new TypeError('Actividad personal inválida');
  if (remindAt !== null) timestamp(remindAt);
  return { id, kind, remindAt, state: 'pending', changedAt: null };
}

export function applyAction(item, action, now, until) {
  timestamp(now);
  if (item.changedAt != null && now < item.changedAt) throw new RangeError('Evento anterior');
  const next = { ...item, changedAt: now };
  if (item.state === 'pending') {
    if (action === 'start') return { ...next, state: 'active', inicio: now };
    if (action === 'skip') return { ...next, state: 'skipped' };
    if (action === 'snooze' && timestamp(until) > now) return { ...next, remindAt: until };
  }
  if (item.state === 'active' && action === 'finish') {
    return { ...next, state: 'done', fin: now, durationMs: now - item.inicio };
  }
  throw new Error('Transición inválida');
}

// Sólo candidatos. El emisor debe deduplicar por usuario y clave antes del envío.
export function reminders(items, activeActivity, now, shiftThresholdMs = null) {
  timestamp(now);
  const due = new Map();
  for (const item of items) {
    if (item.state !== 'pending' || item.remindAt == null || timestamp(item.remindAt) > now) continue;
    const key = JSON.stringify([item.kind, item.id, item.remindAt]);
    due.set(key, { key, kind: item.kind, id: item.id });
  }
  if (activeActivity?.id && shiftThresholdMs !== null) {
    if (timestamp(shiftThresholdMs) === 0) throw new RangeError('Umbral inválido');
    const { id, inicio } = activeActivity;
    if (now - timestamp(inicio) >= shiftThresholdMs) {
      const key = JSON.stringify(['shift', id, inicio]);
      due.set(key, { key, kind: 'shift', id });
    }
  }
  return [...due.values()];
}
