/**
 * The Wuse II administrative boundary (OSM relation 12200353, data/geo/raw/osm-wuse2-boundary.json, ODbL),
 * assembled from its outer ways into one closed ring in NL-WUSE2-TM world metres ([x, z], z = -north).
 * Used by the Stage C.2 connector filter (build-benchmark.mjs) and the connectivity report.
 */
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './lib.mjs';
import { geoToGrid } from '../../packages/shared/src/geo.ts';

export const BOUNDARY_FILE = 'data/geo/raw/osm-wuse2-boundary.json';

export function wuse2Ring() {
  const els = JSON.parse(fs.readFileSync(path.join(ROOT, BOUNDARY_FILE), 'utf8')).elements;
  const nodes = new Map(els.filter((e) => e.type === 'node').map((n) => [n.id, n]));
  const ways = new Map(els.filter((e) => e.type === 'way').map((w) => [w.id, w.nodes]));
  const rel = els.find((e) => e.type === 'relation' && e.id === 12200353);
  const parts = rel.members.filter((m) => m.type === 'way' && m.role !== 'inner').map((m) => ways.get(m.ref)).filter(Boolean).map((n) => n.slice());
  if (!parts.length) throw new Error('Wuse II boundary: no outer ways');
  const ring = parts.shift();
  while (parts.length) {
    const end = ring[ring.length - 1];
    const i = parts.findIndex((p) => p[0] === end || p[p.length - 1] === end);
    if (i < 0) throw new Error('Wuse II boundary: outer ways do not join into a ring');
    const p = parts.splice(i, 1)[0];
    ring.push(...(p[0] === end ? p : p.reverse()).slice(1));
  }
  if (ring[0] !== ring[ring.length - 1]) throw new Error('Wuse II boundary: ring not closed');
  return ring.map((id) => { const n = nodes.get(id); const g = geoToGrid({ lat: n.lat, lon: n.lon }); return [g.e, -g.n]; });
}

export const inRing = (x, z, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, zi] = r[i], [xj, zj] = r[j]; if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c; } return c; };

/** Share of a polyline's length inside the ring (sampled every ~5 m). */
export function shareInside(points, ring) {
  let inside = 0, total = 0;
  for (let i = 1; i < points.length; i++) {
    const [ax, az] = points[i - 1], [bx, bz] = points[i];
    const len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(len / 5));
    for (let k = 0; k < n; k++) { const t = (k + 0.5) / n; if (inRing(ax + t * (bx - ax), az + t * (bz - az), ring)) inside += len / n; }
    total += len;
  }
  return total ? inside / total : 0;
}
