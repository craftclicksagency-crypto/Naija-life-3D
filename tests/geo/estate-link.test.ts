/**
 * Abuja Estate's place in Wuse II and its entrance road (apps/client/src/world/link/abujaLink.ts, estatePad.ts; owner decision,
 * 19 Dec 2026: one city, at a real place). Abuja Estate itself is unchanged (street positions identical to before it was joined);
 * its entrance meets the real street on that street's OpenStreetMap centreline; its walls stand inside the mapped outline of
 * Wuse II and on no public street; the ground and the street meet it level; the frame and heading transforms invert exactly;
 * the line between the two sides is crossed once. Run: npm run test:geo
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as before from './fixtures/estate-layout-before-link.ts';
import * as after from '../../apps/client/src/world/streetlife/layout.ts';
import {
  D0, ENTRANCE_OSM_WAY, G, LINK_EVIDENCE, LINK_Y, LW, T, dE, dK, abujaToEstate, abujaYawToEstate, estateToAbuja, estateYawToAbuja, onLinkRoad, onMouthRoad, pastGate,
  ESTATE_GATE_S, ESTATE_LINK_U, LINK_CENTRELINE, GATE_MARGIN, gateCoord,
} from '../../apps/client/src/world/link/abujaLink.ts';
import { BANK_M, ESTATE_BOX, ESTATE_OUTLINE, PAD_DROP, estateDistance, inEstate, liftedGround } from '../../apps/client/src/world/link/estatePad.ts';
import { inRing, wuse2Ring } from '../../tools/geo/wuse2-boundary.mjs';
import { makeGroundY } from '../../apps/client/src/world/wuse2/geo/siteFns.ts';

type XZ = [number, number];
const read = (p: string) => JSON.parse(fs.readFileSync(p, 'utf8'));
const roads = read('apps/client/public/geo/streets/wuse-2.json').roads as { osmId: number; name: string | null; highway: string; width: number; xz: XZ[] }[];
const segD = (p: XZ, a: XZ, b: XZ) => { const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dz * t); };
const entrance = roads.find((r) => r.osmId === ENTRANCE_OSM_WAY)!;

test('Abuja Estate is unchanged: every street point is where it was before the link', () => {
  let max = 0;
  for (let s = -36; s <= 330; s += 0.5) for (const u of [-23.2, -11.2, -4, 0, 2.3, 6.6, 15.5, 26.6]) {
    const a = before.streetPoint(s, u), b = after.streetPoint(s, u);
    max = Math.max(max, Math.hypot(a.x - b.x, a.z - b.z));
    assert.ok(Math.abs(before.streetYaw(s) - after.streetYaw(s)) < 1e-3, `yaw at ${s}`);
  }
  assert.ok(max < 0.001, `max shift ${max} m`);
  // The street's far end moved on (owner's decision, 16 Dec 2026: the uploaded buildings stand on an
  // extension past the original frontage). Every other bound, and the original area itself, is unchanged.
  assert.deepEqual({ ...after.PLAYABLE, sMax: before.PLAYABLE.sMax }, before.PLAYABLE);
  assert.ok(after.PLAYABLE.sMax >= before.PLAYABLE.sMax && after.PLAYABLE.sMax <= 330, 'the extension stays on the drawn street');
  assert.deepEqual(after.SPAWN, before.SPAWN);
  // the street frame now also covers the link stretch behind the street, exactly straight
  for (let s = -190; s < -60; s += 7) {
    const p = after.streetPoint(s, 1.5);
    assert.ok(Math.abs(p.x - 1.5) < 1e-3 && Math.abs(p.z + s) < 1e-3, `straight at ${s}`);
    const st = after.worldToStreet(p.x, p.z);
    assert.ok(Math.abs(st.s - s) < 0.01 && Math.abs(st.u - 1.5) < 0.01, `inverse at ${s}`);
  }
});

test('the entrance meets the real street on its OpenStreetMap centreline', () => {
  assert.ok(entrance, 'the street is in the street map');
  assert.equal(entrance.highway, 'residential');
  assert.ok(Math.min(...entrance.xz.slice(1).map((b, i) => segD(D0, entrance.xz[i], b))) < 0.02, 'D0 on its centreline');
  assert.equal(LINK_CENTRELINE[0], D0);
  assert.equal(LINK_EVIDENCE, 'ARTISTIC', 'the estate itself is not a mapped place');
  // the mouth clears the street's own footway before the walls begin
  assert.ok(LW > entrance.width / 2 + 3.5 + 1.09, 'T beyond the kerb and footway');
});

test('the estate stands wholly inside the mapped outline of Wuse II, and no public street runs through it', () => {
  const ring = wuse2Ring();
  for (const poly of ESTATE_OUTLINE) for (const [x, z] of poly) assert.ok(inRing(x, z, ring), `wall at (${x.toFixed(1)}, ${z.toFixed(1)}) inside Wuse II`);
  // every road of the game's street map, every metre: only two unnamed service tracks reach the plot, and end at its wall
  const through = new Map<number, string>();
  for (const r of roads) for (let i = 1; i < r.xz.length; i++) {
    const [a, b] = [r.xz[i - 1], r.xz[i]], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1])));
    for (let k = 0; k <= n; k++) if (inEstate(a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n)) through.set(r.osmId, `${r.name} ${r.highway}`);
  }
  assert.deepEqual([...through].sort(), [[584702919, 'null service'], [737514114, 'null service']]);
  // nor does a wall stand on a street's carriageway or footway
  for (const poly of ESTATE_OUTLINE) for (const p of poly) for (const r of roads) if (r.highway !== 'service') for (let i = 1; i < r.xz.length; i++) {
    const d = segD(p, r.xz[i - 1], r.xz[i]);
    assert.ok(d > r.width / 2 + 2, `wall (${p.map((v) => v.toFixed(1))}) ${d.toFixed(1)} m from ${r.name ?? r.osmId}`);
  }
});

test('the ground: level under the estate and at its entrance, back to the real terrain outside, no cliff at its walls', () => {
  const index = read('apps/client/public/geo/tiles/index.json').tiles as { base: string; bounds: { min: XZ; max: XZ } }[];
  const tiles = index.filter((t) => t.bounds.min[0] < ESTATE_BOX.max[0] + 60 && t.bounds.max[0] > ESTATE_BOX.min[0] - 60 && t.bounds.min[1] < ESTATE_BOX.max[1] + 60 && t.bounds.max[1] > ESTATE_BOX.min[1] - 60)
    .map((t) => ({ ...t, g: makeGroundY(read('apps/client/public' + t.base + 'tile.json').terrain) }));
  const real = (x: number, z: number) => { const t = tiles.find((q) => x >= q.bounds.min[0] && x <= q.bounds.max[0] && z >= q.bounds.min[1] && z <= q.bounds.max[1]); return t ? t.g(x, z) : null; };
  let steepest = 0, checked = 0;
  for (let x = ESTATE_BOX.min[0] - 50; x < ESTATE_BOX.max[0] + 50; x += 4) for (let z = ESTATE_BOX.min[1] - 50; z < ESTATE_BOX.max[1] + 50; z += 4) {
    const r = real(x, z), q = real(x + 1, z);
    if (r === null || q === null) continue;
    checked++;
    const y = liftedGround(x, z, r), d = estateDistance(x, z);
    if (d === 0) assert.equal(y, LINK_Y - PAD_DROP, 'under the estate, out of sight of its own ground');
    if (d > BANK_M && Math.hypot(x - D0[0], z - D0[1]) > 83) assert.equal(y, r, 'the real terrain is untouched');
    if (d > 0 && estateDistance(x + 1, z) > 0) steepest = Math.max(steepest, Math.abs(liftedGround(x + 1, z, q) - y));
  }
  assert.ok(checked > 5000, `${checked} points`);
  assert.ok(steepest < 1, `steepest bank ${steepest.toFixed(2)} m in 1 m`);
  // the street runs level past the entrance, and eases back into its own slope no steeper than 8 %
  for (const v of [-10, 0, 10]) assert.ok(Math.abs(liftedGround(D0[0] + dE[1] * v, D0[1] - dE[0] * v, real(...D0)!) - LINK_Y) < 0.01);
  let grade = 0;
  for (let i = 1; i < entrance.xz.length; i++) {
    const [a, b] = [entrance.xz[i - 1], entrance.xz[i]], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (let s = 0; s + 5 <= L; s += 5) {
      const p = (d: number): XZ => [a[0] + ((b[0] - a[0]) * d) / L, a[1] + ((b[1] - a[1]) * d) / L], [p0, p1] = [p(s), p(s + 5)], [r0, r1] = [real(...p0), real(...p1)];
      if (r0 !== null && r1 !== null && Math.hypot(p0[0] - D0[0], p0[1] - D0[1]) < 90) grade = Math.max(grade, Math.abs(liftedGround(...p1, r1) - liftedGround(...p0, r0)) / 5);
    }
  }
  assert.ok(grade > 0 && grade < 0.08, `street grade at the entrance ${(grade * 100).toFixed(1)} %`);
});

test('frames: estate ↔ Abuja transforms and headings invert exactly; the gate splits the sides', () => {
  for (const [x, z] of [[0, 0], [12.3, -45.6], [-20, 140], [ESTATE_LINK_U, -ESTATE_GATE_S]]) {
    const [X, Z] = estateToAbuja(x, z), [x2, z2] = abujaToEstate(X, Z);
    assert.ok(Math.hypot(x - x2, z - z2) < 1e-9);
  }
  const gate = estateToAbuja(ESTATE_LINK_U, -ESTATE_GATE_S);
  assert.ok(Math.hypot(gate[0] - T[0], gate[1] - T[1]) < 1e-9, 'estate gate point is T');
  const g = estateToAbuja(ESTATE_LINK_U, 36);
  assert.ok(Math.hypot(g[0] - G[0], g[1] - G[1]) < 1e-9);
  for (const yaw of [0, 1, -2, 3]) assert.ok(Math.abs(Math.sin(abujaYawToEstate(estateYawToAbuja(yaw)) - yaw)) < 1e-9);
  // walking straight into the estate along its street = along the estate side of the link
  const fwd = estateYawToAbuja(Math.PI); // estate yaw π faces −z (increasing s)
  assert.ok(Math.abs(Math.sin(fwd) - Math.sin(Math.atan2(G[0] - T[0], G[1] - T[1]))) < 1e-6);
  assert.equal(pastGate(D0[0], D0[1]), false);
  assert.equal(pastGate(G[0], G[1]), true);
  assert.equal(pastGate(T[0] + dE[0] * 0.5, T[1] + dE[1] * 0.5), true);
  assert.equal(pastGate(T[0] - dK[0] * 0.5, T[1] - dK[1] * 0.5), false);
  assert.ok(onLinkRoad(T[0], T[1]) && !onLinkRoad(T[0] + 40, T[1] + 40));
  assert.ok(onMouthRoad((D0[0] + T[0]) / 2, (D0[1] + T[1]) / 2), 'the mouth is road too');
});

test('the line between the two sides: crossing it in any lane, either way, counts once (no hand-back while driving on)', () => {
  // continuous: two points 5 cm apart are never more than 5 cm apart in distance past the line, and the side is the same as
  // pastGate (which decides the area of a point: road network, taxi stops)
  const h = 0.05;
  for (let i = -120; i <= 120; i++) for (let j = -120; j <= 120; j++) {
    const X = T[0] + i * h, Z = T[1] + j * h, a = gateCoord(X, Z), b = gateCoord(X + h, Z);
    if (a === null) continue;
    assert.equal(a > 0, pastGate(X, Z), `side at ${X},${Z}`);
    if (b !== null) assert.ok(Math.abs(a - b) <= h + 1e-9, `jump ${(a - b).toFixed(2)} m at ${X.toFixed(2)},${Z.toFixed(2)}`);
  }
  // in every lane the distance only grows on the way in, with no gap in the road under it, so after one side hands over
  // (> GATE_MARGIN) the other never hands back
  for (const v of [-3, -2.5, -1.75, -1, 0, 1, 1.75, 2.5, 3]) {
    let prev = -Infinity, handedOver = false;
    for (let d = -12; d <= 12; d += 0.02) {
      const g = gateCoord(T[0] + dE[0] * d - dE[1] * v, T[1] + dE[1] * d + dE[0] * v);
      assert.ok(g !== null, `on the road, lane ${v}, ${d.toFixed(2)} m`);
      assert.ok(g! >= prev - 1e-9, `lane ${v}: went back from ${prev.toFixed(2)} to ${g!.toFixed(2)}`);
      if (g! > GATE_MARGIN) handedOver = true;
      assert.ok(!(handedOver && g! < -GATE_MARGIN), `lane ${v}: handed back after the hand-over`);
      prev = g!;
    }
    assert.ok(handedOver, `lane ${v}: crosses`);
  }
});
