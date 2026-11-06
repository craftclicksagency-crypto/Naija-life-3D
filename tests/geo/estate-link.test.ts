/**
 * The Estate Link (apps/client/src/world/link/abujaLink.ts): a fictional road joining the fictional
 * Abuja Estate to Wuse II. Abuja Estate is unchanged (street positions identical to before the
 * link); the link starts exactly at the OSM end of Dokolo Close, on its heading; the corridor and
 * the estate placement lie outside the Wuse II data and touch no real building; the frame and
 * heading transforms invert exactly; the gate splits the two sides. Run: npm run test:geo
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as before from './fixtures/estate-layout-before-link.ts';
import * as after from '../../apps/client/src/world/streetlife/layout.ts';
import {
  D0, E, G, LINK_EVIDENCE, LINK_Y, LW, T, dE, dK, abujaToEstate, abujaYawToEstate, corridorPolygons, dW, estateToAbuja, estateYawToAbuja, onLink, onLinkRoad, pastGate,
  ESTATE_GATE_S, ESTATE_LINK_U, LINK_CENTRELINE,
} from '../../apps/client/src/world/link/abujaLink.ts';

const D = JSON.parse(fs.readFileSync(new URL('../../apps/client/src/world/wuse2/geo/wuse2-benchmark.json', import.meta.url), 'utf8'));
const TER = D.terrain;
const B = { min: [TER.origin[0], TER.origin[1]], max: [TER.origin[0] + TER.step * (TER.size - 1), TER.origin[1] + TER.step * (TER.heights.length / TER.size - 1)] };
const insideData = (x: number, z: number) => x >= B.min[0] && x <= B.max[0] && z >= B.min[1] && z <= B.max[1];

test('Abuja Estate is unchanged: every street point is where it was before the link', () => {
  let max = 0;
  for (let s = -36; s <= 330; s += 0.5) for (const u of [-23.2, -11.2, -4, 0, 2.3, 6.6, 15.5, 26.6]) {
    const a = before.streetPoint(s, u), b = after.streetPoint(s, u);
    max = Math.max(max, Math.hypot(a.x - b.x, a.z - b.z));
    assert.ok(Math.abs(before.streetYaw(s) - after.streetYaw(s)) < 1e-3, `yaw at ${s}`);
  }
  assert.ok(max < 0.001, `max shift ${max} m`);
  assert.deepEqual(after.PLAYABLE, before.PLAYABLE);
  assert.deepEqual(after.SPAWN, before.SPAWN);
  // the street frame now also covers the link stretch behind the street, exactly straight
  for (let s = -190; s < -60; s += 7) {
    const p = after.streetPoint(s, 1.5);
    assert.ok(Math.abs(p.x - 1.5) < 1e-3 && Math.abs(p.z + s) < 1e-3, `straight at ${s}`);
    const st = after.worldToStreet(p.x, p.z);
    assert.ok(Math.abs(st.s - s) < 0.01 && Math.abs(st.u - 1.5) < 0.01, `inverse at ${s}`);
  }
});

test('the link starts exactly at the OSM end of Dokolo Close, on its heading, at the ground height there', () => {
  const dokolo = D.roads.find((r: { osmId: number }) => r.osmId === 995454713);
  assert.deepEqual(dokolo.points[0], D0, 'OSM end point');
  const [a, b] = [dokolo.points[1], dokolo.points[0]];
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  assert.ok(Math.abs((b[0] - a[0]) / L - dW[0]) < 1e-4 && Math.abs((b[1] - a[1]) / L - dW[1]) < 1e-4, 'heading');
  assert.ok(Math.abs(E[1] - B.max[1]) < 0.01, 'E on the south data edge');
  assert.equal(LINK_CENTRELINE[0], D0);
  assert.ok(Math.abs(LINK_Y - -8.44) < 0.01);
  assert.equal(LINK_EVIDENCE, 'ARTISTIC');
});

test('corridor and estate placement lie outside the Wuse II data and touch no real building', () => {
  for (const b of D.buildings) for (const [x, z] of b.footprint) assert.ok(!onLink(x, z), `building ${b.osmId} in the corridor`);
  assert.ok(corridorPolygons('wuse').length === 5 && corridorPolygons('estate').length === 3);
  const [tx, tz] = T;
  assert.ok(!insideData(tx, tz) && !insideData(G[0], G[1]), 'gate and estate end outside the data');
  for (let t = 0.05; t <= 1; t += 0.05) { const x = D0[0] + (T[0] - D0[0]) * t, z = D0[1] + (T[1] - D0[1]) * t; assert.ok(!insideData(x, z), `link point ${t}`); }
  // the estate's whole playable area, placed: outside the data
  const P = after.PLAYABLE;
  for (let s = P.sMin; s <= P.sMax; s += 4) for (const u of [P.uMin, 0, P.uMax]) {
    const p = after.streetPoint(s, u);
    const [X, Z] = estateToAbuja(p.x, p.z);
    assert.ok(!insideData(X, Z), `estate (${s}, ${u}) inside the Wuse II data`);
  }
  // no real road inside the corridor (beyond Dokolo Close's own last metres)
  for (const r of D.roads) for (const [x, z] of r.points) if (r.osmId !== 995454713) assert.ok(!onLinkRoad(x, z), `road ${r.osmId} on the link`);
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
  assert.equal(pastGate(E[0], E[1]), false);
  assert.equal(pastGate(G[0], G[1]), true);
  assert.equal(pastGate(T[0] + dE[0] * 0.5, T[1] + dE[1] * 0.5), true);
  assert.equal(pastGate(T[0] - dK[0] * 0.5, T[1] - dK[1] * 0.5), false);
  assert.ok(onLinkRoad(T[0], T[1]) && !onLinkRoad(T[0] + 40, T[1] + 40));
  assert.ok(LW > 50);
});
