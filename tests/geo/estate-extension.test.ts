import test from 'node:test';
import assert from 'node:assert/strict';
import { ESTATE_ADDITIONS, EXTENSION_END, counterSpot, estateCollision, roomAt } from '../../apps/client/src/world/buildings/estateAdditions.ts';
import { interiorBox } from '../../apps/client/src/world/buildings/enterable.ts';
import { PLAYABLE } from '../../apps/client/src/world/streetlife/layout.ts';

/**
 * The owner's uploaded buildings on the Estate street's extension (owner's decisions of 16 Dec 2026:
 * extend the street; keep each model as made; Enter at its own door). Pure layout checks; the visual and
 * gameplay checks are screenshots and the walk-in scratch spec.
 */
type B = { s0: number; s1: number; u0: number; u1: number; h?: number };
const hit = (b: B, s: number, u: number) => s > b.s0 && s < b.s1 && u > b.u0 && u < b.u1;

test('the twelve uploads stand past the original frontage, inside the playable street, without overlapping', () => {
  assert.equal(ESTATE_ADDITIONS.length, 12);
  assert.ok(EXTENSION_END < PLAYABLE.sMax - 2, 'the street ends after the last building');
  for (const side of ['left', 'right'] as const) {
    const row = ESTATE_ADDITIONS.filter((d) => d.side === side).sort((a, b) => a.s0 - b.s0);
    assert.ok(row[0].s0 >= 150, `${side}: the original Estate (to s 150) is untouched`);
    for (let i = 1; i < row.length; i++) assert.ok(row[i].s0 >= row[i - 1].s1 + 2.5, `${row[i - 1].id} and ${row[i].id} keep a gap`);
  }
});

test('each model keeps its own proportions (one uniform scale) at a believable size', () => {
  for (const d of ESTATE_ADDITIONS) {
    assert.ok(d.frontage > 9 && d.frontage < 40, `${d.id} frontage ${d.frontage}`);
    assert.ok(d.tall > 5 && d.tall < 60, `${d.id} height ${d.tall}`);
    assert.ok(Math.abs(d.backU - d.frontU) - d.depth < 1e-9, `${d.id} depth`);
  }
});

test('every room lies inside its building, and Enter / Exit / counter spots are free and reachable', () => {
  for (const d of ESTATE_ADDITIONS) {
    const r = interiorBox(d.room);
    const fu0 = Math.min(d.frontU, d.backU), fu1 = Math.max(d.frontU, d.backU);
    assert.ok(r.s0 > d.s0 + 0.5 && r.s1 < d.s1 - 0.5 && r.u0 > fu0 + 0.5 && r.u1 < fu1 - 0.5, `${d.id}: room inside the footprint`);
    assert.ok(Math.abs(d.doorS - (d.s0 + d.s1) / 2) <= d.frontage / 2, `${d.id}: door on the front`);
    const { boxes } = estateCollision(d);
    const spots = [['outside', d.outside], ['inside', d.inside], ['counter', counterSpot(d)]] as const;
    for (const [name, p] of spots) {
      if (!p) continue;
      for (const b of boxes) assert.ok(!hit(b, p.s, p.u), `${d.id}: ${name} spot inside "${b.label}"`);
      // other buildings too
      for (const o of ESTATE_ADDITIONS) if (o !== d) for (const b of estateCollision(o).boxes) assert.ok(!hit(b, p.s, p.u), `${d.id}: ${name} spot inside ${o.id}`);
    }
    assert.equal(roomAt(d.inside.s, d.inside.u)?.id, d.id, `${d.id}: the Exit spot is in its room`);
    assert.equal(roomAt(d.outside.s, d.outside.u), null, `${d.id}: the Enter spot is outdoors`);
    assert.ok(d.outside.u > PLAYABLE.uMin && d.outside.u < PLAYABLE.uMax, `${d.id}: Enter spot on the playable street`);
  }
});

test('shops and clinics have a counter (with products in the shops); homes and offices do not', () => {
  for (const d of ESTATE_ADDITIONS) {
    if (d.use === 'shopping') assert.ok(d.placeId && d.counters.length >= 1, d.id);
    if (d.use === 'health') assert.ok(d.placeId && counterSpot(d), d.id);
    if (d.use === 'home' || d.use === 'work') assert.equal(d.placeId, undefined, d.id);
  }
  assert.ok(ESTATE_ADDITIONS.find((d) => d.id === 'supermarket')!.counters.length >= 4, 'the supermarket has rows of counters');
});
