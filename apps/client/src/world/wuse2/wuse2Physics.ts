/**
 * Wuse II colliders and ground for the shared physics world (engine/physics/collision.ts):
 *  - buildings: the VERIFIED footprints as polygon prisms (any orientation), from the floor to the
 *    massing top (unknown heights: the 6 m placeholder volume);
 *  - street furniture posts, tree trunks, compound walls, gate leaves and pillars, hedges, parked
 *    vehicles, planters and benches from the plans (ARTISTIC positions, as drawn);
 *  - ground: terrain plus GEO-3A layer heights; bounds: the benchmark extent; camera floor.
 * Kerbs (≤ 0.18 m) stay steps, as in Abuja Estate (0.25 m step tolerance).
 */
import { physicsWorld } from '../../engine/physics/collision';
import { atOnce, type Job } from '../../engine/timeSlice';
import { buildMassing, emptyMesh, PLACEHOLDER_HEIGHT, type XZ } from './geo/buildingKit';
import type { DistrictEnv } from './geo/district';
import type { StreetFurniturePlan } from './geo/streetFurniture';
import type { VegetationPlan } from './geo/vegetation';
import { VEHICLES } from './geo/commercial';
import { VEHICLE_MODELS_ACTIVE } from '../vehicles/vehicleAvailability';
import { BOUNDS, D, groundY, roadDistance, wuse2Ground } from './wuse2Data';

const trunkRadius = (t: { height: number; trunkScale: number }) => Math.max(0.18, (0.035 * t.height + 0.06) * t.trunkScale * 1.15);

type Prism = { id: string; poly: [number, number][]; minY: number; maxY: number };
let cachedBuildingPrisms: Prism[] | null = null;

/** Pre-compute the 193 Wuse II building collider prisms so Gate T crossing registers them in <1 ms. */
export function* prepareWuse2BuildingPrisms(): Job<Prism[]> {
  if (cachedBuildingPrisms) return cachedBuildingPrisms;
  const opt = { groundY, roadDistance };
  const out: Prism[] = [];
  for (const b of D.buildings) {
    const m = buildMassing(b, opt, emptyMesh(), emptyMesh());
    const top = b.height == null ? PLACEHOLDER_HEIGHT : m.top;
    out.push({
      id: `w2b_${b.osmId}`,
      poly: b.footprint.map((p) => [p[0], p[1]] as [number, number]),
      minY: m.floor0 - 3,
      maxY: m.floor0 + top + 1,
    });
    yield;
  }
  return (cachedBuildingPrisms ??= out);
}

/** Base world: ground, bounds, camera floor and building prisms. Returns counts. */
export function registerWuse2Base() {
  physicsWorld.claim('wuse-2');
  physicsWorld.groundSampler = wuse2Ground;
  physicsWorld.cameraFloor = (x, z) => groundY(x, z) + 0.45;
  physicsWorld.worldBounds = { minX: BOUNDS.min[0] + 2, maxX: BOUNDS.max[0] - 2, minZ: BOUNDS.min[1] + 2, maxZ: BOUNDS.max[1] - 2 };
  const prisms = atOnce(prepareWuse2BuildingPrisms());
  for (const p of prisms) {
    physicsWorld.addPolygon(p.id, p.poly, p.minY, p.maxY, 'Building');
  }
  return { buildings: prisms.length };
}

/** An expansion tile's building prisms (ids `<prefix>b<osm>`, removed with the prefix when it unloads), a few at a time. */
export function* registerTileBuildings(prefix: string, buildings: (typeof D)['buildings'], groundAt: (x: number, z: number) => number, roadDist: typeof roadDistance): Job {
  const opt = { groundY: groundAt, roadDistance: roadDist };
  for (const b of buildings) {
    const m = buildMassing(b, opt, emptyMesh(), emptyMesh());
    const top = b.height == null ? PLACEHOLDER_HEIGHT : m.top;
    physicsWorld.addPolygon(`${prefix}b${b.osmId}`, b.footprint.map((p) => [p[0], p[1]] as [number, number]), m.floor0 - 3, m.floor0 + top + 1, 'Building');
    yield;
  }
}

/** The approved Ajesa Street furniture and vegetation. */
export function registerAjesaColliders(f: StreetFurniturePlan, v: VegetationPlan) {
  let n = 0;
  for (const c of [...f.lights, ...f.poles]) { physicsWorld.addCircle(`w2f_${n++}`, c.x, c.z, 0.16, c.y - 1, c.y + 9, 'Post'); }
  for (const s of f.signs) physicsWorld.addCircle(`w2f_${n++}`, s.x, s.z, 0.08, s.y - 1, s.y + 3, 'Sign');
  for (const t of v.trees) physicsWorld.addCircle(`w2t_${n++}`, t.x, t.z, trunkRadius(t), t.y - 1, t.y + t.height, 'Tree');
  for (const s of v.shrubs) if (s.kind === 'topiary') physicsWorld.addCircle(`w2t_${n++}`, s.x, s.z, 0.45, s.y - 1, s.y + 2, 'Planter');
  for (const h of v.hedges) physicsWorld.addSegment(`w2h_${n++}`, [h.a[0], h.a[2]], [h.b[0], h.b[2]], h.width, Math.min(h.a[1], h.b[1]) - 1, Math.min(h.a[1], h.b[1]) + h.height, 'Hedge');
  return n;
}

/** District plan (worker): every other street, compounds, frontages and parked vehicles. */
export function registerDistrictColliders(env: DistrictEnv, prefix = 'w2d_', groundAt: (x: number, z: number) => number = groundY) {
  let n = 0;
  const id = (p: string) => `${prefix}${p}_${n++}`;
  for (const st of env.streets) {
    for (const c of [...st.furniture.lights, ...st.furniture.poles]) physicsWorld.addCircle(id('post'), c.x, c.z, 0.16, c.y - 1, c.y + 9, 'Post');
    for (const s of st.furniture.signs) physicsWorld.addCircle(id('sign'), s.x, s.z, 0.08, s.y - 1, s.y + 3, 'Sign');
    for (const t of st.veg.trees) physicsWorld.addCircle(id('tree'), t.x, t.z, trunkRadius(t), t.y - 1, t.y + t.height, 'Tree');
    for (const h of st.veg.hedges) physicsWorld.addSegment(id('hedge'), [h.a[0], h.a[2]], [h.b[0], h.b[2]], h.width, Math.min(h.a[1], h.b[1]) - 1, Math.min(h.a[1], h.b[1]) + h.height, 'Hedge');
  }
  for (const c of env.compounds) {
    const y = c.y;
    for (const [a, b] of c.walls) physicsWorld.addSegment(id('wall'), a, b, 0.26, Math.min(groundAt(a[0], a[1]), groundAt(b[0], b[1])) - 1, Math.max(groundAt(a[0], a[1]), groundAt(b[0], b[1])) + c.height, 'Compound wall');
    for (const p of c.pillars) physicsWorld.addCircle(id('pillar'), p[0], p[1], 0.3, y - 2, y + c.height + 0.5, 'Gate pillar');
    if (c.gate) {
      // Closed gates: the vehicle and pedestrian leaves block like the wall.
      const g = c.gate, half = (w: number) => [g.along[0] * w / 2, g.along[1] * w / 2];
      const [hx, hz] = half(g.width), [px, pz] = half(g.pedWidth);
      const gy = groundAt(g.centre[0], g.centre[1]);
      physicsWorld.addSegment(id('gate'), [g.centre[0] - hx, g.centre[1] - hz], [g.centre[0] + hx, g.centre[1] + hz], 0.12, gy - 1, gy + 2.4, 'Gate');
      physicsWorld.addSegment(id('gate'), [g.ped[0] - px, g.ped[1] - pz], [g.ped[0] + px, g.ped[1] + pz], 0.12, gy - 1, gy + 2.4, 'Gate');
    }
  }
  for (const f of env.frontages) {
    for (const p of f.planters) physicsWorld.addCircle(id('planter'), p.x, p.z, 0.45, f.y - 1, f.y + 1.2, 'Planter');
    for (const p of f.benches) physicsWorld.addCircle(id('bench'), p.x, p.z, 0.5, f.y - 1, f.y + 1, 'Bench');
    for (const p of f.bins) physicsWorld.addCircle(id('bin'), p.x, p.z, 0.28, f.y - 1, f.y + 1, 'Bin');
  }
  if (VEHICLE_MODELS_ACTIVE) for (const v of env.vehicles) physicsWorld.addPolygon(id('car'), vehicleFootprint(v.x, v.z, v.yaw, v.type), v.y - 1, v.y + VEHICLES[v.type].h, 'Parked car');
  return n;
}

/** Rectangle of a vehicle (length along its heading). */
export function vehicleFootprint(x: number, z: number, yaw: number, type: keyof typeof VEHICLES | { l: number; w: number }): [number, number][] {
  const S = typeof type === 'string' ? VEHICLES[type] : type;
  const f: XZ = [Math.sin(yaw), Math.cos(yaw)], r: XZ = [f[1], -f[0]];
  return [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]].map(([a, b]) => [x + r[0] * a * S.w + f[0] * b * S.l, z + r[1] * a * S.w + f[1] * b * S.l] as [number, number]);
}
