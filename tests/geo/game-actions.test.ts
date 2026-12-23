import { test } from 'node:test';
import assert from 'node:assert/strict';
import { REASON_TEXT, newRequestKey, reasonText, runGameAction } from '../../apps/client/src/gameplay/gameActions.ts';

/** UIX-10 / I-06 client side, 22 Dec 2026: a request key runs its action once, as the server does. */

test('one key, one run: a repeat gets the stored answer', async () => {
  let runs = 0;
  const key = newRequestKey('t');
  const a = await runGameAction(key, () => { runs++; return { ok: true, value: 'paid' } as const; });
  const b = await runGameAction(key, () => { runs++; return { ok: true, value: 'paid again' } as const; });
  assert.equal(runs, 1);
  assert.deepEqual(a, b);
});

test('two sends at once with one key: one run, both get its answer', async () => {
  let runs = 0;
  const key = newRequestKey('t');
  const exec = () => { runs++; return { ok: true, value: runs } as const; };
  const [a, b] = await Promise.all([runGameAction(key, exec), runGameAction(key, exec)]);
  assert.equal(runs, 1);
  assert.deepEqual(a, b);
});

test('a refusal is stored too, and a thrown error is a refusal, not a success', async () => {
  const key = newRequestKey('t');
  const r = await runGameAction(key, () => ({ ok: false, error: 'insufficient_funds', message: 'Not enough money.' }) as const);
  assert.equal(r.ok, false);
  let ran = false;
  assert.deepEqual(await runGameAction(key, () => { ran = true; return { ok: true, value: 1 } as const; }), r);
  assert.equal(ran, false);
  const thrown = await runGameAction(newRequestKey('t'), () => { throw new Error('boom'); });
  assert.equal(thrown.ok, false);
});

test('different keys are different actions; keys do not repeat', async () => {
  const keys = new Set(Array.from({ length: 500 }, () => newRequestKey('k')));
  assert.equal(keys.size, 500);
  let runs = 0;
  await runGameAction(newRequestKey('t'), () => { runs++; return { ok: true, value: 0 } as const; });
  await runGameAction(newRequestKey('t'), () => { runs++; return { ok: true, value: 0 } as const; });
  assert.equal(runs, 2);
});

test('every server refusal reason has words for the player', () => {
  for (const r of ['insufficient_funds', 'already_paid', 'wrong_step', 'job_already_active', 'origin_already_chosen', 'origin_after_activity', 'origin_not_available', 'unknown_attempt', 'not_active', 'stale_revision']) {
    assert.ok(REASON_TEXT[r], r);
  }
  assert.equal(reasonText('insufficient_funds'), REASON_TEXT.insufficient_funds);
  assert.equal(reasonText('insufficient_funds', 'Wallet short by ₦500.'), 'Wallet short by ₦500.', 'the game\'s own message comes first');
  assert.ok(reasonText(undefined).length > 0);
});

test('a lost answer is never stored as an outcome: the same key can still find out how it ended', async () => {
  const key = newRequestKey('t');
  const lost = await runGameAction(key, () => ({ ok: false, error: 'network', message: '' }) as never);
  assert.equal(lost.ok, false);
  const found = await runGameAction(key, () => ({ ok: true, value: 'it had gone through' }) as const);
  assert.deepEqual(found, { ok: true, value: 'it had gone through' });
  assert.doesNotMatch(REASON_TEXT.network, /Nothing was charged/);
});
