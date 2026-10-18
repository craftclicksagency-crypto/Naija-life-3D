import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeProjection, haversine } from './projection.mjs';

const ref = JSON.parse(readFileSync(new URL('./projection.reference.json', import.meta.url), 'utf8'));

test(`forward matches independent reference values (${ref.generator})`, () => {
  let worst = 0;
  for (const c of ref.cases) {
    const p = makeProjection(c.origin);
    for (const pt of c.points) {
      const { x, y } = p.forward(pt.lat, pt.lon);
      worst = Math.max(worst, Math.hypot(x - pt.x, y - pt.y));
    }
  }
  console.log(`  worst forward error vs PROJ: ${(worst * 1000).toFixed(4)} mm`);
  assert.ok(worst < 0.001, `forward error ${worst} m exceeds 1 mm`);
});

test('inverse round-trips to well under 1 mm', () => {
  let worst = 0;
  for (const c of ref.cases) {
    const p = makeProjection(c.origin);
    for (const pt of c.points) {
      const back = p.inverse(pt.x, pt.y);
      const x = p.forward(back.lat, back.lon);
      worst = Math.max(worst, Math.hypot(x.x - pt.x, x.y - pt.y));
    }
  }
  console.log(`  worst round-trip error: ${(worst * 1000).toFixed(6)} mm`);
  assert.ok(worst < 0.001);
});

test('origin maps to (0, 0) and axes point east and north', () => {
  const p = makeProjection({ lat: 9.08, lon: 7.47 });
  const o = p.forward(9.08, 7.47);
  assert.ok(Math.abs(o.x) < 1e-6 && Math.abs(o.y) < 1e-6);
  assert.ok(p.forward(9.08, 7.471).x > 0, 'east is +x');
  assert.ok(p.forward(9.081, 7.47).y > 0, 'north is +y');
});

test('local distances agree with great-circle distances at street scale', () => {
  const p = makeProjection({ lat: 9.08, lon: 7.47 });
  const a = { lat: 9.0805, lon: 7.4702 }, b = { lat: 9.0821, lon: 7.4731 };
  const pa = p.forward(a.lat, a.lon), pb = p.forward(b.lat, b.lon);
  const local = Math.hypot(pb.x - pa.x, pb.y - pa.y);
  const gc = haversine(a.lat, a.lon, b.lat, b.lon);
  console.log(`  local ${local.toFixed(3)} m vs haversine ${gc.toFixed(3)} m`);
  assert.ok(Math.abs(local - gc) / gc < 0.003, 'within the spherical-earth approximation of haversine');
});
