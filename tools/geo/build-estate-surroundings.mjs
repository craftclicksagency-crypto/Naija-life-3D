/**
 * Wuse II Stage B (Option C): what the Abuja Estate world shows of Wuse II around it.
 *
 * Abuja Estate is fictional and stays its own world (a starting neighbourhood inside Wuse II, shown on the map as an
 * inset). Its placement in the shared Abuja frame (abujaLink.ts) lies over real Wuse II streets and buildings, so
 * nothing real is drawn inside its grounds. Around them, this builds:
 *  - massing of the real OSM buildings within RADIUS of the estate, outside its grounds plus MARGIN and clear of the
 *    link corridor (footprints from OSM; heights from the processed tiles where known, else OSM height or levels,
 *    else the 6 m UNKNOWN placeholder used across the geo pipeline);
 *  - the road surfaces of the junction where the link crosses Ahmadu Bello Way (the processed tiles' own layers,
 *    clipped to APRON_R), so the view back from the gate matches Wuse II.
 * Nothing is moved: every footprint is OSM's. Output: apps/client/public/geo/estate-surroundings.json (© OpenStreetMap
 * contributors, ODbL 1.0).
 *
 * Usage: node tools/geo/build-estate-surroundings.mjs   (needs data/geo/raw/osm-wuse2-full.json, Stage A download)
 */
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './lib.mjs';
import { geoToWorld } from '../../packages/shared/src/geo.ts';
import { HALF_WIDTH, LINK_Y, SEGMENTS, abujaToEstate } from '../../apps/client/src/world/link/abujaLink.ts';
import { CROSSINGS } from '../../apps/client/src/world/link/linkJunction.ts';
import { GROUNDS } from '../../apps/client/src/world/streetlife/estateRoads.ts';
import { streetPoint, worldToStreet } from '../../apps/client/src/world/streetlife/layout.ts';
import { makeGroundY } from '../../apps/client/src/world/wuse2/geo/siteFns.ts';
import { estateToAbuja } from '../../apps/client/src/world/link/abujaLink.ts';

const RADIUS = 560, MARGIN = 30, CORRIDOR_CLEAR = HALF_WIDTH + 3, APRON_R = 95, UNKNOWN_H = 6;
const read = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
const r2 = (n) => Math.round(n * 100) / 100;

// the estate's grounds (street frame) → centre in the Abuja frame
const centreSt = streetPoint((GROUNDS.sMin + GROUNDS.sMax) / 2, (GROUNDS.uMin + GROUNDS.uMax) / 2);
const CENTRE = estateToAbuja(centreSt.x, centreSt.z);
const inGrounds = (X, Z, m) => { const [x, z] = abujaToEstate(X, Z); const st = worldToStreet(x, z); return st.s > GROUNDS.sMin - m && st.s < GROUNDS.sMax + m && st.u > GROUNDS.uMin - m && st.u < GROUNDS.uMax + m; };
const nearLink = (X, Z, m) => SEGMENTS.some((s) => { const dx = X - s.a0[0], dz = Z - s.a0[1]; const a = dx * s.d[0] + dz * s.d[1], v = dx * -s.d[1] + dz * s.d[0]; return a > s.from - m && a < s.to + m && Math.abs(v) < m; });
const clear = (fp) => !fp.some(([x, z]) => inGrounds(x, z, MARGIN) || nearLink(x, z, CORRIDOR_CLEAR));

// processed areas: buildings with heights and terrain
const areas = [
  { id: 'wuse2-window', grey: read('apps/client/src/world/wuse2/geo/wuse2-benchmark.json') },
  { id: 'wuse2-e1', grey: read('apps/client/public/geo/tiles/wuse2-e1/tile.json') },
  { id: 'wuse2-s1', grey: read('apps/client/public/geo/tiles/wuse2-s1/tile.json') },
].map((a) => {
  const T = a.grey.terrain, n = T.size, rows = T.heights.length / n;
  const box = [T.origin[0], T.origin[1], T.origin[0] + (n - 1) * T.step, T.origin[1] + (rows - 1) * T.step];
  return { ...a, g: makeGroundY(T), box };
});
const areaAt = (x, z) => areas.find((a) => x >= a.box[0] && x <= a.box[2] && z >= a.box[1] && z <= a.box[3]);
const near = (fp) => fp.some(([x, z]) => Math.hypot(x - CENTRE[0], z - CENTRE[1]) < RADIUS);

const out = [];
const seen = new Set();
const stats = { processed: 0, raw: 0, heightProcessed: 0, heightOsmTag: 0, heightLevels: 0, heightUnknown: 0, excludedGrounds: 0 };
for (const a of areas) for (const b of a.grey.buildings) {
  if (seen.has(b.osmId) || !near(b.footprint)) continue;
  seen.add(b.osmId);
  if (!clear(b.footprint)) { stats.excludedGrounds++; continue; }
  const h = b.height ?? UNKNOWN_H;
  if (b.height != null) stats.heightProcessed++; else stats.heightUnknown++;
  const base = Math.min(...b.footprint.map(([x, z]) => a.g(x, z)));
  out.push({ id: b.osmId, h: r2(h), y: r2(base), fp: b.footprint.flat().map(r2) });
  stats.processed++;
}
// everything else from the raw OSM download (west and south of the processed squares)
const RAW = 'data/geo/raw/osm-wuse2-full.json';
const raw = read(RAW), meta = read(RAW.replace('.json', '.meta.json'));
for (const e of raw.elements) {
  if (e.type !== 'way' || !e.tags?.building || !e.geometry || seen.has(e.id)) continue;
  const fp = e.geometry.map(({ lat, lon }) => { const w = geoToWorld({ lat, lon }); return [w.x, w.z]; });
  if (fp.length > 3 && Math.hypot(fp[0][0] - fp.at(-1)[0], fp[0][1] - fp.at(-1)[1]) < 0.01) fp.pop();
  if (fp.length < 3 || !near(fp)) continue;
  seen.add(e.id);
  if (!clear(fp)) { stats.excludedGrounds++; continue; }
  let h = parseFloat(e.tags.height);
  if (Number.isFinite(h) && h > 0) stats.heightOsmTag++;
  else if (Number.isFinite(parseFloat(e.tags['building:levels']))) { h = parseFloat(e.tags['building:levels']) * 3.2 + 1; stats.heightLevels++; }
  else { h = UNKNOWN_H; stats.heightUnknown++; }
  const a = fp.map(([x, z]) => areaAt(x, z)).find(Boolean);
  const base = a ? Math.min(...fp.map(([x, z]) => a.g(x, z))) : LINK_Y;
  out.push({ id: e.id, h: r2(h), y: r2(base), fp: fp.flat().map(r2) });
  stats.raw++;
}
out.sort((p, q) => p.id - q.id);

// the junction apron: the processed road layers near the crossing (Ahmadu Bello Way and the window's streets by D0)
const mid = [(CROSSINGS[0].point[0] + CROSSINGS[1].point[0]) / 2, (CROSSINGS[0].point[1] + CROSSINGS[1].point[1]) / 2];
const roadFiles = ['apps/client/public/geo/tiles/wuse2-s1/roads.json', 'apps/client/src/world/wuse2/geo/wuse2-roads.json'];
const apron = {};
for (const f of roadFiles) {
  const R = read(f);
  for (const [name, L] of Object.entries(R.layers)) {
    const A = (apron[name] ??= { pos: [], idx: [], height: L.height });
    const map = new Map();
    for (let i = 0; i < L.idx.length; i += 3) {
      const t = [L.idx[i], L.idx[i + 1], L.idx[i + 2]];
      const cx = (L.pos[2 * t[0]] + L.pos[2 * t[1]] + L.pos[2 * t[2]]) / 3, cz = (L.pos[2 * t[0] + 1] + L.pos[2 * t[1] + 1] + L.pos[2 * t[2] + 1]) / 3;
      if (Math.hypot(cx - mid[0], cz - mid[1]) > APRON_R || inGrounds(cx, cz, 5)) continue;
      for (const k of t) {
        if (!map.has(k)) { map.set(k, A.pos.length / 2); A.pos.push(r2(L.pos[2 * k]), r2(L.pos[2 * k + 1])); }
        A.idx.push(map.get(k));
      }
    }
  }
}

const doc = {
  generated: new Date().toISOString(),
  note: 'Real Wuse II around the fictional Abuja Estate, as seen from inside it (Wuse II Stage B, Option C). Massing only: footprints from OpenStreetMap, heights as recorded (6 m placeholder where unknown); no names, no logos. Nothing inside the estate grounds.',
  attribution: '© OpenStreetMap contributors (ODbL 1.0)',
  datasets: [
    { id: 'osm-wuse2-full', retrieved: meta.retrieved, osmBase: meta.osm_base, sha256: meta.sha256, licence: meta.licence },
    { id: 'wuse2 processed window and tiles', files: areas.map((a) => a.id) },
  ],
  frame: 'NL-WUSE2-TM (Abuja frame), metres',
  params: { RADIUS, MARGIN, CORRIDOR_CLEAR, APRON_R, UNKNOWN_H, centre: CENTRE.map(r2) },
  stats: { ...stats, buildings: out.length, apronTriangles: Object.fromEntries(Object.entries(apron).map(([k, v]) => [k, v.idx.length / 3])) },
  buildings: out,
  apron,
};
const OUT = path.join(ROOT, 'apps/client/public/geo/estate-surroundings.json');
fs.writeFileSync(OUT, JSON.stringify(doc));
console.log(JSON.stringify(doc.stats, null, 1));
console.log('→', path.relative(ROOT, OUT), (fs.statSync(OUT).size / 1024).toFixed(0), 'KB');
