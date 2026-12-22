/**
 * Abuja Estate's internal roads (Phase 1 Stage B; apps/client/src/world/streetlife/estateRoads.ts): the
 * street frame runs on straight past its curve, the new roads join the network at real shared vertices,
 * the roundabout circulates for right-hand traffic, every road is reachable and drivable, no new surface
 * lies under a building, the perimeter is closed, the surface mesh covers its ground exactly, and nothing
 * of the original street moves. Run: npm run test:geo
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PLAYABLE, crossSectionGround, streetPoint, worldToStreet } from '../../apps/client/src/world/streetlife/layout.ts';
import {
  CORRIDOR, ESTATE_ROADS, ESTATE_ROAD_LIGHTS, ESTATE_ROAD_TREES, ESTATE_WALLS, E_STUB_CORRIDOR, GROUNDS, HEIGHT, J1, J2, J3, J2_CUT,
  MAIN_STREET_END, N_STUB_CORRIDOR, R1, R1_NODES, RING_NETWORK_ID, STUB_GATES, asphaltSdf, estateRoadGround, estateRoadsOwn,
  inEstateGrounds, onEstateRoadAsphalt, ringCentreline, surfaceAt, walkableAreas, type SU,
} from '../../apps/client/src/world/streetlife/estateRoads.ts';
import { buildEstateRoadMesh } from '../../apps/client/src/world/streetlife/estateRoadMesh.ts';
import { ESTATE_ADDITIONS, estateCollision, roomAt } from '../../apps/client/src/world/buildings/estateAdditions.ts';
import { buildAbujaNetwork, estateSUToAbuja, estateStreetLine, estateTrafficStops, areaOf, ESTATE_STREET_ID, LINK_ROAD_ID } from '../../apps/client/src/world/link/abujaNetwork.ts';
import { G, abujaToEstate, estateToAbuja, estateYawToAbuja } from '../../apps/client/src/world/link/abujaLink.ts';

const S = JSON.parse(fs.readFileSync(new URL('../../apps/client/public/geo/streets/wuse-2.json', import.meta.url), 'utf8'));
const D = JSON.parse(fs.readFileSync(new URL('../../apps/client/src/world/wuse2/geo/wuse2-benchmark.json', import.meta.url), 'utf8'));
const TER = D.terrain;
const BOUNDS = { min: [TER.origin[0], TER.origin[1]] as [number, number], max: [TER.origin[0] + TER.step * (TER.size - 1), TER.origin[1] + TER.step * (TER.heights.length / TER.size - 1)] as [number, number] };
const SECTIONS = JSON.parse(fs.readFileSync(new URL('../../apps/client/public/geo/tiles/index.json', import.meta.url), 'utf8')).tiles.map((t: { bounds: typeof BOUNDS }) => t.bounds) as (typeof BOUNDS)[];
const net = buildAbujaNetwork(S.roads, [BOUNDS, ...SECTIONS]);
const nodeAt = (su: SU) => { const p = estateSUToAbuja(su); return net.graph.nodes.find((q) => Math.hypot(q.x - p[0], q.z - p[1]) < 1e-6); };

test('the street frame runs on straight past the curve, and maps back exactly', () => {
  // continuous across the curve's end (s ≈ 340) and straight beyond it
  const a = streetPoint(339.9, 0), b = streetPoint(340.1, 0);
  assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 0.21, 'no jump at the curve end');
  const p0 = streetPoint(345, 0), p1 = streetPoint(355, 0), p2 = streetPoint(365, 0);
  assert.ok(Math.abs((p1.x - p0.x) * (p2.z - p1.z) - (p1.z - p0.z) * (p2.x - p1.x)) < 1e-6, 'straight beyond the curve');
  for (let s = GROUNDS.sMin; s <= N_STUB_CORRIDOR.s1; s += 13.7) for (let u = GROUNDS.uMin; u <= E_STUB_CORRIDOR.u1; u += 9.3) {
    if (!inEstateGrounds(s, u)) continue;
    const p = streetPoint(s, u), st = worldToStreet(p.x, p.z);
    assert.ok(Math.abs(st.s - s) < 0.02 && Math.abs(st.u - u) < 0.02, `round trip at (${s.toFixed(1)}, ${u.toFixed(1)}) → (${st.s.toFixed(2)}, ${st.u.toFixed(2)})`);
  }
});

test('the original street keeps its playable rectangle, its ground and its ownership', () => {
  assert.deepEqual(PLAYABLE, { sMin: -36, sMax: 296, uMin: -23.2, uMax: 26.6 });
  // inside the original corridor (outside Clinic Road's mouth) the estate roads own nothing: the old ground stands
  for (let s = -36; s < MAIN_STREET_END; s += 3.1) for (let u = PLAYABLE.uMin; u <= PLAYABLE.uMax; u += 0.7) {
    if (s > J2_CUT.s0 && s < J2_CUT.s1 && u > J2_CUT.u0) continue;
    assert.equal(estateRoadGround(s, u), null, `(${s.toFixed(1)}, ${u.toFixed(1)}) still belongs to the main street`);
  }
});

test('no new road surface lies under a building, and the main street meets the ring flush', () => {
  // the owner's uploaded buildings, and the commercial block beside Clinic Road (StreetContent: s 132, length 16, front 15.5, depth 14)
  const footprints = [
    ...ESTATE_ADDITIONS.map((d) => ({ name: d.name, s0: d.s0, s1: d.s1, u0: Math.min(d.frontU, d.backU), u1: Math.max(d.frontU, d.backU) })),
    { name: 'commercial block s 132', s0: 124, s1: 140, u0: 15.5, u1: 29.5 },
  ];
  for (const f of footprints) for (let s = f.s0 + 0.2; s < f.s1; s += 0.5) for (let u = f.u0 + 0.2; u < f.u1; u += 0.5) {
    if (!estateRoadsOwn(s, u)) continue;
    assert.equal(surfaceAt(s, u), 'land', `${f.name}: ${surfaceAt(s, u)} at (${s.toFixed(1)}, ${u.toFixed(1)})`);
  }
  // across the main street's end the carriageway runs on at road height, the pavements at footway height
  for (let u = -4.5; u <= 2; u += 0.5) assert.equal(estateRoadGround(MAIN_STREET_END + 0.05, u), HEIGHT.asphalt);
  assert.equal(crossSectionGround(MAIN_STREET_END - 0.05, 0), HEIGHT.asphalt);
});

test('every new road is drivable along its centreline; the roundabout island is not', () => {
  for (const r of ESTATE_ROADS) for (const [s, u] of r.centreline) assert.ok(onEstateRoadAsphalt(s, u, 1) || (s < -36 && Math.abs(u - J1[1]) < 3.6), `${r.name} at (${s.toFixed(1)}, ${u.toFixed(1)})`);
  for (const [s, u] of ringCentreline()) assert.ok(onEstateRoadAsphalt(s, u, 1), `ring at (${s.toFixed(1)}, ${u.toFixed(1)})`);
  assert.equal(onEstateRoadAsphalt(R1.s, R1.u), false, 'the island');
  assert.equal(surfaceAt(R1.s, R1.u), 'island');
});

test('the network joins the new roads at shared vertices; the ring is one way, anticlockwise on the map', () => {
  const names = (su: SU) => nodeAt(su)!.edges.map((e) => net.graph.edges[e].name);
  assert.ok(names(J1).includes('Back Lane') && names(J1).filter((n) => n === 'Abuja Estate Road').length === 2, 'J1 on the entrance road');
  assert.ok(names(J2).includes('Clinic Road') && names(J2).filter((n) => n === 'Abuja Estate main street').length === 2, 'J2 on the main street');
  assert.deepEqual(names(J3).sort(), ['Clinic Road', 'East Gate Road', 'Service Road', 'Service Road']);
  for (const [k, road] of [['south', 'Abuja Estate main street'], ['right', 'Service Road'], ['north', 'North Gate Road'], ['left', 'Back Lane']] as const) {
    assert.ok(names(R1_NODES[k]).includes(road) && names(R1_NODES[k]).filter((n) => n === 'Estate Roundabout').length === 2, `ring node ${k}`);
  }
  assert.ok(net.graph.edges.filter((e) => e.osmId === RING_NETWORK_ID).every((e) => e.oneway));
  assert.deepEqual(estateStreetLine()[0], G);
  assert.deepEqual(estateStreetLine().at(-1), estateSUToAbuja(R1_NODES.south));
  // right-hand traffic: anticlockwise seen on the map (x east, north up = −z)
  const p = ringCentreline().map(estateSUToAbuja);
  let area = 0;
  for (let i = 0; i + 1 < p.length; i++) area += p[i][0] * -p[i + 1][1] - p[i + 1][0] * -p[i][1];
  assert.ok(area > 0, 'anticlockwise');
  // so a car from the main street reaches the Service Road (right) a quarter round, the Back Lane (left) three quarters
  const route = (a: SU, b: SU) => { const A = estateSUToAbuja(a), B = estateSUToAbuja(b); return net.route(A[0], A[1], B[0], B[1], 'drive')!; };
  assert.ok(route([288, J2[1]], [R1.s, 30]).length < route([288, J2[1]], [R1.s, -30]).length);
  assert.ok(net.graph.edges.some((e) => e.osmId === LINK_ROAD_ID) && net.graph.edges.some((e) => e.osmId === ESTATE_STREET_ID));
});

test('every road end is reachable by car from the estate street and from Wuse II', () => {
  const wuseSpawn: [number, number] = [-1802.25, -1020.27];
  const ends: [string, SU][] = [['north stub', [350, R1.u]], ['east stub', [J3[0], 75]], ['Service Road turning circle', [72, 56]], ['Back Lane', [R1.s, -30]]];
  for (const [name, su] of ends) {
    const b = estateSUToAbuja(su), a = estateSUToAbuja([3.5, J2[1]]);
    const r1 = net.route(a[0], a[1], b[0], b[1], 'drive'), r2 = net.route(wuseSpawn[0], wuseSpawn[1], b[0], b[1], 'drive');
    assert.ok(r1 && r2, `${name}: routes`);
    for (const r of [r1!, r2!]) { const end = r.points.at(-1)!; assert.ok(Math.hypot(end[0] - b[0], end[1] - b[1]) < 2, `${name}: arrives (${Math.hypot(end[0] - b[0], end[1] - b[1]).toFixed(1)} m off)`); }
    assert.equal(areaOf(b[0], b[1], BOUNDS), 'abuja-estate', `${name} is in the estate`);
  }
  // a destination on the estate grounds behind the walls is reached by the estate roads, not left on the main street
  for (const su of [[200, -43], [120, 60], [318, 25]] as SU[]) {
    const a = estateSUToAbuja([3.5, J2[1]]), b = estateSUToAbuja(su);
    const [x, z] = net.route(a[0], a[1], b[0], b[1], 'drive')!.points.at(-1)!;
    assert.ok(Math.hypot(x - b[0], z - b[1]) < 12, `route to (${su}) ends ${Math.hypot(x - b[0], z - b[1]).toFixed(1)} m from it`);
  }
  // a car on the Back Lane opposite Clinic Road's mouth leaves by the Back Lane, not by a road beyond the compound wall
  // (found in gameplay: the off-road snap cost made Clinic Road's mouth, 41 m away across the wall, look cheaper)
  for (const s of [100, 150, 200]) {
    const a = estateSUToAbuja([s, -38]), b = estateSUToAbuja([-60, -1.19]);
    const r = net.route(a[0], a[1], b[0], b[1], 'drive')!;
    assert.deepEqual([...new Set(r.streets)], ['Back Lane', 'Abuja Estate Road'], `from the Back Lane at s ${s}: ${r.streets}`);
  }
});

test('the estate grounds are walled in: no gap in the perimeter, the stubs end in closed gates', () => {
  const inWall = (s: number, u: number, tol = 0.02) => ESTATE_WALLS.some((w) => s >= w.s0 - tol && s <= w.s1 + tol && u >= w.u0 - tol && u <= w.u1 + tol);
  // the owner's buildings are solid too (the colliders physics registers for them, StreetContent): an edge against one is closed
  // and the commercial block beside Clinic Road (architecture.ts buildCommercial: s 124…140, u 16.9…29.5)
  const buildingBoxes = [...ESTATE_ADDITIONS.flatMap((d) => estateCollision(d).boxes), { s0: 124, s1: 140, u0: 16.9, u1: 29.5 }];
  const inBuilding = (s: number, u: number, tol: number) => buildingBoxes.some((w) => s >= w.s0 - tol && s <= w.s1 + tol && u >= w.u0 - tol && u <= w.u1 + tol);
  const closed = (s: number, u: number, tol: number) => inWall(s, u, tol) || inBuilding(s, u, tol);
  // outer edges of the walkable areas (the walls stand on them); the link's corridor and the joins are inside
  const outside = (s: number, u: number) => !walkableAreas().some((a) => s >= a.s0 && s <= a.s1 && u >= a.u0 && u <= a.u1) && !(s < CORRIDOR.s0 && s > -146 && Math.abs(u - J1[1]) < 11.85) && !(s >= PLAYABLE.sMin && s <= PLAYABLE.sMax && u >= PLAYABLE.uMin && u <= PLAYABLE.uMax);
  const areas = walkableAreas();
  let checked = 0;
  for (const a of areas) {
    const edge: [number, number][] = [];
    for (let s = a.s0; s <= a.s1; s += 0.5) edge.push([s, a.u0 - 0.05], [s, a.u1 + 0.05]);
    for (let u = a.u0; u <= a.u1; u += 0.5) edge.push([a.s0 - 0.05, u], [a.s1 + 0.05, u]);
    for (const [s, u] of edge) {
      if (!outside(s, u)) continue; // leads into another walkable area: an opening, not an edge
      if (roomAt(s, u)) continue; // inside a building's room, which its own closed walls enclose
      checked++;
      // a step out of the area there meets a wall (or a building) within 0.5 m (the walls stand on the area's edges)
      const near = [0, 0.25, 0.5].some((d) => closed(s, u + d, 0.3) || closed(s, u - d, 0.3) || closed(s + d, u, 0.3) || closed(s - d, u, 0.3));
      assert.ok(near, `open edge at (${s.toFixed(2)}, ${u.toFixed(2)})`);
    }
  }
  assert.ok(checked > 1000, `edge points checked ${checked}`);
  for (const g of STUB_GATES) assert.ok(inWall(g.s, g.u, 0.2), 'a closed gate wall at each stub end');
});

test('lights and trees stand off the carriageways and out of the walls', () => {
  for (const l of ESTATE_ROAD_LIGHTS) {
    assert.ok(asphaltSdf(l.s, l.u) > 0.3, `light at (${l.s.toFixed(1)}, ${l.u.toFixed(1)}) is off the asphalt`);
    assert.ok(inEstateGrounds(l.s, l.u));
  }
  for (const t of ESTATE_ROAD_TREES) assert.ok(asphaltSdf(t.s, t.u) > 0.3 && ['land', 'island', 'footway'].includes(surfaceAt(t.s, t.u)), `tree at (${t.s}, ${t.u})`);
  const inWall = (s: number, u: number) => ESTATE_WALLS.some((w) => s > w.s0 - 0.4 && s < w.s1 + 0.4 && u > w.u0 - 0.4 && u < w.u1 + 0.4);
  for (const p of [...ESTATE_ROAD_LIGHTS, ...ESTATE_ROAD_TREES]) assert.ok(!inWall(p.s, p.u), `(${p.s.toFixed(1)}, ${p.u.toFixed(1)}) clear of the walls`);
});

test('the surface mesh covers its ground once, faces up, and stays at the physics heights', () => {
  const mesh = buildEstateRoadMesh();
  const tops = ['asphalt', 'footway', 'island', 'land', 'apron'] as const;
  const want: Record<string, number> = { asphalt: HEIGHT.asphalt, footway: HEIGHT.footway, island: HEIGHT.island, land: HEIGHT.land, apron: HEIGHT.land };
  for (const k of tops) {
    const p = mesh.get(k)!.positions;
    for (let i = 0; i < p.length; i += 9) {
      const ax = p[i + 3] - p[i], az = p[i + 5] - p[i + 2], bx = p[i + 6] - p[i], bz = p[i + 8] - p[i + 2];
      assert.ok(az * bx - ax * bz >= -1e-9, `${k} triangle ${i / 9} faces up`);
      assert.ok(Math.abs(p[i + 1] - want[k]) < 1e-9, `${k} at its height`);
    }
  }
  // sample the owned ground: exactly one top triangle above each point, at the physics ground height
  const all = tops.flatMap((k) => { const p = mesh.get(k)!.positions; const out: { y: number; t: number[] }[] = []; for (let i = 0; i < p.length; i += 9) out.push({ y: p[i + 1], t: [p[i], p[i + 2], p[i + 3], p[i + 5], p[i + 6], p[i + 8]] }); return out; });
  let tested = 0;
  for (let s = GROUNDS.sMin + 0.37; s < N_STUB_CORRIDOR.s1; s += 7.3) for (let u = GROUNDS.uMin + 0.29; u < E_STUB_CORRIDOR.u1; u += 5.1) {
    if (!estateRoadsOwn(s, u)) continue;
    const w = streetPoint(s, u);
    const hits = all.filter(({ t: [x0, z0, x1, z1, x2, z2] }) => {
      const d = (z1 - z2) * (x0 - x2) + (x2 - x1) * (z0 - z2);
      if (Math.abs(d) < 1e-12) return false;
      const a = ((z1 - z2) * (w.x - x2) + (x2 - x1) * (w.z - z2)) / d, b = ((z2 - z0) * (w.x - x2) + (x0 - x2) * (w.z - z2)) / d;
      return a > 1e-4 && b > 1e-4 && 1 - a - b > 1e-4;
    });
    if (hits.length === 0) continue; // exactly on a triangle edge (both sides excluded)
    tested++;
    assert.equal(hits.length, 1, `(${s.toFixed(1)}, ${u.toFixed(1)}): ${hits.length} surfaces`);
    // a boundary between surfaces can fall between the mesh's interpolated edge and the field's zero line
    if (Math.abs(asphaltSdf(s, u)) > 0.3) assert.ok(Math.abs(hits[0].y - estateRoadGround(s, u)!) < 1e-9 || surfaceAt(s, u) !== 'asphalt', `(${s.toFixed(1)}, ${u.toFixed(1)}) drawn at ${hits[0].y}, ground ${estateRoadGround(s, u)}`);
  }
  assert.ok(tested > 300, `points tested ${tested}`);
});

test('the network lines of the estate roads lie on their asphalt all the way, round the bend too', () => {
  for (const r of ESTATE_ROADS) {
    const edges = net.graph.edges.filter((e) => e.osmId === r.networkId);
    assert.ok(edges.length > 0, r.name);
    for (const e of edges) for (let i = 1; i < e.points.length; i++) for (const k of [0, 0.5, 1]) {
      const X = e.points[i - 1][0] + (e.points[i][0] - e.points[i - 1][0]) * k, Z = e.points[i - 1][1] + (e.points[i][1] - e.points[i - 1][1]) * k;
      const [x, z] = abujaToEstate(X, Z), st = worldToStreet(x, z);
      assert.ok(onEstateRoadAsphalt(st.s, st.u, 1) || (st.s < -36 && Math.abs(st.u - J1[1]) < 3.6), `${r.name} at (${st.s.toFixed(1)}, ${st.u.toFixed(1)})`);
    }
  }
});

test('estate traffic goes round: from either way along the street there is always a next leg, starting where the last ended', () => {
  const stops = estateTrafficStops();
  for (const [name, s, yaw] of [['away from the link', 30, Math.PI], ['toward the link', 30, 0]] as const) {
    const start = streetPoint(s, yaw ? 1.8 : -1.8);
    let at: [number, number] = [start.x, start.z], heading: number = yaw, total = 0;
    for (let leg = 0; leg < 8; leg++) {
      const [X, Z] = estateToAbuja(at[0], at[1]);
      let lane: [number, number][] | null = null;
      for (const [tx, tz] of stops) {
        if (Math.hypot(tx - X, tz - Z) < 20) continue;
        const r = net.route(X, Z, tx, tz, 'drive', estateYawToAbuja(heading));
        if (r && r.length >= 55) { lane = net.lanePath(r).map(([a, b]) => abujaToEstate(a, b) as [number, number]); total += r.length; break; }
      }
      assert.ok(lane, `${name}: leg ${leg + 1} exists from (${at.map((v) => v.toFixed(0))})`);
      assert.ok(Math.hypot(lane[0][0] - at[0], lane[0][1] - at[1]) < 5, `${name}: leg ${leg + 1} starts at the car`);
      const e = lane.at(-1)!, q = lane.at(-4)!;
      at = e; heading = Math.atan2(e[0] - q[0], e[1] - q[1]);
    }
    assert.ok(total > 2500, `${name}: ${total.toFixed(0)} m`);
  }
});
