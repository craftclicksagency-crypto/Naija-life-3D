// Run from the repository root: node tools/geo/build-model-sites.ts
//
// Wuse II's named places and the owner's building models (owner, 21 Dec 2026: "finish with wuse 2 … add the banks, hotels,
// and the club"), worked out once from the data the game draws and written to apps/client/src/world/wuse2/geo/modelSiteData.ts.
//
//  - Banks, hotels and clubs: every OpenStreetMap bank, hotel or guest house and nightclub whose building the game draws (the
//    Wuse II window and every built section). Real names (owner's decision, 21 Dec 2026), as OSM has them, at their real
//    building; evidence VERIFIED for the name and position, ARTISTIC for the look. A bank whose footprint fits the owner's
//    "NL bank 01" model at one uniform scale of at least 0.82 (so that its door stays at least 1.7 m tall) is drawn with
//    that model; every other place keeps the building's generated look. Each has a door on open ground at its street side.
//  - Wuse Market: the owner's Market El Naija model at the real Wuse Market ground (OSM way 299203155), the owner's choice
//    (21 Dec 2026). Its model is the owner's local game only (build-market-el-naija.mjs), so the game uses the site only where
//    that model is present (MARKET_ALLOWED). MARKET_SITE=none leaves it out.
//  - Corner shops: the owner's "Building.glb" (a three-storey shop with a glass ground floor, modelled at about 40 % of real
//    size) on small, square, unnamed real buildings next to a road, spread out across the built sections; generic, no name.
//
// The OSM building's collider prism stays (as the copies of wuse2CopyPlan.ts); only its generated look is replaced by the model.
import fs from 'node:fs';
import { geoToGrid } from '../../packages/shared/src/geo.ts';
import { makeGroundY, makeRoadDistance } from '../../apps/client/src/world/wuse2/geo/siteFns.ts';
import { PLACEHOLDER_HEIGHT } from '../../apps/client/src/world/wuse2/geo/buildingKit.ts';

type XZ = [number, number];
const J = (p: string) => JSON.parse(fs.readFileSync(p, 'utf8'));
const W = (lat: number, lon: number): XZ => { const g = geoToGrid({ lat, lon }); return [g.e, -g.n]; };
const r2 = (v: number) => Math.round(v * 100) / 100;

// ---- what the game draws: footprints and the tile each is in; all roads (for the street side)
const WINDOW = 'apps/client/src/world/wuse2/geo/wuse2-benchmark.json';
const drawn = new Map<number, { footprint: XZ[]; height: number | null; tile: string }>();
const roads: { points: XZ[] }[] = [];
const win = J(WINDOW);
for (const b of win.buildings) drawn.set(b.osmId, { footprint: b.footprint, height: b.height ?? null, tile: 'wuse-2' });
roads.push(...win.roads);
const index = J('apps/client/public/geo/tiles/index.json').tiles as { id: string; base: string; roadsOnly?: boolean }[];
for (const t of index) {
  const g = J(`apps/client/public${t.base}tile.json`);
  roads.push(...g.roads);
  for (const b of g.buildings ?? []) if (!drawn.has(b.osmId)) drawn.set(b.osmId, { footprint: b.footprint, height: b.height ?? null, tile: t.id });
}
const roadDistance = makeRoadDistance(roads);

// buildings already given another look: the copies of the owner's estate buildings and the flagship venues
const taken = new Set<number>([891293841, 891293833, 1279904791, 1274879732, 1274879743, 1274785877, 891293871, 1274879768]);

// ---- OSM tags (the full Wuse II extract, with geometry)
const E = J('data/geo/raw/osm-wuse2-full.json').elements as any[];
const inside = (p: XZ, ring: XZ[]) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [xi, zi] = ring[i], [xj, zj] = ring[j]; if ((zi > p[1]) !== (zj > p[1]) && p[0] < ((xj - xi) * (p[1] - zi)) / (zj - zi) + xi) c = !c; } return c; };
const tagsOf = new Map<number, any>();
for (const e of E) if (e.type === 'way' && e.tags?.building) tagsOf.set(e.id, e.tags);
/** Buildings that hold a named or tagged place (a point inside, or tags of their own): never given a generic shop. */
const occupied = new Set<number>();

/** Minimum-area rectangle of a footprint: long and short sides, the long side's direction, the centre. */
function rect(fp: XZ[]) {
  let best: { area: number; L: number; W: number; u: XZ; c: XZ } | null = null;
  for (let i = 0; i < fp.length; i++) {
    const a = fp[i], b = fp[(i + 1) % fp.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 1e-6) continue;
    const ux = (b[0] - a[0]) / len, uz = (b[1] - a[1]) / len;
    let mn0 = Infinity, mx0 = -Infinity, mn1 = Infinity, mx1 = -Infinity;
    for (const p of fp) { const s = p[0] * ux + p[1] * uz, t = -p[0] * uz + p[1] * ux; mn0 = Math.min(mn0, s); mx0 = Math.max(mx0, s); mn1 = Math.min(mn1, t); mx1 = Math.max(mx1, t); }
    const area = (mx0 - mn0) * (mx1 - mn1);
    if (!best || area < best.area) { const cs = (mn0 + mx0) / 2, ct = (mn1 + mx1) / 2; best = { area, L: mx0 - mn0, W: mx1 - mn1, u: [ux, uz], c: [cs * ux - ct * uz, cs * uz + ct * ux] }; }
  }
  const r = best!;
  const along: XZ = r.L >= r.W ? r.u : [-r.u[1], r.u[0]];
  return { c: r.c, long: Math.max(r.L, r.W), short: Math.min(r.L, r.W), along };
}
/** The side of a rectangle that faces the nearest road: its outward direction and the distance to that side. */
function street(r: ReturnType<typeof rect>, longSidesOnly: boolean) {
  const n: XZ = [-r.along[1], r.along[0]];
  const sides: { f: XZ; half: number }[] = [{ f: n, half: r.short / 2 }, { f: [-n[0], -n[1]], half: r.short / 2 }];
  if (!longSidesOnly) sides.push({ f: r.along, half: r.long / 2 }, { f: [-r.along[0], -r.along[1]], half: r.long / 2 });
  let best = sides[0], bestD = Infinity;
  for (const s of sides) { const d = roadDistance([r.c[0] + s.f[0] * s.half, r.c[1] + s.f[1] * s.half], s.f); if (d < bestD) { best = s; bestD = d; } }
  return { ...best, road: bestD };
}
const yawOf = (f: XZ) => Math.atan2(f[0], f[1]); // the model's +z (its front) faces f
const door = (c: XZ, f: XZ, half: number): XZ => [r2(c[0] + f[0] * (half + 1.6)), r2(c[1] + f[1] * (half + 1.6))];

export interface ModelSite {
  id: string;
  kind: 'bank' | 'hotel' | 'club' | 'market' | 'shop' | 'property';
  name: string | null;
  evidence: string;
  osm: string | null;
  osmBuilding: number;
  tile: string;
  model: { id: string; folder: string; k: number; centre: XZ; yaw: number } | null;
  door: XZ;
  /** The footprint's corners (the ground under the model is found from them at run time). */
  footprint: XZ[];
  /** Levelled ground under a flat model: a rectangle (half sizes along the model's x and z) at height y, back to the real ground over `bank` m. */
  pad?: { centre: XZ; yaw: number; half: XZ; y: number; bank: number };
  /** The room inside (not the market): centre, yaw (its +z, where the door is, faces the street), inner width (x) and depth (z). */
  room?: { centre: XZ; yaw: number; w: number; d: number; top?: number };
  /** For sale in the Estate app (kind 'property'): its use, the listing's name, price (naira, a game value), nearest named road. */
  property?: { use: 'home' | 'shop' | 'office' | 'health'; label: string; price: number; street: string | null };
}
const sites: ModelSite[] = [];

// ---- banks, hotels, clubs
const KIND: Record<string, ModelSite['kind']> = { bank: 'bank', hotel: 'hotel', guest_house: 'hotel', nightclub: 'club' };
const BANK = { id: 'nl-bank-01', size: 24, minK: 0.82 };
// The owner's hotel (the "NaijaLyfe apartment buillding Exterior" upload; local game only, build-naijalyfe-hotel.mjs): 39 x 19.2 m.
// Used on a hotel whose footprint has about its shape (long / short within 0.3 of 2.03) at a scale of 0.85 to 1.4, long side along
// its x, front (+z) to the street on a long side.
const HOTEL = { id: 'naijalyfe-hotel', folder: 'dev-only/buildings', L: 39, W: 19.2 };
const seen = new Set<number>();
/** Named banks, hotels and clubs whose OSM point or area holds no drawn building (placed after this loop, once every building's tenants are known). */
const notInside: { e: any; at: XZ }[] = [];
for (const e of E) {
  const t = e.tags ?? {};
  let at: XZ | null = null, b: number | null = null;
  if (e.type === 'node') at = W(e.lat, e.lon);
  else if (e.geometry) { const ring = e.geometry.map((q: any) => W(q.lat, q.lon)) as XZ[]; at = [ring.reduce((s, p) => s + p[0], 0) / ring.length, ring.reduce((s, p) => s + p[1], 0) / ring.length]; if (t.building) b = e.id; }
  if (!at) continue;
  if (b == null) for (const [id, d] of drawn) if (inside(at, d.footprint)) { b = id; break; }
  if (b != null && (e.type === 'node' || !t.building) && Object.keys(t).some((k) => /^(amenity|shop|tourism|office|name)$/.test(k))) occupied.add(b);
  if (b != null && t.building && Object.keys(t).some((k) => /^(amenity|shop|tourism|office|name)$/.test(k))) occupied.add(b);
  const kind = KIND[t.amenity] ?? KIND[t.tourism];
  if (kind && t.name && b == null) { notInside.push({ e, at }); continue; }
  if (!kind || !t.name || b == null || !drawn.has(b) || taken.has(b) || seen.has(b)) continue;
  addPlace(e, t, kind, b, '');
}
function addPlace(e: any, t: any, kind: ModelSite['kind'], b: number, how: string) {
  seen.add(b);
  const d = drawn.get(b)!, r = rect(d.footprint);
  let model: ModelSite['model'] = null;
  const aspectOk = r.long / r.short <= 1.35, k = (Math.min(r.long, r.short) / BANK.size) * 0.97;
  const s = street(r, false);
  let half = s.half;
  if (kind === 'bank' && aspectOk && k >= BANK.minK) { model = { id: BANK.id, folder: 'buildings', k: r2(k), centre: [r2(r.c[0]), r2(r.c[1])], yaw: r2(yawOf(s.f)) }; half = (BANK.size / 2) * model.k; }
  const kh = Math.min(r.long / HOTEL.L, r.short / HOTEL.W) * 0.97;
  if (kind === 'hotel' && Math.abs(r.long / r.short - HOTEL.L / HOTEL.W) <= 0.3 && kh >= 0.85 && kh <= 1.4) {
    const sl = street(r, true);
    model = { id: HOTEL.id, folder: HOTEL.folder, k: r2(kh), centre: [r2(r.c[0]), r2(r.c[1])], yaw: r2(yawOf(sl.f)) };
    half = (HOTEL.W / 2) * kh;
    sites.push({ id: `w2-${kind}-${b}`, kind, name: t.name, evidence: `name and position VERIFIED (OpenStreetMap, ODbL)${how}; look ARTISTIC (the owner's hotel model)`, osm: `${e.type}/${e.id}`, osmBuilding: b, tile: d.tile, model, door: door(r.c, sl.f, half), footprint: d.footprint.map(([x, z]) => [r2(x), r2(z)] as XZ) });
    return;
  }
  sites.push({ id: `w2-${kind}-${b}`, kind, name: t.name, evidence: `name and position VERIFIED (OpenStreetMap, ODbL)${how}; look ARTISTIC`, osm: `${e.type}/${e.id}`, osmBuilding: b, tile: d.tile, model, door: door(r.c, s.f, half), footprint: d.footprint.map(([x, z]) => [r2(x), r2(z)] as XZ) });
}

// The named places whose OSM point or area holds no drawn building (22 Dec 2026: the owner wants every real place where it
// really is). Only where the building is certain enough:
//  - a hotel, bank or club mapped as its grounds (an area without a building tag): the largest drawn building inside them;
//  - a point at most 8 m outside one drawn building (on its forecourt or at its gate), the next building 3 m farther: that one.
// Never a building with a tenant of its own (another named or tagged place), already a place, or taken. Farther points are
// left out rather than guessed (listed when this runs).
const area = (fp: XZ[]) => Math.abs(fp.reduce((a, p, i) => { const q = fp[(i + 1) % fp.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
const outlineDist = (p: XZ, fp: XZ[]) => inside(p, fp) ? 0 : Math.min(...fp.map((a, i) => { const q = fp[(i + 1) % fp.length], dx = q[0] - a[0], dz = q[1] - a[1], L = dx * dx + dz * dz || 1, k = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / L)); return Math.hypot(p[0] - a[0] - k * dx, p[1] - a[1] - k * dz); }));
const free = (id: number) => !taken.has(id) && !occupied.has(id) && !seen.has(id) && !(tagsOf.get(id)?.name);
const leftOut: string[] = [];
for (const { e, at } of notInside) {
  const t = e.tags, kind = (KIND[t.amenity] ?? KIND[t.tourism])!;
  let b: number | null = null, how = '';
  if (e.type === 'way' && e.geometry && !t.building) {
    const ring = e.geometry.map((q: any) => W(q.lat, q.lon)) as XZ[];
    const inGrounds = [...drawn].filter(([id, d]) => free(id) && inside(rect(d.footprint).c, ring)).sort((x, y) => area(y[1].footprint) - area(x[1].footprint));
    if (inGrounds.length) { b = inGrounds[0][0]; how = ': the largest building inside its mapped grounds'; }
  } else if (e.type === 'node') {
    const near = [...drawn].map(([id, d]) => [id, outlineDist(at, d.footprint)] as const).filter(([, dd]) => dd <= 11).sort((x, y) => x[1] - y[1]);
    if (near.length && near[0][1] <= 8 && free(near[0][0]) && (near.length < 2 || near[1][1] - near[0][1] > 3)) { b = near[0][0]; how = `: the building ${near[0][1].toFixed(1)} m from its point`; }
  }
  if (b == null) { leftOut.push(`${t.name} (${e.type}/${e.id})`); continue; }
  addPlace(e, t, kind, b, how);
}
console.log(`named banks, hotels and clubs left out (no drawn building certain enough): ${leftOut.length}`);

// ---- Market El Naija's model at the real Wuse Market (owner, 21 Dec 2026: "Real Wuse Market")
// OSM way 299203155 (amenity=marketplace, name "Wuse Market") is open market ground, mapped without buildings, in Zone 5 just
// outside the Wuse II boundary (road connector section wuse2-sq-1_3). The plaza (the owner's model, about 176 x 100 m with
// its margin) is placed inside that ground, whole: every corner and side middle inside the way, its open side (+z, the car
// park) toward Kashim Ibrahim Street, as near to it as fits. Name and position VERIFIED (OSM); the look is ARTISTIC.
if (process.env.MARKET_SITE !== 'none') {
  const way = 299203155, TILE = 'wuse2-sq-1_3', raw = J(`data/geo/tiles/${TILE}/raw/osm-benchmark.json`).elements as any[];
  const nodes = new Map(raw.filter((x) => x.type === 'node').map((x) => [x.id, x]));
  const w = raw.find((x) => x.type === 'way' && x.id === way);
  if (!w || w.tags?.name !== 'Wuse Market' || w.tags?.amenity !== 'marketplace') throw new Error('way 299203155 is no longer the Wuse Market marketplace: check the market site');
  const fp = (w.nodes as number[]).slice(0, -1).map((id) => nodes.get(id)).map((n: any) => W(n.lat, n.lon));
  const m = J('apps/client/public/models/dev-only/buildings/market-el-naija.json');
  const mc: XZ = [(m.bounds.min[0] + m.bounds.max[0]) / 2, (m.bounds.min[2] + m.bounds.max[2]) / 2];
  const half: XZ = [(m.bounds.max[0] - m.bounds.min[0]) / 2 + 2, (m.bounds.max[2] - m.bounds.min[2]) / 2 + 2];
  const street = roads.filter((r: any) => r.name === 'Kashim Ibrahim Street').flatMap((r) => r.points);
  const dStreet = (p: XZ) => Math.min(...street.map((q) => Math.hypot(p[0] - q[0], p[1] - q[1])));
  // three.js yaw about y: model (u, v) -> world (cx + u cos + v sin, cz - u sin + v cos)
  let best: { d: number; yaw: number; c: XZ } | null = null;
  const xs = fp.map((p) => p[0]), zs = fp.map((p) => p[1]);
  for (let deg = -180; deg < 180; deg += 2) {
    const yaw = (deg * Math.PI) / 180, cos = Math.cos(yaw), sin = Math.sin(yaw);
    const at = (u: number, v: number, c: XZ): XZ => [c[0] + u * cos + v * sin, c[1] - u * sin + v * cos];
    for (let cx = Math.min(...xs); cx <= Math.max(...xs); cx += 3) for (let cz = Math.min(...zs); cz <= Math.max(...zs); cz += 3) {
      const c: XZ = [cx, cz];
      if (![[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 1], [0, -1], [1, 0], [-1, 0]].every(([a, b]) => inside(at(a * half[0], b * half[1], c), fp))) continue;
      const d = dStreet(at(0, half[1], c));
      if (!best || d < best.d) best = { d, yaw, c };
    }
  }
  if (!best) throw new Error('the market plaza no longer fits inside Wuse Market');
  const { yaw, c } = best, cos = Math.cos(yaw), sin = Math.sin(yaw);
  const origin: XZ = [c[0] - (mc[0] * cos + mc[1] * sin), c[1] - (-mc[0] * sin + mc[1] * cos)];
  // levelled ground (as the owner's town, townPlan.ts) at the height of the ground along the open side, back to the real ground over 20 m
  const T = J(`apps/client/public/geo/tiles/${TILE}/tile.json`).terrain, terrainY = makeGroundY(T);
  const f: XZ = [sin, cos], side: XZ = [cos, -sin];
  const front = [-1, -0.5, 0, 0.5, 1].map((t) => terrainY(c[0] + f[0] * half[1] + side[0] * t * half[0], c[1] + f[1] * half[1] + side[1] * t * half[0]));
  const pad = { centre: [r2(c[0]), r2(c[1])] as XZ, yaw: r2(yaw), half: [r2(half[0]), r2(half[1])] as XZ, y: r2(front.reduce((a, b) => a + b, 0) / front.length), bank: 20 };
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [r2(c[0] + a * half[0] * cos + b * half[1] * sin), r2(c[1] - a * half[0] * sin + b * half[1] * cos)] as XZ);
  sites.push({ id: 'w2-wuse-market', kind: 'market', name: 'Wuse Market', evidence: 'name and position VERIFIED (OpenStreetMap way 299203155, ODbL); the building is the owner\'s Market El Naija model, look ARTISTIC', osm: `way/${way}`, osmBuilding: way, tile: TILE, model: { id: 'market-el-naija', folder: 'dev-only/buildings', k: 1, centre: [r2(origin[0]), r2(origin[1])], yaw: r2(yaw) }, door: door(c, f, half[1] - 8), footprint: corners, pad });
  console.log('Wuse Market: plaza front', r2(best.d), 'm from Kashim Ibrahim Street, yaw', r2((yaw * 180) / Math.PI), 'deg, ground', pad.y);
}

// ---- Emab Plaza (OSM way 248402647, building=retail, name and address in OSM): the one building the game assembles from the
// owner's "Niger Life building 001" kit (world/wuse2/geo/glbFacade.ts). Owner, 22 Dec 2026: every building supplied gets its
// inside. It is a real, named business, so it is a shop to walk into under its own name, not a property for sale. No model: the
// assembled building stays as it is and its room goes inside it, under its recorded height, as a bank without the bank model.
{
  const id = 248402647, d = drawn.get(id), t = tagsOf.get(id);
  if (!d || t?.name !== 'Emab Plaza' || t?.building !== 'retail') throw new Error('OSM 248402647 is no longer Emab Plaza (building=retail): check its site');
  const r = rect(d.footprint), s = street(r, false);
  sites.push({ id: `w2-shop-${id}`, kind: 'shop', name: 'Emab Plaza', evidence: 'name and position VERIFIED (OpenStreetMap way 248402647, ODbL); the building is assembled from the owner\'s Niger Life building 001 kit, look ARTISTIC; the inside is ARTISTIC', osm: `way/${id}`, osmBuilding: id, tile: d.tile, model: null, door: door(r.c, s.f, s.half), footprint: d.footprint.map(([x, z]) => [r2(x), r2(z)] as XZ) });
}

// ---- corner shops: small, square, unnamed real buildings beside a road, at least SPREAD m apart
{
  const SIZE = 4.1, SPREAD = 180, MAX = 12;
  const cands = [...drawn.entries()]
    .filter(([id, d]) => !taken.has(id) && !occupied.has(id) && !sites.some((s) => s.osmBuilding === id) && !(tagsOf.get(id)?.name))
    .map(([id, d]) => ({ id, d, r: rect(d.footprint) }))
    .filter(({ d, r }) => r.long / r.short <= 1.3 && r.short >= 8 && r.long <= 13 && d.height != null && d.height >= 6 && d.height <= 16)
    .map((c) => ({ ...c, s: street(c.r, false) }))
    .filter((c) => c.s.road <= 10)
    .sort((a, b) => ((a.id * 2654435761) % 4294967296) - ((b.id * 2654435761) % 4294967296)); // a fixed, spread-out order
  const picked: typeof cands = [];
  for (const c of cands) if (picked.length < MAX && picked.every((p) => Math.hypot(p.r.c[0] - c.r.c[0], p.r.c[1] - c.r.c[1]) >= SPREAD)) picked.push(c);
  for (const c of picked) {
    const k = (c.r.short / SIZE) * 0.97;
    sites.push({ id: `w2-shop-${c.id}`, kind: 'shop', name: null, evidence: 'generic shop (no name) on a real OSM building (ODbL); look ARTISTIC', osm: null, osmBuilding: c.id, tile: c.d.tile, model: { id: 'corner-shop', folder: 'buildings', k: r2(k), centre: [r2(c.r.c[0]), r2(c.r.c[1])], yaw: r2(yawOf(c.s.f)) }, door: door(c.r.c, c.s.f, (SIZE / 2) * k), footprint: c.d.footprint.map(([x, z]) => [r2(x), r2(z)] as XZ) });
  }
}

// ---- property for sale (owner, 21 Dec 2026: every building the owner supplied, except the slum, for sale in the Estate app,
// "Real plots in Wuse II"). One of each model, on an unnamed, untagged real building whose outline fits it at about its own
// size (the scale it has on the Estate, 0.8 to 1.25 of it), its front on the side nearest a road, at least SPREAD m from each
// other and from the other places. The address is the nearest named road (OSM). The business and the buyer are fictional;
// prices are game values, not market prices, at most ₦1,000,000 (the wallet's largest single payment, demoEconomy.ts chargeOnce). Ext: model extents (x along the front, y up, z depth) in model units;
// k: the scale on the Estate (world/buildings/estateAdditions.ts), or the model's own metres (1).
type Use = 'home' | 'shop' | 'office' | 'health';
const PROPERTY: { id: string; ext: [number, number, number]; k: number; use: Use; label: string; price: number; folder?: string }[] = [
  { id: 'offices', ext: [1.0099, 1.8997, 1.0067], k: 30, use: 'office', label: 'Office tower', price: 1_000_000 },
  { id: 'hospital', ext: [1.9029, 1.2325, 1.1624], k: 19.5, use: 'health', label: 'Private hospital', price: 950_000 },
  { id: 'nl-bank-01', ext: [24, 20.3, 24], k: 1, use: 'office', label: 'Office building', price: 850_000 },
  { id: 'villa', ext: [1.9038, 1.1472, 1.5274], k: 8.7, use: 'home', label: 'Villa', price: 800_000 },
  { id: 'supermarket', ext: [1.9036, 0.8439, 1.6739], k: 8.3, use: 'shop', label: 'Supermarket', price: 750_000 },
  { id: 'clinic', ext: [1.9013, 1.1774, 1.3149], k: 6.8, use: 'health', label: 'Clinic', price: 700_000 },
  { id: 'farmhouse', ext: [1.8928, 0.8885, 1.7882], k: 9, use: 'home', label: 'Farmhouse', price: 650_000 },
  { id: 'market', ext: [1.9044, 0.9756, 1.4627], k: 8.2, use: 'shop', label: 'Grocery market', price: 600_000 },
  { id: 'apartments', ext: [1.9032, 0.999, 0.6071], k: 9.5, use: 'home', label: 'Apartment block', price: 550_000 },
  { id: 'hearth', ext: [1.7785, 1.2683, 1.8596], k: 7.5, use: 'home', label: 'Family house', price: 450_000 },
  { id: 'store', ext: [1.8841, 1.1148, 1.0972], k: 5.4, use: 'shop', label: 'Mini mart', price: 400_000 },
  { id: 'corner-shop', ext: [4.0, 4.8, 4.1], k: 2.4, use: 'shop', label: 'Corner shop', price: 300_000 },
  { id: 'red-house', ext: [1.2824, 0.7166, 1.8807], k: 8.3, use: 'home', label: 'Red brick house', price: 350_000 },
  { id: 'haven', ext: [1.3463, 1.044, 1.8843], k: 7.2, use: 'home', label: 'Modern house', price: 320_000 },
  // the owner's penthouse upload (21 Dec 2026): local game only (tools/asset-pipeline/build-naijalyfe-penthouse.mjs), so its
  // listing shows only where its model is (world/wuse2/modelSites.ts drops the model elsewhere, and the Estate app the listing)
  { id: 'naijalyfe-penthouse', ext: [22.9, 28.5, 81.2], k: 1, use: 'home', label: 'Penthouse', price: 1_000_000, folder: 'dev-only/buildings' },
  // the owner's apartment building upload (the NaijaLyfe hotel's model, build-naijalyfe-hotel.mjs; local game only, as the penthouse)
  { id: 'naijalyfe-hotel', ext: [39, 20.1, 19.2], k: 1, use: 'home', label: 'Apartment building', price: 1_000_000, folder: 'dev-only/buildings' },
];
{
  const SPREAD = 100, NEAR_OTHERS = 40;
  const named = roads.filter((r: any) => typeof r.name === 'string' && r.name);
  const streetName = (p: XZ) => { let best = '', bd = Infinity; for (const r of named) for (const q of r.points) { const d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (d < bd) { bd = d; best = (r as any).name; } } return bd < 60 ? best : null; };
  const free = [...drawn.entries()]
    .filter(([id]) => !taken.has(id) && !occupied.has(id) && !sites.some((s) => s.osmBuilding === id) && !(tagsOf.get(id)?.name))
    .map(([id, d]) => ({ id, d, r: rect(d.footprint) }))
    .filter((c) => c.r.short >= 4);
  const used: XZ[] = sites.map((s) => s.model?.centre ?? s.door);
  for (const p of PROPERTY) {
    const [ex, ey, ez] = p.ext;
    let best: { score: number; c: (typeof free)[number]; k: number; f: XZ; depth: number } | null = null;
    for (const c of free) {
      if (used.some((u) => Math.hypot(u[0] - c.r.c[0], u[1] - c.r.c[1]) < NEAR_OTHERS)) continue;
      if (sites.some((s) => s.kind === 'property' && s.model && Math.hypot(s.model.centre[0] - c.r.c[0], s.model.centre[1] - c.r.c[1]) < SPREAD)) continue;
      // the model's front along the outline's long side, or (a model deeper than wide) along its short side
      const frontLong = ex >= ez, spanX = frontLong ? c.r.long : c.r.short, spanZ = frontLong ? c.r.short : c.r.long;
      const k = Math.min(spanX / ex, spanZ / ez) * 0.97, ratio = k / p.k;
      if (ratio < 0.8 || ratio > 1.25) continue;
      const fill = (ex * ez * k * k) / (c.r.long * c.r.short);
      if (fill < 0.7) continue;
      const n: XZ = [-c.r.along[1], c.r.along[0]];
      const sides: { f: XZ; half: number }[] = frontLong ? [{ f: n, half: c.r.short / 2 }, { f: [-n[0], -n[1]], half: c.r.short / 2 }] : [{ f: c.r.along, half: c.r.long / 2 }, { f: [-c.r.along[0], -c.r.along[1]], half: c.r.long / 2 }];
      let f = sides[0].f, road = Infinity;
      for (const s of sides) { const dd = roadDistance([c.r.c[0] + s.f[0] * s.half, c.r.c[1] + s.f[1] * s.half], s.f); if (dd < road) { road = dd; f = s.f; } }
      if (road > 12) continue;
      const h = c.d.height, hr = h != null ? (ey * k) / h : 1;
      const score = Math.abs(ratio - 1) + (1 - fill) * 0.5 + (h != null ? Math.abs(Math.log(hr)) * 0.3 : 0.15) + road * 0.01;
      if (!best || score < best.score) best = { score, c, k, f, depth: (ez * k) / 2 };
    }
    if (!best) { console.log(`property ${p.id}: no real plot fits it`); continue; }
    const { c, k, f } = best;
    sites.push({
      id: `w2-prop-${p.id}`, kind: 'property', name: null, evidence: 'for sale: a fictional listing on a real OSM building (ODbL), no name; the owner\'s model, look ARTISTIC',
      osm: null, osmBuilding: c.id, tile: c.d.tile, model: { id: p.id, folder: p.folder ?? 'buildings', k: r2(k), centre: [r2(c.r.c[0]), r2(c.r.c[1])], yaw: r2(yawOf(f)) },
      door: door(c.r.c, f, best.depth), footprint: c.d.footprint.map(([x, z]) => [r2(x), r2(z)] as XZ),
      property: { use: p.use, label: p.label, price: p.price, street: streetName(door(c.r.c, f, best.depth)) },
    });
  }
}

// ---- the market hall (owner, 22 Dec 2026: every building with its inside): a room inside the largest of the market model's
// solid blocks (market-el-naija.json boxes, model metres), 1 m inside its sides, at most ROOM_MAX, its front toward the plaza
// (+z of the model). The model's colliders are taken out while the hall is in use (SiteRoom.tsx).
for (const site of sites) {
  if (site.kind !== 'market' || !site.model) continue;
  const m = J('apps/client/public/models/dev-only/buildings/market-el-naija.json'), k = site.model.k;
  const big = (m.boxes as [number, number, number, number, number][]).reduce((a, b) => ((b[2] - b[0]) * (b[3] - b[1]) > (a[2] - a[0]) * (a[3] - a[1]) ? b : a));
  const w = Math.min(22, (big[2] - big[0]) * k - 2), d = Math.min(20, (big[3] - big[1]) * k - 2);
  const u = ((big[0] + big[2]) / 2) * k, v = (big[3] * k - 1) - d / 2; // toward the block's plaza side
  const cos = Math.cos(site.model.yaw), sin = Math.sin(site.model.yaw);
  site.room = { centre: [r2(site.model.centre[0] + u * cos + v * sin), r2(site.model.centre[1] - u * sin + v * cos)], yaw: site.model.yaw, w: r2(w), d: r2(d) };
}

// ---- the room inside each place (the market's is above). A rectangle in the frame of the place's front (the
// model's yaw, else toward its door), as large as fits inside the real footprint with 0.8 m left for the walls (the centre is
// searched on a 1 m grid, so an L-shaped building keeps the room in its largest part), at most ROOM_MAX wide and deep; a hall
// cut short keeps the side toward the door.
const ROOM_MAX: XZ = [22, 20];
for (const site of sites) {
  if (site.kind === 'market') continue;
  const fp = site.footprint, r = rect(fp);
  const c: XZ = site.model ? site.model.centre : r.c;
  const f: XZ = site.model ? [Math.sin(site.model.yaw), Math.cos(site.model.yaw)] : (() => { const d = [site.door[0] - r.c[0], site.door[1] - r.c[1]], L = Math.hypot(d[0], d[1]) || 1; return [d[0] / L, d[1] / L] as XZ; })();
  const yaw = yawOf(f), cos = Math.cos(yaw), sin = Math.sin(yaw);
  const world = (o: XZ, a: number, b: number): XZ => [o[0] + a * cos + b * sin, o[1] - a * sin + b * cos];
  // the footprint in the room frame (u: its x, v: its z, +v toward the door)
  const loc = fp.map(([x, z]) => { const dx = x - c[0], dz = z - c[1]; return [dx * cos - dz * sin, dx * sin + dz * cos] as XZ; });
  const us = loc.map((q) => q[0]), vs = loc.map((q) => q[1]);
  const W0 = Math.max(...us) - Math.min(...us), D0 = Math.max(...vs) - Math.min(...vs);
  // other drawn buildings whose outline overlaps this one (OSM building parts, overlapping outlines): the room keeps out of
  // them, or their generated walls and roof would stand inside it
  const others = [...drawn.entries()].filter(([id, o]) => id !== site.osmBuilding && o.footprint.some(([x, z]) => Math.hypot(x - c[0], z - c[1]) < 80))
    .map(([, o]) => o.footprint.map(([x, z]) => { const dx = x - c[0], dz = z - c[1]; return [dx * cos - dz * sin, dx * sin + dz * cos] as XZ; }))
    .filter((ring) => ring.some((q) => inside(q, loc)) || loc.some((q) => inside(q, ring)));
  // the inner room must keep 0.8 m from the outline: its rectangle grown by 0.8 m lies inside the outline (its sides, walked at
  // most 1 m apart, are inside, and no corner of the outline pokes into it: a notch in a long outline falls between sparse
  // samples); and no other building in it
  const fits = (cu: number, cv: number, w: number, d: number) => {
    const hu = w / 2 + 0.8, hv = d / 2 + 0.8;
    const nu = Math.max(2, Math.ceil((2 * hu) / 1)), nv = Math.max(2, Math.ceil((2 * hv) / 1));
    for (let i = 0; i <= nu; i++) { const u = cu - hu + (2 * hu * i) / nu; if (!inside([u, cv - hv], loc) || !inside([u, cv + hv], loc)) return false; }
    for (let i = 1; i < nv; i++) { const v = cv - hv + (2 * hv * i) / nv; if (!inside([cu - hu, v], loc) || !inside([cu + hu, v], loc)) return false; }
    if (loc.some(([u, v]) => Math.abs(u - cu) < hu && Math.abs(v - cv) < hv)) return false;
    const box: XZ[] = [[cu - hu, cv - hv], [cu + hu, cv - hv], [cu + hu, cv + hv], [cu - hu, cv + hv]];
    return others.every((ring) => !ring.some(([u, v]) => Math.abs(u - cu) < hu && Math.abs(v - cv) < hv) && !box.some((q) => inside(q, ring)));
  };
  let best: { cu: number; cv: number; w: number; d: number } | null = null;
  for (let cu = Math.min(...us); cu <= Math.max(...us); cu += 1) for (let cv = Math.min(...vs); cv <= Math.max(...vs); cv += 1) {
    if (!inside([cu, cv], loc)) continue;
    let lo = 0, hi = 1; // the largest share of the outline's extent that fits here
    for (let i = 0; i < 18; i++) { const m = (lo + hi) / 2; if (fits(cu, cv, Math.min(W0 * m, ROOM_MAX[0]), Math.min(D0 * m, 999))) lo = m; else hi = m; }
    const w = Math.min(W0 * lo, ROOM_MAX[0]), d = D0 * lo;
    if (!best || w * Math.min(d, ROOM_MAX[1]) > best.w * Math.min(best.d, ROOM_MAX[1]) + 0.5) best = { cu, cv, w, d };
  }
  // an outline far longer than its wings are wide (an L or a zig-zag): a room in its overall proportion is a sliver, so try
  // ordinary room shapes as well (only then: rooms that fit the first way stay as they are)
  if (!best || best.w < 4 || best.d < 4) {
    for (let cu = Math.min(...us); cu <= Math.max(...us); cu += 1) for (let cv = Math.min(...vs); cv <= Math.max(...vs); cv += 1) {
      if (!inside([cu, cv], loc)) continue;
      for (const a of [0.6, 0.8, 1, 1.25, 1.6]) {
        let lo = 0, hi = 22;
        for (let i = 0; i < 16; i++) { const m = (lo + hi) / 2; if (fits(cu, cv, Math.min(m * a, ROOM_MAX[0]), Math.min(m, ROOM_MAX[1]))) lo = m; else hi = m; }
        const w = Math.min(lo * a, ROOM_MAX[0]), d = Math.min(lo, ROOM_MAX[1]);
        if (w >= 4 && d >= 4 && (!best || best.w < 4 || best.d < 4 || w * d > best.w * best.d + 0.5)) best = { cu, cv, w, d };
      }
    }
  }
  if (!best || best.w < 4 || best.d < 4) continue; // too small for a room: the place keeps its door service only
  let { cu, cv, w, d } = best;
  if (d > ROOM_MAX[1]) { cv += (d - ROOM_MAX[1]) / 2; d = ROOM_MAX[1]; } // keep the front part
  const centre = world(c, cu, cv);
  // where the building keeps its generated look, its recorded height (above its lowest corner) caps the room's ceiling
  const top = !site.model ? drawn.get(site.osmBuilding)?.height ?? PLACEHOLDER_HEIGHT : null; // no recorded height: the game draws the placeholder
  site.room = { centre: [r2(centre[0]), r2(centre[1])], yaw: r2(yaw), w: r2(w), d: r2(d), ...(top != null ? { top: r2(top) } : {}) };
}

const out = { note: 'tools/geo/build-model-sites.ts. Names and positions © OpenStreetMap contributors (ODbL). NL-WUSE2-TM metres.', sites };
// a module, not JSON, so that the game's pure modules (and the tests that run them in Node) can import it
fs.writeFileSync('apps/client/src/world/wuse2/geo/modelSiteData.ts', `// Written by tools/geo/build-model-sites.ts: do not edit.\nexport default ${JSON.stringify(out, null, 1)};\n`);
const by = (k: string) => sites.filter((s) => s.kind === k);
console.log(`${sites.length} sites: ${by('bank').length} banks (${by('bank').filter((s) => s.model).length} with the bank model), ${by('hotel').length} hotels, ${by('club').length} clubs, ${by('market').length} market, ${by('shop').length} corner shops, ${by('property').length} properties for sale`);
for (const s of sites) console.log(s.kind.padEnd(6), (s.name ?? '').padEnd(34), String(s.osmBuilding).padEnd(11), s.tile.padEnd(13), (s.model ? `${s.model.id} k=${s.model.k}` : '-').padEnd(26), s.room ? `room ${s.room.w} x ${s.room.d}` : 'no room');
