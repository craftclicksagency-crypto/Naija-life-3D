/**
 * Every Wuse II place stands where it really is (the owner, 22 Dec 2026: "make sure each landmark you put it's same location in
 * real map"). Checked against the OpenStreetMap download the places were built from (data/geo/raw, not in git: reproducible
 * with tools/geo, see data/geo/manifest.json; without it this test is skipped and says so):
 *  - a named place carries exactly its OSM name, its OSM point lies inside the building it uses (or, mapped as its grounds,
 *    the building stands inside them; or a point at most 8 m beside the building, so recorded), and its door is at that
 *    building's real outline;
 *  - an unnamed place (corner shop, Estate listing) stands on a real OSM building that has no name or business of its own,
 *    so the game never puts its own place over a real business.
 * Names and positions © OpenStreetMap contributors (ODbL).
 * Run: npm run test:geo
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import data from '../../apps/client/src/world/wuse2/geo/modelSiteData.ts';
import { geoToGrid } from '../../packages/shared/src/geo.ts';

type XZ = [number, number];
type Site = { id: string; name?: string | null; osm?: string | null; osmBuilding?: number; door: XZ; evidence?: string };
const sites = (data as unknown as { sites: Site[] }).sites;
const RAW = 'data/geo/raw/osm-wuse2-full.json';
const have = fs.existsSync(RAW);

const W = (lat: number, lon: number): XZ => { const g = geoToGrid({ lat, lon }); return [g.e, -g.n]; };
const inside = (p: XZ, ring: XZ[]) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [xi, zi] = ring[i], [xj, zj] = ring[j]; if ((zi > p[1]) !== (zj > p[1]) && p[0] < ((xj - xi) * (p[1] - zi)) / (zj - zi) + xi) c = !c; } return c; };
const distTo = (p: XZ, ring: XZ[]) => inside(p, ring) ? 0 : Math.min(...ring.map((a, i) => {
  const b = ring[(i + 1) % ring.length], dx = b[0] - a[0], dz = b[1] - a[1], L = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / L));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz);
}));

function osm() {
  const byKey = new Map<string, any>();
  for (const e of JSON.parse(fs.readFileSync(RAW, 'utf8')).elements) byKey.set(`${e.type}/${e.id}`, e);
  // Wuse Market's tile has its own download (build-model-sites.ts reads it)
  for (const t of fs.existsSync('data/geo/tiles') ? fs.readdirSync('data/geo/tiles') : []) {
    const f = `data/geo/tiles/${t}/raw/osm-benchmark.json`;
    if (fs.existsSync(f)) for (const e of JSON.parse(fs.readFileSync(f, 'utf8')).elements) if (!byKey.has(`${e.type}/${e.id}`)) byKey.set(`${e.type}/${e.id}`, e);
  }
  return byKey;
}
const ringOf = (e: any): XZ[] => e.geometry.map((q: any) => W(q.lat, q.lon));
const skip = have ? false : `${RAW} not on this machine (download it with tools/geo)`;

test('every named place has its real OSM name, inside the real building, with its door at that building', { skip }, () => {
  const byKey = osm(), named = sites.filter((s) => s.name);
  assert.ok(named.length >= 19, `named places: ${named.length}`);
  for (const s of named) {
    const e = s.osm ? byKey.get(s.osm) : null, b = byKey.get(`way/${s.osmBuilding}`);
    assert.ok(e, `${s.id}: OSM ${s.osm} exists`);
    assert.equal(s.name, e.tags?.name, `${s.id}: the OSM name`);
    assert.ok(b?.geometry, `${s.id}: OSM building ${s.osmBuilding} exists`);
    const ring = ringOf(b);
    const pt: XZ = e.type === 'node' ? W(e.lat, e.lon) : (() => { const g = ringOf(e); return [g.reduce((a, q) => a + q[0], 0) / g.length, g.reduce((a, q) => a + q[1], 0) / g.length] as XZ; })();
    if (e.type === 'way' && !e.tags?.building) { // mapped as its grounds: the building stands inside them
      const g = ringOf(e), c: XZ = [ring.reduce((a, q) => a + q[0], 0) / ring.length, ring.reduce((a, q) => a + q[1], 0) / ring.length];
      assert.ok(inside(c, g), `${s.id}: the building is inside the place's mapped grounds`);
    } else if (e.type === 'node' && distTo(pt, ring) >= 3) { // a point beside the building (forecourt, gate): at most 8 m, and recorded so
      assert.ok(distTo(pt, ring) <= 8, `${s.id}: the OSM point is ${distTo(pt, ring).toFixed(1)} m from the building`);
      assert.match((s as { evidence?: string }).evidence ?? '', /m from its point/, `${s.id}: its evidence says the point is beside the building`);
    } else assert.ok(distTo(pt, ring) < 3, `${s.id}: the OSM point is in the building (${distTo(pt, ring).toFixed(1)} m out)`);
    assert.ok(distTo(s.door, ring) < 6, `${s.id}: the door is at the building (${distTo(s.door, ring).toFixed(1)} m off)`);
  }
});

test('every unnamed place stands on a real OSM building with no name or business of its own', { skip }, () => {
  const byKey = osm(), nodes = [...byKey.values()].filter((e) => e.type === 'node' && e.tags?.name);
  const unnamed = sites.filter((s) => !s.name);
  assert.ok(unnamed.length > 0);
  for (const s of unnamed) {
    const b = byKey.get(`way/${s.osmBuilding}`);
    assert.ok(b?.geometry && b.tags?.building, `${s.id}: OSM building ${s.osmBuilding} exists`);
    for (const k of ['name', 'shop', 'amenity', 'office', 'tourism', 'healthcare']) assert.equal(b.tags[k], undefined, `${s.id}: building ${s.osmBuilding} has no ${k} (a real business there)`);
    const ring = ringOf(b), there = nodes.filter((e) => inside(W(e.lat, e.lon), ring)).map((e) => e.tags.name);
    assert.deepEqual(there, [], `${s.id}: no named OSM place inside building ${s.osmBuilding}`);
    assert.ok(distTo(s.door, ring) < 6, `${s.id}: the door is at the building`);
  }
});
