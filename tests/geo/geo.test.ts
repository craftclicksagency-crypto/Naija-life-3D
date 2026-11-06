/**
 * Coordinate system tests for NL-WUSE2-TM (packages/shared/src/geo.ts).
 * Run: npm run test:geo   (Node's built-in test runner; no browser)
 *
 * 1. Our transverse Mercator matches PROJ (proj4js) to < 1 mm across Wuse II and beyond.
 * 2. Round trips (geo → world → geo) are exact to < 1 mm.
 * 3. Axis conventions: origin → (0, 0), east → +x, north → −z.
 * 4. Control points: the benchmark junctions from OpenStreetMap land where the data pipeline put them.
 * 5. Scale: grid distances match ellipsoidal distances to < 0.01 % inside the district.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import proj4 from 'proj4';
import { NL_WUSE2_TM, geoToGrid, gridToGeo, geoToWorld, worldToGeo } from '../../packages/shared/src/geo.ts';

// Wuse II boundary bounding box (OSM relation 12200353) plus a 2 km margin.
const SOUTH = 9.06177 - 0.018, NORTH = 9.08863 + 0.018, WEST = 7.45654 - 0.018, EAST = 7.49426 + 0.018;
const samples: { lat: number; lon: number }[] = [];
for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) samples.push({ lat: SOUTH + ((NORTH - SOUTH) * i) / 8, lon: WEST + ((EAST - WEST) * j) / 8 });

test('matches PROJ to under 1 mm across Wuse II (+2 km)', () => {
  let worst = 0;
  for (const p of samples) {
    const ours = geoToGrid(p);
    const [e, n] = proj4('WGS84', NL_WUSE2_TM.proj4, [p.lon, p.lat]);
    worst = Math.max(worst, Math.hypot(ours.e - e, ours.n - n));
  }
  assert.ok(worst < 0.001, `worst difference ${worst} m`);
});

test('round trip geo → world → geo is exact to under 1 mm', () => {
  for (const p of samples) {
    const w = geoToWorld(p);
    const back = worldToGeo(w.x, w.z);
    const err = geoToGrid(back);
    const ref = geoToGrid(p);
    assert.ok(Math.hypot(err.e - ref.e, err.n - ref.n) < 0.001);
  }
  // And grid → geo → grid at points kilometres from the origin.
  for (const [e, n] of [[0, 0], [2500, -1800], [-3000, 2200], [1234.567, 890.123]]) {
    const g = gridToGeo(e, n);
    const r = geoToGrid(g);
    assert.ok(Math.hypot(r.e - e, r.n - n) < 0.001, `${e},${n}`);
  }
});

test('axis conventions: origin at (0,0), east is +x, north is −z', () => {
  const o = geoToWorld({ lat: NL_WUSE2_TM.lat0, lon: NL_WUSE2_TM.lon0 });
  assert.ok(Math.abs(o.x) < 1e-6 && Math.abs(o.z) < 1e-6);
  const east = geoToWorld({ lat: NL_WUSE2_TM.lat0, lon: NL_WUSE2_TM.lon0 + 0.001 });
  const north = geoToWorld({ lat: NL_WUSE2_TM.lat0 + 0.001, lon: NL_WUSE2_TM.lon0 });
  assert.ok(east.x > 100 && Math.abs(east.z) < 0.01, `east ${JSON.stringify(east)}`);
  assert.ok(north.z < -100 && Math.abs(north.x) < 0.01, `north ${JSON.stringify(north)}`);
});

test('benchmark junction control points land where the grey-box puts them', () => {
  const grey = JSON.parse(fs.readFileSync(new URL('../../apps/client/src/world/wuse2/geo/wuse2-benchmark.json', import.meta.url), 'utf8'));
  const wanted = ['Alexandria Crescent', 'Monrovia Street'];
  for (const name of wanted) {
    const js = grey.junctions.filter((j: { with: string }) => j.with === name);
    assert.ok(js.length > 0, `junction with ${name} present`);
    for (const j of js) {
      const w = geoToWorld({ lat: j.lat, lon: j.lon });
      assert.ok(Math.hypot(w.x - j.world[0], w.z - j.world[1]) < 0.01, `${name} ${j.osmNode}`);
      // Independent check through PROJ.
      const [e, n] = proj4('WGS84', NL_WUSE2_TM.proj4, [j.lon, j.lat]);
      assert.ok(Math.hypot(e - j.world[0], -n - j.world[1]) < 0.01);
    }
  }
});

test('grid distances match ellipsoidal distances inside the district (< 0.01 %)', () => {
  // Vincenty inverse on WGS 84 as the reference distance.
  const vincenty = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => {
    const A = 6378137, f = 1 / 298.257223563, B = A * (1 - f), r = Math.PI / 180;
    const L = (b.lon - a.lon) * r, U1 = Math.atan((1 - f) * Math.tan(a.lat * r)), U2 = Math.atan((1 - f) * Math.tan(b.lat * r));
    let l = L, lp, sS = 0, cS = 0, s = 0, cA = 0, c2 = 0;
    do {
      const sl = Math.sin(l), cl = Math.cos(l);
      sS = Math.hypot(Math.cos(U2) * sl, Math.cos(U1) * Math.sin(U2) - Math.sin(U1) * Math.cos(U2) * cl);
      cS = Math.sin(U1) * Math.sin(U2) + Math.cos(U1) * Math.cos(U2) * cl;
      s = Math.atan2(sS, cS);
      const sa = (Math.cos(U1) * Math.cos(U2) * sl) / sS;
      cA = 1 - sa * sa;
      c2 = cS - (2 * Math.sin(U1) * Math.sin(U2)) / cA;
      const C = (f / 16) * cA * (4 + f * (4 - 3 * cA));
      lp = l;
      l = L + (1 - C) * f * sa * (s + C * sS * (c2 + C * cS * (-1 + 2 * c2 * c2)));
    } while (Math.abs(l - lp) > 1e-12);
    const u2 = (cA * (A * A - B * B)) / (B * B);
    const k = (u2 / 1024) * (256 + u2 * (-128 + u2 * (74 - 47 * u2)));
    const Aa = 1 + (u2 / 16384) * (4096 + u2 * (-768 + u2 * (320 - 175 * u2)));
    const ds = k * sS * (c2 + (k / 4) * (cS * (-1 + 2 * c2 * c2) - (k / 6) * c2 * (-3 + 4 * sS * sS) * (-3 + 4 * c2 * c2)));
    return B * Aa * (s - ds);
  };
  const corners = [{ lat: 9.06177, lon: 7.45654 }, { lat: 9.08863, lon: 7.49426 }, { lat: 9.06177, lon: 7.49426 }, { lat: 9.08863, lon: 7.45654 }];
  for (let i = 0; i < corners.length; i++)
    for (let j = i + 1; j < corners.length; j++) {
      const g1 = geoToGrid(corners[i]), g2 = geoToGrid(corners[j]);
      const grid = Math.hypot(g1.e - g2.e, g1.n - g2.n);
      const geo = vincenty(corners[i], corners[j]);
      assert.ok(Math.abs(grid - geo) / geo < 1e-4, `${i}-${j}: grid ${grid} vs ellipsoid ${geo}`);
    }
});
