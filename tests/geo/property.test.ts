// Property for sale in the Estate app: the listings (real Wuse II plots, tools/geo/build-model-sites.ts) and buying one
// (apps/client/src/gameplay/propertyCore.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import data from '../../apps/client/src/world/wuse2/geo/modelSiteData.ts';
import { MODEL_SITES } from '../../apps/client/src/world/wuse2/modelSites.ts';
import { buyProperty, isPropertyState, propertyChargeKey, type OwnedProperty, type PropertyEnv } from '../../apps/client/src/gameplay/propertyCore.ts';

type XZ = [number, number];
const sites = (data as { sites: any[] }).sites;
const listings = sites.filter((s) => s.kind === 'property');
const inside = (p: XZ, ring: XZ[]) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [xi, zi] = ring[i], [xj, zj] = ring[j]; if ((zi > p[1]) !== (zj > p[1]) && p[0] < ((xj - xi) * (p[1] - zi)) / (zj - zi) + xi) c = !c; } return c; };

test('every building the owner supplied (but the slum) is for sale once, on its own real plot', () => {
  const models = listings.map((s) => s.model.id).sort();
  assert.deepEqual(models, ['apartments', 'clinic', 'corner-shop', 'farmhouse', 'haven', 'hearth', 'hospital', 'market', 'naijalyfe-hotel', 'naijalyfe-penthouse', 'nl-bank-01', 'offices', 'red-house', 'store', 'supermarket', 'villa']);
  const plots = new Set(sites.map((s) => s.osmBuilding));
  assert.equal(plots.size, sites.length, 'no plot carries two places');
  for (const s of listings) {
    assert.ok(s.property && s.property.label && Number.isInteger(s.property.price), `${s.id}: listing`);
    assert.ok(s.property.price > 0 && s.property.price <= 1_000_000, `${s.id}: price within the wallet's largest payment`);
    assert.equal(s.name, null, `${s.id}: a real plot without a business name`);
    assert.ok(inside(s.model.centre, s.footprint), `${s.id}: model on its plot`);
    assert.ok(!inside(s.door, s.footprint), `${s.id}: door outside the building`);
    assert.ok(s.room && s.room.w >= 4 && s.room.d >= 4, `${s.id}: a room to go into`);
  }
  for (let i = 0; i < listings.length; i++) for (let j = i + 1; j < listings.length; j++) {
    const a = listings[i].model.centre, b = listings[j].model.centre;
    assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) >= 100, `${listings[i].id} and ${listings[j].id} are spread out`);
  }
});

test('a listing whose model is local-only (the penthouse, the apartment building) does not exist without the model', () => {
  // here, as in a release build, the owner's local-only models (models/dev-only) are absent
  const local = listings.filter((s) => s.model.folder.startsWith('dev-only')).map((s) => s.id);
  assert.deepEqual(local.sort(), ['w2-prop-naijalyfe-hotel', 'w2-prop-naijalyfe-penthouse']);
  const shown = MODEL_SITES.filter((s) => s.kind === 'property');
  assert.equal(shown.length, listings.length - local.length);
  assert.ok(shown.every((s) => s.model && !local.includes(s.id)), 'no listing, door or sale prompt without its model');
});

function env(balance: number, listing = { id: 'w2-prop-villa', label: 'Villa', price: 800_000 }) {
  const owned: OwnedProperty[] = [], charges = new Map<string, number>();
  const e: PropertyEnv & { balance: number; charges: Map<string, number>; list: OwnedProperty[] } = {
    balance, charges, list: owned,
    listing: (id) => (id === listing.id ? listing : null),
    owned: () => owned,
    add: (p) => owned.push(p),
    chargeOnce: (key, amount) => {
      if (charges.has(key)) return { ok: true };
      if (amount > e.balance) return { ok: false, message: 'Not enough money.' };
      e.balance -= amount; charges.set(key, amount); return { ok: true };
    },
    now: () => 1_000,
  };
  return e;
}

test('buying: charged once, owned once; a repeat never charges again', () => {
  const e = env(1_000_000);
  const r1 = buyProperty(e, 'w2-prop-villa');
  assert.ok(r1.ok && !r1.repeated);
  assert.equal(e.balance, 200_000);
  assert.deepEqual([...e.charges.keys()], [propertyChargeKey('w2-prop-villa')]);
  const r2 = buyProperty(e, 'w2-prop-villa');
  assert.ok(r2.ok && r2.repeated);
  assert.equal(e.balance, 200_000);
  assert.equal(e.list.length, 1);
});

test('buying: refused without the money or for something not for sale, and nothing changes', () => {
  const e = env(100_000);
  const r = buyProperty(e, 'w2-prop-villa');
  assert.ok(!r.ok);
  assert.equal(e.balance, 100_000);
  assert.equal(e.list.length, 0);
  assert.ok(!buyProperty(e, 'w2-bank-1').ok);
  assert.equal(e.charges.size, 0);
});

test('a payment on record without the deed (saved in between) gives the deed without paying again', () => {
  const e = env(1_000_000);
  e.charges.set(propertyChargeKey('w2-prop-villa'), 800_000);
  const r = buyProperty(e, 'w2-prop-villa');
  assert.ok(r.ok);
  assert.equal(e.balance, 1_000_000);
  assert.equal(e.list.length, 1);
});

test('saved property state is checked before use', () => {
  assert.ok(isPropertyState({ owned: [{ id: 'w2-prop-villa', price: 800_000, boughtAt: 1 }] }));
  assert.ok(isPropertyState({ owned: [] }));
  for (const bad of [null, 5, {}, { owned: [{ id: 3 }] }, { owned: [{ id: 'x', price: NaN, boughtAt: 1 }] }]) assert.ok(!isPropertyState(bad));
});
