import test from 'node:test';
import assert from 'node:assert/strict';
import { plan, applyAction, reminders } from '../js/domain/rumbo.js';

const t = Date.parse('2027-01-01T23:45:00-06:00');
const hour = 3600000;
const item = Object.freeze(plan('a', 'study', t));
const active = applyAction(item, 'start', t);
const done = applyAction(active, 'finish', t + hour);
const shift = Object.freeze({id:'w', sourceId:'s', inicio:t, kmInicial:null});

test('Rumbo | duración al cruzar medianoche', () => {
  assert.equal(done.durationMs, hour);
  assert.equal(item.state, 'pending');
});
test('Rumbo | ejercicio libre sin alerta implícita', () => {
  const exercise = plan('b', 'exercise');
  assert.deepEqual(reminders([exercise], null, t), []);
  assert.equal(applyAction(exercise, 'start', t).state, 'active');
});
test('Rumbo | no permite duplicar inicio o cierre', () => {
  assert.throws(() => applyAction(active, 'start', t));
  assert.throws(() => applyAction(done, 'finish', t + hour));
  assert.throws(() => applyAction(item, 'finish', t));
});
test('Rumbo | descarta marcas inválidas o invertidas', () => {
  assert.throws(() => applyAction(active, 'finish', t - 1));
  assert.throws(() => plan('x', 'study', NaN));
  assert.throws(() => applyAction(item, 'snooze', t, t));
});
test('Rumbo | posponer cambia la clave y el momento', () => {
  const later = applyAction(item, 'snooze', t, t + hour);
  assert.equal(reminders([later], null, t).length, 0);
  assert.notEqual(reminders([later], null, t + hour)[0].key, reminders([item], null, t)[0].key);
});
test('Rumbo | omitir una ocurrencia no completa ni cancela la siguiente', () => {
  const skipped = applyAction(item, 'skip', t);
  assert.equal(skipped.state, 'skipped');
  assert.deepEqual(reminders([active, done, skipped, plan('next','study', t + hour)], null, t + hour).map(x => x.id), ['next']);
});
test('Rumbo | una propuesta por clave, sin anticipar avisos', () => {
  assert.equal(reminders([item], null, t-1).length, 0);
  assert.equal(reminders([item,item], null, t).length, 1);
});
test('Rumbo | usa turno existente sin copiarlo ni cerrarlo', () => {
  assert.throws(() => plan('w','shift'));
  assert.equal(reminders([], shift, t + hour).length, 0);
  assert.equal(reminders([], shift, t + hour - 1, hour).length, 0);
  assert.deepEqual(reminders([], shift, t + hour, hour).map(x => x.id), ['w']);
  assert.deepEqual(reminders([], null, t + hour, hour), []);
  assert.equal(shift.fin, undefined);
});
