/**
 * Wuse II Stage C.2: audit of bridges, flyovers, underpasses and grade-separated crossings inside the built sections and
 * connector squares, from OpenStreetMap only (data/geo/raw/osm-wuse2-full.json plus the per-section API downloads;
 * © OpenStreetMap contributors, ODbL). Writes data/geo/grade-separation.json and prints a summary.
 *
 * For every pair of ways that cross geometrically (segments intersect) WITHOUT a shared OSM node:
 *  - "grade-separated (tagged)": one of them carries bridge=* / tunnel=* / covered=*, or their layer=* values differ;
 *  - "untagged crossing": no tag separates them; it is NOT treated as a flyover (it may be a mapping gap, or an
 *    at-grade junction OSM does not join) and is listed for review.
 * Pairs that share a node at the crossing are ordinary at-grade junctions (counted only).
 *
 * Vertical separation: OSM gives the relative order (layer) and, rarely, maxheight; it gives no deck height or clearance.
 * The 30 m Copernicus surface model cannot resolve a deck. Every clearance in the output is therefore "unknown (survey)";
 * nothing is invented.
 */
import fs from 'node:fs';
import path from 'node:path';
import { analyse, DRIVE, ROOT, W } from './wuse2-connectivity.ts';

type XZ = [number, number];
type Tags = Record<string, string>;
const A = analyse();
const { rawWays, sectionOf, g } = A;
const netIds = new Set(g.edges.map((e) => e.osmId));
// node ids: re-read the sources with node ids so "shared node" is exact (rawWays keeps coordinates only)
const wayNodes = new Map<number, string[]>();
const full = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/geo/raw/osm-wuse2-full.json'), 'utf8')).elements as { type: string; id: number; nodes?: number[]; geometry?: { lat: number; lon: number }[] }[];
for (const e of full) if (e.type === 'way' && e.nodes) wayNodes.set(e.id, e.nodes.map(String));
for (const d of fs.readdirSync(path.join(ROOT, 'data/geo/tiles'))) {
  const f = path.join(ROOT, 'data/geo/tiles', d, 'raw/osm-benchmark.json');
  if (!fs.existsSync(f)) continue;
  for (const e of JSON.parse(fs.readFileSync(f, 'utf8')).elements) if (e.type === 'way' && !wayNodes.has(e.id)) wayNodes.set(e.id, e.nodes.map(String));
}
const kindOf = (t: Tags) => t.highway ?? (t.railway ? `railway=${t.railway}` : t.waterway ? `waterway=${t.waterway}` : null);
// waterways (the library keeps highways only): from the district download and the section downloads
const water: typeof rawWays = [];
const wIds = new Set<number>();
for (const e of full as { type: string; id: number; tags?: Tags; geometry?: { lat: number; lon: number }[] }[]) if (e.type === 'way' && e.tags?.waterway && e.geometry?.length) { wIds.add(e.id); water.push({ id: e.id, tags: e.tags, pts: e.geometry.map((q) => W(q.lat, q.lon)) }); }
for (const d of fs.readdirSync(path.join(ROOT, 'data/geo/tiles'))) {
  const f = path.join(ROOT, 'data/geo/tiles', d, 'raw/osm-benchmark.json');
  if (!fs.existsSync(f)) continue;
  const els = JSON.parse(fs.readFileSync(f, 'utf8')).elements as { type: string; id: number; lat?: number; lon?: number; nodes?: number[]; tags?: Tags }[];
  const ll = new Map(els.filter((e) => e.type === 'node').map((n) => [n.id, n]));
  for (const e of els) if (e.type === 'way' && e.tags?.waterway && !wIds.has(e.id)) { wIds.add(e.id); water.push({ id: e.id, tags: e.tags, pts: (e.nodes ?? []).map((n) => ll.get(n)).filter((n) => n?.lat != null).map((n) => W(n!.lat!, n!.lon!)) }); }
}
const ways = [...rawWays, ...water].filter((w) => kindOf(w.tags) && w.pts.length > 1 && w.pts.some((p) => sectionOf(p[0], p[1])));
const sepTag = (t: Tags) => ({ bridge: t.bridge ?? null, tunnel: t.tunnel ?? null, covered: t.covered ?? null, layer: t.layer != null ? Number(t.layer) : 0, maxheight: t.maxheight ?? null, bridgeName: t['bridge:name'] ?? null, structure: t['bridge:structure'] ?? null });
const lengthIn = (pts: XZ[]) => { let s = 0; for (let i = 1; i < pts.length; i++) { const m: XZ = [(pts[i][0] + pts[i - 1][0]) / 2, (pts[i][1] + pts[i - 1][1]) / 2]; if (sectionOf(m[0], m[1])) s += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); } return s; };

// 1. structures: ways tagged bridge / tunnel / covered / layer != 0 (roads only; other layered ways are buildings' parts etc.)
const structures = ways.filter((w) => w.tags.highway && (w.tags.bridge || w.tags.tunnel || w.tags.covered || (w.tags.layer && w.tags.layer !== '0'))).map((w) => ({
  osmId: w.id, name: w.tags.name ?? null, highway: w.tags.highway, drivable: DRIVE.test(w.tags.highway), inGameNetwork: netIds.has(w.id), oneway: w.tags.oneway === 'yes',
  ...sepTag(w.tags), lengthInBuiltM: Math.round(lengthIn(w.pts)), sections: [...new Set(w.pts.map((p) => sectionOf(p[0], p[1])?.id).filter(Boolean))],
}));

// 2. crossings: segment intersections between ways (grid bucketed)
const CELL = 50;
const bucket = new Map<string, { w: number; i: number }[]>();
ways.forEach((w, wi) => { for (let i = 1; i < w.pts.length; i++) { const [a, b] = [w.pts[i - 1], w.pts[i]]; for (let x = Math.floor(Math.min(a[0], b[0]) / CELL); x <= Math.floor(Math.max(a[0], b[0]) / CELL); x++) for (let z = Math.floor(Math.min(a[1], b[1]) / CELL); z <= Math.floor(Math.max(a[1], b[1]) / CELL); z++) { const k = `${x},${z}`; (bucket.get(k) ?? bucket.set(k, []).get(k)!).push({ w: wi, i }); } } });
const cross = (p: XZ, q: XZ, r: XZ, s: XZ): XZ | null => {
  const d = (q[0] - p[0]) * (s[1] - r[1]) - (q[1] - p[1]) * (s[0] - r[0]);
  if (Math.abs(d) < 1e-9) return null;
  const t = ((r[0] - p[0]) * (s[1] - r[1]) - (r[1] - p[1]) * (s[0] - r[0])) / d, u = ((r[0] - p[0]) * (q[1] - p[1]) - (r[1] - p[1]) * (q[0] - p[0])) / d;
  return t > 1e-6 && t < 1 - 1e-6 && u > 1e-6 && u < 1 - 1e-6 ? [p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])] : null;
};
const seen = new Set<string>();
const crossings: { at: XZ; section: string | null; a: Record<string, unknown>; b: Record<string, unknown>; status: string; over: number | null; note: string }[] = [];
const desc = (w: (typeof ways)[number]) => ({ osmId: w.id, name: w.tags.name ?? null, kind: kindOf(w.tags), drivable: DRIVE.test(w.tags.highway ?? ''), inGameNetwork: netIds.has(w.id), ...sepTag(w.tags) });
for (const list of bucket.values()) for (let x = 0; x < list.length; x++) for (let y = x + 1; y < list.length; y++) {
  const A1 = list[x], B1 = list[y];
  if (A1.w === B1.w) continue;
  const wa = ways[A1.w], wb = ways[B1.w];
  const at = cross(wa.pts[A1.i - 1], wa.pts[A1.i], wb.pts[B1.i - 1], wb.pts[B1.i]);
  if (!at || !sectionOf(at[0], at[1])) continue;
  const k = `${Math.min(wa.id, wb.id)}-${Math.max(wa.id, wb.id)}-${Math.round(at[0])},${Math.round(at[1])}`;
  if (seen.has(k)) continue; seen.add(k);
  const ta = sepTag(wa.tags), tb = sepTag(wb.tags);
  const isUp = (t: ReturnType<typeof sepTag>) => !!t.bridge && t.bridge !== 'no';
  const isDown = (t: ReturnType<typeof sepTag>) => (!!t.tunnel && t.tunnel !== 'no') || (!!t.covered && t.covered !== 'no');
  let status: string, over: number | null = null, note = '';
  if (isUp(ta) || isDown(tb) || ta.layer > tb.layer) { status = 'grade-separated (tagged)'; over = wa.id; }
  else if (isUp(tb) || isDown(ta) || tb.layer > ta.layer) { status = 'grade-separated (tagged)'; over = wb.id; }
  else { status = 'untagged crossing'; note = 'no bridge / tunnel / layer tag separates the two ways and they share no node: not treated as a flyover'; }
  crossings.push({ at: [Math.round(at[0] * 10) / 10, Math.round(at[1] * 10) / 10], section: sectionOf(at[0], at[1])?.id ?? null, a: desc(wa), b: desc(wb), status, over, note });
}
const both = (c: (typeof crossings)[number]) => c.a.drivable && c.b.drivable;
const inNet = (c: (typeof crossings)[number]) => c.a.inGameNetwork && c.b.inGameNetwork;
const summary = {
  structures: { roadWaysTagged: structures.length, drivable: structures.filter((s) => s.drivable).length, inGameNetwork: structures.filter((s) => s.inGameNetwork).length, bridges: structures.filter((s) => s.bridge && s.bridge !== 'no').length, tunnels: structures.filter((s) => s.tunnel && s.tunnel !== 'no').length, withMaxheight: structures.filter((s) => s.maxheight).length },
  crossingsWithoutSharedNode: crossings.length,
  roadOverRoadSeparated: crossings.filter((c) => both(c) && c.status !== 'untagged crossing').length,
  roadOverRoadSeparatedBothInGame: crossings.filter((c) => both(c) && inNet(c) && c.status !== 'untagged crossing').length,
  roadRoadUntagged: crossings.filter((c) => both(c) && c.status === 'untagged crossing').length,
  roadRoadUntaggedBothInGame: crossings.filter((c) => both(c) && inNet(c) && c.status === 'untagged crossing').length,
  roadOverWater: crossings.filter((c) => String(c.a.kind).startsWith('waterway') || String(c.b.kind).startsWith('waterway')).length,
  involvingFootOrPath: crossings.filter((c) => !both(c) && !String(c.a.kind).startsWith('waterway') && !String(c.b.kind).startsWith('waterway')).length,
};
const out = {
  generated: new Date().toISOString(),
  source: 'OpenStreetMap (© OpenStreetMap contributors, ODbL): data/geo/raw/osm-wuse2-full.json and data/geo/tiles/*/raw/osm-benchmark.json',
  area: 'the 22 built sections and connector squares of Wuse II (Stage C.2)',
  verticalSeparation: 'relative order only (OSM layer / bridge / tunnel). Deck heights and clearances are not in OSM or in the 30 m DEM: unknown until surveyed. maxheight is quoted where tagged.',
  summary, structures, crossings,
};
fs.writeFileSync(path.join(ROOT, 'data/geo/grade-separation.json'), JSON.stringify(out, null, 1) + '\n');
console.log(JSON.stringify(summary, null, 1));
const show = (c: (typeof crossings)[number]) => `${c.section} (${c.at.join(', ')}): ${c.a.name ?? ''} ${c.a.kind} ${c.a.osmId}${c.a.bridge ? ' bridge' : ''}${c.a.tunnel ? ' tunnel' : ''} L${c.a.layer}${c.a.inGameNetwork ? '' : ' [mapped-only]'} × ${c.b.name ?? ''} ${c.b.kind} ${c.b.osmId}${c.b.bridge ? ' bridge' : ''}${c.b.tunnel ? ' tunnel' : ''} L${c.b.layer}${c.b.inGameNetwork ? '' : ' [mapped-only]'} — ${c.status}${c.over ? ' over=' + c.over : ''}`;
console.log('ROAD x ROAD:'); for (const c of crossings.filter(both)) console.log(' ', show(c));
console.log('STRUCTURES:'); for (const t of structures) console.log(' ', t.osmId, t.name ?? '', t.highway, t.bridge ? 'bridge=' + t.bridge : '', t.tunnel ? 'tunnel=' + t.tunnel : '', t.covered ? 'covered=' + t.covered : '', 'L' + t.layer, t.lengthInBuiltM + ' m', t.sections.join(','), t.inGameNetwork ? 'IN GAME' : 'mapped-only');
console.log('ROAD x WATER:'); for (const c of crossings.filter((c) => String(c.a.kind).startsWith('waterway') || String(c.b.kind).startsWith('waterway'))) console.log(' ', show(c));
