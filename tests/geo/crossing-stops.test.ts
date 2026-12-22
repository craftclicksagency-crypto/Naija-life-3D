/**
 * Auto Drive stops clear of pedestrian crossings (gameplay/crossingStops.ts, used by gameplay/localTransport.ts planFromCar).
 * 22 Dec 2026: Auto Drive to Iya Bisi's Kitchen stopped the car on Abuja Estate's zebra crossing at s 24.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { ESTATE_ZEBRAS, endClearOfCrossings, type Crossing, type XZ } from '../../apps/client/src/gameplay/crossingStops.ts';
import { buildAbujaNetwork, estateSUToAbuja } from '../../apps/client/src/world/link/abujaNetwork.ts';

const HALF = 2.3; // half a car's length
const straight = (len: number): XZ[] => Array.from({ length: Math.round(len / 2) + 1 }, (_, i) => [0, i * 2] as XZ);
const lengthOf = (l: XZ[]) => l.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1]) : 0), 0);
/** Is the stopped car (centre anywhere from 2 m short of the end to the end) clear of the crossing, with 1 m to spare? */
// (the crossing's station is taken on the lane before shortening: the shortened lane is its start, so stations agree)
const clear = (lane: XZ[], c: Crossing, sAt: (l: XZ[], c: Crossing) => number, along: XZ[] = lane) => { const L = lengthOf(lane), s = sAt(along, c); return L + HALF <= s - c.half - 1 + 1e-6 || L - 2 - HALF >= s + c.half + 1 - 1e-6; };
const sOnStraight = (_l: XZ[], c: Crossing) => c.z;

test('a lane ending on a crossing, or just before or past it, ends short of it', () => {
  for (const at of [100, 98, 101.5, 103, 97]) {
    const c: Crossing = { x: 0.5, z: at, half: 1.7 };
    const out = endClearOfCrossings(straight(100), [c], HALF);
    assert.ok(lengthOf(out) < 100, `crossing at ${at}: shortened`);
    assert.ok(clear(out, c, sOnStraight), `crossing at ${at}: ends at ${lengthOf(out).toFixed(2)}, clear`);
    assert.ok(lengthOf(out) > 100 - 12, `crossing at ${at}: not far short (${lengthOf(out).toFixed(2)})`);
  }
});

test('crossings the car does not stop on leave the lane as it is', () => {
  const lane = straight(100);
  for (const c of [{ x: 0, z: 50, half: 2 }, { x: 0, z: 112, half: 2 }, { x: 9, z: 100, half: 2 }]) assert.deepEqual(endClearOfCrossings(lane, [c], HALF), lane, JSON.stringify(c));
  assert.deepEqual(endClearOfCrossings(lane, [], HALF), lane);
  // too short to stop short: unchanged
  assert.deepEqual(endClearOfCrossings(straight(8), [{ x: 0, z: 8, half: 2 }], HALF), straight(8));
});

test('two crossings close together: it stops short of both', () => {
  const cs: Crossing[] = [{ x: 0, z: 100, half: 1.7 }, { x: 0, z: 94, half: 1.7 }];
  const out = endClearOfCrossings(straight(100), cs, HALF);
  for (const c of cs) assert.ok(clear(out, c, sOnStraight), `clear of ${c.z} (ends ${lengthOf(out).toFixed(2)})`);
});

test("Auto Drive to Iya Bisi's Kitchen: the route ends on the estate's zebra crossing, the lane now stops short of it", () => {
  const read = (p: string) => JSON.parse(fs.readFileSync(new URL('../../apps/client/public/geo/' + p, import.meta.url), 'utf8'));
  const net = buildAbujaNetwork(read('streets/wuse-2.json').roads, read('tiles/index.json').tiles.map((t: { bounds: unknown }) => t.bounds));
  const zebras: Crossing[] = ESTATE_ZEBRAS.s.map((s) => { const [x, z] = estateSUToAbuja([s, ESTATE_ZEBRAS.u]); return { x, z, half: ESTATE_ZEBRAS.half }; });
  const iyaBisi = zebras[1]; // s 24, "Iya Bisi's aisle"
  // from Wuse II (the journey's B leg starts near Spar) and from the estate's other end
  for (const [ax, az] of [[-260, -1520], [zebras[0].x, zebras[0].z]] as XZ[]) {
    const r = net.route(ax, az, iyaBisi.x, iyaBisi.z, 'drive', undefined, { b: 'abuja-estate' });
    assert.ok(r, 'a drive route');
    const lane = net.lanePath(r!);
    const sAt = (l: XZ[], c: Crossing) => { let best = { s: 0, d: Infinity }, acc = 0; for (let i = 1; i < l.length; i++) { const [px, pz] = l[i - 1], dx = l[i][0] - px, dz = l[i][1] - pz, L2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((c.x - px) * dx + (c.z - pz) * dz) / L2)), d = Math.hypot(px + dx * t - c.x, pz + dz * t - c.z); if (d < best.d) best = { s: acc + t * Math.sqrt(L2), d }; acc += Math.sqrt(L2); } return best.s; };
    assert.equal(clear(lane, iyaBisi, sAt), false, 'before the fix the car stops on the crossing');
    const out = endClearOfCrossings(lane, zebras, HALF);
    for (const c of zebras) if (Math.min(...out.map((p) => Math.hypot(p[0] - c.x, p[1] - c.z))) < 6) assert.ok(clear(out, c, sAt, lane), `clear of the zebra at ${c.x.toFixed(1)}, ${c.z.toFixed(1)}`);
    assert.ok(lengthOf(lane) - lengthOf(out) < 12, `stops ${(lengthOf(lane) - lengthOf(out)).toFixed(1)} m short`);
  }
});
