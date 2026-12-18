import { physicsWorld } from '../../engine/physics/collision';
import {
  ESTATE_DY, HALF_WIDTH, LINK_GATE, LINK_Y, PROFILE, RETAINING_DEPTH, abujaToEstate, corridorPolygons, estateToAbuja, gateBendClosure, gateLegs, linkHeightAt, onLink, onLinkRoad, worldSegments, type XZ,
} from './abujaLink';
import { J1_ALONG, LINK_J1_SIDE } from '../streetlife/estateRoads';
import { onJunctionAbw, openingOnSegment } from './linkJunction';

/**
 * Estate Link physics in the active world: the corridor is added to the walkable area (bounds
 * extensions), its walls become colliders, and the ground / camera floor / drivable surface include
 * the link. Called after the world's own registration; everything is removed by physicsWorld.clear().
 */
const WALL_H = 1.95;

function walls(world: 'wuse' | 'estate', toWorld: (p: XZ) => XZ, base: number) {
  const v = HALF_WIDTH - PROFILE.wall / 2;
  // Wuse II: the walls reach down as retaining walls to the south tile's real ground (up to 4.6 m below the link)
  const bottom = world === 'wuse' ? base - RETAINING_DEPTH : base - 1;
  let n = 0;
  for (const s of worldSegments(world)) {
    const P = (a: number, off: number): XZ => toWorld([s.a0[0] + s.d[0] * a - s.d[1] * off, s.a0[1] + s.d[1] * a + s.d[0] * off]);
    const from = Math.max(s.from, 0); // no walls inside the Wuse II data (the paved stretch of Dokolo Close)
    for (const sg of [-1, 1]) {
      // the estate side's left wall opens at J1, where the estate's Back Lane joins (estateRoads.ts)
      const gap = world === 'estate' && s.side === 'estate' && !s.stub && sg === LINK_J1_SIDE ? J1_ALONG : null;
      let pieces: [number, number][] = gap ? [[from, gap.a0], [gap.a1, s.to]] : [[from, s.to]];
      // Wuse II Stage B: the walls open where Ahmadu Bello Way crosses (linkJunction.ts), on each side where it does
      const o = openingOnSegment(s, sg * v);
      if (o) pieces = pieces.flatMap(([a0, a1]): [number, number][] => [[a0, Math.min(a1, o[0])], [Math.max(a0, o[1]), a1]]).filter(([a0, a1]) => a1 - a0 > 0.05);
      for (const [a0, a1] of pieces) physicsWorld.addSegment(`link_wall_${n++}`, P(a0, sg * v), P(a1, sg * v), PROFILE.wall, bottom, base + WALL_H, 'Wall');
    }
    if (s.stub) physicsWorld.addSegment(`link_wall_${n++}`, P(s.to, -v), P(s.to, v), PROFILE.wall, bottom, base + WALL_H, 'Wall'); // end of the stub
  }
  // Wuse II: the outer side of the gate bend, where the two pieces' walls leave a gap
  if (world === 'wuse') { const [c0, c1] = gateBendClosure(); physicsWorld.addSegment(`link_wall_${n++}`, toWorld(c0), toWorld(c1), PROFILE.wall, bottom, base + WALL_H, 'Wall'); }
  // the gate's legs at T (both worlds draw the gate: LinkGate.tsx); the road through the opening stays clear
  gateLegs().forEach((leg, i) => physicsWorld.addPolygon(`link_gate_leg_${i}`, leg.map(toWorld), bottom, base + LINK_GATE.height * LINK_GATE.scale, 'Gate'));
  return n;
}

/**
 * Wuse II (Abuja frame = world frame). Wraps the world's ground, camera floor and drivable test.
 * Inside the data the link only paves Dokolo Close's unsurfaced last metres, on the terrain
 * (terrainY); where the Wuse II road layers exist (hasSurface), they stay in charge.
 */
export function registerLinkWuse(isOutsideData: (x: number, z: number) => boolean, terrainY: (x: number, z: number) => number, hasSurface: (x: number, z: number) => boolean) {
  physicsWorld.boundsExtensions = corridorPolygons('wuse');
  const n = walls('wuse', (p) => p, LINK_Y + PROFILE.heights.verge);
  const ground = physicsWorld.groundSampler, floor = physicsWorld.cameraFloor;
  const linkGround = (x: number, z: number) => {
    const l = onLink(x, z);
    if (!l) return null;
    // the junction with Ahmadu Bello Way: off the link's carriageway the ground is the tile's (GeoTiles)
    if (onJunctionAbw(x, z)) return null;
    if (isOutsideData(x, z)) return linkHeightAt(l.v);
    if (l.seg !== 0 || hasSurface(x, z) || Math.abs(l.v) > PROFILE.road + PROFILE.kerb + PROFILE.sidewalk) return null;
    return Math.max(LINK_Y, terrainY(x, z)) + (linkHeightAt(l.v) - LINK_Y);
  };
  physicsWorld.groundSampler = (x, z) => linkGround(x, z) ?? (ground ? ground(x, z) : 0);
  physicsWorld.cameraFloor = (x, z) => { const g = linkGround(x, z); return g != null ? g + 0.45 : floor ? floor(x, z) : -Infinity; };
  return { walls: n };
}
/** Drivable test including the link carriageway (Wuse II world coordinates). */
export const withLinkRoad = (fn: (x: number, z: number) => boolean) => (x: number, z: number) => fn(x, z) || onLinkRoad(x, z);

/**
 * Abuja Estate (estate world; its physics frame is the street frame, which on the straight link
 * stretch is the world frame itself). `streetS` maps a world point to its street s.
 */
export function registerLinkEstate(streetS: (x: number, z: number) => number, estateOwns: (x: number, z: number) => boolean = () => false) {
  const toEstate = (p: XZ): XZ => abujaToEstate(p[0], p[1]);
  physicsWorld.boundsExtensions = corridorPolygons('estate').map((poly) => poly.map(toEstate));
  const n = walls('estate', toEstate, PROFILE.heights.verge);
  const ground = physicsWorld.groundSampler;
  physicsWorld.groundSampler = (x, z) => {
    // behind the estate street (s = -40 join): the link, except where the estate roads own the ground (J1)
    if (z > 39.8 && streetS(x, z) < -39.8 && !estateOwns(x, z)) {
      const [X, Z] = estateToAbuja(x, z);
      const l = onLink(X, Z);
      if (l) return linkHeightAt(l.v) - ESTATE_DY;
    }
    return ground ? ground(x, z) : 0;
  };
  return { walls: n };
}
