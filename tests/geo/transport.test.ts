/**
 * Local transport: taxi fares (packages/shared/src/transport.ts), the taxi trip payment rules
 * (apps/client/src/gameplay/taxiTrip.ts) and car ownership gating (vehicleOwnershipCore.ts).
 * Run: npm run test:geo
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TAXI_TARIFF, taxiQuote, walkMinutes } from '../../packages/shared/src/transport.ts';
import { quoteTrip, taxi, type TaxiWallet } from '../../apps/client/src/gameplay/taxiTrip.ts';
import { EMPTY_OWNERSHIP, isOwnershipState, myCar, type OwnedVehicle } from '../../apps/client/src/gameplay/vehicleOwnershipCore.ts';

function wallet(balance: number) {
  const done = new Set<string>();
  const log: { key: string; amount: number }[] = [];
  const w: TaxiWallet & { log: typeof log; bal: () => number } = {
    log,
    bal: () => balance,
    balance: () => balance,
    chargeOnce(key, amount) {
      if (done.has(key)) return { ok: true };
      if (amount > balance) return { ok: false, message: 'Not enough money.' };
      done.add(key); balance -= amount; log.push({ key, amount }); return { ok: true };
    },
    refund(key, amount) { if (done.has(key)) return; done.add(key); balance += amount; log.push({ key, amount: -amount }); },
  };
  return w;
}
const dest = { label: 'Wema Bank', x: 0, z: 0, districtId: 'wuse-2' };

test('taxi fares: one consistent model — minimum, monotonic in distance, rounded to ₦50, shown with time', () => {
  assert.equal(taxiQuote(0).fare, TAXI_TARIFF.minimum);
  let prev = 0;
  for (let m = 0; m <= 20_000; m += 250) {
    const q = taxiQuote(m);
    assert.ok(q.fare >= prev, `monotonic at ${m}`);
    assert.equal(q.fare % TAXI_TARIFF.roundTo, 0);
    assert.ok(q.minutes >= 1);
    prev = q.fare;
  }
  assert.deepEqual(taxiQuote(3_000), taxiQuote(3_000), 'deterministic');
  assert.ok(taxiQuote(10_000).fare > taxiQuote(1_000).fare);
  assert.ok(walkMinutes(1200) >= 14 && walkMinutes(1200) <= 16);
});

test('taxi payment: charged once on boarding, never before; cancel before boarding is free', () => {
  const w = wallet(5000);
  let s = quoteTrip('t1', 1500, taxiQuote(1500), dest);
  s = taxi.request(s, w);
  assert.equal(s.phase, 'requested');
  assert.equal(w.bal(), 5000, 'no charge on request');
  s = taxi.board(s, w);
  assert.equal(s.phase, 'boarded');
  assert.equal(w.bal(), 5000 - s.quote.fare);
  // repeated boarding taps change nothing
  const again = taxi.board(s, w);
  assert.equal(again, s);
  assert.equal(w.log.length, 1);
  s = taxi.arrive(taxi.depart(s));
  assert.equal(s.phase, 'arrived');
  // cancel before boarding
  const w2 = wallet(5000);
  const c = taxi.cancel(taxi.request(quoteTrip('t2', 800, taxiQuote(800), dest), w2));
  assert.equal(c.phase, 'cancelled');
  assert.equal(w2.bal(), 5000);
  // cancel after boarding is not possible (the ride runs to the destination)
  const b = taxi.board(taxi.request(quoteTrip('t3', 800, taxiQuote(800), dest), w2), w2);
  assert.equal(taxi.cancel(b).phase, 'boarded');
});

test('taxi payment: not enough money fails without a charge; an aborted ride is refunded once', () => {
  const poor = wallet(300);
  const s = taxi.request(quoteTrip('t4', 2000, taxiQuote(2000), dest), poor);
  assert.equal(s.phase, 'failed');
  assert.equal(poor.bal(), 300);
  assert.equal(poor.log.length, 0);
  const w = wallet(5000);
  let r = taxi.depart(taxi.board(taxi.request(quoteTrip('t5', 2000, taxiQuote(2000), dest), w), w));
  const fare = r.quote.fare;
  r = taxi.abort(r, w, 'The road is closed.');
  assert.equal(r.phase, 'refunded');
  assert.equal(w.bal(), 5000);
  assert.equal(taxi.abort(r, w, 'again').phase, 'refunded');
  assert.deepEqual(w.log.map((l) => l.amount), [fare, -fare], 'one charge, one refund');
  // out-of-order transitions are refused
  const q = quoteTrip('t6', 500, taxiQuote(500), dest);
  assert.equal(taxi.board(q, w), q);
  assert.equal(taxi.arrive(q), q);
});

test('My Car: not available when no car is owned; gated on the model, location and status', () => {
  const env = { modelReady: (t: string) => t === 'ready_type', districtId: 'wuse-2' };
  assert.deepEqual(myCar(EMPTY_OWNERSHIP, env), { ok: false, reason: 'none-owned', message: "You don't own a car yet." });
  const car = (p: Partial<OwnedVehicle>): OwnedVehicle => ({ id: 'v1', typeId: 'ready_type', name: 'My Saloon', plate: null, parked: { districtId: 'wuse-2', x: 0, z: 0, yaw: 0 }, status: 'parked', ...p });
  assert.equal(myCar({ version: 1, vehicles: [car({})] }, env).ok, true);
  assert.equal((myCar({ version: 1, vehicles: [car({ typeId: 'old_model' })] }, env) as { reason: string }).reason, 'model-missing');
  assert.equal((myCar({ version: 1, vehicles: [car({ parked: { districtId: 'garki-ii', x: 0, z: 0, yaw: 0 } })] }, env) as { reason: string }).reason, 'elsewhere');
  assert.equal((myCar({ version: 1, vehicles: [car({ status: 'in-use' })] }, env) as { reason: string }).reason, 'in-use');
  // the car the player is sitting in is theirs to use (auto drive from the map while seated); someone else's use is not
  assert.equal(myCar({ version: 1, vehicles: [car({ status: 'in-use' })] }, { ...env, occupiedByPlayer: 'v1' }).ok, true);
  assert.equal((myCar({ version: 1, vehicles: [car({ status: 'in-use' })] }, { ...env, occupiedByPlayer: 'other' }) as { reason: string }).reason, 'in-use');
  // seated in one of two usable cars: that one is My Car
  assert.equal((myCar({ version: 1, vehicles: [car({ id: 'a' }), car({ id: 'b', status: 'in-use' })] }, { ...env, occupiedByPlayer: 'b' }) as { vehicle: { id: string } }).vehicle.id, 'b');
  assert.equal((myCar({ version: 1, vehicles: [car({ parked: null })] }, env) as { reason: string }).reason, 'not-parked');
  // several cars: the first usable one is chosen
  const two = { version: 1 as const, vehicles: [car({ id: 'a', typeId: 'old_model' }), car({ id: 'b' })] };
  assert.equal((myCar(two, env) as { vehicle: OwnedVehicle }).vehicle.id, 'b');
  assert.ok(isOwnershipState(two) && !isOwnershipState({ version: 2, vehicles: [] }));
});
