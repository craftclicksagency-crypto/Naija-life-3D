/**
 * Wuse II district environment plan (dev viewer only): street furniture and vegetation on every
 * kerbed street, residential compounds, commercial frontages, parking and parked vehicles, all
 * placed by rule within the mapped benchmark. Pure functions, no three.js
 * (tests/geo/district.test.ts).
 *
 * Order (each step keeps clear of everything before it):
 *  1. Ajesa Street furniture and vegetation, exactly the approved GEO-3C.1 / GEO-3C.2 plans
 *     (the viewer still draws them with their own components).
 *  2. Residential compounds (walls, gates, aprons) around houses.
 *  3. Commercial forecourts, parking bays, entrance details; parked vehicles.
 *  4. Furniture on the other kerbed streets (longest first), spacing adapted to the road class;
 *     columns 6 m apart across streets; each named junction signed once; gates become driveways.
 *  5. Vegetation on the other kerbed streets (species mix and spacing by road class), clear of
 *     walls, paving and the planting of streets already done.
 * Truth levels: street names on signs VERIFIED (OSM); everything else ARTISTIC (positions) or
 * TYPICAL (object types). Footprints and heights are read, never changed.
 */
import { buildMassing, classify, emptyMesh, orient, type KitBuilding, type XZ } from './buildingKit.ts';
import type { makeRoadDistance } from './siteFns.ts';
import { planStreetFurniture, type StreetFurniturePlan, type StreetOpts } from './streetFurniture.ts';
import { planVegetation, vegInputFrom, type VegetationPlan, type VegOpts } from './vegetation.ts';
import { planCompounds, type Compound, type Obstacle } from './compounds.ts';
import { compoundVehicles, planCommercial, type Frontage, type Vehicle } from './commercial.ts';

export const AJESA_ID = 169170294;
export interface DistrictRoad { osmId: number; name: string | null; highway: string; points: XZ[] }
export interface RoadMeta { osmId: number; widthM: number; kerbed: boolean }
export interface DistrictEnvInput {
  roads: DistrictRoad[];
  roadMeta: RoadMeta[];
  buildings: KitBuilding[];
  groundY: (x: number, z: number) => number;
  roadDistance: ReturnType<typeof makeRoadDistance>;
  onLayer: (layer: string, x: number, z: number) => boolean;
  bounds: { min: XZ; max: XZ };
}
export interface StreetEnv { osmId: number; name: string | null; highway: string; length: number; widthM: number; furniture: StreetFurniturePlan; veg: VegetationPlan; profile: string; /** Surfaced centreline run (OSM vertices inside it kept). */ points: XZ[] }
export interface DistrictEnv {
  ajesa: { furniture: StreetFurniturePlan; veg: VegetationPlan };
  streets: StreetEnv[];
  compounds: Compound[];
  frontages: Frontage[];
  vehicles: Vehicle[];
  skipped: string[];
  ms: Record<string, number>;
}

const seg = (p: XZ, a: XZ, b: XZ) => { const dx = b[0] - a[0], dz = b[1] - a[1]; const u = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(p[0] - a[0] - u * dx, p[1] - a[1] - u * dz); };
const lengthOf = (p: XZ[]) => p.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - p[i][0], q[1] - p[i][1]), 0);
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/** Per-class adaptation: spacing of lights and poles, street-tree spacing, poles or not. */
export function streetProfile(highway: string, length: number, osmId: number): { name: string; furniture: StreetOpts; veg: VegOpts } {
  const h = (osmId * 2654435761) >>> 0, ph = (k: number, a: number, b: number) => a + (((h >>> k) & 255) / 255) * (b - a);
  if (highway === 'secondary' || highway === 'primary' || highway === 'primary_link' || highway === 'trunk') {
    // Major crescents and ways: lights every ~30 m, no low-voltage poles along them, shade trees further apart.
    return { name: 'major', furniture: { lightSpacing: 30, lightPhase: ph(0, 6, 14), poles: false }, veg: { seed: osmId, spacing: [11, 18], mix: 'major' } };
  }
  if (length < 160) return { name: 'close', furniture: { lightSpacing: 27, lightPhase: ph(0, 8, 14), poleSpacing: 34, polePhase: ph(8, 14, 22) }, veg: { seed: osmId, spacing: [12, 19] } };
  return { name: 'residential', furniture: { lightSpacing: 33, lightPhase: ph(0, 8, 16), poleSpacing: 38, polePhase: ph(8, 14, 24) }, veg: { seed: osmId, spacing: [9, 16] } };
}

export function planDistrictEnv(inp: DistrictEnvInput): DistrictEnv {
  const ms: Record<string, number> = {};
  let t0 = now();
  const meta = new Map(inp.roadMeta.map((m) => [m.osmId, m]));
  const opt = { groundY: inp.groundY, roadDistance: inp.roadDistance };
  // Building context: massing (front edge, floor, top), archetype, front middle, nearest road.
  const nearestRoad = (p: XZ) => { let best = { d: Infinity, r: inp.roads[0] }; for (const r of inp.roads) for (let k = 1; k < r.points.length; k++) { const d = seg(p, r.points[k - 1], r.points[k]); if (d < best.d) best = { d, r }; } return best; };
  const B = inp.buildings.map((b) => {
    const m = buildMassing(b, opt, emptyMesh(), emptyMesh());
    const f = orient(b.footprint), i = m.frontEdge, a = f[i], c = f[(i + 1) % f.length];
    const mid: XZ = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2];
    const cls = classify(b);
    const nr = nearestRoad(mid);
    return { b, m, mid, cls, frontRoad: nr.r, frontDist: nr.d, top: b.height == null ? null : m.top };
  });
  ms.context = now() - t0; t0 = now();
  const junctionsOf = (road: DistrictRoad) => road.points.map((p, i) => {
    const others = inp.roads.filter((r) => r !== road && r.points.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.5));
    const withDirs = others.map((r) => {
      const k = r.points.findIndex((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.5);
      const o = r.points[k + 1] ?? r.points[k - 1];
      if (!o) return null;
      const L = Math.hypot(o[0] - p[0], o[1] - p[1]) || 1;
      return [(o[0] - p[0]) / L, (o[1] - p[1]) / L] as XZ;
    });
    return { index: i, with: others.map((r) => r.name), withDirs };
  }).filter((j) => j.with.length);
  const nearOf = (road: DistrictRoad) => B.filter((x) => x.b.footprint.some((q) => road.points.slice(1).some((p, k) => seg(q, road.points[k], p) < 60)));
  const furnitureBuildings = (road: DistrictRoad, near: typeof B) => near.map((x) => ({ osmId: x.b.osmId, footprint: x.b.footprint, top: x.top, groundY: x.m.floor0, frontToward: x.b.height != null && x.frontRoad === road ? x.mid : null }));

  // 1. Ajesa Street: the approved plans, computed exactly as the GEO-3C.1/3C.2 components do (an
  //    expansion tile without it has none: every street is planned the same way below)
  const ajesa = inp.roads.find((r) => r.osmId === AJESA_ID);
  let ajFurniture: StreetFurniturePlan = { road: '', lights: [], poles: [], wires: [], signs: [], grates: [], slabs: [], skipped: [], truth: {} };
  let ajVeg: VegetationPlan = { road: '', trees: [], shrubs: [], hedges: [], patches: [], skipped: [], truth: 'ARTISTIC' };
  if (ajesa) {
    const aj = junctionsOf(ajesa), ajNear = nearOf(ajesa);
    ajFurniture = planStreetFurniture({ name: ajesa.name!, points: ajesa.points, widthM: 7, junctions: aj, buildings: furnitureBuildings(ajesa, ajNear), groundY: inp.groundY, onLayer: inp.onLayer });
    ajVeg = planVegetation(vegInputFrom({ name: ajesa.name!, points: ajesa.points, widthM: 7, junctionIndices: aj.map((j) => j.index), near: furnitureBuildings(ajesa, ajNear).map((n, k) => ({ ...n, archetype: ajNear[k].cls.archetype })), furniture: ajFurniture, groundY: inp.groundY, onLayer: inp.onLayer }));
  }
  ms.ajesa = now() - t0; t0 = now();

  const obstacles: Obstacle[] = [];
  const hedges: [XZ, XZ][] = [];
  const occupied: { x: number; z: number; r: number }[] = [];
  const addFurniture = (p: StreetFurniturePlan) => { for (const c of [...p.lights, ...p.poles, ...p.signs]) obstacles.push({ x: c.x, z: c.z, r: 1.0 }); };
  const addVeg = (v: VegetationPlan) => {
    for (const t of v.trees) { obstacles.push({ x: t.x, z: t.z, r: 0.9 }); occupied.push({ x: t.x, z: t.z, r: Math.max(1.2, t.crown * 0.6) }); }
    for (const s of v.shrubs) { obstacles.push({ x: s.x, z: s.z, r: s.radius + 0.2 }); occupied.push({ x: s.x, z: s.z, r: s.radius }); }
    for (const h of v.hedges) {
      const a: XZ = [h.a[0], h.a[2]], b: XZ = [h.b[0], h.b[2]];
      hedges.push([a, b]);
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (let u = 0; u <= L; u += 1) occupied.push({ x: a[0] + (b[0] - a[0]) * u / L, z: a[1] + (b[1] - a[1]) * u / L, r: 0.4 });
    }
  };
  addFurniture(ajFurniture);
  addVeg(ajVeg);

  // 2. Compounds around houses (archetype H; unknown-height placeholders get none).
  const houses = B.filter((x) => x.cls.archetype === 'H');
  const footprints = inp.buildings.map((b) => ({ osmId: b.osmId, footprint: b.footprint }));
  const cp = planCompounds(houses.map((x) => ({ osmId: x.b.osmId, footprint: x.b.footprint, frontEdge: x.m.frontEdge, floor0: x.m.floor0, frontRoadDist: x.frontDist })), { onLayer: inp.onLayer, groundY: inp.groundY, buildings: footprints, obstacles, hedges, bounds: inp.bounds });
  ms.compounds = now() - t0; t0 = now();

  // 3. Commercial frontages, parking and vehicles.
  const junctionPts: XZ[] = [];
  for (const r of inp.roads) for (const p of r.points) if (inp.roads.some((o) => o !== r && o.points.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.5))) junctionPts.push(p);
  const commercial = B.filter((x) => ['P', 'C', 'R', 'O'].includes(x.cls.archetype));
  const cm = planCommercial(commercial.map((x) => ({ osmId: x.b.osmId, footprint: x.b.footprint, frontEdge: x.m.frontEdge, floor0: x.m.floor0, archetype: x.cls.archetype, storefront: x.cls.storefront })), { onLayer: inp.onLayer, groundY: inp.groundY, buildings: footprints, compounds: cp.compounds, obstacles, hedges, junctions: junctionPts });
  const yardCars = compoundVehicles(cp.compounds, new Map(inp.buildings.map((b) => [b.osmId, b.footprint])), { groundY: inp.groundY }, cm.vehicles.length);
  const vehicles = [...cm.vehicles, ...yardCars];
  ms.commercial = now() - t0; t0 = now();
  for (const v of vehicles) { obstacles.push({ x: v.x, z: v.z, r: 2.6 }); occupied.push({ x: v.x, z: v.z, r: 2.6 }); }

  // 4–5. Furniture, then vegetation, on the other kerbed streets.
  // Streets: the surfaced runs (centreline on the GEO-3A asphalt, inside the benchmark) of every kerbed way.
  const others = inp.roads.filter((r) => r.osmId !== AJESA_ID && meta.get(r.osmId)?.kerbed).flatMap((r) => clipToSurface(r, inp)).filter((x) => x.L >= 25).sort((a, b) => b.L - a.L || a.r.osmId - b.r.osmId);
  const roadOf = new Map(others.map((x) => [x.r, x.r]));
  const columns = [...ajFurniture.lights, ...ajFurniture.poles, ...ajFurniture.signs].map((c) => ({ x: c.x, z: c.z }));
  const signs = ajFurniture.signs.map((s) => ({ x: s.x, z: s.z, names: s.names as string[] }));
  const gates = cp.compounds.filter((c) => c.gate && c.apron);
  const streets: StreetEnv[] = [];
  const gateRoad = new Map(gates.map((c) => {
    const p = c.apron![2];
    return [c.osmId, nearestRoad(p).r] as const;
  }));
  for (const { r: road, L } of others) {
    const prof = streetProfile(road.highway, L, road.osmId);
    const widthM = meta.get(road.osmId)?.widthM ?? 7;
    const jn = junctionsOf(road), near = nearOf(road);
    void roadOf;
    const entrances = gates.filter((c) => gateRoad.get(c.osmId)?.osmId === road.osmId).map((c) => ({ at: [(c.apron![2][0] + c.apron![3][0]) / 2, (c.apron![2][1] + c.apron![3][1]) / 2] as XZ, building: c.osmId }));
    const fb = furnitureBuildings(road, near);
    const furniture = planStreetFurniture({ name: road.name ?? '', points: road.points, widthM, junctions: jn, buildings: fb, groundY: inp.groundY, onLayer: inp.onLayer, opts: { ...prof.furniture, avoid: columns, entrances, signsPlaced: signs } });
    columns.push(...[...furniture.lights, ...furniture.poles, ...furniture.signs].map((c) => ({ x: c.x, z: c.z })));
    signs.push(...furniture.signs.map((s) => ({ x: s.x, z: s.z, names: s.names as string[] })));
    addFurniture(furniture);
    streets.push({ osmId: road.osmId, name: road.name, highway: road.highway, length: L, widthM, furniture, veg: null as unknown as VegetationPlan, profile: prof.name, points: road.points });
  }
  ms.furniture = now() - t0; t0 = now();
  // Global furniture for vegetation clearances (every street's columns, light heads and wires).
  const allF = [ajFurniture, ...streets.map((s) => s.furniture)];
  const walls = cp.compounds.flatMap((c) => c.walls);
  const paved = [...cm.paved, ...cp.compounds.filter((c) => c.apron).map((c) => c.apron!)];
  for (const [k, st] of streets.entries()) {
    const road = others[k].r;
    const jn = junctionsOf(road), near = nearOf(road);
    const fb = furnitureBuildings(road, near);
    const base = vegInputFrom({ name: road.name ?? `osm ${road.osmId}`, points: road.points, widthM: st.widthM, junctionIndices: jn.map((j) => j.index), near: fb.map((n, k) => ({ ...n, archetype: near[k].cls.archetype })), furniture: st.furniture, groundY: inp.groundY, onLayer: inp.onLayer });
    const global = vegInputFrom({ name: '', points: road.points, widthM: st.widthM, junctionIndices: [], near: [], furniture: { ...st.furniture, lights: allF.flatMap((f) => f.lights), poles: allF.flatMap((f) => f.poles), signs: allF.flatMap((f) => f.signs), wires: allF.flatMap((f) => f.wires), slabs: [] }, groundY: inp.groundY, onLayer: inp.onLayer });
    // gates facing this street are entrances too (hedge gaps, no trees in front of them)
    const gateEntrances = gates.filter((c) => gateRoad.get(c.osmId)?.osmId === road.osmId).flatMap((c) => [c.gate!.centre, c.gate!.ped].map((p) => projectOn(road.points, p)).filter((q) => q.d < 30).map((q) => ({ s: q.s, side: q.side })));
    const prof = streetProfile(road.highway, st.length, road.osmId);
    st.veg = planVegetation({ ...base, columns: global.columns, lightHeads: global.lightHeads, wires: global.wires, entrances: [...base.entrances, ...gateEntrances], opts: { ...prof.veg, occupied, walls, paved } });
    addVeg(st.veg);
  }
  // Ajesa gates: the approved Ajesa vegetation is kept as it is; gates there were placed in its gaps.
  ms.vegetation = now() - t0;
  return { ajesa: { furniture: ajFurniture, veg: ajVeg }, streets, compounds: cp.compounds, frontages: cm.frontages, vehicles, skipped: [...cp.skipped, ...cm.skipped], ms };
}

/**
 * Surfaced runs of a way: the parts whose centreline lies on the GEO-3A asphalt inside the
 * benchmark bounds (2 m samples), keeping the original OSM vertices (junction nodes) inside a run.
 */
export function clipToSurface(road: DistrictRoad, inp: Pick<DistrictEnvInput, 'onLayer' | 'bounds'>): { r: DistrictRoad; L: number }[] {
  const ok = (p: XZ) => p[0] >= inp.bounds.min[0] && p[1] >= inp.bounds.min[1] && p[0] <= inp.bounds.max[0] && p[1] <= inp.bounds.max[1] && inp.onLayer('asphalt', p[0], p[1]);
  const runs: XZ[][] = [];
  let cur: XZ[] | null = null;
  const push = (p: XZ) => { if (!cur) { cur = [p]; runs.push(cur); } else { const q = cur[cur.length - 1]; if (Math.hypot(q[0] - p[0], q[1] - p[1]) > 1e-6) cur.push(p); } };
  for (let k = 1; k < road.points.length; k++) {
    const a = road.points[k - 1], b = road.points[k], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(1, Math.ceil(L / 2));
    for (let i = k === 1 ? 0 : 1; i <= n; i++) {
      const p: XZ = i === n ? b : i === 0 ? a : [a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n];
      if (ok(p)) { if (i === 0 || i === n) push(p); else if (!cur) push(p); }
      else { if (cur && i > 0) { const prev: XZ = [a[0] + (b[0] - a[0]) * (i - 1) / n, a[1] + (b[1] - a[1]) * (i - 1) / n]; push(prev); } cur = null; }
    }
  }
  return runs.filter((p) => p.length >= 2).map((points) => ({ r: { ...road, points }, L: lengthOf(points) }));
}

/** Station along a polyline, side (+1 left) and distance of a point. */
export function projectOn(pts: XZ[], q: XZ) {
  let best = { d: Infinity, s: 0, side: 1 as 1 | -1 }, acc = 0;
  for (let k = 1; k < pts.length; k++) {
    const p0 = pts[k - 1], p1 = pts[k], dx = p1[0] - p0[0], dz = p1[1] - p0[1], L = Math.hypot(dx, dz) || 1;
    const u = Math.max(0, Math.min(L, ((q[0] - p0[0]) * dx + (q[1] - p0[1]) * dz) / L));
    const px = p0[0] + (dx / L) * u, pz = p0[1] + (dz / L) * u, d = Math.hypot(q[0] - px, q[1] - pz);
    if (d < best.d) best = { d, s: acc + u, side: ((q[0] - px) * -dz + (q[1] - pz) * dx) >= 0 ? 1 : -1 };
    acc += L;
  }
  return best;
}

/** Coverage statistics for the report. */
export function districtStats(env: DistrictEnv) {
  const all = [{ furniture: env.ajesa.furniture, veg: env.ajesa.veg, length: 0 }, ...env.streets];
  const count = (f: (s: (typeof all)[number]) => number) => all.reduce((t, s) => t + f(s), 0);
  const trees: Record<string, number> = {};
  for (const s of all) for (const t of s.veg.trees) trees[t.species] = (trees[t.species] ?? 0) + 1;
  return {
    streets: env.streets.length + 1,
    lights: count((s) => s.furniture.lights.length), poles: count((s) => s.furniture.poles.length), wireSegments: count((s) => s.furniture.wires.length), signs: count((s) => s.furniture.signs.length), grates: count((s) => s.furniture.grates.length), slabs: count((s) => s.furniture.slabs.length),
    trees: count((s) => s.veg.trees.length), treesBySpecies: trees, shrubs: count((s) => s.veg.shrubs.filter((x) => x.kind === 'shrub').length), topiaries: count((s) => s.veg.shrubs.filter((x) => x.kind === 'topiary').length), hedges: count((s) => s.veg.hedges.length), patches: count((s) => s.veg.patches.length),
    compounds: env.compounds.length, gates: env.compounds.filter((c) => c.gate).length, wallMetres: Math.round(env.compounds.reduce((t, c) => t + c.walls.reduce((u, [a, b]) => u + Math.hypot(b[0] - a[0], b[1] - a[1]), 0), 0)),
    forecourts: env.frontages.length, parkingBays: env.frontages.reduce((t, f) => t + f.bays.length, 0), canopies: env.frontages.filter((f) => f.canopy).length, planters: env.frontages.reduce((t, f) => t + f.planters.length, 0), benches: env.frontages.reduce((t, f) => t + f.benches.length, 0), bins: env.frontages.reduce((t, f) => t + f.bins.length, 0),
    vehicles: env.vehicles.length, vehiclesForecourt: env.vehicles.filter((v) => v.where === 'forecourt').length, vehiclesCompound: env.vehicles.filter((v) => v.where === 'compound').length,
  };
}
